"use client";
import { useState } from "react";
import Link from "next/link";
import { Row, date, text } from "@/lib/api";
import { Empty } from "./ui";
export function XrayReinspection({
  store,
  initialLot,
  write,
  trace,
  inspect,
  hold,
  release,
}: {
  store: Record<string, Row[]>;
  initialLot: string;
  write: boolean;
  trace: boolean;
  inspect: (id?: string) => void;
  hold: () => void;
  release: (r: Row) => void;
}) {
  const [lot, setLot] = useState(initialLot),
    [tab, setTab] = useState("holds"),
    [state, setState] = useState(""),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1);
  const targets = new Set(
    (store.xray || [])
      .filter(
        (r) =>
          r.status === "ACTIVE" &&
          ((r.data as Record<string, string>).result === "FAIL" ||
            Number((r.data as Record<string, string>).rejected_count) > 0),
      )
      .map((r) => (r.data as Record<string, string>).lot_id),
  );
  const lots = (store.lots || []).filter((r) => targets.has(r.id));
  const holds = (store.holds || []).filter((r) =>
      targets.has(String(r.lot_id)),
    ),
    inspections = (store.inspections || []).filter((r) =>
      targets.has(String(r.lot_id)),
    );
  const ref = (id: unknown) => lots.find((r) => r.id === id);
  const rows = (tab === "holds" ? holds : inspections)
    .filter(
      (r) =>
        (!lot || r.lot_id === lot) &&
        (!state ||
          (tab === "holds"
            ? state === "active"
              ? !r.released_at
              : !!r.released_at
            : r.result === state)) &&
        `${text(ref(r.lot_id)?.code)} ${text(ref(r.lot_id)?.product_name)} ${text(r.reason)} ${text(r.evidence)}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    current = Math.min(page, pages);
  return (
    <section className="xray-reinspection-page">
      <div className="purchase-status-cards" aria-label="재검 보류 요약">
        {[
          ["대상 LOT", lots.length],
          ["유지 중 보류", holds.filter((r) => !r.released_at).length],
          ["해제 이력", holds.filter((r) => r.released_at).length],
          ["검사 이력", inspections.length],
        ].map(([name, count]) => (
          <div className="inventory-stat" key={name}>
            <span>{name}</span>
            <strong>
              {count}
              <small>건</small>
            </strong>
          </div>
        ))}
      </div>
      <div className="quality-guide">
        <h2>검사 근거 확인 → 재검 기록 → 보류별 조치 확인</h2>
        <p>
          X-Ray 확정 불합격 기록과 연결된 LOT의 전체 검사·직접 보류 이력을
          표시합니다. 검사 이력에는 최초 검사와 다른 공정 검사도 포함됩니다.
          재검 적합 판정만으로 기존 보류가 해제되지는 않습니다.
        </p>
        <p>
          <strong>폐기 재고 차감은 미구현입니다.</strong> 보류 해제를 폐기
          처리로 사용하지 마세요. 원료에서 이어진 보류는 LOT 추적과 품질관리에서
          함께 확인하세요.
        </p>
      </div>
      <nav className="order-flow">
        <Link href="/quality/xray?menu=plan-27">X-Ray 불합격 이력 →</Link>
        <Link href="/quality">전체 검사·보류 관리 →</Link>
      </nav>
      <section className="panel">
        <div className="ops-toolbar">
          <div className="tabs">
            <button
              className={tab === "holds" ? "active" : ""}
              onClick={() => {
                setTab("holds");
                setState("");
                setPage(1);
              }}
            >
              보류·해제 이력
            </button>
            <button
              className={tab === "inspections" ? "active" : ""}
              onClick={() => {
                setTab("inspections");
                setState("");
                setPage(1);
              }}
            >
              검사 이력
            </button>
          </div>
          {write && (
            <div className="ops-actions">
              <button className="secondary" onClick={hold}>
                보류 등록
              </button>
              <button
                className="primary"
                disabled={!lot || !targets.has(lot)}
                onClick={() => inspect(lot)}
              >
                선택 LOT 재검 기록
              </button>
            </div>
          )}
        </div>
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            대상 LOT
            <select
              aria-label="재검 대상 LOT"
              value={lot}
              onChange={(e) => {
                setLot(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 대상 LOT</option>
              {lots.map((r) => (
                <option key={r.id} value={r.id}>
                  {text(r.code)} · {text(r.product_name)}
                </option>
              ))}
            </select>
          </label>
          <label>
            상태
            <select
              aria-label="재검 이력 상태"
              value={state}
              onChange={(e) => {
                setState(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 상태</option>
              {(tab === "holds"
                ? [
                    ["active", "보류 유지"],
                    ["released", "해제 완료"],
                  ]
                : [
                    ["PASS", "적합"],
                    ["FAIL", "부적합"],
                  ]
              ).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="purchase-search">
            재검 검색
            <input
              value={query}
              placeholder="LOT·품목·사유·근거"
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {(lot || state || query) && (
            <button
              className="secondary"
              onClick={() => {
                setLot("");
                setState("");
                setQuery("");
                setPage(1);
              }}
            >
              검색 초기화
            </button>
          )}
        </div>
        {!lot && (
          <p className="equipment-caption">
            재검 기록을 작성하려면 대상 LOT를 먼저 선택하세요.
          </p>
        )}
        <div className="ops-toolbar">
          <h2>
            {tab === "holds" ? "대상 LOT 보류 이력" : "대상 LOT 검사 이력"}
          </h2>
          <span role="status">검색 결과 {rows.length}건</span>
        </div>
        {!rows.length ? (
          <Empty
            message="조회 조건에 맞는 이력이 없습니다."
            hint="확정된 X-Ray 불합격 기록과 대상 LOT를 확인하거나 조회 조건을 초기화하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "LOT·품목",
                    tab === "holds" ? "보류 사유" : "검사 근거",
                    "상태",
                    "등록 시각",
                    tab === "holds" ? "해제 시각·근거" : "안내",
                    "다음 작업",
                  ].map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice((current - 1) * 10, current * 10).map((r) => (
                  <tr key={r.id}>
                    <td>
                      {text(ref(r.lot_id)?.code)}
                      <small className="purchase-title">
                        {text(ref(r.lot_id)?.product_name)}
                      </small>
                    </td>
                    <td className="xray-evidence">
                      {text(tab === "holds" ? r.reason : r.evidence)}
                    </td>
                    <td>
                      {tab === "holds"
                        ? r.released_at
                          ? "해제 완료"
                          : "보류 유지"
                        : r.result === "PASS"
                          ? "적합"
                          : "부적합"}
                    </td>
                    <td>{date(r.created_at)}</td>
                    <td>
                      {tab === "holds" ? (
                        r.released_at ? (
                          <>
                            {date(r.released_at)}
                            <small className="purchase-title">
                              {text(r.release_reason)}
                            </small>
                          </>
                        ) : (
                          "조치 근거 확인 필요"
                        )
                      ) : (
                        "적합 검사도 별도 보류를 해제하지 않음"
                      )}
                    </td>
                    <td>
                      {trace && (
                        <Link
                          className="text-button"
                          href={`/lot-trace?lot=${encodeURIComponent(String(r.lot_id))}`}
                        >
                          LOT 추적
                        </Link>
                      )}
                      {write && tab === "holds" && !r.released_at && (
                        <button
                          className="secondary"
                          onClick={() => release(r)}
                        >
                          보류 해제 검토
                        </button>
                      )}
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
