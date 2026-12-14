"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Printer, RefreshCw, ArrowRight } from "lucide-react";
import type { Context } from "./mes-app";
import { date } from "@/lib/api";
import { quantityValue, quantityText } from "@/lib/production-quantity";
import { Empty, ErrorBox, Heading, Loading } from "./ui";
type SalesOrder = {
  id: string;
  번호: string;
  제목: string;
  품목: string;
  수량: string;
  단위: string;
  납기: string;
  상태: string;
  이행: string;
};
type Report = { items: SalesOrder[]; generated_at: string };
const statuses: Record<string, string> = {
  DRAFT: "초안",
  ACTIVE: "출하 대기",
  CLOSED: "출하 완료",
  CANCELLED: "취소",
  RETIRED: "이전 개정",
};
const quantity = (s: string) => {
  const value = quantityValue(s);
  return value === null ? s : quantityText(value);
};
export function SalesStatusPage({ ctx }: { ctx: Context }) {
  const [data, setData] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null);
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [page, setPage] = useState(1);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    setError(null);
    try {
      const result = await ctx.request<Report>("/business/reports/sales");
      if (id === sequence.current) {
        setData(result);
        setPage(1);
      }
    } catch (e) {
      if (id === sequence.current) {
        setError(e as Error);
        setData(null);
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
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const overdue = (r: SalesOrder) => r.상태 === "ACTIVE" && r.납기 < today;
  const items = data?.items || [];
  const invalid = !!start && !!end && start > end;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = invalid
    ? []
    : items
        .filter(
          (r) =>
            (!status ||
              (status === "OVERDUE" ? overdue(r) : r.상태 === status)) &&
            (!start || r.납기 >= start) &&
            (!end || r.납기 <= end) &&
            words.every((w) =>
              `${r.번호} ${r.제목} ${r.품목}`.toLowerCase().includes(w),
            ),
        )
        .sort(
          (a, b) =>
            Number(overdue(b)) - Number(overdue(a)) ||
            a.납기.localeCompare(b.납기) ||
            a.번호.localeCompare(b.번호),
        );
  const totalPages = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, totalPages);
  const changed = !!(query || status || start || end);
  function reset() {
    setQuery("");
    setStatus("");
    setStart("");
    setEnd("");
    setPage(1);
  }
  return (
    <section className="purchase-status-page sales-status-page">
      <Heading
        title="수주대비출고현황"
        description="납기와 출하 진행 상태를 확인하고 수주관리에서 후속 처리를 진행하세요."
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
              disabled={!data || loading || invalid}
              onClick={() => window.print()}
            >
              <Printer size={16} />
              인쇄
            </button>
            {ctx.can("sales.write") && (
              <Link className="button primary" href="/sales-order">
                수주관리 열기 <ArrowRight size={16} />
              </Link>
            )}
          </div>
        }
      />
      <nav className="order-flow" aria-label="출고 후속 업무">
        <Link href="/sales-order?menu=plan-09">수주 등록·출하 처리 →</Link>
        <Link href="/sales-order/calendar?menu=plan-11">납기 달력 확인 →</Link>
      </nav>
      <ErrorBox error={error} retry={() => void load()} />
      {loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <div className="purchase-context">
              <strong>
                {ctx.site.name} · 전체 수주 {items.length}건
              </strong>
              <span>마지막 조회 {date(data.generated_at)}</span>
            </div>
            <div className="purchase-status-cards" aria-label="수주 상태 필터">
              {[
                ["", "전체 수주"],
                ["DRAFT", "초안"],
                ["ACTIVE", "출하 대기"],
                ["CLOSED", "출하 완료"],
                ["OVERDUE", "납기 지연"],
              ].map(([value, title]) => (
                <button
                  key={value}
                  className={status === value ? "selected" : ""}
                  aria-pressed={status === value}
                  onClick={() => {
                    setStatus(value);
                    setPage(1);
                  }}
                >
                  <span>{title}</span>
                  <strong>
                    {
                      items.filter(
                        (r) =>
                          !value ||
                          (value === "OVERDUE" ? overdue(r) : r.상태 === value),
                      ).length
                    }
                    <small>건</small>
                  </strong>
                </button>
              ))}
            </div>
            <p className="purchase-caption">
              상태 건수는 전체 수주 기준입니다. 납기 지연은 한국 표준시 오늘
              이전이 납기인 출하 대기 수주이며, 출하 대기 건수에 포함됩니다.
            </p>
            <section className="panel">
              <div className="ops-toolbar purchase-filter-bar">
                <label>
                  진행 상태
                  <select
                    aria-label="수주 상태"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">전체 상태</option>
                    {Object.entries(statuses).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                    <option value="OVERDUE">납기 지연</option>
                  </select>
                </label>
                <label>
                  납기 시작일
                  <input
                    type="date"
                    aria-label="납기 시작일"
                    value={start}
                    max={end || undefined}
                    onChange={(e) => {
                      setStart(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <label>
                  납기 종료일
                  <input
                    type="date"
                    aria-label="납기 종료일"
                    value={end}
                    min={start || undefined}
                    onChange={(e) => {
                      setEnd(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <label className="purchase-search">
                  수주 검색
                  <input
                    aria-label="수주 검색"
                    placeholder="수주 번호·제목·품목 검색"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                {changed && (
                  <button className="secondary" onClick={reset}>
                    검색 초기화
                  </button>
                )}
              </div>
              {invalid && (
                <p className="notice error" role="alert">
                  납기 종료일은 시작일보다 빠를 수 없습니다.
                </p>
              )}
              <div className="ops-toolbar">
                <h2>수주 목록</h2>
                <span role="status">
                  검색 결과 {filtered.length}건 · 납기 지연 우선, 납기 빠른 순
                </span>
              </div>
              {!filtered.length ? (
                <Empty
                  message={
                    changed
                      ? "검색 조건에 맞는 수주가 없습니다."
                      : "등록된 수주가 없습니다."
                  }
                  hint={
                    changed
                      ? "검색 초기화로 전체 수주를 확인하세요."
                      : "수주관리에서 수주를 등록하면 진행 상태를 확인할 수 있습니다."
                  }
                />
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>수주 번호·제목</th>
                        <th>품목</th>
                        <th>납기</th>
                        <th>수주 수량</th>
                        <th>출하 수량</th>
                        <th>진행 상태</th>
                        <th>확인</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered
                        .slice((current - 1) * 10, current * 10)
                        .map((r) => (
                          <tr key={r.id}>
                            <td>
                              <strong>{r.번호}</strong>
                              <small className="purchase-title">{r.제목}</small>
                            </td>
                            <td>{r.품목}</td>
                            <td>
                              {r.납기}
                              {overdue(r) && (
                                <span className="purchase-overdue">
                                  납기 지연
                                </span>
                              )}
                              {r.상태 === "ACTIVE" && r.납기 === today && (
                                <span className="purchase-due-today">
                                  오늘 납기
                                </span>
                              )}
                            </td>
                            <td className="purchase-quantity">
                              {quantity(r.수량)} {r.단위}
                            </td>
                            <td className="purchase-quantity">
                              {quantity(r.이행)} {r.단위}
                            </td>
                            <td>
                              <span
                                className={`purchase-state state-${r.상태.toLowerCase()}`}
                              >
                                {statuses[r.상태] || r.상태}
                              </span>
                            </td>
                            <td>
                              {ctx.can("sales.read") && (
                                <Link
                                  className="text-button"
                                  href={`/sales-order?q=${encodeURIComponent(r.번호)}`}
                                >
                                  수주 확인
                                </Link>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="ops-toolbar">
                <span>
                  {current} / {totalPages}페이지 · 페이지당 10건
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
                    disabled={current >= totalPages}
                    onClick={() => setPage(current + 1)}
                  >
                    다음
                  </button>
                </div>
              </div>
            </section>
            <p className="purchase-caption">
              날짜 조건은 수주 등록일이 아닌 납기 기준입니다. 서로 다른
              품목·단위의 수량은 합산하지 않습니다. 승인·출하 처리는
              수주관리에서 진행하세요.
            </p>
          </>
        )
      )}
    </section>
  );
}
