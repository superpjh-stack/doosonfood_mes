"use client";
import { useState } from "react";
import Link from "next/link";
import type { BusinessRow, Options } from "./business";
import { date } from "@/lib/api";
import { quantityText, quantityValue } from "@/lib/production-quantity";
import { Empty } from "./ui";
const states: Record<string, string> = {
  DRAFT: "접수·승인 대기",
  ACTIVE: "격리 입고 대기",
  CLOSED: "격리 입고 완료",
  CANCELLED: "취소",
};
const day = (s: unknown) =>
  new Date(String(s)).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
export function ReturnsManagement({
  rows,
  options,
  write,
  canTrace,
  initialQuery,
  initialStatus,
  onDetail,
  onEdit,
  onAction,
}: {
  rows: BusinessRow[];
  options: Options;
  write: boolean;
  canTrace: boolean;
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
  const ref = (source: string, id: string) =>
    options[source]?.find((o) => o.id === id)?.label || "참조 정보 없음";
  const invalid = !!start && !!end && start > end,
    words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = rows
    .filter(
      (r) =>
        !invalid &&
        (!status || r.status === status) &&
        (!start || day(r.created_at) >= start) &&
        (!end || day(r.created_at) <= end) &&
        words.every((w) =>
          `${r.code} ${r.title} ${r.data.reason} ${ref("shipments", r.data.shipment_id)} ${ref("warehouses", r.data.warehouse_id)}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort(
      (a, b) =>
        Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") ||
        String(b.created_at).localeCompare(String(a.created_at)),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, pages);
  const received = (id: string) =>
    rows
      .filter((r) => r.status === "CLOSED" && r.data.shipment_id === id)
      .reduce(
        (n, r) => n + (quantityValue(r.data.quantity) || BigInt(0)),
        BigInt(0),
      );
  return (
    <section className="returns-management-page">
      <div className="purchase-context">
        <strong>반품 접수 → 승인 → 격리 입고 → 품질 확인</strong>
        <span>기간은 접수일 기준 · 한국 표준시</span>
      </div>
      <div className="purchase-status-cards" aria-label="반품 요약">
        {[
          ["", "전체 반품"],
          ["DRAFT", "승인 대기"],
          ["ACTIVE", "격리 입고 대기"],
          ["CLOSED", "격리 입고 완료"],
          ["CANCELLED", "취소"],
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
              {rows.filter((r) => !value || r.status === value).length}
              <small>건</small>
            </strong>
          </button>
        ))}
      </div>
      <p className="equipment-caption">
        완료는 격리 입고 완료를 뜻합니다. 새 반품 LOT는 자동으로 품질 보류되며,
        출하 가능한 재고로 바로 전환되지 않습니다.
      </p>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            진행 상태
            <select
              aria-label="반품 상태"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 상태</option>
              {Object.entries(states).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            접수 시작일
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
            접수 종료일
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
            반품 검색
            <input
              aria-label="반품 검색"
              placeholder="반품번호·원 출하·사유·창고 검색"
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
          <p role="alert" className="notice">
            접수 시작일은 종료일보다 늦을 수 없습니다.
          </p>
        )}
        <div className="ops-toolbar">
          <h2>반품 접수 목록</h2>
          <span role="status">
            검색 결과 {filtered.length}건 · 격리 입고 대기 우선
          </span>
        </div>
        {!filtered.length ? (
          <Empty
            message="조회 조건에 맞는 반품이 없습니다."
            hint="새 반품 접수에서 원 출하·반품 수량·입고 창고·사유를 입력하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "반품 번호·접수일",
                    "원 출하·수량 확인",
                    "반품 사유·입고 창고",
                    "진행 상태",
                    "다음 작업",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice((current - 1) * 10, current * 10).map((r) => {
                  const original = quantityValue(
                      options.shipments?.find(
                        (o) => o.id === r.data.shipment_id,
                      )?.quantity,
                    ),
                    done = received(r.data.shipment_id),
                    remaining = original === null ? null : original - done;
                  return (
                    <tr key={r.id}>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => onDetail(r)}
                        >
                          {r.code}
                        </button>
                        <small className="purchase-title">{r.title}</small>
                        <small className="purchase-title">
                          {date(r.created_at)}
                        </small>
                      </td>
                      <td>
                        <strong>{ref("shipments", r.data.shipment_id)}</strong>
                        <small className="purchase-title">
                          이번 반품 {r.data.quantity} · 원 출하{" "}
                          {original === null
                            ? "미조회"
                            : quantityText(original)}
                        </small>
                        <small className="purchase-title">
                          기입고 {quantityText(done)} · 남은 반품 가능{" "}
                          {remaining === null
                            ? "미조회"
                            : quantityText(remaining)}{" "}
                          (품목 기준 단위)
                        </small>
                      </td>
                      <td>
                        {r.data.reason}
                        <small className="purchase-title">
                          {ref("warehouses", r.data.warehouse_id)}
                        </small>
                      </td>
                      <td>
                        <span className="badge neutral">
                          {states[r.status] || r.status}
                        </span>
                        {r.status === "CLOSED" && (
                          <small className="purchase-title">
                            입고 시 품질 보류 생성
                          </small>
                        )}
                      </td>
                      <td>
                        <div className="ops-actions">
                          {write && r.status === "DRAFT" && (
                            <>
                              <button
                                className="secondary"
                                onClick={() => onEdit(r)}
                              >
                                접수 수정
                              </button>
                              <button
                                className="primary"
                                onClick={() => onAction("approve", r)}
                              >
                                반품 승인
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
                              격리 입고
                            </button>
                          )}
                          {r.status === "CLOSED" &&
                          r.result.lot_id &&
                          canTrace ? (
                            <Link
                              className="text-button"
                              href={`/lot-trace?lot=${encodeURIComponent(String(r.result.lot_id))}`}
                            >
                              반품 LOT 확인
                            </Link>
                          ) : null}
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="shipping-totals">
          남은 반품 가능 수량은 동일 원 출하의 입고 완료 반품을 차감한
          조회값입니다. 승인 대기 건은 차감하지 않으며 최종 입고 시 서버가 다시
          검증합니다.
        </p>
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
