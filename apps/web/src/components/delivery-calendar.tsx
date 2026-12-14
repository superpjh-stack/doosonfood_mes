"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Context } from "./mes-app";
import { Empty, ErrorBox, Heading, Loading } from "./ui";
type Order = {
  id: string;
  번호: string;
  제목: string;
  품목: string;
  수량: string;
  단위: string;
  납기: string;
  상태: string;
};
const names: Record<string, string> = {
  DRAFT: "승인 대기",
  ACTIVE: "출하 대기",
  CLOSED: "출하 완료",
  CANCELLED: "취소",
  RETIRED: "이전 개정",
};
export function DeliveryCalendar({ ctx }: { ctx: Context }) {
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const [month, setMonth] = useState(today.slice(0, 7)),
    [selected, setSelected] = useState(""),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [rows, setRows] = useState<Order[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ctx.request<{ items: Order[] }>(
        "/business/reports/sales",
      );
      setRows(data.items);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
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
  const overdue = (r: Order) => r.상태 === "ACTIVE" && r.납기 < today;
  const monthly = rows.filter((r) => r.납기.startsWith(month));
  const filtered = monthly.filter(
    (r) =>
      (!status || (status === "OVERDUE" ? overdue(r) : r.상태 === status)) &&
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((w) =>
          `${r.번호} ${r.제목} ${r.품목}`.toLowerCase().includes(w),
        ),
  );
  const listed = filtered
    .filter((r) => !selected || r.납기 === selected)
    .sort(
      (a, b) => a.납기.localeCompare(b.납기) || a.번호.localeCompare(b.번호),
    );
  const [year, mm] = month.split("-").map(Number),
    offset = new Date(year, mm - 1, 1).getDay(),
    days = new Date(year, mm, 0).getDate();
  const move = (amount: number) => {
    const d = new Date(year, mm - 1 + amount, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    setSelected("");
  };
  return (
    <>
      <Heading
        title="납기캘린더조회"
        description="월별 납기와 출하 대기 수주를 확인하세요. 날짜를 선택하면 해당 날짜의 수주만 표시합니다."
        action={
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            새로고침
          </button>
        }
      />
      <ErrorBox error={error} retry={() => void load()} />
      {loading ? (
        <Loading />
      ) : (
        !error && (
          <section className="delivery-calendar">
            <div className="purchase-status-cards" aria-label="월 납기 요약">
              {[
                ["", "이번 달 수주"],
                ["ACTIVE", "출하 대기"],
                ["OVERDUE", "납기 지연"],
                ["CLOSED", "출하 완료"],
              ].map(([v, n]) => (
                <button
                  key={v}
                  className={status === v ? "selected" : ""}
                  aria-pressed={status === v}
                  onClick={() => {
                    setStatus(v);
                    setSelected("");
                  }}
                >
                  <span>{n}</span>
                  <strong>
                    {
                      monthly.filter(
                        (r) =>
                          !v || (v === "OVERDUE" ? overdue(r) : r.상태 === v),
                      ).length
                    }
                    <small>건</small>
                  </strong>
                </button>
              ))}
            </div>
            <p className="equipment-caption">
              선택 월 전체 수주 기준 · 납기 지연은 한국 시간 오늘({today})
              이전의 출하 대기 건입니다. 취소 건은 전체 조회에 포함됩니다.
            </p>
            <section className="panel">
              <div className="ops-toolbar purchase-filter-bar">
                <button
                  className="secondary"
                  aria-label="이전 달"
                  onClick={() => move(-1)}
                >
                  이전 달
                </button>
                <label>
                  조회 월
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => {
                      if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                        setMonth(e.target.value);
                        setSelected("");
                      }
                    }}
                  />
                </label>
                <button
                  className="secondary"
                  aria-label="다음 달"
                  onClick={() => move(1)}
                >
                  다음 달
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    setMonth(today.slice(0, 7));
                    setSelected("");
                  }}
                >
                  이번 달
                </button>
                <label className="purchase-search">
                  납기 검색
                  <input
                    placeholder="수주번호·제목·품목"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelected("");
                    }}
                  />
                </label>
                <button
                  className="secondary"
                  onClick={() => {
                    setQuery("");
                    setStatus("");
                    setSelected("");
                  }}
                >
                  검색 초기화
                </button>
              </div>
              <div className="delivery-grid" aria-label={`${month} 납기 달력`}>
                {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
                  <strong className="weekday" key={d}>
                    {d}
                  </strong>
                ))}
                {Array.from({ length: offset }, (_, i) => (
                  <span key={`empty-${i}`} />
                ))}
                {Array.from({ length: days }, (_, i) => {
                  const day = `${month}-${String(i + 1).padStart(2, "0")}`,
                    orders = filtered.filter((r) => r.납기 === day);
                  return (
                    <button
                      key={day}
                      className={`${selected === day ? "selected" : ""} ${day === today ? "today" : ""}`}
                      aria-label={`${day} 수주 ${orders.length}건`}
                      aria-pressed={selected === day}
                      onClick={() => setSelected(selected === day ? "" : day)}
                    >
                      <strong>{i + 1}</strong>
                      {orders.length > 0 && (
                        <>
                          <span>{orders.length}건</span>
                          {orders.some(overdue) && (
                            <small className="calendar-late">지연</small>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="ops-toolbar">
                <h2>
                  {selected || month} 납기 목록 · {listed.length}건
                </h2>
                {selected && (
                  <button className="secondary" onClick={() => setSelected("")}>
                    월 전체 보기
                  </button>
                )}
              </div>
              {!listed.length ? (
                <Empty
                  message="선택한 조건의 납기가 없습니다."
                  hint="다른 날짜를 선택하거나 검색 조건을 초기화하세요."
                />
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "납기",
                          "수주번호·제목",
                          "품목",
                          "수량",
                          "상태",
                          "업무",
                        ].map((x) => (
                          <th key={x}>{x}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {listed.map((r) => (
                        <tr key={r.id}>
                          <td>{r.납기}</td>
                          <td>
                            {r.번호}
                            <small className="purchase-title">{r.제목}</small>
                          </td>
                          <td>{r.품목}</td>
                          <td>
                            {r.수량} {r.단위}
                          </td>
                          <td>
                            {names[r.상태] || r.상태}
                            {overdue(r) && (
                              <small className="badge bad">납기 지연</small>
                            )}
                          </td>
                          <td>
                            <Link
                              className="text-button"
                              href={`/sales-order?menu=plan-09&q=${encodeURIComponent(r.번호)}`}
                            >
                              수주 확인
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>
        )
      )}
    </>
  );
}
