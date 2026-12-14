"use client";
import { useState } from "react";
import Link from "next/link";
import type { BusinessRow, Options } from "./business";
import { date } from "@/lib/api";
import { Empty } from "./ui";
export const xrayRejected = (r: BusinessRow) =>
  r.status === "ACTIVE" &&
  (r.data.result === "FAIL" || Number(r.data.rejected_count) > 0);
export function XrayManagement({
  rows,
  options,
  history,
  write,
  trace,
  onDetail,
  onEdit,
  onAction,
}: {
  rows: BusinessRow[];
  options: Options;
  history: boolean;
  write: boolean;
  trace: boolean;
  onDetail: (r: BusinessRow) => void;
  onEdit: (r: BusinessRow) => void;
  onAction: (a: string, r: BusinessRow) => void;
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [page, setPage] = useState(1);
  const ref = (source: string, id: string) =>
    options[source]?.find((o) => o.id === id)?.label || "참조 정보 없음";
  const source = history ? rows.filter(xrayRejected) : rows;
  const match = (r: BusinessRow, v: string) =>
    !v ||
    (v === "rejected"
      ? xrayRejected(r)
      : v === "PASS"
        ? r.status === "ACTIVE" && r.data.result === "PASS" && !xrayRejected(r)
        : r.status === v);
  const invalid = !!start && !!end && start > end;
  const filtered = source
    .filter((r) => {
      const day = new Date(String(r.created_at)).toLocaleDateString("en-CA", {
        timeZone: "Asia/Seoul",
      });
      return (
        !invalid &&
        match(r, filter) &&
        (!start || day >= start) &&
        (!end || day <= end) &&
        query
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((w) =>
            `${r.code} ${r.title} ${ref("lots", r.data.lot_id)} ${ref("equipment", r.data.equipment_id)} ${r.data.evidence}`
              .toLowerCase()
              .includes(w),
          )
      );
    })
    .sort((a, b) =>
      history
        ? String(b.created_at).localeCompare(String(a.created_at))
        : Number(xrayRejected(b)) - Number(xrayRejected(a)) ||
          Number(b.status === "DRAFT") - Number(a.status === "DRAFT") ||
          String(b.created_at).localeCompare(String(a.created_at)),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, pages);
  const cards = history
    ? [["", "불합격 확정 기록"]]
    : [
        ["", "전체 기록"],
        ["DRAFT", "확정 대기"],
        ["PASS", "적합·불합격 수량 없음"],
        ["rejected", "불합격 확인"],
      ];
  return (
    <section className="xray-management-page">
      <div className="purchase-status-cards" aria-label="X-Ray 현황 요약">
        {cards.map(([v, n]) => (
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
              {source.filter((r) => match(r, v)).length}
              <small>건</small>
            </strong>
          </button>
        ))}
      </div>
      <div className="quality-guide">
        <h2>
          {history
            ? "불합격 확인 → LOT 이력 → 재검·보류 조치"
            : "검사 기록 → 근거 확인 → 확정"}
        </h2>
        <p>
          현재 담당자가 입력한 X-Ray 기록입니다. 장비 자동 연동 결과와
          구분하세요. 확정 결과가 부적합이거나 불합격 수량이 1 이상이면 LOT
          보류가 생성됩니다. 초안은 확정 판정에 포함하지 않습니다.
        </p>
        <p>
          건수는 검색 전 전체 기준입니다. 등록 시각은 실제 검사 시각과 다를 수
          있습니다. 검사 총수량이 없어 불합격률은 계산하지 않습니다.
        </p>
      </div>
      <nav className="order-flow" aria-label="X-Ray 후속 업무">
        <Link href="/quality/xray?menu=plan-26">검사결과 조회 →</Link>
        <Link href="/quality/xray?menu=plan-27">불합격 이력 →</Link>
        <Link href="/quality?menu=plan-28">재검·보류 조치 →</Link>
      </nav>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          {!history && (
            <label>
              기록 상태
              <select
                aria-label="X-Ray 상태"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">전체 상태</option>
                <option value="DRAFT">확정 대기</option>
                <option value="ACTIVE">확정</option>
                <option value="PASS">적합·불합격 수량 없음</option>
                <option value="rejected">불합격 확인</option>
                <option value="CANCELLED">취소</option>
              </select>
            </label>
          )}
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
            X-Ray 검색
            <input
              placeholder="번호·제목·LOT·설비·근거"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {(query || filter || start || end) && (
            <button
              className="secondary"
              onClick={() => {
                setQuery("");
                setFilter("");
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
          <h2>{history ? "X-Ray 불합격 이력" : "X-Ray 검사 목록"}</h2>
          <span role="status">검색 결과 {filtered.length}건</span>
        </div>
        {!filtered.length ? (
          <Empty
            message="조회 조건에 맞는 X-Ray 기록이 없습니다."
            hint={
              history
                ? "확정된 X-Ray 기록 중 부적합 또는 불합격 수량이 있는 건만 표시합니다."
                : "조건을 초기화하거나 X-Ray 검사 기록을 등록하세요."
            }
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "번호·제목",
                    "LOT·설비",
                    "판정·상태",
                    "불합격 수량",
                    "검출·검증 근거",
                    "등록 시각 (KST)",
                    "다음 작업",
                  ].map((c) => (
                    <th key={c}>{c}</th>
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
                    <td>
                      {ref("lots", r.data.lot_id)}
                      <small className="purchase-title">
                        {ref("equipment", r.data.equipment_id)}
                      </small>
                      {trace && (
                        <Link
                          href={`/lot-trace?lot=${encodeURIComponent(r.data.lot_id)}`}
                          className="text-button"
                        >
                          LOT 추적
                        </Link>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${xrayRejected(r) ? "bad" : "neutral"}`}
                      >
                        {r.status === "DRAFT"
                          ? "미확정"
                          : r.status === "CANCELLED"
                            ? "취소"
                            : r.data.result === "FAIL"
                              ? "부적합"
                              : "적합"}
                      </span>
                      {r.status === "DRAFT" && (
                        <small className="purchase-title">
                          입력 판정:{" "}
                          {r.data.result === "FAIL" ? "부적합" : "적합"}
                        </small>
                      )}
                      {xrayRejected(r) && r.data.result === "PASS" && (
                        <small className="purchase-title">
                          불합격 수량으로 보류 대상
                        </small>
                      )}
                    </td>
                    <td>{r.data.rejected_count}</td>
                    <td className="xray-evidence">{r.data.evidence}</td>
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
                              검사 확정
                            </button>
                            <button
                              className="text-button"
                              onClick={() => onAction("cancel", r)}
                            >
                              초안 취소
                            </button>
                          </>
                        )}
                        {xrayRejected(r) && (
                          <Link
                            className="text-button"
                            href={`/quality?menu=plan-28&lot=${encodeURIComponent(r.data.lot_id)}`}
                          >
                            재검·보류 확인
                          </Link>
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
