"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plus, Printer, RefreshCw, Search, ArrowRight } from "lucide-react";
import { Context } from "./mes-app";
import { Row, PageData, text, date, label } from "@/lib/api";
import { Nav } from "@/lib/navigation";
import { Badge, Empty, ErrorBox, Heading, Loading, Modal, Notice } from "./ui";

type Field = {
  key: string;
  label: string;
  type: string;
  required: boolean;
  options: string[] | null;
  source: string | null;
};
type Spec = {
  kind: string;
  title: string;
  permission: string;
  fields: Field[];
  actions: string[];
  description: string;
};
type BusinessRow = Row & {
  code: string;
  title: string;
  version: number;
  revision: number;
  status: string;
  data: Record<string, string>;
  result: Record<string, unknown>;
};
type Option = { id: string; label: string; active: boolean; status?: string };
type Options = Record<string, Option[]>;
type Metric = {
  label: string;
  value: string;
  unit: string;
  basis: string;
  target?: string;
};
type Report = {
  view: string;
  start_date: string;
  end_date: string;
  generated_at: string;
  summary: Metric[];
  items: Record<string, string>[];
  notice: string;
  evidence: Record<string, string[]>;
};
const actionNames: Record<string, string> = {
  approve: "확정",
  close: "종결",
  cancel: "초안 취소",
  revise: "새 개정",
  receive: "입고 처리",
  ship: "출하 처리",
  launch: "작업지시 생성",
  release: "할당 해제",
  analyze: "집계 실행",
};
const valueNames: Record<string, string> = {
  ACTIVE: "확정",
  CLOSED: "종결",
  CANCELLED: "취소",
  RETIRED: "이전 개정",
  LOCAL_AGGREGATE: "로컬 근거 기반 집계",
  REMOTE: "원격 AI 참고 요약",
  MINOR: "경미",
  MAJOR: "중대",
  CRITICAL: "심각",
  TRAINING: "교육",
  RECALL_DRILL: "회수 훈련",
  VALIDATION: "검증",
  PRODUCTION: "생산",
  QUALITY: "품질",
  INVENTORY: "재고",
  SHIPPING: "출하",
  DOWNTIME: "비가동",
  DAILY: "일일",
  WEEKLY: "주간",
  WORK_ORDER_COMPLETION: "작업지시 완료율 (%)",
  INSPECTION_PASS: "검사 적합률 (%)",
  SHIPMENT_COUNT: "출하 건수",
  HTTP_JSON: "HTTP JSON 수집",
  MANUAL: "수동 입력",
};
const pretty = (value: unknown) => valueNames[text(value)] || label(value);
async function mutate<T>(
  ctx: Context,
  path: string,
  method: string,
  data: unknown,
) {
  const storage =
    "mes-business:" +
    ctx.me.id +
    ":" +
    ctx.site.id +
    ":" +
    method +
    ":" +
    path +
    ":" +
    JSON.stringify(data);
  const key = sessionStorage.getItem(storage) || crypto.randomUUID();
  sessionStorage.setItem(storage, key);
  const result = await ctx.request<T>(path, method, data, key);
  sessionStorage.removeItem(storage);
  return result;
}
function useLoad(load: () => Promise<void>) {
  useEffect(() => {
    let stopped = false;
    void Promise.resolve().then(() => {
      if (!stopped) return load();
    });
    return () => {
      stopped = true;
    };
  }, [load]);
}
export function BusinessPage({ ctx, config }: { ctx: Context; config: Nav }) {
  const router = useRouter(),
    pathname = usePathname(),
    search = useSearchParams();
  const query = search.get("q") || "",
    status = search.get("status") || "",
    page = Math.max(1, Number(search.get("page")) || 1);
  const [input, setInput] = useState(query),
    [spec, setSpec] = useState<Spec | null>(null),
    [data, setData] = useState<PageData | null>(null),
    [options, setOptions] = useState<Options>({}),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{
      row: BusinessRow | null;
      opener: HTMLElement | null;
    } | null>(null),
    [detail, setDetail] = useState<BusinessRow | null>(null),
    [action, setAction] = useState<{ name: string; row: BusinessRow } | null>(
      null,
    );
  const kind = config.business!;
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, result] = await Promise.all([
        ctx.request<{ items: Spec[] }>("/business/catalog"),
        ctx.request<PageData>(
          `/business/records/${kind}?q=${encodeURIComponent(query)}&status=${status}&page=${page}`,
        ),
      ]);
      const contract = catalog.items.find((s) => s.kind === kind);
      if (!contract) throw new Error("이 업무에 접근할 권한이 없습니다.");
      setSpec(contract);
      setData(result);
      const sources = new Set(
        contract.fields.map((f) => f.source).filter((s): s is string => !!s),
      );
      if (kind === "purchase") sources.add("warehouses");
      if (kind === "sales") sources.add("lots");
      const entries = await Promise.all(
        [...sources].map(async (source) => {
          const rows: Option[] = [];
          for (let page = 1; ; page++) {
            const p = await ctx.request<{ items: Option[]; total: number }>(
              `/business/options/${kind}/${source}?page=${page}`,
            );
            rows.push(...p.items);
            if (rows.length >= p.total) break;
          }
          return [source, rows] as const;
        }),
      );
      setOptions(Object.fromEntries(entries));
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [ctx, kind, query, status, page]);
  useLoad(load);
  const change = (values: Record<string, string>) => {
    const params = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(values)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    router.push(pathname + "?" + params);
  };
  const display = (field: Field, value: unknown) =>
    field.source
      ? options[field.source]?.find((o) => o.id === value)?.label ||
        "참조 정보 없음"
      : pretty(value);
  const write = spec && ctx.can(spec.permission + ".write");
  function allowed(row: BusinessRow) {
    return (
      spec?.actions.filter((a) =>
        a === "revise"
          ? ["ACTIVE", "CLOSED", "RETIRED"].includes(row.status)
          : ["approve", "cancel", "analyze"].includes(a)
            ? row.status === "DRAFT"
            : row.status === "ACTIVE",
      ) || []
    );
  }
  return (
    <>
      <Heading
        title={config.title}
        description={config.subtitle}
        action={
          <div className="ops-actions">
            <button
              className="secondary"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw size={16} />
              새로고침
            </button>
            {write && (
              <button
                className="primary"
                disabled={loading}
                onClick={() =>
                  setEditor({
                    row: null,
                    opener: document.activeElement as HTMLElement,
                  })
                }
              >
                <Plus size={16} />
                등록
              </button>
            )}
          </div>
        }
      />
      {spec?.description && <div className="notice">{spec.description}</div>}
      <ErrorBox error={error} retry={() => void load()} />
      {notice && <Notice>{notice}</Notice>}
      <section className="panel directory">
        <form
          className="ops-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            change({ q: input, page: "1" });
          }}
        >
          <div className="ops-actions">
            <input
              aria-label="번호·제목 검색"
              placeholder="번호·제목 검색"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button className="secondary">
              <Search size={15} />
              검색
            </button>
          </div>
          <select
            aria-label="업무 상태"
            value={status}
            onChange={(e) => change({ status: e.target.value, page: "1" })}
          >
            <option value="">전체 상태</option>
            {["DRAFT", "ACTIVE", "CLOSED", "CANCELLED", "RETIRED"].map((s) => (
              <option key={s} value={s}>
                {pretty(s)}
              </option>
            ))}
          </select>
        </form>
        {loading ? (
          <Loading />
        ) : !data?.items.length ? (
          <Empty />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>번호·제목</th>
                  <th>개정</th>
                  {spec?.fields.slice(0, 3).map((f) => (
                    <th key={f.key}>{f.label}</th>
                  ))}
                  <th>상태</th>
                  <th>수정 시각</th>
                  <th>처리</th>
                </tr>
              </thead>
              <tbody>
                {(data.items as BusinessRow[]).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => setDetail(r)}
                      >
                        {r.code}
                      </button>
                      <div>{r.title}</div>
                    </td>
                    <td>Rev {r.revision}</td>
                    {spec?.fields.slice(0, 3).map((f) => (
                      <td key={f.key}>{display(f, r.data[f.key])}</td>
                    ))}
                    <td>
                      <Badge value={r.status} />
                    </td>
                    <td>{date(r.updated_at)}</td>
                    <td>
                      <div className="ops-actions">
                        {write && r.status === "DRAFT" && (
                          <button
                            className="text-button"
                            onClick={() =>
                              setEditor({
                                row: r,
                                opener: document.activeElement as HTMLElement,
                              })
                            }
                          >
                            수정
                          </button>
                        )}
                        {write &&
                          allowed(r).map((a) => (
                            <button
                              key={a}
                              className="text-button"
                              onClick={() => setAction({ name: a, row: r })}
                            >
                              {actionNames[a]}
                            </button>
                          ))}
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
            총 {data?.total || 0}건 · {page}페이지
          </span>
          <div className="ops-actions">
            <button
              className="secondary"
              disabled={page <= 1}
              onClick={() => change({ page: String(page - 1) })}
            >
              이전
            </button>
            <button
              className="secondary"
              disabled={page * 20 >= (data?.total || 0)}
              onClick={() => change({ page: String(page + 1) })}
            >
              다음
            </button>
          </div>
        </div>
      </section>
      {editor && spec && (
        <RecordEditor
          ctx={ctx}
          spec={spec}
          options={options}
          row={editor.row}
          opener={editor.opener}
          onClose={() => setEditor(null)}
          onSaved={async () => {
            setEditor(null);
            setNotice("업무 기록을 저장했습니다.");
            await load();
          }}
        />
      )}
      {action && spec && (
        <ActionDialog
          ctx={ctx}
          spec={spec}
          options={options}
          action={action}
          onClose={() => setAction(null)}
          onSaved={async (result) => {
            setAction(null);
            setNotice("업무 처리를 완료했습니다.");
            await load();
            if (result.status === "DRAFT")
              setEditor({ row: result, opener: null });
            else setDetail(result);
          }}
        />
      )}
      {detail && spec && (
        <Modal
          title={`${detail.code} · ${detail.title}`}
          onClose={() => setDetail(null)}
        >
          <div className="modal-body business-detail">
            <div className="ops-toolbar">
              <Badge value={detail.status} />
              <span>Rev {detail.revision}</span>
              <button className="secondary" onClick={() => window.print()}>
                <Printer size={16} />
                인쇄
              </button>
            </div>
            <dl>
              {spec.fields.map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>{display(f, detail.data[f.key])}</dd>
                </div>
              ))}
            </dl>
            <Outcome result={detail.result} />
            <p>
              작성 {date(detail.created_at)} · 변경 {date(detail.updated_at)}
            </p>
          </div>
          <div className="modal-footer">
            <button className="secondary" onClick={() => setDetail(null)}>
              닫기
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function Inputs({
  fields,
  values,
  setValues,
  options,
}: {
  fields: Field[];
  values: Record<string, string>;
  setValues: (v: Record<string, string>) => void;
  options: Options;
}) {
  return (
    <div className="form-grid">
      {fields.map((f) => (
        <label
          className={`field ${f.type === "textarea" ? "full" : ""}`}
          key={f.key}
        >
          {f.label}
          {f.required && <span className="sr-only">필수</span>}
          {f.source || f.options ? (
            <select
              aria-label={f.label}
              required={f.required}
              value={values[f.key] || ""}
              onChange={(e) =>
                setValues({ ...values, [f.key]: e.target.value })
              }
            >
              <option value="">선택하세요</option>
              {f.source
                ? (options[f.source] || []).map((o) => (
                    <option
                      key={o.id}
                      value={o.id}
                      disabled={
                        !o.active ||
                        (!!o.status &&
                          ![
                            "ACTIVE",
                            "PUBLISHED",
                            "RELEASED",
                            "IN_PROGRESS",
                            "COMPLETED",
                          ].includes(o.status))
                      }
                    >
                      {o.label}
                      {o.status ? " · " + pretty(o.status) : ""}
                    </option>
                  ))
                : f.options?.map((o) => (
                    <option key={o} value={o}>
                      {pretty(o)}
                    </option>
                  ))}
            </select>
          ) : f.type === "textarea" ? (
            <textarea
              aria-label={f.label}
              required={f.required}
              maxLength={10000}
              value={values[f.key] || ""}
              onChange={(e) =>
                setValues({ ...values, [f.key]: e.target.value })
              }
            />
          ) : (
            <input
              aria-label={f.label}
              required={f.required}
              type={
                f.type === "date"
                  ? "date"
                  : ["decimal", "number", "integer"].includes(f.type)
                    ? "number"
                    : "text"
              }
              min={
                f.type === "decimal"
                  ? "0.000001"
                  : f.type === "integer"
                    ? "0"
                    : undefined
              }
              step={
                f.type === "integer"
                  ? "1"
                  : ["number", "decimal"].includes(f.type)
                    ? "0.000001"
                    : undefined
              }
              maxLength={500}
              value={values[f.key] || ""}
              onChange={(e) =>
                setValues({ ...values, [f.key]: e.target.value })
              }
            />
          )}
        </label>
      ))}
    </div>
  );
}
function RecordEditor({
  ctx,
  spec,
  row,
  options,
  opener,
  onClose,
  onSaved,
}: {
  ctx: Context;
  spec: Spec;
  row: BusinessRow | null;
  options: Options;
  opener: HTMLElement | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [code, setCode] = useState(row?.code || ""),
    [title, setTitle] = useState(row?.title || ""),
    [values, setValues] = useState<Record<string, string>>(row?.data || {}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<Error | null>(null);
  const pending = useRef(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await mutate(
        ctx,
        "/business/records/" + spec.kind + (row ? "/" + row.id : ""),
        row ? "PATCH" : "POST",
        row
          ? { title, data: values, version: row.version }
          : { code, title, data: values },
      );
      await onSaved();
    } catch (e) {
      setError(e as Error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`${spec.title} ${row ? "수정" : "등록"}`}
      onClose={() => {
        if (!busy) onClose();
      }}
      returnFocus={opener}
    >
      <form onSubmit={save}>
        <div className="modal-body">
          <ErrorBox error={error} />
          <div className="form-grid">
            <label>
              번호
              <input
                aria-label="번호"
                required
                maxLength={40}
                pattern="[A-Za-z0-9가-힣_\-]+"
                readOnly={!!row}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <label>
              제목
              <input
                aria-label="제목"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
          </div>
          <Inputs
            fields={spec.fields}
            values={values}
            setValues={setValues}
            options={options}
          />
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            취소
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "저장 중…" : "저장"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function ActionDialog({
  ctx,
  spec,
  options,
  action,
  onClose,
  onSaved,
}: {
  ctx: Context;
  spec: Spec;
  options: Options;
  action: { name: string; row: BusinessRow };
  onClose: () => void;
  onSaved: (row: BusinessRow) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<Error | null>(null);
  const pending = useRef(false);
  const fields: Field[] = [];
  const add = (
    key: string,
    label: string,
    type = "text",
    source: string | null = null,
  ) => fields.push({ key, label, type, source, required: true, options: null });
  if (["close", "cancel"].includes(action.name))
    add("reason", "처리 사유·검증 근거", "textarea");
  if (action.name === "receive") {
    add("lot_code", "신규 LOT 번호");
    if (spec.kind === "purchase")
      add("warehouse_id", "입고 창고", "reference", "warehouses");
  }
  if (action.name === "ship") add("lot_id", "출하 LOT", "reference", "lots");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await mutate<BusinessRow>(
        ctx,
        `/business/records/${spec.kind}/${action.row.id}/actions`,
        "POST",
        { version: action.row.version, action: action.name, ...values },
      );
      await onSaved(result);
    } catch (e) {
      setError(e as Error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={actionNames[action.name]}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          <ErrorBox error={error} />
          <h3>
            {action.row.code} · {action.row.title}
          </h3>
          <p>
            {action.name === "approve"
              ? "확정 후 본문을 직접 수정할 수 없습니다. 입력 내용과 참조 기준을 확인하세요."
              : action.name === "receive" || action.name === "ship"
                ? "수량 전부를 처리하고 재고 원장에 반영합니다."
                : action.name === "analyze"
                  ? "선택 기간의 집계와 근거를 기록합니다. AI 설정이 원격 모드이면 질문과 집계 수치를 지정된 공급자에게 전송합니다."
                  : "처리 결과와 감사 이력이 저장됩니다."}
          </p>
          <Inputs
            fields={fields}
            values={values}
            setValues={setValues}
            options={options}
          />
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            취소
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "처리 중…" : "처리 확정"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Outcome({ result }: { result: Record<string, unknown> }) {
  const summary = result.summary as Metric[] | undefined;
  return (
    <>
      {summary && <Metrics metrics={summary} />}
      <div className="outcome">
        {typeof result.text === "string" && <pre>{result.text}</pre>}
        {[
          "lot_code",
          "order_code",
          "shipment_code",
          "quantity",
          "inspection_result",
          "reason",
          "closure",
        ]
          .filter((k) => result[k] !== undefined)
          .map((k) => (
            <p key={k}>
              <strong>
                {
                  {
                    lot_code: "LOT",
                    order_code: "작업지시",
                    shipment_code: "출하",
                    quantity: "처리 수량",
                    inspection_result: "기준 비교 판정",
                    reason: "사유",
                    closure: "종결 근거",
                  }[k]
                }
              </strong>{" "}
              {pretty(result[k])}
            </p>
          ))}
        {typeof result.order_id === "string" && (
          <Link href="/production" className="text-button">
            생산 작업지시로 이동 <ArrowRight size={14} />
          </Link>
        )}
        {typeof result.lot_id === "string" && (
          <Link href="/inventory" className="text-button">
            LOT 재고 확인 <ArrowRight size={14} />
          </Link>
        )}
      </div>
      {result.evidence && (
        <details>
          <summary>집계 근거 건수</summary>
          {Object.entries(result.evidence as Record<string, string[]>).map(
            ([key, ids]) => (
              <p key={key}>
                {{
                  movement_ids: "재고 거래",
                  inspection_ids: "검사 기록",
                  shipment_ids: "출하",
                  order_ids: "작업지시",
                }[key] || key}
                : {ids.length}건
              </p>
            ),
          )}
        </details>
      )}
    </>
  );
}
function Metrics({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="business-metrics">
      {metrics.map((m) => (
        <div key={m.label}>
          <span>{m.label}</span>
          <strong>
            {m.value}
            <small>{m.unit}</small>
          </strong>
          <p>{m.basis}</p>
          {m.target !== undefined && (
            <p>
              목표 {m.target} {m.unit}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
export function ReportPage({ ctx, config }: { ctx: Context; config: Nav }) {
  const [today] = useState(() =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }),
  );
  const [start, setStart] = useState(() =>
      config.view === "daily"
        ? today
        : new Date(
            Date.now() - (config.view === "weekly" ? 6 : 30) * 86400000,
          ).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }),
    ),
    [end, setEnd] = useState(today),
    [data, setData] = useState<Report | null>(null),
    [error, setError] = useState<Error | null>(null),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [eventOpen, setEventOpen] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(
        await ctx.request<Report>(
          `/business/reports/${config.view}?start_date=${start}&end_date=${end}`,
        ),
      );
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [ctx, config.view, start, end]);
  useLoad(load);
  const rows = (data?.items || []).filter((r) =>
    Object.values(r).some((v) =>
      text(v).toLowerCase().includes(query.toLowerCase()),
    ),
  );
  const columns = Object.keys(rows[0] || {}).filter((k) => k !== "id");
  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const stamp = crypto.randomUUID().slice(0, 8);
      const record = await mutate<BusinessRow>(
        ctx,
        "/business/records/report",
        "POST",
        {
          code: "REPORT-" + stamp,
          title: (config.view === "daily" ? "일일" : "주간") + " 리포트 " + end,
          data: {
            period: config.view === "daily" ? "DAILY" : "WEEKLY",
            start_date: start,
            end_date: end,
            purpose: "기간 업무 실적 검토",
          },
        },
      );
      await mutate(
        ctx,
        `/business/records/report/${record.id}/actions`,
        "POST",
        { action: "analyze", version: record.version },
      );
      setNotice("근거를 포함한 기간 리포트를 저장했습니다.");
      await load();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="business-report">
      {eventOpen && (
        <EventDialog
          ctx={ctx}
          onClose={() => setEventOpen(false)}
          onDone={async () => {
            setEventOpen(false);
            setNotice("수집 이벤트 처리 결과를 반영했습니다.");
            await load();
          }}
        />
      )}
      <Heading
        title={config.title}
        description={config.subtitle}
        action={
          <div className="ops-actions">
            <button
              className="secondary"
              disabled={loading}
              onClick={() => void load()}
            >
              <RefreshCw size={16} />
              조회
            </button>
            {config.view === "telemetry" && ctx.can("equipment.write") && (
              <button className="primary" onClick={() => setEventOpen(true)}>
                수집 이벤트 등록
              </button>
            )}
            <button
              className="secondary"
              disabled={!data}
              onClick={() => window.print()}
            >
              <Printer size={16} />
              인쇄
            </button>
            {["daily", "weekly"].includes(config.view || "") &&
              ctx.can("analytics.write") && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void generate()}
                >
                  리포트 생성·저장
                </button>
              )}
          </div>
        }
      />
      <form
        className="panel ops-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label>
          시작일
          <input
            aria-label="시작일"
            type="date"
            value={start}
            max={end}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          종료일
          <input
            aria-label="종료일"
            type="date"
            value={end}
            min={start}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <label>
          결과 검색
          <input
            aria-label="결과 검색"
            placeholder="번호·품목·설비 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </form>
      <ErrorBox error={error} retry={() => void load()} />
      {notice && <Notice>{notice}</Notice>}
      {loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <div className="notice">{data.notice}</div>
            <Metrics metrics={data.summary} />
            <section className="panel">
              <div className="ops-toolbar">
                <h2>조회 결과</h2>
                <span>
                  {rows.length}건 · {date(data.generated_at)}
                </span>
              </div>
              {!rows.length ? (
                <Empty message="선택 조건에 등록된 업무 데이터가 없습니다." />
              ) : config.view === "calendar" ? (
                <div className="calendar-list">
                  {rows.map((r) => (
                    <article key={r.id}>
                      <time>{r["날짜"]}</time>
                      <strong>
                        {r["번호"]} · {r["제목"]}
                      </strong>
                      <span>{pretty(r["상태"])}</span>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        {columns.map((c) => (
                          <th key={c}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={r.id || i}>
                          {columns.map((c) => (
                            <td
                              key={c}
                              className={c === "결과" ? "report-text" : ""}
                            >
                              {pretty(r[c])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <details className="ops-section">
                <summary>집계 근거</summary>
                {Object.entries(data.evidence).map(([key, ids]) => (
                  <p key={key}>
                    {
                      {
                        movement_ids: "기간 재고 거래",
                        inspection_ids: "기간 검사 기록",
                        shipment_ids: "기간 출하",
                        order_ids: "전체 작업지시",
                      }[key]
                    }{" "}
                    {ids.length}건
                  </p>
                ))}
              </details>
            </section>
          </>
        )
      )}
    </section>
  );
}

export function SiteNotice({ ctx }: { ctx: Context }) {
  const [value, setValue] = useState<{
    notice: string;
    site_label: string;
    company_name: string;
  } | null>(null);
  const load = useCallback(async () => {
    try {
      setValue(await ctx.request("/business/appearance"));
    } catch {
      setValue(null);
    }
  }, [ctx]);
  useLoad(load);
  return value?.notice ? (
    <div className="notice">
      <strong>{value.site_label || value.company_name || ctx.site.name}</strong>{" "}
      · {value.notice}
    </div>
  ) : null;
}
function EventDialog({
  ctx,
  onClose,
  onDone,
}: {
  ctx: Context;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [options, setOptions] = useState<Options>({}),
    [values, setValues] = useState<Record<string, string>>({
      event_key: crypto.randomUUID(),
      observed_at: new Date().toISOString(),
    }),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const load = useCallback(async () => {
    try {
      setOptions(await ctx.request("/business/equipment-options"));
    } catch (e) {
      setError(e as Error);
    }
  }, [ctx]);
  useLoad(load);
  const fields: Field[] = [
    {
      key: "equipment_id",
      label: "설비",
      type: "reference",
      source: "equipment",
      required: true,
      options: null,
    },
    {
      key: "gateway_id",
      label: "게이트웨이",
      type: "reference",
      source: "gateway",
      required: true,
      options: null,
    },
    {
      key: "event_key",
      label: "이벤트 식별키",
      type: "text",
      source: null,
      required: true,
      options: null,
    },
    {
      key: "observed_at",
      label: "관측 시각 (시간대 포함 ISO)",
      type: "text",
      source: null,
      required: true,
      options: null,
    },
    {
      key: "counter",
      label: "누적 카운터",
      type: "integer",
      source: null,
      required: true,
      options: null,
    },
    {
      key: "status",
      label: "장비 상태",
      type: "select",
      source: null,
      required: true,
      options: ["RUNNING", "IDLE", "STOPPED", "FAULT"],
    },
  ];
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await mutate(ctx, "/business/equipment-events", "POST", {
        ...values,
        counter: Number(values.counter),
      });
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
      title="수집 이벤트 등록"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          <p>
            수동으로 확인한 장비 이벤트를 입력합니다. 역순·카운터 감소는
            보류되고 재고를 변경하지 않습니다.
          </p>
          <ErrorBox error={error} />
          <Inputs
            fields={fields}
            values={values}
            setValues={setValues}
            options={options}
          />
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            취소
          </button>
          <button className="primary" disabled={busy}>
            수집 기록 저장
          </button>
        </div>
      </form>
    </Modal>
  );
}
