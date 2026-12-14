"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Plus, RefreshCw } from "lucide-react";
import { Context } from "./mes-app";
import { Nav } from "@/lib/navigation";
import { Row, PageData, text, date } from "@/lib/api";
import { Badge, Empty, ErrorBox, Heading, Loading, Modal, Notice } from "./ui";

import { Shipping } from "./shipping";
import { XrayReinspection } from "./xray-reinspection";
import { Inventory } from "./inventory";
import { quantityValue, quantityText } from "@/lib/production-quantity";

type Store = Record<string, Row[]>;
type Field = {
  key: string;
  title: string;
  options?: { id: string; name: string }[];
  number?: boolean;
  zero?: boolean;
  optional?: boolean;
  note?: boolean;
};
type Action = {
  title: string;
  path: string;
  fields: Field[];
  order?: Row;
  initial?: Record<string, string>;
};
type Trace = {
  root_id: string;
  ancestors: string[];
  descendants: string[];
  lots: Row[];
  edges: Row[];
  shipments: Row[];
};
const stages = [
  { name: "재고·입고", path: "/inventory" },
  { name: "생산 작업지시", path: "/production" },
  { name: "품질 검사·보류", path: "/quality" },
  { name: "출하 관리", path: "/shipping" },
  { name: "LOT 정·역추적", path: "/lot-trace" },
];
async function all(ctx: Context, path: string) {
  const rows: Row[] = [];
  for (let page = 1; ; page++) {
    const result = await ctx.request<PageData>(
      path + `?page=${page}&page_size=100`,
    );
    rows.push(...result.items);
    if (!result.total || rows.length >= result.total) return rows;
  }
}
export function Operations({ ctx, config }: { ctx: Context; config: Nav }) {
  const searchParams = useSearchParams();
  const [store, setStore] = useState<Store>({}),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [notice, setNotice] = useState("");
  const [action, setAction] = useState<Action | null>(null),
    [query, setQuery] = useState(
      config.endpoint === "orders" ? searchParams.get("q") || "" : "",
    ),
    [page, setPage] = useState(1),
    [orderStatus, setOrderStatus] = useState(""),
    [tab, setTab] = useState(config.kind || config.endpoint),
    [trace, setTrace] = useState<Trace | null>(null),
    [selected, setSelected] = useState("");
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const xrayReview = searchParams.get("menu") === "plan-28";
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sources: [string, string, string][] = [
      ["lots", "/operations/lots", "inventory.read"],
      ["products", "/products", "product.read"],
      ["units", "/masters/units", "master.read"],
      ["warehouses", "/masters/warehouses", "master.read"],
    ];
    if (config.endpoint === "orders")
      sources.push(
        ["orders", "/operations/orders", "production.read"],
        ["boms", "/boms", "product.read"],
      );
    if (config.endpoint === "inspections")
      sources.push(
        ["inspections", "/operations/inspections", "quality.read"],
        ["holds", "/operations/holds", "quality.read"],
      );
    if (config.endpoint === "shipments")
      sources.push(
        ["shipments", "/operations/shipments", "shipping.read"],
        ["customers", "/masters/customers", "master.read"],
      );
    if (config.endpoint === "lots")
      sources.push(["movements", "/operations/movements", "inventory.read"]);
    if (xrayReview)
      sources.push(["xray", "/business/records/xray", "quality.read"]);
    try {
      const results = await Promise.all(
        sources
          .filter(([, , perm]) => ctx.can(perm))
          .map(async ([key, path]) => [key, await all(ctx, path)] as const),
      );
      setStore(Object.fromEntries(results));
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [ctx, config.endpoint, xrayReview]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);
  const initialTrace = searchParams.get("lot") || "";
  useEffect(() => {
    if (config.endpoint !== "trace" || !initialTrace) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setSelected(initialTrace);
      try {
        const result = await ctx.request<Trace>(
          `/operations/lots/${encodeURIComponent(initialTrace)}/trace`,
        );
        if (!cancelled) setTrace(result);
      } catch (e) {
        if (!cancelled) setError(e as Error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ctx, config.endpoint, initialTrace]);
  const find = (kind: string, id: unknown) =>
    store[kind]?.find((r) => r.id === id);
  const name = (kind: string, id: unknown) => {
    const r = find(kind, id);
    return r
      ? `${text(r.code)} · ${text(r.name ?? r.product_name ?? "")}`
      : "참조 정보 없음";
  };
  const options = (kind: string, filter: (r: Row) => boolean = () => true) =>
    (store[kind] || []).filter(filter).map((r) => ({
      id: r.id,
      name:
        kind === "lots"
          ? `${text(r.code)} · ${text(r.product_name)} · 재고 ${text(r.balance)} ${text(r.unit)}${r.held ? " · 보류" : ""}`
          : kind === "boms"
            ? `${name("products", r.product_id)} / BOM ${text(r.number)}`
            : name(kind, r.id),
    }));
  const lots: Field = { key: "lot_id", title: "LOT", options: options("lots") };
  const warehouse: Field = {
    key: "warehouse_id",
    title: "입고 창고",
    options: options("warehouses", (r) => r.active === true),
  };
  const code: Field = { key: "code", title: "번호" };
  const quantity: Field = {
    key: "quantity",
    title: "수량 (품목 기준 단위)",
    number: true,
  };
  const open = (value: Action) => {
    setOpener(document.activeElement as HTMLElement);
    setAction(value);
    setNotice("");
  };
  const receive = () =>
    open({
      title: "원부재료 입고",
      path: "/receipts",
      fields: [
        { ...code, title: "입고 LOT 번호" },
        {
          key: "product_id",
          title: "품목",
          options: options(
            "products",
            (r) => r.active === true && ["RAW", "PACK"].includes(text(r.type)),
          ),
        },
        warehouse,
        quantity,
        { key: "reference", title: "입고 문서·거래 참조" },
      ],
    });
  const createOrder = () =>
    open({
      title: "작업지시 발행",
      path: "/orders",
      fields: [
        { ...code, title: "작업지시 번호" },
        {
          key: "bom_id",
          title: "발행 BOM",
          options: options("boms", (r) => r.status === "PUBLISHED"),
        },
        quantity,
      ],
    });
  const inspect = (lotId?: string) =>
    open({
      title: lotId ? "재검 기록 (수동 검사)" : "수동 검사 기록",
      initial: lotId ? { lot_id: lotId } : undefined,
      path: "/inspections",
      fields: [
        lots,
        {
          key: "result",
          title: "담당자 판정",
          options: [
            { id: "PASS", name: "적합" },
            { id: "FAIL", name: "부적합 (자동 보류 생성)" },
          ],
        },
        { key: "evidence", title: "기준서·측정 결과·판정 근거", note: true },
      ],
    });
  const hold = () =>
    open({
      title: "품질 보류 등록",
      path: "/holds",
      fields: [lots, { key: "reason", title: "보류 사유", note: true }],
    });
  const ship = (lotId?: string) =>
    open({
      title: "출하 확정",
      initial: lotId ? { lot_id: lotId } : undefined,
      path: "/shipments",
      fields: [
        { ...code, title: "출하 번호" },
        {
          ...lots,
          options: options("lots", (r) => {
            const p = find("products", r.product_id);
            return p?.type === "FG" && p.active === true;
          }),
        },
        {
          key: "customer_id",
          title: "거래처",
          options: options("customers", (r) => r.active === true),
        },
        quantity,
      ],
    });
  const rows = (store[tab === "receipts" ? "movements" : tab] || [])
    .filter((r) => tab !== "orders" || !orderStatus || r.status === orderStatus)
    .filter((r) => tab !== "receipts" || r.kind === "RECEIPT")
    .filter((r) =>
      `${JSON.stringify(r)} ${name("products", r.product_id)}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
  const columns: Record<string, [string, string][]> = {
    lots: [
      ["code", "LOT 번호"],
      ["product_id", "품목"],
      ["warehouse_id", "창고"],
      ["balance", "현재고"],
      ["available_balance", "가용 재고"],
      ["inspection_result", "검사 상태"],
      ["unit", "기준 단위"],
      ["held", "보류 상태"],
    ],
    movements: [
      ["created_at", "거래 시각"],
      ["lot_id", "LOT"],
      ["kind", "거래"],
      ["quantity", "증감 수량"],
      ["reference", "참조 문서"],
    ],
    orders: [
      ["code", "작업지시"],
      ["product_id", "생산 품목"],
      ["quantity", "지시 수량"],
      ["status", "상태"],
      ["output_lot_id", "산출 LOT"],
    ],
    inspections: [
      ["created_at", "검사 시각"],
      ["lot_id", "LOT"],
      ["result", "판정"],
      ["evidence", "검사 근거"],
    ],
    holds: [
      ["created_at", "보류 시각"],
      ["lot_id", "LOT"],
      ["reason", "사유"],
      ["release_reason", "해제 조치"],
      ["released_at", "해제 시각"],
    ],
    shipments: [
      ["code", "출하 번호"],
      ["lot_id", "출하 LOT"],
      ["customer_id", "거래처"],
      ["quantity", "출하 수량"],
      ["created_at", "출하 시각"],
    ],
  };
  function cell(row: Row, key: string) {
    const value = row[key];
    if (!value && value !== false) return "—";
    if (key === "quantity") {
      const productId = row.product_id || find("lots", row.lot_id)?.product_id;
      const unit = find("units", find("products", productId)?.unit_id);
      return `${text(value)} ${unit ? text(unit.code) : ""}`;
    }
    if (key === "product_id") return name("products", value);
    if (key === "warehouse_id") return name("warehouses", value);
    if (key === "customer_id") return name("customers", value);
    if (key === "lot_id" || key === "output_lot_id")
      return text(find("lots", value)?.code ?? "LOT");
    if (key.endsWith("_at")) return date(value);
    if (key === "held")
      return (
        <span className={`badge ${value ? "bad" : "neutral"}`}>
          {value ? "보류 (원료 포함)" : "보류 없음"}
        </span>
      );
    if (
      key === "status" ||
      key === "result" ||
      key === "kind" ||
      key === "inspection_result"
    )
      return <Badge value={value} />;
    return text(value);
  }
  async function runTrace(id: string) {
    setSelected(id);
    setError(null);
    setTrace(null);
    if (!id) return;
    try {
      setTrace(await ctx.request<Trace>(`/operations/lots/${id}/trace`));
    } catch (e) {
      setError(e as Error);
    }
  }
  return (
    <>
      <Heading
        title={config.title}
        description={config.subtitle}
        action={
          <button
            className="button secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw size={16} />
            새로고침
          </button>
        }
      />
      <div className="flow-steps" aria-label="제조 업무 흐름">
        {stages
          .filter((s) =>
            ctx.can(
              s.path === "/production"
                ? "production.read"
                : s.path === "/quality"
                  ? "quality.read"
                  : s.path === "/shipping"
                    ? "shipping.read"
                    : s.path === "/lot-trace"
                      ? "lot.read"
                      : "inventory.read",
            ),
          )
          .map((s) => (
            <Link
              key={s.path}
              href={s.path}
              className={s.path === config.path ? "current" : ""}
            >
              {s.name}
              <ArrowRight size={14} />
            </Link>
          ))}
      </div>
      <ErrorBox error={error} retry={() => void load()} />
      {notice && <Notice>{notice}</Notice>}
      {config.endpoint === "inspections" && (
        <div className="notice">
          자동 검사 기준 미설정 · 승인된 기준서와 측정 결과를 확인한 담당자가
          수동 판정합니다. 적합 기록은 기존 보류를 해제하지 않습니다.
        </div>
      )}
      {config.endpoint === "orders" && !loading && (
        <>
          <div className="production-status" aria-label="작업지시 상태별 보기">
            {[
              ["", "전체 작업", "전체 지시 확인"],
              ["RELEASED", "자재 투입 대기", "원료 LOT와 수량 선택"],
              ["IN_PROGRESS", "생산 진행 중", "양품·손실 수량 기록"],
              ["COMPLETED", "생산 완료", "결과와 산출 LOT 확인"],
            ].map(([value, title, hint]) => (
              <button
                key={value}
                className={orderStatus === value ? "selected" : ""}
                aria-pressed={orderStatus === value}
                onClick={() => {
                  setOrderStatus(value);
                  setPage(1);
                }}
              >
                <span>{title}</span>
                <strong>
                  {
                    (store.orders || []).filter(
                      (r) => !value || r.status === value,
                    ).length
                  }
                  <small>건</small>
                </strong>
                <small>{hint}</small>
              </button>
            ))}
          </div>
          <p className="production-help">
            상태를 선택해 처리할 작업을 찾으세요. 건수는 선택 사업장의 전체
            작업지시 기준입니다.
          </p>
          {!store.boms?.some((r) => r.status === "PUBLISHED") &&
            ctx.can("production.write") && (
              <div className="notice">
                작업지시 발행에는 발행된 BOM이 필요합니다.{" "}
                {ctx.can("product.read") ? (
                  <Link href="/bom" className="text-button">
                    BOM 관리에서 확인하기 →
                  </Link>
                ) : (
                  "품목 담당자에게 BOM 준비를 요청하세요."
                )}
              </div>
            )}
        </>
      )}
      {loading && !(config.endpoint === "lots" && store.lots) ? (
        <Loading />
      ) : config.endpoint === "trace" ? (
        <>
          <section className="panel ops-section">
            <label className="field">
              추적할 LOT
              <select
                value={selected}
                onChange={(e) => void runTrace(e.target.value)}
              >
                <option value="">LOT를 선택하세요</option>
                {options("lots").map((o) => (
                  <option value={o.id} key={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            {!trace ? (
              <Empty
                message="LOT를 선택하면 원료와 산출·출하 경로를 확인할 수 있습니다."
                hint="상단에서 추적할 LOT를 선택해 주세요. 입고나 생산 완료 시 생성된 LOT를 조회할 수 있습니다."
              />
            ) : (
              <>
                <div className="trace-grid">
                  {[
                    ["원료 · 역추적", trace.ancestors],
                    ["선택 LOT", [trace.root_id]],
                    ["산출 · 정추적", trace.descendants],
                  ].map(([title, ids]) => (
                    <div key={title as string}>
                      <h2>{title as string}</h2>
                      {(ids as string[]).length === 0 ? (
                        <p>연결 LOT 없음</p>
                      ) : (
                        (ids as string[]).map((id) => {
                          const r = trace.lots.find((x) => x.id === id)!;
                          return (
                            <button
                              className="trace-node"
                              key={id}
                              onClick={() => void runTrace(id)}
                            >
                              <strong>{text(r.code)}</strong>
                              <span>{name("products", r.product_id)}</span>
                              <small>
                                현재고 {text(r.balance)} ·{" "}
                                {text(find("lots", id)?.unit)}
                              </small>
                            </button>
                          );
                        })
                      )}
                    </div>
                  ))}
                </div>
                <h2>투입 → 산출 연결</h2>
                <ul className="trace-edges">
                  {trace.edges.map((e) => (
                    <li key={e.id}>
                      {text(trace.lots.find((l) => l.id === e.parent_id)?.code)}{" "}
                      →{" "}
                      {text(trace.lots.find((l) => l.id === e.child_id)?.code)}{" "}
                      · 투입 {text(e.quantity)}{" "}
                      {text(find("lots", e.parent_id)?.unit)}
                    </li>
                  ))}
                </ul>
                <h2>선택 LOT 및 파생 LOT의 출하 이력</h2>
                {trace.shipments.length ? (
                  <ul>
                    {trace.shipments.map((s) => (
                      <li key={s.id}>
                        {text(s.code)} ·{" "}
                        {text(trace.lots.find((l) => l.id === s.lot_id)?.code)}{" "}
                        · {text(s.quantity)} · {date(s.created_at)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>출하 이력이 없습니다.</p>
                )}
              </>
            )}
          </section>
        </>
      ) : xrayReview && config.endpoint === "inspections" ? (
        loading ? (
          <Loading />
        ) : (
          !error && (
            <XrayReinspection
              store={store}
              initialLot={searchParams.get("lot") || ""}
              write={ctx.can("quality.write")}
              trace={ctx.can("lot.read")}
              inspect={inspect}
              hold={hold}
              release={(row) =>
                open({
                  title: "품질 보류 해제",
                  path: `/holds/${row.id}/release`,
                  fields: [
                    { key: "reason", title: "조치 내용·해제 근거", note: true },
                  ],
                })
              }
            />
          )
        )
      ) : config.endpoint === "shipments" ? (
        <Shipping ctx={ctx} store={store} onShip={ship} />
      ) : config.endpoint === "lots" ? (
        <Inventory
          ctx={ctx}
          store={store}
          initialTab={config.kind || "lots"}
          receive={receive}
          refreshing={loading}
        />
      ) : (
        <section className="panel directory">
          <div className="ops-toolbar">
            <div className="tabs">
              {(config.endpoint === "lots"
                ? ["lots", "movements", "receipts"]
                : config.endpoint === "inspections"
                  ? ["inspections", "holds"]
                  : [config.endpoint]
              ).map((t) => (
                <button
                  key={t}
                  className={t === tab ? "active" : ""}
                  onClick={() => {
                    setTab(t);
                    setPage(1);
                    setQuery("");
                  }}
                >
                  {
                    {
                      lots: "LOT 재고",
                      movements: "입출고 원장",
                      receipts: "입고 이력",
                      orders: "작업지시",
                      inspections: "검사 이력",
                      holds: "보류·해제 이력",
                      shipments: "출하 이력",
                    }[t]
                  }
                </button>
              ))}
            </div>
            <div className="ops-actions">
              {config.endpoint === "lots" && ctx.can("inventory.write") && (
                <button className="button primary" onClick={receive}>
                  <Plus size={16} />
                  원부재료 입고
                </button>
              )}
              {config.endpoint === "orders" && ctx.can("production.write") && (
                <button
                  className="button primary"
                  onClick={createOrder}
                  disabled={!store.boms?.some((r) => r.status === "PUBLISHED")}
                >
                  <Plus size={16} />
                  작업지시 발행
                </button>
              )}
              {config.endpoint === "inspections" &&
                ctx.can("quality.write") && (
                  <>
                    <button className="button secondary" onClick={hold}>
                      보류 등록
                    </button>
                    <button
                      className="button primary"
                      onClick={() => inspect()}
                    >
                      검사 기록
                    </button>
                  </>
                )}
              {config.endpoint === "shipments" && ctx.can("shipping.write") && (
                <button className="button primary" onClick={() => ship()}>
                  <Plus size={16} />
                  출하 확정
                </button>
              )}
            </div>
          </div>
          <div className="ops-toolbar page-search-toolbar">
            <span role="status">검색결과 {rows.length}건</span>
            <div className="ops-actions page-search-controls">
              <input
                aria-label="업무 검색"
                placeholder="번호·품목·내용 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
              {(query || (tab === "orders" && orderStatus)) && (
                <button
                  className="secondary"
                  onClick={() => {
                    setQuery("");
                    setOrderStatus("");
                    setPage(1);
                  }}
                >
                  검색 초기화
                </button>
              )}
            </div>
          </div>
          {!rows.length ? (
            <Empty
              message={
                query || orderStatus
                  ? "검색 조건에 맞는 결과가 없습니다."
                  : "아직 처리 이력이 없습니다."
              }
              hint={
                query || orderStatus
                  ? "검색 초기화를 눌러 전체 작업을 확인하세요."
                  : tab === "movements" || tab === "receipts"
                    ? "입고·자재 투입·생산 완료·출하를 처리하면 이력이 자동으로 표시됩니다."
                    : "상단의 업무 버튼에서 처리할 내용을 등록하세요. 처음이라면 사용 안내를 확인해 주세요."
              }
            />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {columns[tab === "receipts" ? "movements" : tab]?.map(
                      ([key, title]) => (
                        <th key={key}>{title}</th>
                      ),
                    )}
                    {["orders", "holds"].includes(tab) && <th>처리</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((page - 1) * 20, page * 20).map((row) => (
                    <tr key={row.id}>
                      {columns[tab === "receipts" ? "movements" : tab]?.map(
                        ([key]) => (
                          <td key={key}>{cell(row, key)}</td>
                        ),
                      )}
                      {tab === "orders" && (
                        <td>
                          <button
                            className="text-button"
                            onClick={() =>
                              open({
                                title: `작업지시 ${text(row.code)}`,
                                path: "",
                                fields: [],
                                order: row,
                              })
                            }
                          >
                            {!ctx.can("production.write")
                              ? "작업 상세"
                              : row.status === "RELEASED"
                                ? "자재 투입"
                                : row.status === "IN_PROGRESS"
                                  ? "생산 완료"
                                  : "완료 내역"}
                          </button>
                        </td>
                      )}
                      {tab === "holds" && (
                        <td>
                          {!row.released_at && ctx.can("quality.write") && (
                            <button
                              className="text-button"
                              onClick={() =>
                                open({
                                  title: "품질 보류 해제",
                                  path: `/holds/${row.id}/release`,
                                  fields: [
                                    {
                                      key: "reason",
                                      title: "조치 내용·해제 근거",
                                      note: true,
                                    },
                                  ],
                                })
                              }
                            >
                              해제
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="ops-toolbar">
            <span>
              {page} / {Math.max(1, Math.ceil(rows.length / 20))} 페이지
            </span>
            <div className="ops-actions">
              <button
                className="button secondary"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                이전
              </button>
              <button
                className="button secondary"
                disabled={page * 20 >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                다음
              </button>
            </div>
          </div>
        </section>
      )}
      {action && (
        <OperationForm
          ctx={ctx}
          action={action}
          store={store}
          opener={opener}
          onClose={() => setAction(null)}
          onDone={async () => {
            if (config.endpoint === "orders" && orderStatus)
              setOrderStatus(
                action.order?.status === "RELEASED"
                  ? "IN_PROGRESS"
                  : action.order?.status === "IN_PROGRESS"
                    ? "COMPLETED"
                    : "RELEASED",
              );
            setAction(null);
            setNotice(
              config.endpoint === "orders"
                ? action.order?.status === "RELEASED"
                  ? "자재 투입을 완료했습니다. 생산 진행 중에서 양품·손실 수량을 기록하세요."
                  : action.order?.status === "IN_PROGRESS"
                    ? "생산을 완료했습니다. 생성된 LOT의 품질 검사를 진행하세요."
                    : "작업지시를 발행했습니다. 자재 투입 버튼에서 원료 LOT를 지정하세요."
                : config.endpoint === "lots"
                  ? "입고를 완료했습니다. LOT 재고와 입고 이력에 반영했습니다. 사용 전 품질 검사를 진행하세요."
                  : "처리가 완료되었습니다. 재고와 업무 이력을 반영했습니다.",
            );
            await load();
          }}
        />
      )}
    </>
  );
}

function OperationForm({
  ctx,
  action,
  store,
  opener,
  onClose,
  onDone,
}: {
  ctx: Context;
  action: Action;
  store: Store;
  opener: HTMLElement | null;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>(
      action.order?.status === "IN_PROGRESS"
        ? { actual_quantity: text(action.order.quantity), scrap_quantity: "0" }
        : action.initial || {},
    ),
    [allocations, setAllocations] = useState<
      { lot_id: string; quantity: string }[]
    >([{ lot_id: "", quantity: "" }]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<Error | null>(null);
  const order = action.order;
  const pending = useRef(false);
  const snapshot = (order?.snapshot || []) as {
    product_id: string;
    code: string;
    name: string;
    quantity: string;
    unit_id: string;
  }[];
  const units = (id: string) =>
    text(store.units?.find((r) => r.id === id)?.code);
  const fields =
    order?.status === "IN_PROGRESS"
      ? [
          { key: "code", title: "생산 LOT 번호" },
          { key: "actual_quantity", title: "실제 양품 수량", number: true },
          {
            key: "scrap_quantity",
            title: "손실 수량",
            number: true,
            zero: true,
          },
          {
            key: "loss_reason",
            title: "손실 사유 (손실 발생 시 필수)",
            note: true,
            optional: true,
          },
          {
            key: "warehouse_id",
            title: "입고 창고",
            options: (store.warehouses || [])
              .filter((r) => r.active === true)
              .map((r) => ({ id: r.id, name: text(r.name) })),
          },
        ]
      : action.fields;
  const writable =
    !order || (ctx.can("production.write") && order.status !== "COMPLETED");
  const product = store.products?.find(
    (r) =>
      r.id ===
      (order?.product_id ||
        values.product_id ||
        store.boms?.find((b) => b.id === values.bom_id)?.product_id),
  );
  const productUnit = product ? units(text(product.unit_id)) : "";
  const materialChecks = snapshot.map((item) => {
    const entered = allocations
      .filter(
        (a) =>
          store.lots?.find((l) => l.id === a.lot_id)?.product_id ===
          item.product_id,
      )
      .reduce(
        (sum, a) => sum + (quantityValue(a.quantity) ?? BigInt(0)),
        BigInt(0),
      );
    const required = quantityValue(item.quantity) ?? BigInt(0);
    return { ...item, entered, required, remaining: required - entered };
  });
  const inputIssues: string[] = [];
  if (order?.status === "RELEASED" && writable) {
    if (materialChecks.some((i) => i.remaining !== BigInt(0)))
      inputIssues.push("원료별 투입 합계를 소요량과 맞춰 주세요.");
    if (
      allocations.some(
        (a) =>
          !a.lot_id || (quantityValue(a.quantity) ?? BigInt(0)) <= BigInt(0),
      )
    )
      inputIssues.push("각 투입 행의 LOT와 수량을 입력해 주세요.");
    if (
      new Set(allocations.map((a) => a.lot_id).filter(Boolean)).size !==
      allocations.filter((a) => a.lot_id).length
    )
      inputIssues.push("같은 LOT는 한 행에 합산해 입력하세요.");
    if (
      allocations.some((a) => {
        const lot = store.lots?.find((l) => l.id === a.lot_id);
        return (
          lot &&
          ((quantityValue(a.quantity) ?? BigInt(0)) >
            (quantityValue(lot.available_balance) ?? BigInt(0)) ||
            lot.held ||
            lot.inspection_result !== "PASS")
        );
      })
    )
      inputIssues.push("가용 재고와 적합 검사·보류 상태를 확인하세요.");
  }
  const actual = quantityValue(values.actual_quantity);
  const scrap = quantityValue(values.scrap_quantity);
  if (order?.status === "IN_PROGRESS" && writable) {
    if (
      actual === null ||
      scrap === null ||
      actual + scrap !== quantityValue(order.quantity)
    )
      inputIssues.push(
        "양품 수량과 손실 수량의 합계를 지시 수량과 맞춰 주세요.",
      );
    if (scrap !== null && scrap > BigInt(0) && !values.loss_reason?.trim())
      inputIssues.push("손실이 발생한 이유를 입력해 주세요.");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current || inputIssues.length) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    const path = order
      ? `/orders/${order.id}/${order.status === "RELEASED" ? "issue" : "complete"}`
      : action.path;
    const data = order?.status === "RELEASED" ? { allocations } : values;
    const storageKey =
      "mes-pending:" +
      ctx.site.id +
      ":" +
      ctx.me.id +
      ":" +
      path +
      ":" +
      JSON.stringify(data);
    try {
      const key = sessionStorage.getItem(storageKey) || crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      await ctx.request("/operations" + path, "POST", data, key);
      sessionStorage.removeItem(storageKey);
      await onDone();
    } catch (e) {
      setError(e as Error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={action.title}
      onClose={() => {
        if (!busy) onClose();
      }}
      returnFocus={opener}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          <ErrorBox error={error} />
          {order && (
            <>
              <div className="ops-toolbar">
                <Badge value={order.status} />
                <strong>지시 수량 {text(order.quantity)}</strong>
              </div>
              <p className="production-order-product">
                {product
                  ? `${text(product.code)} · ${text(product.name)}`
                  : "품목 정보 조회 권한을 확인하세요."}{" "}
                · 기준 단위 {productUnit || "미확인"}
              </p>
              <ol className="production-progress" aria-label="현재 작업 단계">
                {["지시 발행", "자재 투입", "생산 완료"].map((label, index) => (
                  <li
                    key={label}
                    aria-current={
                      index ===
                      (order.status === "RELEASED"
                        ? 0
                        : order.status === "IN_PROGRESS"
                          ? 1
                          : 2)
                        ? "step"
                        : undefined
                    }
                  >
                    {index + 1}. {label}
                  </li>
                ))}
              </ol>
              <h3>발행 시 고정한 소요량</h3>
              <div className="material-checks">
                {materialChecks.map((i) => (
                  <div key={i.product_id}>
                    <strong>
                      {i.code} · {i.name}
                    </strong>
                    <span>
                      필요 {quantityText(i.required)} {units(i.unit_id)}
                    </span>
                    {order.status === "RELEASED" && writable && (
                      <span
                        className={
                          i.remaining === BigInt(0)
                            ? "quantity-ok"
                            : "quantity-pending"
                        }
                      >
                        입력 {quantityText(i.entered)} ·{" "}
                        {i.remaining === BigInt(0)
                          ? "소요량 일치"
                          : i.remaining > BigInt(0)
                            ? `${quantityText(i.remaining)} 부족`
                            : `${quantityText(-i.remaining)} 초과`}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {order.status === "COMPLETED" && (
                <div className="notice">
                  양품 {text(order.actual_quantity)} {productUnit} · 손실{" "}
                  {text(order.scrap_quantity)} {productUnit}
                  <br />
                  산출 LOT:{" "}
                  {text(
                    store.lots?.find((l) => l.id === order.output_lot_id)
                      ?.code || "조회 권한 확인 필요",
                  )}
                  {order.loss_reason ? (
                    <p>손실 사유: {text(order.loss_reason)}</p>
                  ) : null}
                </div>
              )}
            </>
          )}
          {order?.status === "RELEASED" && writable && (
            <>
              <h3>LOT별 투입 수량</h3>
              <p>
                품목별 합계를 위 소요량과 일치시켜 주세요. 여러 LOT로 나누어
                투입할 수 있습니다.
              </p>
              {allocations.map((a, index) => (
                <div className="allocation-row" key={index}>
                  <label className="field">
                    투입 LOT {index + 1}
                    <select
                      required
                      value={a.lot_id}
                      onChange={(e) =>
                        setAllocations(
                          allocations.map((x, n) =>
                            n === index ? { ...x, lot_id: e.target.value } : x,
                          ),
                        )
                      }
                    >
                      <option value="">선택하세요</option>
                      {(store.lots || [])
                        .filter((l) =>
                          snapshot.some((i) => i.product_id === l.product_id),
                        )
                        .map((l) => (
                          <option
                            key={l.id}
                            value={l.id}
                            disabled={
                              Boolean(l.held) ||
                              l.inspection_result !== "PASS" ||
                              (quantityValue(l.available_balance) ??
                                BigInt(0)) <= BigInt(0) ||
                              allocations.some(
                                (other, n) =>
                                  n !== index && other.lot_id === l.id,
                              )
                            }
                          >
                            {text(l.code)} · {text(l.product_name)} · 가용{" "}
                            {text(l.available_balance)} {text(l.unit)}
                            {l.held
                              ? " · 보류"
                              : l.inspection_result !== "PASS"
                                ? " · 적합 검사 필요"
                                : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    투입 수량 {index + 1}
                    <input
                      required
                      type="number"
                      min="0.000001"
                      max="999999999999.999999"
                      step="0.000001"
                      value={a.quantity}
                      onChange={(e) =>
                        setAllocations(
                          allocations.map((x, n) =>
                            n === index
                              ? { ...x, quantity: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="text-button"
                    disabled={allocations.length === 1}
                    onClick={() =>
                      setAllocations(allocations.filter((_, n) => n !== index))
                    }
                  >
                    제거
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="button secondary"
                onClick={() =>
                  setAllocations([...allocations, { lot_id: "", quantity: "" }])
                }
              >
                투입 LOT 추가
              </button>
            </>
          )}
          {action.path === "/receipts" && (
            <div className="notice">
              입고하면 새로운 LOT와 입고 이력이 함께 생성됩니다. 입고 후 품질
              검사를 진행하세요.
              {product && (
                <p>
                  선택 품목: {text(product.name)} · 입력 단위: {productUnit}
                </p>
              )}
              <p>
                LOT 번호는 공백 없이 한글·영문·숫자·밑줄·하이픈을 사용하세요.
              </p>
              {action.fields
                .filter((f) => f.options && !f.options.length)
                .map((f) => (
                  <p key={f.key}>
                    {f.title} 선택 항목이 없습니다. 기준정보 등록 또는 조회
                    권한을 확인하세요.
                  </p>
                ))}
            </div>
          )}
          {action.path === "/shipments" && (
            <div className="notice" role="status">
              <strong>
                완제품 LOT → 거래처 → 출하 수량 순서로 확인하세요.
              </strong>
              {values.lot_id ? (
                (() => {
                  const lot = store.lots?.find((l) => l.id === values.lot_id);
                  return (
                    <p>
                      {text(lot?.product_name)} · LOT {text(lot?.code)}
                      <br />
                      현재 재고 {text(lot?.balance)} {text(lot?.unit)} · 가용
                      재고 {text(lot?.available_balance)} {text(lot?.unit)}
                      <br />
                      {lot?.held
                        ? "보류 중입니다. 원료를 포함한 품질 보류를 해제해야 출하할 수 있습니다."
                        : lot?.inspection_result !== "PASS"
                          ? "적합 검사가 필요합니다."
                          : "적합 검사 · 보류 없음"}
                    </p>
                  );
                })()
              ) : (
                <p>사용 중인 완제품 LOT만 선택할 수 있습니다.</p>
              )}
              확정하면 재고가 즉시 차감되고 출하 이력이 저장됩니다. 최종 가능
              여부는 서버가 다시 확인합니다.
            </div>
          )}
          {action.path === "/orders" && (
            <div className="notice">
              발행할 BOM과 생산 수량을 선택하세요. 발행 시 원료 소요량이
              고정됩니다.
              {product && (
                <p>
                  생산 품목: {text(product.code)} · {text(product.name)} / 수량
                  단위: {productUnit}
                </p>
              )}
              {!action.fields.find((f) => f.key === "bom_id")?.options
                ?.length && (
                <p>
                  선택할 발행 BOM이 없습니다. BOM 관리에서 먼저 발행해 주세요.
                </p>
              )}
            </div>
          )}
          {order?.status === "IN_PROGRESS" && (
            <div className="notice" role="status">
              지시 {text(order.quantity)} {productUnit} = 양품 + 손실
              <br />
              현재 합계:{" "}
              {actual !== null && scrap !== null
                ? quantityText(actual + scrap)
                : "수량을 입력하세요"}{" "}
              {productUnit}. 생산 완료 후 산출 LOT가 생성되며 품질 검사가
              필요합니다.
            </div>
          )}
          <div className="form-grid">
            {fields.map((f: Field) => (
              <label className="field" key={f.key}>
                {f.title}
                {f.options ? (
                  <select
                    required={!f.optional}
                    value={values[f.key] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                  >
                    <option value="">선택하세요</option>
                    {f.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                ) : f.note ? (
                  <textarea
                    required={
                      !f.optional ||
                      (f.key === "loss_reason" &&
                        (scrap ?? BigInt(0)) > BigInt(0))
                    }
                    maxLength={1000}
                    value={values[f.key] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                  />
                ) : (
                  <input
                    required={!f.optional}
                    type={f.number ? "number" : "text"}
                    min={f.number ? (f.zero ? "0" : "0.000001") : undefined}
                    max={f.number ? "999999999999.999999" : undefined}
                    step={f.number ? "0.000001" : undefined}
                    maxLength={f.key === "code" ? 40 : 120}
                    pattern={
                      f.key === "code" ? "[a-zA-Z0-9가-힣_\\-]+" : undefined
                    }
                    value={values[f.key] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                  />
                )}
              </label>
            ))}
          </div>
          {inputIssues.length > 0 && (
            <div className="production-validation" role="status">
              <strong>확정 전에 확인해 주세요</strong>
              <ul>
                {inputIssues.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}
          {writable && (
            <p className="muted">
              확정하면 업무 이력이 기록됩니다. 품목 기준 단위와 입력 내용을
              확인해 주세요.
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={onClose}
          >
            닫기
          </button>
          {writable && (
            <button
              className="button primary"
              disabled={busy || inputIssues.length > 0}
            >
              {busy
                ? "처리 중…"
                : order?.status === "RELEASED"
                  ? "자재 투입 확정"
                  : order?.status === "IN_PROGRESS"
                    ? "생산 완료 확정"
                    : "확정"}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
