"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Printer, RefreshCw } from "lucide-react";
import type { Context } from "./mes-app";
import { date } from "@/lib/api";
import { quantityValue, quantityText } from "@/lib/production-quantity";
import { Empty, ErrorBox, Heading, Loading } from "./ui";
type Shipment = {
  id: string;
  출하: string;
  시각: string;
  LOT: string;
  품목코드: string;
  품목: string;
  단위: string;
  거래처: string;
  수량: string;
};
type Report = {
  items: Shipment[];
  generated_at: string;
  start_date: string;
  end_date: string;
};
export function SalesPerformancePage({ ctx }: { ctx: Context }) {
  const [today] = useState(() =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }),
  );
  const [start, setStart] = useState(today.slice(0, 8) + "01"),
    [end, setEnd] = useState(today),
    [query, setQuery] = useState(""),
    [tab, setTab] = useState("products"),
    [page, setPage] = useState(1);
  const [data, setData] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null);
  const sequence = useRef(0),
    valid = !!start && !!end && start <= end;
  const load = useCallback(async () => {
    const id = ++sequence.current;
    setError(null);
    if (!start || !end || start > end) {
      setData(null);
      setLoading(false);
      setError(
        new Error(
          "조회 시작일과 종료일을 확인하세요. 종료일은 시작일보다 빠를 수 없습니다.",
        ),
      );
      return;
    }
    setLoading(true);
    try {
      const result = await ctx.request<Report>(
        `/business/reports/shipments?start_date=${start}&end_date=${end}`,
      );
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
  }, [ctx, start, end]);
  useEffect(() => {
    let stopped = false;
    void Promise.resolve().then(() => {
      if (!stopped) void load();
    });
    return () => {
      stopped = true;
    };
  }, [load]);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (data?.items || [])
    .filter((r) =>
      words.every((w) =>
        `${r.출하} ${r.LOT} ${r.품목코드} ${r.품목} ${r.거래처}`
          .toLowerCase()
          .includes(w),
      ),
    )
    .sort((a, b) => b.시각.localeCompare(a.시각));
  const groups = new Map<
    string,
    {
      code: string;
      name: string;
      unit: string;
      quantity: bigint;
      count: number;
    }
  >();
  for (const r of rows) {
    const key = JSON.stringify([r.품목코드, r.단위]);
    const g = groups.get(key) || {
      code: r.품목코드,
      name: r.품목,
      unit: r.단위,
      quantity: BigInt(0),
      count: 0,
    };
    g.quantity += quantityValue(r.수량) || BigInt(0);
    g.count++;
    groups.set(key, g);
  }
  const products = [...groups.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name, "ko") || a.code.localeCompare(b.code),
  );
  const count = tab === "products" ? products.length : rows.length,
    totalPages = Math.max(1, Math.ceil(count / 10)),
    current = Math.min(page, totalPages);
  const quantity = (s: string) => {
    const n = quantityValue(s);
    return n === null ? s : quantityText(n);
  };
  return (
    <section className="sales-performance-page">
      <Heading
        title="판매 실적"
        description="확정 출하를 기준으로 기간별 실적과 품목별 수량을 확인하세요."
        action={
          <div className="ops-actions">
            <button
              className="secondary"
              disabled={loading || !valid}
              onClick={() => void load()}
            >
              <RefreshCw size={16} />
              새로고침
            </button>
            <button
              className="secondary"
              disabled={!data || loading || !valid}
              onClick={() => window.print()}
            >
              <Printer size={16} />
              인쇄
            </button>
            {ctx.can("shipping.read") && (
              <Link className="button secondary" href="/shipping">
                출하 관리
              </Link>
            )}
          </div>
        }
      />
      <div className="notice">
        확정 출하 수량 기준 실적입니다. 매출 금액·매출 인식·반품 차감 실적과는
        다릅니다.
      </div>
      {!loading && data && (
        <>
          <div className="purchase-context">
            <strong>
              {ctx.site.name} · {data.start_date} ~ {data.end_date}
            </strong>
            <span>마지막 집계 {date(data.generated_at)}</span>
          </div>
          <div className="business-metrics">
            <div>
              <span>확정 출하</span>
              <strong>
                {rows.length}
                <small>건</small>
              </strong>
              <p>현재 검색 결과 기준</p>
            </div>
            <div>
              <span>출하 품목</span>
              <strong>
                {new Set(rows.map((r) => r.품목코드)).size}
                <small>종</small>
              </strong>
              <p>품목 코드 기준</p>
            </div>
            <div>
              <span>출하 LOT</span>
              <strong>
                {new Set(rows.map((r) => r.LOT)).size}
                <small>개</small>
              </strong>
              <p>중복 LOT 제외</p>
            </div>
          </div>
        </>
      )}
      <div className="dashboard-periods" aria-label="조회 기간 빠른 선택">
        {[
          ["오늘", 0],
          ["최근 7일", 6],
          ["이번 달", -1],
        ].map(([title, days]) => {
          const d = new Date(today + "T00:00:00Z");
          if (days === -1) d.setUTCDate(1);
          else d.setUTCDate(d.getUTCDate() - Number(days));
          const from = d.toISOString().slice(0, 10);
          return (
            <button
              key={title}
              className={
                start === from && end === today ? "primary" : "secondary"
              }
              aria-pressed={start === from && end === today}
              onClick={() => {
                setStart(from);
                setEnd(today);
              }}
            >
              {title}
            </button>
          );
        })}
        <span>출하일 기준 · 한국 표준시 · 기간 변경 시 자동 조회</span>
      </div>
      <div className="panel ops-toolbar purchase-filter-bar">
        <label>
          조회 시작일
          <input
            type="date"
            aria-label="조회 시작일"
            value={start}
            max={end || undefined}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          조회 종료일
          <input
            type="date"
            aria-label="조회 종료일"
            value={end}
            min={start || undefined}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <label className="purchase-search">
          실적 검색
          <input
            aria-label="실적 검색"
            placeholder="품목·거래처·출하 번호·LOT 검색"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {query && (
          <button
            className="secondary"
            onClick={() => {
              setQuery("");
              setPage(1);
            }}
          >
            검색 초기화
          </button>
        )}
      </div>
      <ErrorBox error={error} retry={() => void load()} />
      {loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <section className="panel">
              <div className="tabs" aria-label="실적 보기 방식">
                <button
                  className={tab === "products" ? "active" : ""}
                  aria-pressed={tab === "products"}
                  onClick={() => {
                    setTab("products");
                    setPage(1);
                  }}
                >
                  품목별 집계
                </button>
                <button
                  className={tab === "shipments" ? "active" : ""}
                  aria-pressed={tab === "shipments"}
                  onClick={() => {
                    setTab("shipments");
                    setPage(1);
                  }}
                >
                  출하 상세
                </button>
              </div>
              <div className="ops-toolbar">
                <h2>
                  {tab === "products" ? "품목별 출하 수량" : "확정 출하 내역"}
                </h2>
                <span role="status">
                  검색 결과 {count}건 · 기간 전체 출하 {data.items.length}건
                </span>
              </div>
              <p className="dashboard-table-note">
                검색은 요약과 두 목록에 함께 적용됩니다. 품목과 단위가 같은
                수량만 합산하며, 출하 상세는 최신순입니다.
              </p>
              {!count ? (
                <Empty
                  message={
                    query
                      ? "검색 조건에 맞는 판매 실적이 없습니다."
                      : "선택 기간에 확정된 출하가 없습니다."
                  }
                  hint={
                    query
                      ? "검색 초기화로 기간 전체 실적을 확인하세요."
                      : "조회 기간을 넓히거나 출하 관리에서 확정 내역을 확인하세요."
                  }
                />
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      {tab === "products" ? (
                        <tr>
                          <th>품목 코드</th>
                          <th>품목명</th>
                          <th>출하 건수</th>
                          <th>출하 수량</th>
                          <th>단위</th>
                        </tr>
                      ) : (
                        <tr>
                          <th>출하 번호·시각</th>
                          <th>거래처</th>
                          <th>품목</th>
                          <th>LOT</th>
                          <th>출하 수량</th>
                          <th>단위</th>
                        </tr>
                      )}
                    </thead>
                    <tbody>
                      {tab === "products"
                        ? products
                            .slice((current - 1) * 10, current * 10)
                            .map((g) => (
                              <tr key={JSON.stringify([g.code, g.unit])}>
                                <td>{g.code}</td>
                                <td>{g.name}</td>
                                <td>{g.count}건</td>
                                <td className="purchase-quantity">
                                  {quantityText(g.quantity)}
                                </td>
                                <td>{g.unit}</td>
                              </tr>
                            ))
                        : rows
                            .slice((current - 1) * 10, current * 10)
                            .map((r) => (
                              <tr key={r.id}>
                                <td>
                                  <strong>{r.출하}</strong>
                                  <small className="purchase-title">
                                    {date(r.시각)}
                                  </small>
                                </td>
                                <td>{r.거래처}</td>
                                <td>
                                  {r.품목}
                                  <small className="purchase-title">
                                    {r.품목코드}
                                  </small>
                                </td>
                                <td>{r.LOT}</td>
                                <td className="purchase-quantity">
                                  {quantity(r.수량)}
                                </td>
                                <td>{r.단위}</td>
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
          </>
        )
      )}
    </section>
  );
}
