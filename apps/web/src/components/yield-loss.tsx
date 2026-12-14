"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Printer, RefreshCw } from "lucide-react";
import type { Context } from "./mes-app";
import { date } from "@/lib/api";
import { quantityValue, quantityText } from "@/lib/production-quantity";
import { Heading, Loading, ErrorBox, Empty } from "./ui";
type Result = {
  id: string;
  지시: string;
  품목코드: string;
  품목: string;
  계획량: string;
  산출량: string;
  단위: string;
  손실: string;
  사유: string;
  실적구분: string;
  "지시 대비 양품률 (%)": string;
  "지시 대비 손실률 (%)": string;
};
type Report = { items: Result[]; generated_at: string };
function quantity(s: string) {
  const n = quantityValue(s);
  return n === null ? "미등록" : quantityText(n);
}
function lossState(r: Result) {
  const n = quantityValue(r.손실);
  return n === null ? "unknown" : n > BigInt(0) ? "loss" : "zero";
}
const names: Record<string, string> = {
  loss: "손실 발생",
  zero: "손실 없음",
  unknown: "손실 미등록",
};
export function YieldLossPage({ ctx }: { ctx: Context }) {
  const [data, setData] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null);
  const [query, setQuery] = useState(""),
    [state, setState] = useState(""),
    [page, setPage] = useState(1);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    setError(null);
    try {
      const result = await ctx.request<Report>("/business/reports/yield");
      if (id === sequence.current) {
        setData(result);
        setPage(1);
      }
    } catch (e) {
      if (id === sequence.current) {
        setData(null);
        setError(e as Error);
      }
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, [ctx]);
  useEffect(() => {
    let stopped = false;
    void Promise.resolve().then(() => {
      if (!stopped) void load();
    });
    return () => {
      stopped = true;
    };
  }, [load]);
  const items = data?.items || [],
    words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = items
    .filter(
      (r) =>
        (!state || lossState(r) === state) &&
        words.every((w) =>
          `${r.지시} ${r.품목코드} ${r.품목} ${r.사유}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort((a, b) => a.지시.localeCompare(b.지시));
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    current = Math.min(page, pages);
  return (
    <section className="purchase-status-page yield-loss-page">
      <Heading
        title="수율·로스"
        description="완료된 작업지시의 양품·손실 수량과 사유를 비교하세요."
        action={
          <div className="ops-actions">
            <button
              className="secondary"
              disabled={loading}
              onClick={() => void load()}
            >
              <RefreshCw size={16} />
              새로고침
            </button>
            <button
              className="secondary"
              disabled={loading || !data}
              onClick={() => window.print()}
            >
              <Printer size={16} />
              인쇄
            </button>
            <Link className="button secondary" href="/production">
              생산 작업지시
            </Link>
          </div>
        }
      />
      <ErrorBox error={error} retry={() => void load()} />
      {loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <div className="purchase-context">
              <strong>
                {ctx.site.name} · 전체 완료 지시 {items.length}건
              </strong>
              <span>마지막 집계 {date(data.generated_at)}</span>
            </div>
            <div
              className="purchase-status-cards work-order-cards"
              aria-label="손실 상태 필터"
            >
              {[["", "전체 완료 지시"], ...Object.entries(names)].map(
                ([value, title]) => (
                  <button
                    key={value}
                    className={state === value ? "selected" : ""}
                    aria-pressed={state === value}
                    onClick={() => {
                      setState(value);
                      setPage(1);
                    }}
                  >
                    <span>{title}</span>
                    <strong>
                      {
                        items.filter((r) => !value || lossState(r) === value)
                          .length
                      }
                      <small>건</small>
                    </strong>
                  </button>
                ),
              )}
            </div>
            <div className="yield-basis">
              <strong>지시 대비 양품률 = 양품 수량 ÷ 지시 수량 × 100</strong>
              <p>
                손실률도 지시 수량을 기준으로 계산합니다. 원료 투입량 기준의
                재료 수율이 아니며, 미등록 손실은 0으로 추정하지 않습니다.
              </p>
            </div>
            <section className="panel">
              <div className="ops-toolbar purchase-filter-bar">
                <label>
                  손실 상태
                  <select
                    aria-label="손실 상태"
                    value={state}
                    onChange={(e) => {
                      setState(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">전체 상태</option>
                    {Object.entries(names).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="purchase-search">
                  실적 검색
                  <input
                    aria-label="수율·로스 검색"
                    placeholder="지시 번호·품목·손실 사유 검색"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                {(query || state) && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setQuery("");
                      setState("");
                      setPage(1);
                    }}
                  >
                    검색 초기화
                  </button>
                )}
              </div>
              <div className="ops-toolbar">
                <h2>완료 지시별 생산 실적</h2>
                <span role="status">
                  검색 결과 {rows.length}건 · 지시 번호순
                </span>
              </div>
              {!rows.length ? (
                <Empty
                  message={
                    query || state
                      ? "검색 조건에 맞는 생산 실적이 없습니다."
                      : "완료된 작업지시가 없습니다."
                  }
                  hint={
                    query || state
                      ? "검색 초기화로 전체 완료 지시를 확인하세요."
                      : "생산 완료 후 양품과 손실 기록을 확인할 수 있습니다."
                  }
                />
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>지시·품목</th>
                        <th>지시 수량</th>
                        <th>양품 수량</th>
                        <th>양품률</th>
                        <th>손실 수량</th>
                        <th>손실률</th>
                        <th>손실 상태·사유</th>
                        <th>확인</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice((current - 1) * 10, current * 10).map((r) => (
                        <tr key={r.id}>
                          <td>
                            <strong>{r.지시}</strong>
                            <small className="purchase-title">
                              {r.품목} · {r.품목코드}
                            </small>
                          </td>
                          <td className="purchase-quantity">
                            {quantity(r.계획량)} {r.단위}
                          </td>
                          <td className="purchase-quantity">
                            {quantity(r.산출량)} {r.단위}
                            {r.실적구분 !== "입력 실적" && (
                              <small className="purchase-title">
                                {r.실적구분}
                              </small>
                            )}
                          </td>
                          <td>
                            {quantityValue(r["지시 대비 양품률 (%)"]) === null
                              ? "—"
                              : `${r["지시 대비 양품률 (%)"]}%`}
                          </td>
                          <td className="purchase-quantity">
                            {quantity(r.손실)}
                            {lossState(r) !== "unknown" ? ` ${r.단위}` : ""}
                          </td>
                          <td>
                            {lossState(r) === "unknown"
                              ? "—"
                              : `${r["지시 대비 손실률 (%)"]}%`}
                          </td>
                          <td>
                            <span className={`loss-state loss-${lossState(r)}`}>
                              {names[lossState(r)]}
                            </span>
                            <p className="loss-reason">{r.사유 || "—"}</p>
                          </td>
                          <td>
                            <Link
                              className="text-button"
                              href={`/production?q=${encodeURIComponent(r.지시)}`}
                            >
                              지시 확인
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="ops-toolbar">
                <span>
                  {current} / {pages}페이지 · 페이지당 10건
                </span>
                <div className="ops-actions">
                  <button
                    className="secondary"
                    disabled={current <= 1}
                    onClick={() => setPage(current - 1)}
                  >
                    이전
                  </button>
                  <button
                    className="secondary"
                    disabled={current >= pages}
                    onClick={() => setPage(current + 1)}
                  >
                    다음
                  </button>
                </div>
              </div>
            </section>
            <p className="purchase-caption">
              기간 제한 없이 전체 완료 지시를 표시합니다. 서로 다른 품목·단위의
              수량이나 비율은 합산하지 않습니다. 이전 전량 완료 기록은 입력
              실적과 구분해 표시합니다.
            </p>
          </>
        )
      )}
    </section>
  );
}
