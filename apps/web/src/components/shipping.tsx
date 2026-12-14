"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import type { Context } from "./mes-app";
import { Row, text, date } from "@/lib/api";
import { quantityValue, quantityText } from "@/lib/production-quantity";
import { Empty } from "./ui";
const day = (value: unknown) => {
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.valueOf())
    ? ""
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Seoul",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(parsed);
};
export function Shipping({
  ctx,
  store,
  onShip,
}: {
  ctx: Context;
  store: Record<string, Row[]>;
  onShip: (lot?: string) => void;
}) {
  const [tab, setTab] = useState("history"),
    [query, setQuery] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [readyOnly, setReadyOnly] = useState(false),
    [page, setPage] = useState(1);
  const shipments = store.shipments || [],
    lots = store.lots || [];
  const product = (l?: Row) =>
    store.products?.find((p) => p.id === l?.product_id);
  const lot = (s: Row) => lots.find((l) => l.id === s.lot_id);
  const customer = (s: Row) =>
    store.customers?.find((c) => c.id === s.customer_id);
  const finished = lots.filter(
    (l) => product(l)?.type === "FG" && product(l)?.active === true,
  );
  const ready = (l: Row) =>
    !l.held &&
    l.inspection_result === "PASS" &&
    (quantityValue(l.available_balance) || BigInt(0)) > BigInt(0);
  const invalid = !!(start && end && start > end);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const history = shipments
    .filter(
      (s) =>
        !invalid &&
        (!start || day(s.created_at) >= start) &&
        (!end || day(s.created_at) <= end) &&
        words.every((w) =>
          `${s.code} ${lot(s)?.code || ""} ${lot(s)?.product_name || ""} ${customer(s)?.name || ""} ${customer(s)?.code || ""}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const candidates = finished
    .filter(
      (l) =>
        (!readyOnly || ready(l)) &&
        words.every((w) =>
          `${l.code} ${l.product_name} ${l.product_code}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort(
      (a, b) =>
        Number(ready(b)) - Number(ready(a)) ||
        String(a.code).localeCompare(String(b.code)),
    );
  const rows = tab === "history" ? history : candidates,
    pages = Math.max(1, Math.ceil(rows.length / 10)),
    current = Math.min(page, pages);
  const totalByUnit = new Map<string, bigint>();
  history.forEach((s) => {
    const unit = lot(s)?.unit;
    const qty = quantityValue(s.quantity);
    if (unit && qty !== null)
      totalByUnit.set(
        String(unit),
        (totalByUnit.get(String(unit)) || BigInt(0)) + qty,
      );
  });
  return (
    <section className="shipping-page">
      <div className="purchase-context">
        <strong>{ctx.site.name} · 확정 출하와 현재 출하 준비 현황</strong>
        <span>출하 시각은 한국 표준시 기준</span>
      </div>
      <div
        className="purchase-status-cards shipping-summary"
        aria-label="출하 요약"
      >
        <article>
          <span>전체 출하 이력</span>
          <strong>
            {shipments.length}
            <small>건</small>
          </strong>
        </article>
        <article>
          <span>출하 거래처</span>
          <strong>
            {new Set(shipments.map((s) => s.customer_id)).size}
            <small>곳</small>
          </strong>
        </article>
        <article>
          <span>출하 가능 완제품 LOT</span>
          <strong>
            {ctx.can("inventory.read") && ctx.can("product.read")
              ? finished.filter(ready).length
              : "—"}
            <small>개</small>
          </strong>
        </article>
        <article>
          <span>보류 완제품 LOT</span>
          <strong>
            {ctx.can("inventory.read") && ctx.can("product.read")
              ? finished.filter((l) => l.held).length
              : "—"}
            <small>개</small>
          </strong>
        </article>
      </div>
      <p className="equipment-caption">
        출하 가능은 현재 조회한 적합·보류 없음·가용재고 기준입니다. 확정 시
        서버가 원료 보류와 재고 할당까지 다시 검증합니다.
      </p>
      <section className="panel">
        <div className="ops-toolbar">
          <div className="tabs">
            <button
              className={tab === "history" ? "active" : ""}
              aria-pressed={tab === "history"}
              onClick={() => {
                setTab("history");
                setPage(1);
                setQuery("");
              }}
            >
              출하 이력
            </button>
            <button
              className={tab === "ready" ? "active" : ""}
              aria-pressed={tab === "ready"}
              onClick={() => {
                setTab("ready");
                setPage(1);
                setQuery("");
              }}
            >
              출하 준비 LOT
            </button>
          </div>
          {ctx.can("shipping.write") && (
            <button className="primary" onClick={() => onShip()}>
              <Plus size={16} />
              출하 확정
            </button>
          )}
        </div>
        <div className="ops-toolbar purchase-filter-bar">
          {tab === "history" ? (
            <>
              <label>
                출하 시작일
                <input
                  aria-label="출하 시작일"
                  type="date"
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label>
                출하 종료일
                <input
                  aria-label="출하 종료일"
                  type="date"
                  value={end}
                  onChange={(e) => {
                    setEnd(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <button
                className="secondary"
                onClick={() => {
                  setStart(day(new Date().toISOString()));
                  setEnd(day(new Date().toISOString()));
                  setPage(1);
                }}
              >
                오늘
              </button>
            </>
          ) : (
            <label className="equipment-auto">
              <input
                type="checkbox"
                checked={readyOnly}
                onChange={(e) => {
                  setReadyOnly(e.target.checked);
                  setPage(1);
                }}
              />
              출하 가능만
            </label>
          )}
          <label className="purchase-search">
            조회 검색
            <input
              aria-label="업무 검색"
              placeholder="출하 번호·LOT·품목·거래처 검색"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {(query || start || end || readyOnly) && (
            <button
              className="secondary"
              onClick={() => {
                setQuery("");
                setStart("");
                setEnd("");
                setReadyOnly(false);
                setPage(1);
              }}
            >
              검색 초기화
            </button>
          )}
        </div>
        {invalid && tab === "history" && (
          <p role="alert" className="notice">
            시작일은 종료일보다 늦을 수 없습니다.
          </p>
        )}
        <div className="ops-toolbar">
          <h2>{tab === "history" ? "확정 출하 목록" : "현재 완제품 LOT"}</h2>
          <span role="status">검색결과 {rows.length}건</span>
        </div>
        {tab === "history" && (
          <p className="shipping-totals">
            확인된 단위별 출하량:{" "}
            {Array.from(
              totalByUnit,
              ([unit, qty]) => `${quantityText(qty)} ${unit}`,
            ).join(" · ") || "집계 가능한 수량 없음"}{" "}
            · 서로 다른 단위는 합산하지 않습니다.
          </p>
        )}
        {!rows.length ? (
          <Empty
            message={
              tab === "history"
                ? "조회된 출하 이력이 없습니다."
                : "조건에 맞는 완제품 LOT가 없습니다."
            }
            hint={
              ctx.can("inventory.read") && ctx.can("product.read")
                ? "조회 조건을 확인하거나 품질 검사와 완제품 재고를 확인하세요."
                : "LOT 준비 상태를 보려면 재고·품목 조회 권한이 필요합니다."
            }
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {(tab === "history"
                    ? [
                        "출하 번호·시각",
                        "완제품·LOT",
                        "거래처",
                        "출하 수량",
                        "확인",
                      ]
                    : [
                        "완제품·LOT",
                        "검사·보류",
                        "현재 재고",
                        "가용 재고",
                        "처리",
                      ]
                  ).map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice((current - 1) * 10, current * 10).map((r) =>
                  tab === "history" ? (
                    <tr key={r.id}>
                      <td>
                        <strong>{text(r.code)}</strong>
                        <small className="purchase-title">
                          {date(r.created_at)}
                        </small>
                      </td>
                      <td>
                        {text(lot(r)?.product_name || "품목 정보 미조회")}
                        <small className="purchase-title">
                          {text(lot(r)?.code || "LOT 정보 미조회")}
                        </small>
                      </td>
                      <td>{text(customer(r)?.name || "거래처 정보 미조회")}</td>
                      <td>
                        {text(r.quantity)} {text(lot(r)?.unit || "")}
                      </td>
                      <td>
                        {ctx.can("lot.read") && (
                          <Link
                            href={`/lot-trace?lot=${encodeURIComponent(String(r.lot_id))}`}
                            className="text-button"
                          >
                            LOT 추적
                          </Link>
                        )}
                      </td>
                    </tr>
                  ) : (
                    <tr key={r.id}>
                      <td>
                        <strong>{text(r.product_name)}</strong>
                        <small className="purchase-title">{text(r.code)}</small>
                      </td>
                      <td>
                        <span
                          className={`badge ${ready(r) ? "good" : r.held ? "bad" : "neutral"}`}
                        >
                          {r.held
                            ? "보류"
                            : r.inspection_result === "PASS"
                              ? "적합"
                              : r.inspection_result === "FAIL"
                                ? "부적합"
                                : "검사 대기"}
                        </span>
                      </td>
                      <td>
                        {text(r.balance)} {text(r.unit)}
                      </td>
                      <td>
                        {text(r.available_balance)} {text(r.unit)}
                      </td>
                      <td>
                        {ctx.can("shipping.write") && (
                          <button
                            className="secondary"
                            disabled={!ready(r)}
                            onClick={() => onShip(r.id)}
                          >
                            이 LOT 출하
                          </button>
                        )}
                        {!ready(r) && (
                          <small className="purchase-title">
                            검사·보류·가용량 확인
                          </small>
                        )}
                      </td>
                    </tr>
                  ),
                )}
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
