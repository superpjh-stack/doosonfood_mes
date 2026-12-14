"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RefreshCw, ArrowRight, Search, Bell, Printer } from "lucide-react";
import type { Context } from "./mes-app";
import { nav } from "@/lib/navigation";
import { date } from "@/lib/api";
import { Empty, ErrorBox, Heading, Loading } from "./ui";

type Alarm = {
  id: string;
  유형: string;
  대상: string;
  내용: string;
  상태: string;
  source_kind?: string;
};
type AlarmReport = { items: Alarm[]; generated_at: string };
const categories = [
  "품질 보류",
  "점검 부적합",
  "기한 초과",
  "설비 미연결/수집 지연",
];
const guidance: Record<string, string> = {
  "품질 보류": "보류 사유와 검사·조치 이력을 확인하고 해제 여부를 판단하세요.",
  "점검 부적합": "원본 점검 기록에서 부적합 내용과 후속 조치를 확인하세요.",
  "기한 초과":
    "원본 업무에서 기한과 처리 상태를 확인하고 후속 처리를 진행하세요.",
  "설비 미연결/수집 지연":
    "최근 5분 이내 정상 수집 이벤트가 없습니다. 설비 연결과 마지막 수신 상태를 확인하세요.",
};
export function AlarmsPage({ ctx }: { ctx: Context }) {
  const [data, setData] = useState<AlarmReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await ctx.request<AlarmReport>("/business/reports/alarms");
      if (id === requestId.current) {
        setData(result);
        setPage(1);
      }
    } catch (e) {
      if (id === requestId.current) {
        setError(e as Error);
        setData(null);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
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
  const items = data?.items || [];
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = items.filter(
    (r) =>
      (!category || r.유형 === category) &&
      words.every((w) =>
        `${r.유형} ${r.대상} ${r.내용} ${r.상태}`.toLowerCase().includes(w),
      ),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pageCount);
  function destination(r: Alarm) {
    if (r.유형 === "품질 보류")
      return ctx.can("quality.read")
        ? { path: "/quality", title: "품질 검사·보류" }
        : null;
    if (r.유형 === "설비 미연결/수집 지연") {
      const screen = nav.find(
        (n) => n.view === "telemetry" && ctx.can(n.permission),
      );
      return screen ? { path: screen.path, title: screen.title } : null;
    }
    if (!r.source_kind) return null;
    const screen = nav.find(
      (n) => n.business === r.source_kind && ctx.can(n.permission),
    );
    return screen
      ? {
          path: screen.path + "?q=" + encodeURIComponent(r.대상),
          title: screen.title,
        }
      : null;
  }
  return (
    <section className="alarms-page">
      <Heading
        title="알람"
        description="현재 확인이 필요한 업무를 유형별로 살펴보고 관련 화면에서 조치하세요."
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
          </div>
        }
      />
      <div className="notice">
        현재 미해결 상태를 표시합니다. 기간별 이력이 아니며, 원본 업무를 조치한
        뒤 새로고침하면 반영됩니다.
      </div>
      <ErrorBox error={error} retry={() => void load()} />
      {loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <div className="alarm-context">
              <strong>
                {ctx.site.name} · 전체 알람 {items.length}건
              </strong>
              <span>마지막 조회 {date(data.generated_at)}</span>
            </div>
            <div className="alarm-categories" aria-label="알람 유형 필터">
              {["", ...categories].map((type) => (
                <button
                  key={type}
                  className={category === type ? "selected" : ""}
                  aria-pressed={category === type}
                  onClick={() => {
                    setCategory(type);
                    setPage(1);
                  }}
                >
                  <span>{type || "전체"}</span>
                  <strong>
                    {type
                      ? items.filter((r) => r.유형 === type).length
                      : items.length}
                    <small>건</small>
                  </strong>
                </button>
              ))}
            </div>
            <section className="panel">
              <div className="ops-toolbar page-search-toolbar">
                <h2>확인이 필요한 알람</h2>
                <div className="ops-actions page-search-controls">
                  <Search size={17} aria-hidden="true" />
                  <input
                    aria-label="알람 검색"
                    placeholder="대상 번호·내용·유형 검색"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                  {(query || category) && (
                    <button
                      className="secondary"
                      onClick={() => {
                        setQuery("");
                        setCategory("");
                        setPage(1);
                      }}
                    >
                      검색 초기화
                    </button>
                  )}
                </div>
              </div>
              <p className="alarm-result-count" role="status">
                {category || "전체 유형"} · 검색 결과 {filtered.length}건 / 전체{" "}
                {items.length}건
              </p>
              {!filtered.length ? (
                <Empty
                  message={
                    query || category
                      ? "검색 조건에 맞는 알람이 없습니다."
                      : "현재 확인이 필요한 알람이 없습니다."
                  }
                  hint={
                    query || category
                      ? "검색 초기화로 전체 알람을 확인하세요."
                      : "품질 보류·점검 부적합·기한 초과·설비 수집 상태를 기준으로 표시합니다."
                  }
                />
              ) : (
                <div className="alarm-list">
                  {filtered
                    .slice((currentPage - 1) * 10, currentPage * 10)
                    .map((r) => {
                      const link = destination(r);
                      return (
                        <article className="alarm-card" key={r.유형 + r.id}>
                          <div className="alarm-card-head">
                            <span className="alarm-type">
                              <Bell size={16} />
                              {r.유형}
                            </span>
                            <span className="alarm-status">{r.상태}</span>
                          </div>
                          <h3>{r.대상}</h3>
                          <p className="alarm-content">{r.내용}</p>
                          <div className="alarm-next">
                            <p>
                              {guidance[r.유형] ||
                                "원본 업무에서 상세 내용을 확인하세요."}
                            </p>
                            {link ? (
                              <Link className="text-button" href={link.path}>
                                {link.title} 열기 <ArrowRight size={15} />
                              </Link>
                            ) : (
                              <span className="alarm-access">
                                관련 업무 담당자에게 대상 번호와 내용을 전달해
                                주세요.
                              </span>
                            )}
                          </div>
                        </article>
                      );
                    })}
                </div>
              )}
              {filtered.length > 10 && (
                <div className="ops-toolbar">
                  <span>
                    {currentPage} / {pageCount}페이지 · 페이지당 10건
                  </span>
                  <div className="ops-actions">
                    <button
                      className="secondary"
                      disabled={currentPage <= 1}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      이전
                    </button>
                    <button
                      className="secondary"
                      disabled={currentPage >= pageCount}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      다음
                    </button>
                  </div>
                </div>
              )}
            </section>
          </>
        )
      )}
    </section>
  );
}
