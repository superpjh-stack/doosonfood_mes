"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, RefreshCw } from "lucide-react";
import { Context } from "./mes-app";
import { Nav } from "@/lib/navigation";
import { Row, PageData, text, date } from "@/lib/api";
import { Badge, Empty, ErrorBox, Heading, Loading, Modal, Notice } from "./ui";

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
type Action = { title: string; path: string; fields: Field[]; order?: Row };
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
  const [store, setStore] = useState<Store>({}),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [notice, setNotice] = useState("");
  const [action, setAction] = useState<Action | null>(null),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [tab, setTab] = useState(config.kind || config.endpoint),
    [trace, setTrace] = useState<Trace | null>(null),
    [selected, setSelected] = useState("");
  const [opener, setOpener] = useState<HTMLElement | null>(null);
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
  }, [ctx, config.endpoint]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);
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
  const inspect = () =>
    open({
      title: "수동 검사 기록",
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
  const ship = () =>
    open({
      title: "출하 확정",
      path: "/shipments",
      fields: [
        { ...code, title: "출하 번호" },
        lots,
        {
          key: "customer_id",
          title: "거래처",
          options: options("customers", (r) => r.active === true),
        },
        quantity,
      ],
    });
  const rows = (store[tab === "receipts" ? "movements" : tab] || [])
    .filter((r) => tab !== "receipts" || r.kind === "RECEIPT")
    .filter((r) =>
      JSON.stringify(r).toLowerCase().includes(query.toLowerCase()),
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
      {config.endpoint === "orders" && (
        <div className="notice">
          지시 수량 1 기준으로 BOM 소요량을 계산합니다. 발행 → 자재 일괄 투입 →
          지시 수량 생산 완료 순서로 처리합니다.
        </div>
      )}
      {loading ? (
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
              <Empty message="LOT를 선택하면 원료와 산출·출하 경로를 확인할 수 있습니다." />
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
                <button className="button primary" onClick={createOrder}>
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
                    <button className="button primary" onClick={inspect}>
                      검사 기록
                    </button>
                  </>
                )}
              {config.endpoint === "shipments" && ctx.can("shipping.write") && (
                <button className="button primary" onClick={ship}>
                  <Plus size={16} />
                  출하 확정
                </button>
              )}
            </div>
          </div>
          <div className="ops-toolbar">
            <input
              aria-label="업무 검색"
              placeholder="번호·품목·내용 검색"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
            <span>{rows.length}건</span>
          </div>
          {!rows.length ? (
            <Empty />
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
                            소요량·처리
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
            setAction(null);
            setNotice(
              "처리가 완료되었습니다. 재고와 업무 이력을 반영했습니다.",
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
        : {},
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
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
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
              <h3>발행 시 고정한 소요량</h3>
              <ul>
                {snapshot.map((i) => (
                  <li key={i.product_id}>
                    {i.code} · {i.name}: {i.quantity} {units(i.unit_id)}
                  </li>
                ))}
              </ul>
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
                          <option key={l.id} value={l.id}>
                            {text(l.code)} · {text(l.product_name)} ·{" "}
                            {text(l.balance)} {text(l.unit)}
                            {l.held ? " · 보류" : ""}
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
                    required={!f.optional}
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
            <button className="button primary" disabled={busy}>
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
