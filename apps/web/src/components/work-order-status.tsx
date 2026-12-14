"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RefreshCw, Printer } from "lucide-react";
import type { Context } from "./mes-app";
import { date } from "@/lib/api";
import { quantityValue, quantityText } from "@/lib/production-quantity";
import { Heading, Loading, ErrorBox, Empty } from "./ui";
type Order = {
  id: string;
  지시: string;
  품목코드: string;
  품목: string;
  수량: string;
  단위: string;
  상태: string;
  양품: string;
  손실: string;
  "산출 LOT": string;
};
type Report = { items: Order[]; generated_at: string };
const statuses: Record<string, string> = {
  RELEASED: "발행",
  IN_PROGRESS: "진행 중",
  COMPLETED: "완료",
};
const rank: Record<string, number> = {
  IN_PROGRESS: 0,
  RELEASED: 1,
  COMPLETED: 2,
};
function quantity(s: string) {
  if (!s) return "—";
  const n = quantityValue(s);
  return n === null ? s : quantityText(n);
}
export function WorkOrderStatusPage({
  ctx,
  pop = false,
}: {
  ctx: Context;
  pop?: boolean;
}) {
  const [data, setData] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null);
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    setError(null);
    try {
      const result = await ctx.request<Report>("/business/reports/orders");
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
        (!status || r.상태 === status) &&
        words.every((w) =>
          `${r.지시} ${r.품목코드} ${r.품목} ${r["산출 LOT"]}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort(
      (a, b) =>
        (rank[a.상태] ?? 3) - (rank[b.상태] ?? 3) ||
        a.지시.localeCompare(b.지시),
    );
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    current = Math.min(page, pages);
  return (
    <section className="purchase-status-page work-order-status-page">
      <Heading
        title={pop ? "작업지시서목록" : "작업지시 현황"}
        description="작업 진행과 생산 결과를 확인하고 생산 작업지시에서 다음 작업을 진행하세요."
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
            <Link
              className="button secondary"
              href={pop ? "/production?menu=plan-45" : "/production"}
            >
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
                {ctx.site.name} · 전체 작업지시 {items.length}건
              </strong>
              <span>마지막 조회 {date(data.generated_at)}</span>
            </div>
            <div
              className="purchase-status-cards work-order-cards"
              aria-label="작업지시 상태 필터"
            >
              {[["", "전체 작업지시"], ...Object.entries(statuses)].map(
                ([value, title]) => (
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
                      {items.filter((r) => !value || r.상태 === value).length}
                      <small>건</small>
                    </strong>
                  </button>
                ),
              )}
            </div>
            <p className="purchase-caption">
              전체 작업지시의 현재 상태입니다. 발행 → 진행 중 → 완료 순으로
              처리하며, 진행 중인 지시를 목록에서 먼저 보여줍니다.
            </p>
            <section className="panel">
              <div className="ops-toolbar purchase-filter-bar">
                <label>
                  진행 상태
                  <select
                    aria-label="작업지시 상태"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">전체 상태</option>
                    {Object.entries(statuses).map(([value, title]) => (
                      <option key={value} value={value}>
                        {title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="purchase-search">
                  작업지시 검색
                  <input
                    aria-label="작업지시 검색"
                    placeholder="지시 번호·품목·산출 LOT 검색"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                {(query || status) && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setQuery("");
                      setStatus("");
                      setPage(1);
                    }}
                  >
                    검색 초기화
                  </button>
                )}
              </div>
              <div className="ops-toolbar">
                <h2>작업지시 목록</h2>
                <span role="status">
                  검색 결과 {rows.length}건 · 진행 중 → 발행 → 완료
                </span>
              </div>
              {!rows.length ? (
                <Empty
                  message={
                    query || status
                      ? "검색 조건에 맞는 작업지시가 없습니다."
                      : "등록된 작업지시가 없습니다."
                  }
                  hint={
                    query || status
                      ? "검색 초기화로 전체 지시를 확인하세요."
                      : "생산 작업지시에서 발행된 BOM으로 지시를 생성하세요."
                  }
                />
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>지시 번호</th>
                        <th>품목</th>
                        <th>진행 상태</th>
                        <th>지시 수량</th>
                        <th>양품 수량</th>
                        <th>손실 수량</th>
                        <th>산출 LOT</th>
                        <th>확인</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice((current - 1) * 10, current * 10).map((r) => (
                        <tr key={r.id}>
                          <td>
                            <strong>{r.지시}</strong>
                          </td>
                          <td>
                            {r.품목}
                            <small className="purchase-title">
                              {r.품목코드}
                            </small>
                          </td>
                          <td>
                            <span
                              className={`work-order-state state-${r.상태.toLowerCase()}`}
                            >
                              {statuses[r.상태] || r.상태}
                            </span>
                          </td>
                          <td className="purchase-quantity">
                            {quantity(r.수량)} {r.단위}
                          </td>
                          <td className="purchase-quantity">
                            {quantity(r.양품)}
                            {r.양품 !== "" ? ` ${r.단위}` : ""}
                          </td>
                          <td className="purchase-quantity">
                            {quantity(r.손실)}
                            {r.손실 !== "" ? ` ${r.단위}` : ""}
                          </td>
                          <td>{r["산출 LOT"] || "—"}</td>
                          <td>
                            <Link
                              className="text-button"
                              href={`/production?${pop ? "menu=plan-45&" : ""}q=${encodeURIComponent(r.지시)}`}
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
              양품·손실은 생산 완료 시 기록한 수량입니다. 미기록 값은 ‘—’로
              표시하며 0으로 추정하지 않습니다. 서로 다른 품목·단위의 수량은
              합산하지 않습니다.
            </p>
          </>
        )
      )}
    </section>
  );
}
