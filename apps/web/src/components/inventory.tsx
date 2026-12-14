"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import type { Context } from "./mes-app";
import { Row, text, date, label } from "@/lib/api";
import { Badge, Empty, Modal } from "./ui";
import { quantityValue, quantityText } from "@/lib/production-quantity";

const tabs = {
  lots: "LOT 재고",
  movements: "입출고 원장",
  receipts: "입고 이력",
};
type Tab = keyof typeof tabs;
const descriptions = {
  lots: "현재고와 실제 사용할 수 있는 가용 재고를 비교하세요. 검사·보류·할당 상태에 따라 가용 재고가 달라집니다.",
  movements:
    "입고·생산 입고·반품은 증가(+), 자재 투입·출하는 감소(−)로 표시합니다. 기록은 최근 거래순입니다.",
  receipts:
    "원부재료 최초 입고 기록입니다. 생산 입고와 반품 입고는 입출고 원장에서 확인하세요. 입고 당시 수량은 현재 잔량과 다를 수 있습니다.",
};
function amount(value: unknown) {
  const raw = String(value ?? "");
  const parsed = quantityValue(raw.replace(/^-/, ""));
  return parsed === null
    ? "—"
    : quantityText(raw.startsWith("-") ? -parsed : parsed);
}
function stockMatches(lot: Row, state: string) {
  if (state === "available")
    return (quantityValue(lot.available_balance) ?? BigInt(0)) > BigInt(0);
  if (state === "held") return Boolean(lot.held);
  if (state === "pending") return lot.inspection_result === "PENDING";
  if (state === "empty") return quantityValue(lot.balance) === BigInt(0);
  return true;
}
function stockHint(lot: Row) {
  if (lot.held) return "품질 보류 중 · 원료 보류 포함";
  if (quantityValue(lot.balance) === BigInt(0)) return "잔량 없음";
  if (lot.inspection_result === "PENDING") return "검사 대기 · 적합 판정 필요";
  if (lot.inspection_result === "FAIL") return "부적합 · 품질 조치 필요";
  if (quantityValue(lot.available_balance) === BigInt(0))
    return "가용 없음 · 할당 또는 품목 사용 상태 확인";
  if (quantityValue(lot.available_balance) !== quantityValue(lot.balance))
    return "일부 수량 할당 · 가용 수량 확인";
  return "사용 가능";
}
function localDay(value: unknown) {
  const time = new Date(String(value));
  return Number.isNaN(time.getTime())
    ? ""
    : new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Seoul",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(time);
}
export function Inventory({
  ctx,
  store,
  initialTab,
  receive,
  refreshing,
}: {
  ctx: Context;
  store: Record<string, Row[]>;
  initialTab: string;
  receive: () => void;
  refreshing: boolean;
}) {
  const [tab, setTab] = useState<Tab>(
    initialTab in tabs ? (initialTab as Tab) : "lots",
  );
  const [focusLot, setFocusLot] = useState("");
  const [query, setQuery] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [state, setState] = useState("");
  const [kind, setKind] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<Row | null>(null);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const stockScope =
    initialTab === "raw" || initialTab === "finished" ? initialTab : "";
  const scopeName =
    stockScope === "raw"
      ? "원자재·포장재"
      : stockScope === "finished"
        ? "완제품"
        : "전체";
  const lots = (store.lots || []).filter(
    (l) =>
      !stockScope ||
      (stockScope === "raw"
        ? ["RAW", "PACK"].includes(String(l.product_type))
        : l.product_type === "FG"),
  );
  const lotById = new Map(lots.map((l) => [l.id, l]));
  const warehouseName = (id: unknown) =>
    text(
      store.warehouses?.find((w) => w.id === id)?.name || "창고 정보 조회 불가",
    );
  const productName = (lot: Row | undefined) =>
    lot
      ? `${text(lot.product_code)} · ${text(lot.product_name)}`
      : "품목 정보 조회 불가";
  const entries = (store.movements || []).filter(
    (r) =>
      (!stockScope || lotById.has(String(r.lot_id))) &&
      (tab !== "receipts" || r.kind === "RECEIPT"),
  );
  const invalidPeriod = Boolean(start && end && start > end);
  const rows = (tab === "lots" ? lots : entries)
    .filter((r) => {
      const lot = tab === "lots" ? r : lotById.get(String(r.lot_id));
      const day = localDay(r.created_at);
      const haystack =
        `${text(lot?.code)} ${productName(lot)} ${warehouseName(lot?.warehouse_id)} ${text(r.reference ?? "")} ${label(r.kind ?? "")}`.toLocaleLowerCase();
      return (
        query
          .trim()
          .toLocaleLowerCase()
          .split(/\s+/)
          .every((w) => haystack.includes(w)) &&
        (!focusLot || lot?.id === focusLot) &&
        (!warehouse || lot?.warehouse_id === warehouse) &&
        (tab !== "lots" || stockMatches(r, state)) &&
        (tab !== "movements" || !kind || r.kind === kind) &&
        (tab === "lots" ||
          (!invalidPeriod && (!start || day >= start) && (!end || day <= end)))
      );
    })
    .sort(
      (a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
        b.id.localeCompare(a.id),
    );
  const filtered = Boolean(
    query || warehouse || state || kind || start || end || focusLot,
  );
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const currentPage = Math.min(page, pages);
  function reset() {
    setFocusLot("");
    setQuery("");
    setWarehouse("");
    setState("");
    setKind("");
    setStart("");
    setEnd("");
    setPage(1);
  }
  function switchTab(value: Tab) {
    setTab(value);
    reset();
  }
  function openLot(lot: Row) {
    setOpener(document.activeElement as HTMLElement);
    setDetail(lot);
  }
  const historyCards =
    tab === "receipts"
      ? [["", "전체 입고"]]
      : [
          ["", "전체 거래"],
          ["RECEIPT", "원부재료 입고"],
          ["PRODUCTION", "생산 입고"],
          ["ISSUE", "자재 투입"],
          ["SHIPMENT", "출하"],
          ["RETURN", "반품 입고"],
        ];
  return (
    <section className="panel directory inventory-panel" aria-busy={refreshing}>
      <div className="ops-toolbar">
        <div className="tabs" aria-label="재고·입고 화면">
          {Object.entries(tabs).map(([value, title]) => (
            <button
              key={value}
              className={tab === value ? "active" : ""}
              aria-pressed={tab === value}
              onClick={() => switchTab(value as Tab)}
            >
              {title}
            </button>
          ))}
        </div>
        {ctx.can("inventory.write") && stockScope !== "finished" && (
          <button
            className="button primary"
            onClick={receive}
            disabled={refreshing}
          >
            <Plus size={16} />
            원부재료 입고
          </button>
        )}
      </div>
      {refreshing && (
        <p role="status" className="inventory-caption">
          최신 재고와 이력을 확인하고 있습니다.
        </p>
      )}
      <div className="inventory-intro">
        <h2>
          {stockScope && tab === "lots" ? `${scopeName} LOT 재고` : tabs[tab]}
        </h2>
        <p>{descriptions[tab]}</p>
      </div>
      {tab === "lots" && (
        <div className="inventory-states" aria-label="재고 상태별 보기">
          {[
            ["", "전체 LOT"],
            ["available", "사용 가능한 LOT"],
            ["pending", "검사 대기"],
            ["held", "보류 중"],
            ["empty", "잔량 없음"],
          ].map(([value, title]) => (
            <button
              key={value}
              className={state === value ? "selected" : ""}
              aria-pressed={state === value}
              onClick={() => {
                setState(value);
                setPage(1);
              }}
            >
              <span>{title}</span>
              <strong>
                {refreshing
                  ? "—"
                  : lots.filter((l) => stockMatches(l, value)).length}
                <small>건</small>
              </strong>
            </button>
          ))}
        </div>
      )}
      {tab === "lots" && (
        <p className="inventory-caption">
          상태 건수는 선택 사업장의 {scopeName} LOT 기준이며 중복될 수 있습니다.
          서로 다른 품목·단위의 수량은 합산하지 않습니다.
        </p>
      )}
      {tab !== "lots" && (
        <>
          <div className="inventory-states" aria-label="거래 이력 요약">
            {historyCards.map(([value, title]) => (
              <button
                key={value}
                className={kind === value ? "selected" : ""}
                aria-pressed={kind === value}
                onClick={() => {
                  setKind(value);
                  setPage(1);
                }}
              >
                <span>{title}</span>
                <strong>
                  {refreshing
                    ? "—"
                    : entries.filter((r) => !value || r.kind === value).length}
                  <small>건</small>
                </strong>
              </button>
            ))}
            {tab === "receipts" && (
              <div className="inventory-stat">
                <span>입고 LOT</span>
                <strong>
                  {refreshing
                    ? "—"
                    : new Set(entries.map((r) => r.lot_id)).size}
                  <small>개</small>
                </strong>
              </div>
            )}
          </div>
          <p className="inventory-caption">
            선택 사업장{stockScope ? ` ${scopeName}` : ""} 전체 이력 기준 ·
            기간·검색 조건 적용 전 건수입니다. 수량은 품목별 단위로 확인하세요.
            {tab === "movements" && " 창고 간 이동 등록은 제공하지 않습니다."}
          </p>
        </>
      )}
      <nav className="inventory-links" aria-label="재고물류 바로가기">
        <Link href="/inventory/raw-material?menu=plan-14">원자재 재고</Link>
        <Link href="/inventory/finished?menu=plan-15">완제품 재고</Link>
        <Link href="/inventory/movements?menu=plan-16">자재 이동 이력</Link>
        <Link href="/inventory/receipts?menu=plan-17">입고 이력</Link>
        {stockScope === "finished" && ctx.can("shipping.read") && (
          <Link href="/shipping?menu=plan-18">출하 준비 확인 →</Link>
        )}
      </nav>
      <div className="table-heading">
        <span role="status">
          검색결과 <strong>{rows.length}</strong>건
        </span>
        <span>
          {tab === "lots"
            ? "수량은 품목 기준 단위"
            : "한국 표준시 · 창고는 현재 LOT 기준"}
        </span>
      </div>
      <div className="inventory-filters">
        <label>
          창고
          <select
            aria-label="창고 필터"
            value={warehouse}
            onChange={(e) => {
              setWarehouse(e.target.value);
              setPage(1);
            }}
          >
            <option value="">전체 창고</option>
            {(store.warehouses || []).map((w) => (
              <option key={w.id} value={w.id}>
                {text(w.name)}
                {w.active === false ? " (사용 중지)" : ""}
              </option>
            ))}
          </select>
        </label>
        {tab === "movements" && (
          <label>
            거래 유형
            <select
              aria-label="거래 유형"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체 거래</option>
              {["RECEIPT", "ISSUE", "PRODUCTION", "SHIPMENT", "RETURN"].map(
                (v) => (
                  <option value={v} key={v}>
                    {label(v)}
                  </option>
                ),
              )}
            </select>
          </label>
        )}
        {tab !== "lots" && (
          <>
            <label>
              시작일
              <input
                aria-label="시작일"
                type="date"
                value={start}
                max={end || undefined}
                onChange={(e) => {
                  setStart(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              종료일
              <input
                aria-label="종료일"
                type="date"
                value={end}
                min={start || undefined}
                onChange={(e) => {
                  setEnd(e.target.value);
                  setPage(1);
                }}
              />
            </label>
          </>
        )}
        <label className="inventory-search">
          {tab === "lots" ? "LOT·품목 검색" : "LOT·품목·문서 검색"}
          <input
            aria-label="업무 검색"
            placeholder={
              tab === "lots"
                ? "LOT 번호, 품목 코드·이름"
                : "LOT 번호, 품목, 입고 문서"
            }
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {filtered && (
          <button className="secondary" onClick={reset}>
            검색 초기화
          </button>
        )}
      </div>
      {invalidPeriod && (
        <p className="inventory-period-error" role="alert">
          종료일은 시작일 이후로 선택해 주세요.
        </p>
      )}
      {focusLot && (
        <p className="inventory-caption">
          선택 LOT만 조회 중: {text(lotById.get(focusLot)?.code)} · 검색
          초기화로 전체 기록을 확인할 수 있습니다.
        </p>
      )}
      {refreshing && !rows.length ? (
        <p className="inventory-caption" role="status">
          재고 데이터를 불러오는 중입니다.
        </p>
      ) : !rows.length ? (
        <Empty
          message={
            filtered
              ? "검색 조건에 맞는 결과가 없습니다."
              : tab === "lots"
                ? "등록된 LOT가 없습니다."
                : "아직 거래 이력이 없습니다."
          }
          hint={
            filtered
              ? "검색 초기화를 눌러 전체 기록을 확인하세요."
              : stockScope === "finished"
                ? "생산 완료 후 완제품 LOT가 표시됩니다. 생산 작업지시의 완료 상태를 확인하세요."
                : ctx.can("inventory.write")
                  ? "원부재료 입고 버튼에서 첫 LOT를 등록하세요. 생산 입고와 반품은 해당 업무 처리 후 표시됩니다."
                  : "입고·생산·출하가 처리되면 기록이 표시됩니다. 등록이 필요하면 담당자에게 요청하세요."
          }
        />
      ) : (
        <>
          <p className="inventory-scroll-hint">
            표가 넓으면 좌우로 밀어 나머지 항목을 확인하세요.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {(tab === "lots"
                    ? [
                        "LOT 번호 / 품목",
                        "창고",
                        "현재고",
                        "가용 재고",
                        "검사·사용 상태",
                        "상세",
                      ]
                    : tab === "receipts"
                      ? [
                          "입고 일시",
                          "LOT 번호 / 품목",
                          "현재 창고",
                          "입고 수량",
                          "입고 문서·거래 참조",
                          "상세",
                        ]
                      : [
                          "거래 일시",
                          "LOT 번호 / 품목",
                          "현재 창고",
                          "거래 유형",
                          "증감 수량",
                          "참조 문서",
                          "상세",
                        ]
                  ).map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows
                  .slice((currentPage - 1) * 20, currentPage * 20)
                  .map((row) => {
                    const lot =
                      tab === "lots" ? row : lotById.get(String(row.lot_id));
                    const raw = String(row.quantity || "");
                    const negative = raw.startsWith("-");
                    return (
                      <tr key={row.id}>
                        {tab !== "lots" && <td>{date(row.created_at)}</td>}
                        <td className="inventory-lot-cell">
                          <strong>{text(lot?.code || row.lot_id)}</strong>
                          <span className="inventory-product">
                            {productName(lot)}
                          </span>
                        </td>
                        <td>{warehouseName(lot?.warehouse_id)}</td>
                        {tab === "lots" ? (
                          <>
                            <td className="inventory-number">
                              {amount(row.balance)}{" "}
                              <small>{text(row.unit)}</small>
                            </td>
                            <td className="inventory-number">
                              {amount(row.available_balance)}{" "}
                              <small>{text(row.unit)}</small>
                            </td>
                            <td>
                              <Badge value={row.inspection_result} />
                              <span className="inventory-product">
                                {stockHint(row)}
                              </span>
                            </td>
                          </>
                        ) : (
                          <>
                            {tab === "movements" && (
                              <td>
                                <Badge value={row.kind} />
                              </td>
                            )}
                            <td
                              className={`inventory-number ${negative ? "inventory-out" : "inventory-in"}`}
                            >
                              {tab === "movements" && !negative ? "+" : ""}
                              {amount(row.quantity)}{" "}
                              <small>
                                {text(lot?.unit || "단위 확인 필요")}
                              </small>
                              {tab === "movements" && (
                                <span className="inventory-product">
                                  {negative ? "재고 감소" : "재고 증가"}
                                </span>
                              )}
                            </td>
                            <td>{text(row.reference)}</td>
                          </>
                        )}
                        <td>
                          {lot && (
                            <button
                              className="text-button"
                              onClick={() => openLot(lot)}
                            >
                              재고 상세
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="ops-toolbar">
        <span>
          {currentPage} / {pages} 페이지
        </span>
        <div className="ops-actions">
          <button
            className="secondary"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            이전
          </button>
          <button
            className="secondary"
            disabled={currentPage === pages}
            onClick={() => setPage(currentPage + 1)}
          >
            다음
          </button>
        </div>
      </div>
      {detail && (
        <Modal
          title={`LOT 재고 상세 · ${text(detail.code)}`}
          returnFocus={opener}
          onClose={() => setDetail(null)}
        >
          <div className="modal-body">
            <h3>{productName(detail)}</h3>
            <p>{warehouseName(detail.warehouse_id)}</p>
            <dl className="inventory-detail">
              <div>
                <dt>현재고</dt>
                <dd>
                  {amount(detail.balance)} {text(detail.unit)}
                </dd>
              </div>
              <div>
                <dt>가용 재고</dt>
                <dd>
                  {amount(detail.available_balance)} {text(detail.unit)}
                </dd>
              </div>
            </dl>
            <p>{stockHint(detail)}</p>
            <div className="notice">
              가용 재고는 검사·보류·품목 사용 상태와 할당 수량을 반영합니다.
              실제 투입·출하 시 서버가 최신 상태를 다시 확인합니다.
            </div>
          </div>
          <div className="modal-footer">
            <button className="secondary" onClick={() => setDetail(null)}>
              닫기
            </button>
            {ctx.can("lot.read") && (
              <Link
                className="button secondary"
                href={`/lot-trace?lot=${detail.id}`}
              >
                LOT 이력 추적
              </Link>
            )}
            <button
              className="primary"
              onClick={() => {
                const code = text(detail.code);
                setDetail(null);
                switchTab("movements");
                setQuery(code);
                setFocusLot(detail.id);
              }}
            >
              이 LOT 입출고 보기
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
