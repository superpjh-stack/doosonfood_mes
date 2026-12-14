"use client";
import { useState } from "react";
import type { BusinessRow, Options } from "./business";
import { Empty } from "./ui";
import { quantityText, quantityValue } from "@/lib/production-quantity";
const states: Record<string, string> = {
  DRAFT: "확정 대기",
  ACTIVE: "작업지시 대기",
  CLOSED: "작업지시 생성 완료",
  CANCELLED: "취소",
  RETIRED: "이전 개정",
};
export function PlanManagement({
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
          `${r.code} ${r.title} ${ref("lines", r.data.line_id)} ${ref("boms", r.data.bom_id)}`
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
    <section className="plan-management-page">
      <div className="purchase-context">
        <strong>
          전체 생산계획 {rows.length}건 · 예정일 경과 건부터 확인하세요
        </strong>
        <span>계획일 기준일 {today} · 한국 표준시</span>
      </div>
      <div className="purchase-status-cards" aria-label="생산계획 요약">
        {[
          ["", "전체 생산계획"],
          ["DRAFT", "확정 대기"],
          ["ACTIVE", "작업지시 대기"],
          ["OVERDUE", "예정일 경과"],
          ["CLOSED", "작업지시 생성 완료"],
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
        예정일 경과는 계획일이 지난 작업지시 대기 생산계획입니다. 확정 후에는
        본문을 수정할 수 없으며, 작업지시를 생성하면 BOM 소요량이 고정됩니다.
        생산계획은 수주와 자동 연결되지 않습니다.
      </p>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            진행 상태
            <select
              aria-label="생산계획 상태"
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
              <option value="OVERDUE">예정일 경과</option>
            </select>
          </label>
          <label>
            계획일 시작일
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
            계획일 종료일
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
            생산계획 검색
            <input
              aria-label="생산계획 검색"
              placeholder="생산계획번호·제목·라인·BOM 검색"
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
            계획일 시작일은 종료일보다 늦을 수 없습니다.
          </p>
        )}
        <div className="ops-toolbar">
          <h2>생산계획 목록</h2>
          <span role="status">
            검색 결과 {filtered.length}건 · 예정일 경과 우선
          </span>
        </div>
        {!filtered.length ? (
          <Empty
            message="조회 조건에 맞는 생산계획이 없습니다."
            hint="검색 조건을 초기화하거나 새 생산계획 등록에서 발행 BOM과 생산 라인을 선택하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "생산계획 번호·제목",
                    "생산 라인",
                    "BOM·계획 수량",
                    "계획일",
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
                    <td>{ref("lines", r.data.line_id)}</td>
                    <td>
                      {ref("boms", r.data.bom_id)}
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
                        <small className="badge bad">예정일 경과</small>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${r.status === "CLOSED" ? "good" : overdue(r) ? "bad" : "neutral"}`}
                      >
                        {states[r.status] || r.status}
                      </span>
                      {r.result.order_code ? (
                        <small className="purchase-title">
                          작업지시 {String(r.result.order_code)}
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
                              계획 확정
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
                            onClick={() => onAction("launch", r)}
                          >
                            작업지시 생성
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
