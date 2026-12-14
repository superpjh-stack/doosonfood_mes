"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Context } from "./mes-app";
import { date, label } from "@/lib/api";
import { Heading, ErrorBox, Empty } from "./ui";
import plan from "@/lib/business-plan.json";
type Metric = {
  label: string;
  value: string;
  unit: string;
  basis: string;
  target?: string;
};
type Report = {
  summary: Metric[];
  items: Record<string, string>[];
  generated_at: string;
  start_date: string;
  end_date: string;
  evidence: Record<string, string[]>;
};
export function KpiReport({
  ctx,
  quality,
}: {
  ctx: Context;
  quality: boolean;
}) {
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const [start, setStart] = useState(today.slice(0, 7) + "-01"),
    [end, setEnd] = useState(today),
    [data, setData] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [query, setQuery] = useState("");
  const sequence = useRef(0);
  const valid = !!start && !!end && start <= end;
  const load = useCallback(async () => {
    const id = ++sequence.current;
    setError(null);
    setLoading(true);
    if (!start || !end || start > end) {
      setData(null);
      setLoading(false);
      setError(
        new Error("시작일은 종료일보다 늦을 수 없습니다. 기간을 확인하세요."),
      );
      return;
    }
    try {
      const r = await ctx.request<Report>(
        `/business/reports/${quality ? "quality_summary" : "production_summary"}?start_date=${start}&end_date=${end}`,
      );
      if (id === sequence.current) setData(r);
    } catch (e) {
      if (id === sequence.current) {
        setError(e as Error);
        setData(null);
      }
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, [ctx, quality, start, end]);
  useEffect(() => {
    let stopped = false;
    void Promise.resolve().then(() => {
      if (!stopped) void load();
    });
    return () => {
      stopped = true;
    };
  }, [load]);
  const target = plan.kpis.find(
    (k) => k.metric === (quality ? "PROCESS_DEFECT_RATE" : "HOURLY_PRODUCTION"),
  )!;
  const relevant = (data?.summary || []).filter((m) =>
    quality
      ? ["기간 검사 적합률", "미해결 보류"].includes(m.label)
      : ["작업지시 완료율 (전체)", "기간 출하"].includes(m.label),
  );
  const source = quality
    ? data?.items || []
    : (data?.items || []).filter((r) => r.거래 === "PRODUCTION");
  const filtered = source.filter((r) =>
    Object.values(r).some((v) =>
      label(v).toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  return (
    <section className="kpi-report-page">
      <Heading
        title={quality ? "품질KPI조회" : "생산성KPI조회"}
        description={
          quality
            ? "검사 건수 기준 품질 실적과 계획서 목표를 구분해 확인하세요."
            : "전체 작업 진행과 기간 생산 입고 실적을 확인하세요."
        }
        action={
          <div className="ops-actions">
            <button
              className="secondary"
              disabled={loading || !valid}
              onClick={() => void load()}
            >
              새로고침
            </button>
            <button
              className="secondary"
              disabled={!data || loading || !valid}
              onClick={() => window.print()}
            >
              인쇄
            </button>
          </div>
        }
      />
      <div className="heating-metrics kpi-actuals" aria-label="실적 요약">
        {(relevant.length
          ? relevant
          : [
              {
                label: quality ? "기간 검사 적합률" : "작업지시 완료율 (전체)",
                value: "—",
                unit: "%",
                basis: quality
                  ? "기간 적합 검사 건 / 기간 검사 건 (재검 포함)"
                  : "전체 완료 지시 / 전체 지시",
              },
              {
                label: quality ? "미해결 보류" : "기간 출하",
                value: "—",
                unit: "건",
                basis: quality
                  ? "현재 미해결 원인별 보류"
                  : "선택 기간 확정 출하 건",
              },
            ]
        ).map((m) => (
          <article key={m.label}>
            <h2>{m.label}</h2>
            <strong>
              {loading || error ? "—" : m.value}
              <small>{m.unit}</small>
            </strong>
            <p>{m.basis}</p>
            {m.target !== undefined && (
              <p>
                등록 목표 {m.target}
                {m.unit} · 조회 종료일에 적용
              </p>
            )}
          </article>
        ))}
      </div>
      <section
        className="quality-guide kpi-plan"
        aria-label="사업계획서 KPI 목표"
      >
        <h2>사업계획서 목표 · {target.name}</h2>
        <div className="kpi-target-values">
          <span>
            기준값{" "}
            <strong>
              {target.baseline.toLocaleString()} {target.unit}
            </strong>
          </span>
          <span>
            목표값{" "}
            <strong>
              {target.target.toLocaleString()} {target.unit}
            </strong>
          </span>
          <span>
            개선 목표 <strong>{target.improvement}</strong>
          </span>
        </div>
        <p>산식: {target.formula}</p>
        <p>
          <strong>실제 달성률 산출 준비 중</strong> ·{" "}
          {quality
            ? "검사 적합률은 검사 건수 기준이며, 공정 투입 수량 기준 불량률과 다릅니다."
            : "현재 생산량만으로 시간당 생산량을 계산하지 않습니다. 생산일수·일 근무시간 근거가 필요합니다."}
        </p>
        <p>
          위 수치는 사업계획서 참고값입니다. 등록된 운영 목표와 별도로
          표시합니다.
        </p>
      </section>
      <ErrorBox error={error} retry={() => void load()} />
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            집계 시작일
            <input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            집계 종료일
            <input
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <button
            className="secondary"
            onClick={() => {
              setStart(today);
              setEnd(today);
            }}
          >
            오늘
          </button>
          <button
            className="secondary"
            onClick={() => {
              setStart(today.slice(0, 7) + "-01");
              setEnd(today);
            }}
          >
            이번 달
          </button>
          <label className="purchase-search">
            집계 검색
            <input
              placeholder={quality ? "적합·부적합 검색" : "단위 검색"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {query && (
            <button className="secondary" onClick={() => setQuery("")}>
              검색 초기화
            </button>
          )}
        </div>
        <div className="ops-toolbar">
          <h2>
            {quality ? "기간 검사 판정별 건수" : "기간 생산 입고량 · 단위별"}
          </h2>
          <span>
            {loading
              ? "집계 중…"
              : data
                ? `${data.start_date} ~ ${data.end_date} · KST`
                : "조회 결과 없음"}
          </span>
        </div>
        <p className="equipment-caption">
          {quality
            ? "재검을 포함한 검사 기록의 건수입니다. 불량 제품 수량이나 불량률이 아닙니다."
            : "선택 기간 생산 입고 원장(PRODUCTION)만 집계합니다. KG·EA 등 서로 다른 단위를 합산하지 않습니다."}
        </p>
        {loading ? (
          <p className="equipment-caption" role="status">
            실적을 불러오는 중입니다.
          </p>
        ) : error ? null : !filtered.length ? (
          <Empty
            message="선택 조건의 집계 데이터가 없습니다."
            hint="기간을 넓히거나 검색어를 지워 확인하세요. 데이터가 없을 때 달성률을 0으로 추정하지 않습니다."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{quality ? "검사 판정" : "거래 유형"}</th>
                  <th>{quality ? "검사 건수" : "생산 입고량"}</th>
                  {!quality && <th>단위</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td>{quality ? label(r.판정) : "생산 입고"}</td>
                    <td>{quality ? r["검사 건수"] : r.수량}</td>
                    {!quality && <td>{r.단위}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && !loading && !error && (
          <details className="kpi-evidence">
            <summary>집계 근거와 조회 시각</summary>
            <p>마지막 조회: {date(data.generated_at)}</p>
            <p>
              {quality
                ? `기간 검사 근거 ${data.evidence.inspection_ids?.length || 0}건`
                : `기간 전체 입출고 근거 ${data.evidence.movement_ids?.length || 0}건 (생산 입고 외 거래 포함)`}
            </p>
          </details>
        )}
      </section>
      <nav className="order-flow" aria-label="KPI 후속 업무">
        {ctx.can("settings.read") && (
          <Link href="/settings/kpi-target?menu=plan-37">KPI 목표 관리 →</Link>
        )}
        {ctx.can(quality ? "quality.read" : "production.read") && (
          <Link href={quality ? "/quality" : "/monitoring/work-orders"}>
            {quality ? "검사·보류 확인" : "작업지시 현황"} →
          </Link>
        )}
      </nav>
    </section>
  );
}
