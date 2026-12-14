"use client";
import Link from "next/link";
import { useState } from "react";
import type { BusinessRow, Options } from "./business";
import { Empty } from "./ui";
import { quantityText, quantityValue } from "@/lib/production-quantity";
const states: Record<string, string> = {
  DRAFT: "승인 대기",
  ACTIVE: "입고 대기",
  CLOSED: "입고 완료",
  CANCELLED: "취소",
  RETIRED: "이전 개정",
};
export function PurchaseManagement({
  rows,
  options,
  write,
  initialQuery,
  initialStatus,
  onDetail,
  onEdit,
  onAction,
}: {
  rows: BusinessRow[];
  options: Options;
  write: boolean;
  initialQuery: string;
  initialStatus: string;
  onDetail: (r: BusinessRow) => void;
  onEdit: (r: BusinessRow) => void;
  onAction: (name: string, r: BusinessRow) => void;
}) {
  const [query, setQuery] = useState(initialQuery),
    [status, setStatus] = useState(initialStatus),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [page, setPage] = useState(1);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const overdue = (r: BusinessRow) =>
    r.status === "ACTIVE" && !!r.data.due_date && r.data.due_date < today;
  const match = (r: BusinessRow, s: string) =>
    !s || (s === "OVERDUE" ? overdue(r) : r.status === s);
  const ref = (source: string, id: string) =>
    options[source]?.find((o) => o.id === id)?.label || "참조 정보 없음";
  const invalid = !!start && !!end && start > end,
    words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = rows
    .filter(
      (r) =>
        !invalid &&
        match(r, status) &&
        (!start || r.data.due_date >= start) &&
        (!end || r.data.due_date <= end) &&
        words.every((w) =>
          `${r.code} ${r.title} ${ref("customers", r.data.partner_id)} ${ref("products", r.data.product_id)}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort(
      (a, b) =>
        Number(overdue(b)) - Number(overdue(a)) ||
        Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") ||
        a.data.due_date.localeCompare(b.data.due_date) ||
        a.code.localeCompare(b.code),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, pages);
  return (
    <section className="purchase-management-page">
      <div className="purchase-context">
        <strong>
          전체 발주 {rows.length}건 · 입고 예정일 지연 건부터 확인하세요
        </strong>
        <span>입고 예정일 기준일 {today} · 한국 표준시</span>
      </div>
      <div className="purchase-status-cards" aria-label="발주 요약">
        {[
          ["", "전체 발주"],
          ["DRAFT", "승인 대기"],
          ["ACTIVE", "입고 대기"],
          ["OVERDUE", "입고 예정일 지연"],
          ["CLOSED", "입고 완료"],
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
              {rows.filter((r) => match(r, value)).length}
              <small>건</small>
            </strong>
          </button>
        ))}
      </div>
      <p className="equipment-caption">
        입고 예정일 지연은 입고 예정일이 지난 입고 대기 발주입니다. 승인 후에는
        본문을 수정할 수 없으며, 신규 LOT와 입고 창고를 지정해 발주 수량 전부를
        입고합니다.
      </p>
      <nav className="order-flow" aria-label="입고 후속 업무">
        <Link href="/inventory/receipts?menu=plan-17">입고 이력 확인 →</Link>
        <Link href="/inventory/raw-material?menu=plan-14">
          원자재 재고 확인 →
        </Link>
      </nav>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            진행 상태
            <select
              aria-label="발주 상태"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 상태</option>
              {Object.entries(states).map(([v, t]) => (
                <option value={v} key={v}>
                  {t}
                </option>
              ))}
              <option value="OVERDUE">입고 예정일 지연</option>
            </select>
          </label>
          <label>
            입고 예정일 시작일
            <input
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            입고 예정일 종료일
            <input
              type="date"
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="purchase-search">
            발주 검색
            <input
              aria-label="발주 검색"
              placeholder="발주번호·제목·거래처·품목 검색"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {(query || status || start || end) && (
            <button
              className="secondary"
              onClick={() => {
                setQuery("");
                setStatus("");
                setStart("");
                setEnd("");
                setPage(1);
              }}
            >
              검색 초기화
            </button>
          )}
        </div>
        {invalid && (
          <p className="notice" role="alert">
            입고 예정일 시작일은 종료일보다 늦을 수 없습니다.
          </p>
        )}
        <div className="ops-toolbar">
          <h2>발주 목록</h2>
          <span role="status">
            검색 결과 {filtered.length}건 · 입고 예정일 지연 우선
          </span>
        </div>
        {!filtered.length ? (
          <Empty
            message="조회 조건에 맞는 발주가 없습니다."
            hint="검색 조건을 초기화하거나 새 발주 등록에서 거래처와 원부재료를 선택하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "발주 번호·제목",
                    "거래처",
                    "품목·발주 수량",
                    "입고 예정일",
                    "진행 상태",
                    "다음 작업",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice((current - 1) * 10, current * 10).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => onDetail(r)}
                      >
                        {r.code}
                      </button>
                      <small className="purchase-title">{r.title}</small>
                    </td>
                    <td>{ref("customers", r.data.partner_id)}</td>
                    <td>
                      {ref("products", r.data.product_id)}
                      <small className="purchase-title">
                        {quantityValue(r.data.quantity) !== null
                          ? quantityText(quantityValue(r.data.quantity)!)
                          : r.data.quantity}{" "}
                        (품목 기준 단위)
                      </small>
                    </td>
                    <td>
                      {r.data.due_date || "미지정"}
                      {overdue(r) && (
                        <small className="badge bad">입고 예정일 지연</small>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${r.status === "CLOSED" ? "good" : overdue(r) ? "bad" : "neutral"}`}
                      >
                        {states[r.status] || r.status}
                      </span>
                      {r.result.lot_code ? (
                        <small className="purchase-title">
                          입고 {String(r.result.lot_code)}
                        </small>
                      ) : null}
                    </td>
                    <td>
                      <div className="ops-actions">
                        {write && r.status === "DRAFT" && (
                          <>
                            <button
                              className="secondary"
                              onClick={() => onEdit(r)}
                            >
                              수정
                            </button>
                            <button
                              className="primary"
                              onClick={() => onAction("approve", r)}
                            >
                              발주 승인
                            </button>
                            <button
                              className="text-button"
                              onClick={() => onAction("cancel", r)}
                            >
                              취소
                            </button>
                          </>
                        )}
                        {write && r.status === "ACTIVE" && (
                          <button
                            className="primary"
                            onClick={() => onAction("receive", r)}
                          >
                            입고 처리
                          </button>
                        )}
                        {(!write ||
                          !["DRAFT", "ACTIVE"].includes(r.status)) && (
                          <button
                            className="text-button"
                            onClick={() => onDetail(r)}
                          >
                            상세 보기
                          </button>
                        )}
                      </div>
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
              disabled={current === 1}
              onClick={() => setPage(current - 1)}
            >
              이전
            </button>
            <button
              className="secondary"
              disabled={current === pages}
              onClick={() => setPage(current + 1)}
            >
              다음
            </button>
          </div>
        </div>
      </section>
    </section>
  );
}
