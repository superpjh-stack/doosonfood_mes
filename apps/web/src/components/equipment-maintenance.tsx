"use client";
import { useState } from "react";
import Link from "next/link";
import type { BusinessRow, Options } from "./business";
import { Empty } from "./ui";
export function EquipmentMaintenance({
  rows,
  options,
  maintenance,
  history,
  write,
  initialQuery,
  onDetail,
  onEdit,
  onAction,
}: {
  rows: BusinessRow[];
  options: Options;
  maintenance: boolean;
  history: boolean;
  write: boolean;
  initialQuery: string;
  onDetail: (r: BusinessRow) => void;
  onEdit: (r: BusinessRow) => void;
  onAction: (a: string, r: BusinessRow) => void;
}) {
  const [query, setQuery] = useState(initialQuery),
    [status, setStatus] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [page, setPage] = useState(1);
  const ref = (id: string) =>
    options.equipment?.find((r) => r.id === id)?.label || "설비 참조 정보 없음";
  const match = (r: BusinessRow, s: string) =>
    !s ||
    (s === "FAIL"
      ? r.data.result === "FAIL" && ["ACTIVE", "CLOSED"].includes(r.status)
      : r.status === s);
  const invalid = !!start && !!end && start > end;
  const filtered = rows
    .filter(
      (r) =>
        !invalid &&
        match(r, status) &&
        (!start || r.data.performed_date >= start) &&
        (!end || r.data.performed_date <= end) &&
        query
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((w) =>
            `${r.code} ${r.title} ${ref(r.data.equipment_id)} ${r.data.checks || ""} ${r.data.cause || ""} ${r.data.work || ""}`
              .toLowerCase()
              .includes(w),
          ),
    )
    .sort((a, b) =>
      history
        ? b.data.performed_date.localeCompare(a.data.performed_date) ||
          String(b.created_at).localeCompare(String(a.created_at))
        : Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") ||
          Number(b.status === "DRAFT") - Number(a.status === "DRAFT") ||
          b.data.performed_date.localeCompare(a.data.performed_date),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, pages);
  const duration = filtered
    .filter((r) => ["ACTIVE", "CLOSED"].includes(r.status))
    .reduce(
      (sum, r) => sum + BigInt(r.data.downtime_minutes || "0"),
      BigInt(0),
    );
  const cards = maintenance
    ? [
        ["", "전체 보전 기록"],
        ["DRAFT", "확정 대기"],
        ["ACTIVE", "종결 대기"],
        ["CLOSED", "종결 완료"],
      ]
    : [
        ["", "전체 점검"],
        ["DRAFT", "확정 대기"],
        ["FAIL", "확정 부적합"],
        ["ACTIVE", "종결 대기"],
        ["CLOSED", "종결 완료"],
      ];
  return (
    <section className="equipment-maintenance-page">
      <div className="purchase-status-cards" aria-label="설비 업무 요약">
        {cards.map(([v, n]) => (
          <button
            key={v}
            className={status === v ? "selected" : ""}
            aria-pressed={status === v}
            onClick={() => {
              setStatus(v);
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
      <p className="equipment-caption">
        선택 사업장 전체 기록 기준 · 날짜·검색 조건 적용 전 현황
      </p>
      <div className="quality-guide">
        <h2>
          {maintenance
            ? history
              ? "설비별 원인·조치·비가동 기록 확인"
              : "이상 내용·작업 기록 → 확인 후 확정 → 종결"
            : history
              ? "점검일·설비·판정 근거 확인"
              : "설비·점검일 선택 → 결과·조치 입력 → 확정"}
        </h2>
        <p>
          {maintenance
            ? "담당자가 등록한 보전 기록입니다. 고장 신호 자동 집계가 아니며, 비가동 시간은 입력값입니다. 확정·종결이 실장비를 가동하거나 고장을 해제하지 않습니다."
            : "확정된 설비를 선택해 점검 결과와 확인 근거를 기록하세요. 초안 판정과 확정 결과를 구분하며, 점검 결과는 실시간 가동 상태를 변경하지 않습니다."}
        </p>
        <p>
          {history
            ? "이력은 최근 작업일·점검일 순입니다. 상세 보기에서 전체 내용을 확인하세요."
            : "확정된 기록의 본문은 수정할 수 없습니다. 저장 전 설비·일자·근거를 확인하세요."}
        </p>
      </div>
      <nav className="order-flow" aria-label="설비 업무 연결">
        <Link href="/c/equipment-monitoring?menu=plan-38">설비 가동현황 →</Link>
        <Link href="/equipment/check?menu=plan-39">점검 등록 →</Link>
        <Link href="/equipment/check?menu=plan-40">점검 이력 →</Link>
        <Link href="/maintenance?menu=plan-41">이상·보전 등록 →</Link>
        <Link href="/maintenance?menu=plan-42">고장·보전 이력 →</Link>
      </nav>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            처리 상태
            <select
              aria-label="설비 업무 상태"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 상태</option>
              {[
                ["DRAFT", "확정 대기"],
                ["ACTIVE", "종결 대기"],
                ["CLOSED", "종결 완료"],
                ["CANCELLED", "취소"],
                ...(!maintenance ? [["FAIL", "확정 부적합"]] : []),
              ].map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            {maintenance ? "작업 시작일" : "점검 시작일"}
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
            {maintenance ? "작업 종료일" : "점검 종료일"}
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
            설비 업무 검색
            <input
              placeholder="번호·제목·설비·내용 검색"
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
            시작일은 종료일보다 늦을 수 없습니다.
          </p>
        )}
        <div className="ops-toolbar">
          <h2>{maintenance ? "이상·보전 기록" : "설비 점검 기록"}</h2>
          <span role="status">
            검색 결과 {filtered.length}건
            {maintenance
              ? ` · 확정·종결 비가동 합계 ${duration.toLocaleString()}분`
              : ""}
          </span>
        </div>
        {maintenance && (
          <p className="equipment-caption">
            비가동 합계는 조회된 확정·종결 기록의 입력 시간을 단순 합산합니다.
            초안·취소는 제외하며 시간 중복을 제거한 가동률이 아닙니다.
          </p>
        )}
        {!filtered.length ? (
          <Empty
            message="조회 조건에 맞는 설비 기록이 없습니다."
            hint="검색 조건을 초기화하거나 등록 메뉴에서 기록을 작성하세요. 선택할 설비가 없으면 설비 마스터의 확정 상태를 확인하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "번호·제목",
                    "설비",
                    maintenance ? "작업일" : "점검일",
                    maintenance ? "원인·작업 결과" : "판정·점검 근거",
                    maintenance ? "비가동 시간" : "상태",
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
                      <small className="purchase-title">{r.title}</small>
                    </td>
                    <td>{ref(r.data.equipment_id)}</td>
                    <td>{r.data.performed_date}</td>
                    <td className="equipment-work-text">
                      {maintenance ? (
                        <>
                          <strong>원인: {r.data.cause}</strong>
                          <small className="purchase-title">
                            작업·확인: {r.data.work}
                          </small>
                        </>
                      ) : (
                        <>
                          <span
                            className={`badge ${r.status === "DRAFT" || r.status === "CANCELLED" ? "neutral" : r.data.result === "FAIL" ? "bad" : "good"}`}
                          >
                            {r.status === "DRAFT"
                              ? "초안 입력"
                              : r.status === "CANCELLED"
                                ? "취소"
                                : "확정"}{" "}
                            · {r.data.result === "FAIL" ? "부적합" : "적합"}
                          </span>
                          <small className="purchase-title">
                            {r.data.checks}
                          </small>
                        </>
                      )}
                    </td>
                    <td>
                      {maintenance && (
                        <strong>{r.data.downtime_minutes}분</strong>
                      )}
                      <small className="purchase-title">
                        {(
                          {
                            DRAFT: "확정 대기",
                            ACTIVE: "종결 대기",
                            CLOSED: "종결 완료",
                            CANCELLED: "취소",
                          } as Record<string, string>
                        )[r.status] || r.status}
                      </small>
                    </td>
                    <td>
                      <div className="ops-actions">
                        <button
                          className="text-button"
                          onClick={() => onDetail(r)}
                        >
                          상세 보기
                        </button>
                        {write && !history && r.status === "DRAFT" && (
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
                              기록 확정
                            </button>
                            <button
                              className="text-button"
                              onClick={() => onAction("cancel", r)}
                            >
                              초안 취소
                            </button>
                          </>
                        )}
                        {write && !history && r.status === "ACTIVE" && (
                          <button
                            className="secondary"
                            onClick={() => onAction("close", r)}
                          >
                            조치 후 종결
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
