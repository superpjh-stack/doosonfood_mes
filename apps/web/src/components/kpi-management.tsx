"use client";
import { useState } from "react";
import type { BusinessRow } from "./business";
import { Empty } from "./ui";
export const kpiNames: Record<string, string> = {
  WORK_ORDER_COMPLETION: "작업지시 완료율",
  INSPECTION_PASS: "검사 적합률",
  SHIPMENT_COUNT: "출하 건수",
  HOURLY_PRODUCTION: "시간당 생산량",
  PROCESS_DEFECT_RATE: "공정 불량률",
};
const unit = (m: string) =>
  m === "SHIPMENT_COUNT" ? "건" : m === "HOURLY_PRODUCTION" ? "개/시간" : "%";
export function KpiManagement({
  rows,
  write,
  onDetail,
  onEdit,
  onAction,
}: {
  rows: BusinessRow[];
  write: boolean;
  onDetail: (r: BusinessRow) => void;
  onEdit: (r: BusinessRow) => void;
  onAction: (a: string, r: BusinessRow) => void;
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [metric, setMetric] = useState(""),
    [page, setPage] = useState(1);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const applicable = (r: BusinessRow) =>
    r.status === "ACTIVE" &&
    r.data.start_date <= today &&
    r.data.end_date >= today;
  const match = (r: BusinessRow, v: string) =>
    !v ||
    (v === "current"
      ? applicable(r)
      : v === "expired"
        ? r.status === "ACTIVE" && r.data.end_date < today
        : r.status === v);
  const filtered = rows
    .filter(
      (r) =>
        match(r, filter) &&
        (!metric || r.data.metric === metric) &&
        `${r.code} ${r.title} ${kpiNames[r.data.metric] || r.data.metric}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(applicable(b)) - Number(applicable(a)) ||
        b.data.start_date.localeCompare(a.data.start_date),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, pages);
  return (
    <section className="kpi-management-page">
      <div className="purchase-status-cards" aria-label="KPI 목표 현황">
        {[
          ["", "전체 목표"],
          ["DRAFT", "확정 대기"],
          ["current", "오늘 적용 기간"],
          ["expired", "기간 종료"],
        ].map(([v, n]) => (
          <button
            key={v}
            className={filter === v ? "selected" : ""}
            aria-pressed={filter === v}
            onClick={() => {
              setFilter(v);
              setPage(1);
            }}
          >
            <span>{n}</span>
            <strong>
              {rows.filter((r) => match(r, v)).length}
              <small>건</small>
            </strong>
          </button>
        ))}
      </div>
      <div className="quality-guide">
        <h2>지표·단위 확인 → 적용 기간 지정 → 검토 후 확정</h2>
        <p>
          오늘 적용 기간은 {today}(KST)을 포함한 확정 목표입니다. 조회
          화면에서는 조회 종료일 기준으로 목표를 적용합니다. 같은 지표의 기간이
          겹치면 마지막으로 갱신된 확정 목표를 사용합니다.
        </p>
        <p>
          시간당 생산량·공정 불량률은 목표를 관리할 수 있으나 실제 달성률은 아직
          계산하지 않습니다. 사용자 정의 산식 편집은 제공하지 않습니다.
        </p>
      </div>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            지표
            <select
              aria-label="KPI 지표"
              value={metric}
              onChange={(e) => {
                setMetric(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 지표</option>
              {Object.entries(kpiNames).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            목표 상태
            <select
              aria-label="KPI 목표 상태"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 상태</option>
              {[
                ["DRAFT", "확정 대기"],
                ["ACTIVE", "확정"],
                ["current", "오늘 적용 기간"],
                ["expired", "기간 종료"],
                ["RETIRED", "이전 개정"],
                ["CANCELLED", "취소"],
              ].map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="purchase-search">
            목표 검색
            <input
              placeholder="번호·제목·지표 검색"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {(query || metric || filter) && (
            <button
              className="secondary"
              onClick={() => {
                setQuery("");
                setMetric("");
                setFilter("");
                setPage(1);
              }}
            >
              검색 초기화
            </button>
          )}
        </div>
        <div className="ops-toolbar">
          <h2>KPI 목표 목록</h2>
          <span>검색 결과 {filtered.length}건</span>
        </div>
        {!filtered.length ? (
          <Empty
            message="조회 조건에 맞는 KPI 목표가 없습니다."
            hint="조회 조건을 초기화하거나 새 목표를 등록하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "번호·제목",
                    "지표·목표값",
                    "적용 기간",
                    "상태·적용 안내",
                    "다음 작업",
                  ].map((n) => (
                    <th key={n}>{n}</th>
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
                      <small className="purchase-title">
                        {r.title} · 개정 {r.revision}
                      </small>
                    </td>
                    <td>
                      {kpiNames[r.data.metric] || r.data.metric}
                      <strong className="purchase-title">
                        {r.data.target} {unit(r.data.metric)}
                      </strong>
                    </td>
                    <td>
                      {r.data.start_date} ~ {r.data.end_date}
                    </td>
                    <td>
                      {(
                        {
                          DRAFT: "확정 대기",
                          ACTIVE: "확정",
                          RETIRED: "이전 개정",
                          CANCELLED: "취소",
                        } as Record<string, string>
                      )[r.status] || r.status}
                      {applicable(r) && (
                        <small className="badge good">오늘 적용 기간</small>
                      )}
                      {["HOURLY_PRODUCTION", "PROCESS_DEFECT_RATE"].includes(
                        r.data.metric,
                      ) && (
                        <small className="purchase-title">
                          실제 달성률 산출 준비 중
                        </small>
                      )}
                    </td>
                    <td>
                      <div className="ops-actions">
                        <button
                          className="text-button"
                          onClick={() => onDetail(r)}
                        >
                          상세 보기
                        </button>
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
                              목표 확정
                            </button>
                            <button
                              className="text-button"
                              onClick={() => onAction("cancel", r)}
                            >
                              초안 취소
                            </button>
                          </>
                        )}
                        {write &&
                          ["ACTIVE", "RETIRED", "CLOSED"].includes(
                            r.status,
                          ) && (
                            <button
                              className="secondary"
                              onClick={() => onAction("revise", r)}
                            >
                              새 개정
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
