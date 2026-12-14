"use client";
import { useState } from "react";
import Link from "next/link";
import type { BusinessRow, Options } from "./business";
import { date, text } from "@/lib/api";
import { Empty } from "./ui";
const statusNames: Record<string, string> = {
  DRAFT: "확정 대기",
  ACTIVE: "확정",
  CLOSED: "종결",
  CANCELLED: "취소",
  RETIRED: "이전 개정",
};
const severity: Record<string, string> = {
  MINOR: "경미",
  MAJOR: "중대",
  CRITICAL: "심각",
};
const categories: Record<string, string> = {
  CCP: "CCP 점검",
  XRAY: "X-Ray 점검",
  PROCESS: "공정 점검",
};
export function QualityManagement({
  rows,
  options,
  issue,
  history,
  write,
  trace,
  initialQuery,
  initialStatus,
  onDetail,
  onEdit,
  onAction,
}: {
  rows: BusinessRow[];
  options: Options;
  issue: boolean;
  history: boolean;
  write: boolean;
  trace: boolean;
  initialQuery: string;
  initialStatus: string;
  onDetail: (r: BusinessRow) => void;
  onEdit: (r: BusinessRow) => void;
  onAction: (a: string, r: BusinessRow) => void;
}) {
  const [query, setQuery] = useState(initialQuery),
    [status, setStatus] = useState(initialStatus),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [type, setType] = useState(""),
    [page, setPage] = useState(1);
  const ref = (source: string, id: string) =>
    options[source]?.find((o) => o.id === id)?.label || "참조 정보 없음";
  const day = (r: BusinessRow) =>
    new Date(String(r.created_at)).toLocaleDateString("en-CA", {
      timeZone: "Asia/Seoul",
    });
  const match = (r: BusinessRow, value: string) =>
    !value ||
    (value === "FAIL"
      ? r.result.inspection_result === "FAIL"
      : value === "CRITICAL"
        ? r.data.severity === "CRITICAL" &&
          ["DRAFT", "ACTIVE"].includes(r.status)
        : r.status === value);
  const invalid = !!start && !!end && start > end;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = rows
    .filter(
      (r) =>
        !invalid &&
        match(r, status) &&
        (!type || (issue ? r.data.severity : r.data.category) === type) &&
        (!start || day(r) >= start) &&
        (!end || day(r) <= end) &&
        words.every((w) =>
          `${r.code} ${r.title} ${ref("lots", r.data.lot_id)} ${ref("orders", r.data.order_id)} ${ref("standard", r.data.standard_id)} ${r.data.finding || ""} ${r.data.evidence || ""}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort((a, b) =>
      history
        ? String(b.created_at).localeCompare(String(a.created_at))
        : Number(match(b, issue ? "CRITICAL" : "FAIL")) -
            Number(match(a, issue ? "CRITICAL" : "FAIL")) ||
          Number(b.status === "DRAFT") - Number(a.status === "DRAFT") ||
          String(b.created_at).localeCompare(String(a.created_at)),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, pages);
  const cards = issue
    ? [
        ["", "전체 이슈"],
        ["DRAFT", "확정 대기"],
        ["ACTIVE", "조치 진행"],
        ["CRITICAL", "미종결 심각 이슈"],
        ["CLOSED", "종결"],
      ]
    : [
        ["", "전체 기록"],
        ["DRAFT", "판정 대기"],
        ["ACTIVE", "확정 기록"],
        ["FAIL", "부적합"],
      ];
  return (
    <section className="quality-management-page">
      <div className="purchase-status-cards" aria-label="품질 현황 요약">
        {cards.map(([value, name]) => (
          <button
            key={value}
            aria-pressed={status === value}
            className={status === value ? "selected" : ""}
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
          >
            <span>{name}</span>
            <strong>
              {rows.filter((r) => match(r, value)).length}
              <small>건</small>
            </strong>
          </button>
        ))}
      </div>
      <p className="equipment-caption">
        선택 사업장 전체 기록 기준 ·{" "}
        {issue
          ? "심각 이슈는 초안·조치 진행 중인 심각 등급 건입니다. 이슈 종결만으로 LOT 보류가 해제되지 않습니다."
          : "부적합은 확정 시 저장된 판정 결과입니다. 초안 측정값으로 자동 판정하지 않습니다."}
      </p>
      <div className="quality-guide">
        <h2>
          {issue
            ? "이슈 확인 → 확정·LOT 보류 → 조치 후 종결"
            : history
              ? "수동 공정기록 이력"
              : "측정값 입력 → 발행 기준 확인 → 확정·판정"}
        </h2>
        <p>
          {issue
            ? "확정하면 해당 LOT에 품질 보류가 생성됩니다. 조치 내용을 확인한 후 사유를 남겨 종결하고, 보류 해제는 별도로 진행하세요."
            : history
              ? "현재는 수동 공정기록을 제공합니다. 표시 시각은 기록 등록 시각이며 실제 측정 시각이 아닙니다. 온도·시간 다항목 자동 수집, 연속 추이 및 F값 계산은 제공하지 않습니다."
              : "확정 시 선택한 발행 검사기준의 하한·상한과 단일 측정값을 비교합니다. 부적합이면 LOT 보류가 생성됩니다. 실제 승인된 기준과 원시 근거를 확인하세요."}
        </p>
      </div>
      <nav className="order-flow" aria-label="품질 후속 업무">
        <Link href="/c/process-log?menu=plan-23">공정점검 관리 →</Link>
        <Link href="/c/process-log?menu=plan-24">수동 기록 이력 →</Link>
        <Link href="/quality/nonconformance?menu=plan-25">품질이슈 관리 →</Link>
        <Link href="/quality">검사·보류 확인 →</Link>
      </nav>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            업무 상태
            <select
              aria-label="품질 업무 상태"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 상태</option>
              {Object.entries(statusNames).map(([v, n]) => (
                <option key={v} value={v}>
                  {issue && v === "ACTIVE" ? "조치 진행" : n}
                </option>
              ))}
              <option value={issue ? "CRITICAL" : "FAIL"}>
                {issue ? "미종결 심각 이슈" : "부적합"}
              </option>
            </select>
          </label>
          <label>
            {issue ? "심각도" : "기록 종류"}
            <select
              aria-label="품질 분류"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 분류</option>
              {Object.entries(issue ? severity : categories).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            등록 시작일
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
            등록 종료일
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
            품질 기록 검색
            <input
              placeholder={
                issue
                  ? "번호·제목·LOT·부적합 내용"
                  : "번호·제목·LOT·작업지시·근거"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {(query || status || type || start || end) && (
            <button
              className="secondary"
              onClick={() => {
                setQuery("");
                setStatus("");
                setType("");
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
            등록 시작일은 종료일보다 늦을 수 없습니다.
          </p>
        )}
        <div className="ops-toolbar">
          <h2>
            {issue
              ? "품질이슈 목록"
              : history
                ? "수동 공정기록 이력"
                : "공정점검 목록"}
          </h2>
          <span role="status">
            검색 결과 {filtered.length}건 ·{" "}
            {history ? "최근 등록순" : "확인 필요 우선"}
          </span>
        </div>
        {!filtered.length ? (
          <Empty
            message="조회 조건에 맞는 품질 기록이 없습니다."
            hint="검색 조건을 초기화하거나 상단 등록 버튼에서 기록을 작성하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "번호·제목",
                    "LOT·연결 정보",
                    issue ? "부적합·봉쇄 조치" : "측정값·확정 기준",
                    issue ? "심각도·상태" : "판정·상태",
                    "등록 시각 (KST)",
                    "다음 작업",
                  ].map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice((current - 1) * 10, current * 10).map((r) => {
                  const snapshot = r.result.standard_snapshot as
                    Record<string, unknown> | undefined;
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
                      </td>
                      <td>
                        {ref("lots", r.data.lot_id)}
                        {!issue && (
                          <>
                            <small className="purchase-title">
                              {categories[r.data.category] || r.data.category}
                            </small>
                            <small className="purchase-title">
                              {ref("orders", r.data.order_id)}
                            </small>
                          </>
                        )}
                        {trace && (
                          <Link
                            className="text-button"
                            href={`/lot-trace?lot=${encodeURIComponent(r.data.lot_id)}`}
                          >
                            LOT 추적
                          </Link>
                        )}
                      </td>
                      <td className="quality-evidence">
                        {issue ? (
                          <>
                            <strong>{r.data.finding}</strong>
                            <small className="purchase-title">
                              봉쇄 조치: {r.data.containment}
                            </small>
                          </>
                        ) : (
                          <>
                            <strong>
                              {r.data.measurement}{" "}
                              {snapshot
                                ? text(snapshot.unit)
                                : "(단위는 선택 기준 확인)"}
                            </strong>
                            <small className="purchase-title">
                              {ref("standard", r.data.standard_id)}
                            </small>
                            {snapshot ? (
                              <small className="purchase-title">
                                확정 범위 {text(snapshot.lower)} ~{" "}
                                {text(snapshot.upper)} · 개정{" "}
                                {text(r.result.standard_revision)}
                              </small>
                            ) : (
                              <small className="purchase-title">
                                확정 기준 없음 · 초안
                              </small>
                            )}
                            <small className="purchase-title">
                              근거: {r.data.evidence}
                            </small>
                          </>
                        )}
                      </td>
                      <td>
                        {issue ? (
                          <span
                            className={`badge ${r.data.severity === "CRITICAL" ? "bad" : "neutral"}`}
                          >
                            {severity[r.data.severity] || r.data.severity}
                          </span>
                        ) : (
                          <span
                            className={`badge ${r.result.inspection_result === "FAIL" ? "bad" : r.result.inspection_result === "PASS" ? "good" : "neutral"}`}
                          >
                            {r.result.inspection_result === "FAIL"
                              ? "부적합"
                              : r.result.inspection_result === "PASS"
                                ? "적합"
                                : "미판정"}
                          </span>
                        )}
                        <small className="purchase-title">
                          {issue && r.status === "ACTIVE"
                            ? "조치 진행"
                            : statusNames[r.status] || r.status}
                        </small>
                      </td>
                      <td>{date(r.created_at)}</td>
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
                                {issue ? "확정·LOT 보류" : "확정·판정"}
                              </button>
                              <button
                                className="text-button"
                                onClick={() => onAction("cancel", r)}
                              >
                                초안 취소
                              </button>
                            </>
                          )}
                          {write && issue && r.status === "ACTIVE" && (
                            <button
                              className="secondary"
                              onClick={() => onAction("close", r)}
                            >
                              이슈 종결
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
