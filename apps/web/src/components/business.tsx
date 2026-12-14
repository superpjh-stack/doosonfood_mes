"use client";
import { MasterOverview, masterGuides } from "./master-overview";
import { allRows } from "./directory";
import { ReturnsManagement } from "./returns-management";
import { PurchaseManagement } from "./purchase-management";
import { EquipmentMaintenance } from "./equipment-maintenance";
import { KpiManagement, kpiNames } from "./kpi-management";
import { XrayManagement } from "./xray-management";
import { QualityManagement } from "./quality-management";
import { PlanManagement } from "./plan-management";
import { SalesManagement } from "./sales-management";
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
export type BusinessRow = Row & {
  code: string;
  title: string;
  version: number;
  revision: number;
  status: string;
  data: Record<string, string>;
  result: Record<string, unknown>;
};
type Option = {
  quantity?: string;
  id: string;
  label: string;
  active: boolean;
  status?: string;
};
export type Options = Record<string, Option[]>;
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
  HOURLY_PRODUCTION: "시간당 생산량 (개/시간)",
  PROCESS_DEFECT_RATE: "공정 불량률 (%)",
  HTTP_JSON: "HTTP JSON 수집",
  MANUAL: "수동 입력",
};
const pretty = (value: unknown) => valueNames[text(value)] || label(value);
export async function mutate<T>(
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
  const [overview, setOverview] = useState<Row[] | null>(null);
  const popPurchase = kind === "purchase" && search.get("menu") === "plan-47";
  const isMaster = ["document", "standard", "equipment"].includes(kind);
  const OrderManagement = popPurchase
    ? PurchaseManagement
    : kind === "plan"
      ? PlanManagement
      : SalesManagement;
  const isReport = kind === "report";
  const reportStatus = (value: string) =>
    ({ DRAFT: "집계 대기", CLOSED: "집계 완료", CANCELLED: "취소" })[value] ||
    pretty(value);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, result] = await Promise.all([
        ctx.request<{ items: Spec[] }>("/business/catalog"),
        [
          "sales",
          "returns",
          "plan",
          "process_log",
          "ncr",
          "xray",
          "kpi",
          "check",
          "maintenance",
        ].includes(kind) || popPurchase
          ? (async () => {
              const items: Row[] = [];
              for (let p = 1; ; p++) {
                const result = await ctx.request<PageData>(
                  `/business/records/${kind}?page=${p}&page_size=100`,
                );
                items.push(...result.items);
                if (!result.total || items.length >= result.total)
                  return { items, total: items.length };
              }
            })()
          : ctx.request<PageData>(
              `/business/records/${kind}?q=${encodeURIComponent(query)}&status=${status}&page=${page}`,
            ),
      ]);
      const contract = catalog.items.find((s) => s.kind === kind);
      if (!contract) throw new Error("이 업무에 접근할 권한이 없습니다.");
      setSpec(contract);
      setData(result);
      if (isMaster)
        setOverview(await allRows(ctx, `/business/records/${kind}`));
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
  }, [ctx, kind, query, status, page, isMaster, popPurchase]);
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
            {write &&
              !(kind === "xray" && search.get("menu") === "plan-27") &&
              !["plan-40", "plan-42"].includes(search.get("menu") || "") && (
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
                  {isReport
                    ? "새 리포트 작성"
                    : popPurchase
                      ? "새 발주 등록"
                      : kind === "sales"
                        ? "새 수주 등록"
                        : kind === "check"
                          ? "설비 점검 등록"
                          : kind === "maintenance"
                            ? "설비 이상·보전 등록"
                            : kind === "kpi"
                              ? "KPI 목표 등록"
                              : kind === "xray"
                                ? "X-Ray 검사 등록"
                                : kind === "process_log"
                                  ? "공정 기록 등록"
                                  : kind === "ncr"
                                    ? "품질이슈 등록"
                                    : kind === "plan"
                                      ? "새 생산계획 등록"
                                      : kind === "returns"
                                        ? "새 반품 접수"
                                        : isMaster
                                          ? `${masterGuides[kind].name} 등록`
                                          : "등록"}
                </button>
              )}
          </div>
        }
      />
      {isMaster && (
        <MasterOverview
          kind={kind}
          rows={overview}
          loading={loading || !!error}
          selected={status}
          onSelect={(value) => change({ status: value, page: "1" })}
        />
      )}
      {isReport ? (
        <div className="report-workflow" aria-label="리포트 작성 순서">
          <div>
            <strong>1. 기간 선택</strong>
            <p>일일·주간 보고 기간과 목적을 입력합니다.</p>
          </div>
          <div>
            <strong>2. 집계 실행</strong>
            <p>저장한 초안에서 실적과 근거를 집계합니다.</p>
          </div>
          <div>
            <strong>3. 결과 확인</strong>
            <p>완료된 리포트를 열어 검토하고 인쇄합니다.</p>
          </div>
        </div>
      ) : (
        spec?.description && <div className="notice">{spec.description}</div>
      )}
      <ErrorBox error={error} retry={() => void load()} />
      {notice && <Notice>{notice}</Notice>}
      {kind === "returns" ? (
        loading ? (
          <Loading />
        ) : (
          !error && (
            <ReturnsManagement
              rows={(data?.items || []) as BusinessRow[]}
              options={options}
              write={!!write}
              canTrace={ctx.can("lot.read")}
              initialQuery={query}
              initialStatus={status}
              onDetail={setDetail}
              onEdit={(row) =>
                setEditor({
                  row,
                  opener: document.activeElement as HTMLElement,
                })
              }
              onAction={(name, row) => setAction({ name, row })}
            />
          )
        )
      ) : kind === "sales" || kind === "plan" || popPurchase ? (
        loading ? (
          <Loading />
        ) : (
          !error && (
            <OrderManagement
              rows={(data?.items || []) as BusinessRow[]}
              options={options}
              write={!!write}
              initialQuery={query}
              initialStatus={status}
              onDetail={setDetail}
              onEdit={(row) =>
                setEditor({
                  row,
                  opener: document.activeElement as HTMLElement,
                })
              }
              onAction={(name, row) => setAction({ name, row })}
            />
          )
        )
      ) : kind === "check" || kind === "maintenance" ? (
        loading ? (
          <Loading />
        ) : (
          !error && (
            <EquipmentMaintenance
              rows={(data?.items || []) as BusinessRow[]}
              options={options}
              maintenance={kind === "maintenance"}
              history={["plan-40", "plan-42"].includes(
                search.get("menu") || "",
              )}
              write={!!write}
              initialQuery={query}
              onDetail={setDetail}
              onEdit={(row) =>
                setEditor({
                  row,
                  opener: document.activeElement as HTMLElement,
                })
              }
              onAction={(name, row) => setAction({ name, row })}
            />
          )
        )
      ) : kind === "kpi" ? (
        loading ? (
          <Loading />
        ) : (
          !error && (
            <KpiManagement
              rows={(data?.items || []) as BusinessRow[]}
              write={!!write}
              onDetail={setDetail}
              onEdit={(row) =>
                setEditor({
                  row,
                  opener: document.activeElement as HTMLElement,
                })
              }
              onAction={(name, row) => setAction({ name, row })}
            />
          )
        )
      ) : kind === "xray" ? (
        loading ? (
          <Loading />
        ) : (
          !error && (
            <XrayManagement
              rows={(data?.items || []) as BusinessRow[]}
              options={options}
              history={search.get("menu") === "plan-27"}
              write={!!write}
              trace={ctx.can("lot.read")}
              onDetail={setDetail}
              onEdit={(row) =>
                setEditor({
                  row,
                  opener: document.activeElement as HTMLElement,
                })
              }
              onAction={(name, row) => setAction({ name, row })}
            />
          )
        )
      ) : kind === "process_log" || kind === "ncr" ? (
        loading ? (
          <Loading />
        ) : (
          !error && (
            <QualityManagement
              rows={(data?.items || []) as BusinessRow[]}
              options={options}
              issue={kind === "ncr"}
              history={search.get("menu") === "plan-24"}
              write={!!write}
              trace={ctx.can("lot.read")}
              initialQuery={query}
              initialStatus={status}
              onDetail={setDetail}
              onEdit={(row) =>
                setEditor({
                  row,
                  opener: document.activeElement as HTMLElement,
                })
              }
              onAction={(name, row) => setAction({ name, row })}
            />
          )
        )
      ) : (
        <section
          className={`panel directory ${isReport ? "periodic-reports" : ""}`}
        >
          {isReport && (
            <div className="report-list-heading">
              <h2>저장된 리포트</h2>
              <span>조회 조건에 맞는 리포트 {data?.total || 0}건</span>
            </div>
          )}
          {isReport && (
            <div className="report-status-tabs" aria-label="리포트 상태 필터">
              {[
                ["", "전체"],
                ["DRAFT", "집계 대기"],
                ["CLOSED", "집계 완료"],
                ["CANCELLED", "취소"],
              ].map(([value, name]) => (
                <button
                  key={value}
                  type="button"
                  className={status === value ? "primary" : "secondary"}
                  aria-pressed={status === value}
                  onClick={() => change({ status: value, page: "1" })}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          <form
            className="ops-toolbar page-search-toolbar"
            onSubmit={(e) => {
              e.preventDefault();
              change({ q: input, page: "1" });
            }}
          >
            {!isReport && (
              <select
                aria-label="업무 상태"
                value={status}
                onChange={(e) => change({ status: e.target.value, page: "1" })}
              >
                <option value="">전체 상태</option>
                {(isReport
                  ? ["DRAFT", "CLOSED", "CANCELLED"]
                  : ["DRAFT", "ACTIVE", "CLOSED", "CANCELLED", "RETIRED"]
                ).map((s) => (
                  <option key={s} value={s}>
                    {isReport ? reportStatus(s) : pretty(s)}
                  </option>
                ))}
              </select>
            )}
            <div className="ops-actions page-search-controls">
              <input
                aria-label="번호·제목 검색"
                placeholder="번호·제목 검색"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              {(query || status || input) && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setInput("");
                    change({ q: "", status: "", page: "1" });
                  }}
                >
                  검색 초기화
                </button>
              )}
              <button className="secondary">
                <Search size={15} />
                검색
              </button>
            </div>
          </form>
          {loading ? (
            <Loading />
          ) : !data?.items.length ? (
            <Empty
              message={
                query || status
                  ? "검색 조건에 맞는 결과가 없습니다."
                  : `${config.title} 기록이 아직 없습니다.`
              }
              hint={
                query || status
                  ? "검색 초기화를 눌러 전체 상태의 기록을 확인하세요."
                  : isReport
                    ? "‘새 리포트 작성’에서 기간을 선택하세요. 초안을 저장한 뒤 집계를 실행하면 결과를 확인할 수 있습니다."
                    : "화면 상단의 등록 버튼에서 첫 기록을 작성하세요. 저장한 기록은 목록에서 다시 확인할 수 있습니다."
              }
            />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>번호·제목</th>
                    {!isReport && <th>개정</th>}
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
                      {!isReport && <td>Rev {r.revision}</td>}
                      {spec?.fields.slice(0, 3).map((f) => (
                        <td key={f.key}>{display(f, r.data[f.key])}</td>
                      ))}
                      <td>
                        {isReport ? (
                          <span
                            className={`report-state state-${r.status.toLowerCase()}`}
                          >
                            {reportStatus(r.status)}
                          </span>
                        ) : (
                          <Badge value={r.status} />
                        )}
                      </td>
                      <td>{date(r.updated_at)}</td>
                      <td>
                        <div className="ops-actions">
                          {isReport && (
                            <button
                              className="text-button"
                              onClick={() => setDetail(r)}
                            >
                              {r.status === "CLOSED"
                                ? "결과 보기"
                                : "내용 보기"}
                            </button>
                          )}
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
                              {isReport ? "초안 수정" : "수정"}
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
      )}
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
            setNotice(
              isReport
                ? "리포트 초안을 저장했습니다. 목록에서 ‘집계 실행’을 눌러 결과를 생성하세요."
                : "업무 기록을 저장했습니다.",
            );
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
              {isReport ? (
                <span
                  className={`report-state state-${detail.status.toLowerCase()}`}
                >
                  {reportStatus(detail.status)}
                </span>
              ) : (
                <Badge value={detail.status} />
              )}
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
            {isReport && detail.status === "DRAFT" && (
              <Notice>
                아직 집계하지 않은 초안입니다. 내용을 확인한 뒤 목록에서 ‘집계
                실행’을 눌러 주세요.
              </Notice>
            )}
            {isReport && detail.status === "CLOSED" && <h3>집계 결과</h3>}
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
  const isReport = spec.kind === "report";
  const [today] = useState(() =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }),
  );
  const [code, setCode] = useState(
      () =>
        row?.code ||
        (isReport ? "REPORT-" + crypto.randomUUID().slice(0, 8) : ""),
    ),
    [title, setTitle] = useState(
      row?.title || (isReport ? `일일 리포트 ${today}` : ""),
    ),
    [values, setValues] = useState<Record<string, string>>(
      row?.data ||
        (isReport
          ? {
              period: "DAILY",
              start_date: today,
              end_date: today,
              purpose: "기간 업무 실적 검토",
            }
          : {}),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<Error | null>(null);
  const pending = useRef(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    if (
      isReport &&
      (!values.start_date ||
        !values.end_date ||
        values.start_date > values.end_date)
    ) {
      setError(
        new Error(
          "시작일과 종료일을 확인하세요. 종료일은 시작일보다 빠를 수 없습니다.",
        ),
      );
      return;
    }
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
          {spec.kind === "returns" && (
            <div className="notice">
              원 출하와 반품 수량·창고·사유를 입력해 접수하세요. 승인 후 격리
              입고를 하면 신규 LOT와 품질 보류가 생성됩니다.
              {values.shipment_id && (
                <p>
                  원 출하 수량:{" "}
                  {options.shipments?.find((o) => o.id === values.shipment_id)
                    ?.quantity || "미조회"}{" "}
                  (품목 기준 단위). 기존 반품 누계까지 입고 시 검증합니다.
                </p>
              )}
            </div>
          )}
          {spec.kind === "kpi" && (
            <div className="notice">
              <strong>
                {kpiNames[values.metric] || "관리할 지표를 선택하세요"}
              </strong>
              <p>
                목표 단위:{" "}
                {values.metric === "SHIPMENT_COUNT"
                  ? "건"
                  : values.metric === "HOURLY_PRODUCTION"
                    ? "개/시간"
                    : "%"}
                . 적용 시작일과 종료일을 확인하세요. 초안을 저장한 뒤 확정해야
                목표로 사용됩니다.
              </p>
              {["HOURLY_PRODUCTION", "PROCESS_DEFECT_RATE"].includes(
                values.metric,
              ) && (
                <p>
                  이 지표는 목표 관리만 지원하며 실제 달성률은 아직 계산하지
                  않습니다.
                </p>
              )}
            </div>
          )}
          {spec.kind === "sales" && (
            <div className="notice">
              거래처·완제품·수량·납기를 확인해 수주 초안을 저장하세요. 저장 후
              목록에서 수주 승인해야 출하할 수 있습니다. 수량은 선택 품목의 기준
              단위이며, 부분 출하는 지원하지 않습니다.
            </div>
          )}
          {isReport && (
            <div className="report-presets">
              <p>
                보고 기간을 빠르게 선택하세요. 날짜와 제목은 직접 수정할 수
                있습니다.
              </p>
              <div className="ops-actions">
                {[
                  ["오늘", 0, "DAILY"],
                  ["어제", 1, "DAILY"],
                  ["최근 7일", 6, "WEEKLY"],
                ].map(([name, days, period]) => (
                  <button
                    key={name}
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const d = new Date(today + "T00:00:00Z");
                      d.setUTCDate(d.getUTCDate() - Number(days));
                      const start = d.toISOString().slice(0, 10),
                        end = name === "어제" ? start : today;
                      setValues({
                        ...values,
                        period: String(period),
                        start_date: start,
                        end_date: end,
                      });
                      setTitle(
                        `${period === "DAILY" ? "일일" : "주간"} 리포트 ${start === end ? end : start + " ~ " + end}`,
                      );
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <p>초안 저장 후 목록에서 집계를 실행합니다.</p>
            </div>
          )}
          <div className="form-grid">
            <label>
              번호
              <input
                aria-label="번호"
                required
                maxLength={40}
                pattern="[A-Za-z0-9가-힣_\-]+"
                title="한글·영문·숫자·밑줄·하이픈을 사용하세요. 공백은 사용할 수 없습니다."
                placeholder="예: DOC-202612-001"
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
            {busy ? "저장 중…" : isReport ? "초안 저장" : "저장"}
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
          {spec.kind === "returns" && (
            <div className="notice">
              원 출하:{" "}
              {options.shipments?.find(
                (o) => o.id === action.row.data.shipment_id,
              )?.label || "미조회"}
              <br />
              반품 수량: {action.row.data.quantity} (품목 기준 단위) · 입고
              창고:{" "}
              {options.warehouses?.find(
                (o) => o.id === action.row.data.warehouse_id,
              )?.label || "미조회"}
              <br />
              사유: {action.row.data.reason}
              {action.name === "receive" && (
                <p>
                  사용하지 않은 신규 LOT 번호를 입력하세요. 반품량 전부를 별도
                  LOT로 입고하며 자동으로 품질 보류됩니다. 품질 검사·보류 해제는
                  별도 절차입니다.
                </p>
              )}
            </div>
          )}
          <h3>
            {action.row.code} · {action.row.title}
          </h3>
          <p>
            {action.name === "approve"
              ? "확정 후 본문을 직접 수정할 수 없습니다. 입력 내용과 참조 기준을 확인하세요."
              : action.name === "receive" || action.name === "ship"
                ? "수량 전부를 처리하고 재고 원장에 반영합니다."
                : action.name === "analyze"
                  ? spec.kind === "report"
                    ? "선택 기간의 실적과 근거를 저장합니다. 완료 후에는 내용을 직접 수정할 수 없습니다. AI 설정이 원격 모드이면 보고 목적과 집계 수치를 지정된 공급자에게 전송합니다."
                    : "선택 기간의 집계와 근거를 기록합니다. AI 설정이 원격 모드이면 질문과 집계 수치를 지정된 공급자에게 전송합니다."
                  : "처리 결과와 감사 이력이 저장됩니다."}
          </p>
          {["process_log", "ncr"].includes(spec.kind) && (
            <div className="notice">
              <strong>
                {action.row.code} · {action.row.title}
              </strong>
              <p>
                LOT:{" "}
                {options.lots?.find((o) => o.id === action.row.data.lot_id)
                  ?.label || "참조 정보 없음"}
              </p>
              {spec.kind === "ncr" ? (
                <p>
                  {action.name === "approve"
                    ? "확정하면 이 LOT에 품질 보류를 생성합니다."
                    : action.name === "close"
                      ? "이슈를 종결해도 LOT 보류는 유지됩니다. 보류 해제는 검사·보류 화면에서 별도로 처리하세요."
                      : "초안 취소 사유를 남겨주세요."}
                </p>
              ) : (
                <p>
                  측정값: {action.row.data.measurement} · 기준:{" "}
                  {options.standard?.find(
                    (o) => o.id === action.row.data.standard_id,
                  )?.label || "참조 정보 없음"}
                  . 확정 시 발행 기준과 비교하며, 부적합이면 LOT 보류를
                  생성합니다.
                </p>
              )}
            </div>
          )}
          {spec.kind === "sales" && (
            <div className="notice">
              거래처:{" "}
              {options.customers?.find(
                (o) => o.id === action.row.data.partner_id,
              )?.label || "참조 정보 없음"}
              <br />
              품목:{" "}
              {options.products?.find(
                (o) => o.id === action.row.data.product_id,
              )?.label || "참조 정보 없음"}
              <br />
              수주 수량: {action.row.data.quantity} (품목 기준 단위) · 납기:{" "}
              {action.row.data.due_date}
              {action.name === "ship" && (
                <p>
                  동일 품목의 적합 완제품 LOT를 선택하세요. 보류·가용량은 서버가
                  검증하며 부분 출하는 지원하지 않습니다.
                </p>
              )}
            </div>
          )}
          {spec.kind === "report" && (
            <div className="report-presets">
              <strong>
                {pretty(action.row.data.period)} · {action.row.data.start_date}{" "}
                ~ {action.row.data.end_date}
              </strong>
              <p>{action.row.data.purpose}</p>
            </div>
          )}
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
function DashboardSummary({ data, ctx }: { data: Report; ctx: Context }) {
  const links = [
    {
      path: "/production",
      permission: "production.read",
      title: "생산 작업지시",
      scope: "전체 작업지시",
    },
    {
      path: "/quality",
      permission: "quality.read",
      title: "품질 검사·보류",
      scope: "선택 기간",
    },
    {
      path: "/shipping",
      permission: "shipping.read",
      title: "출하 관리",
      scope: "선택 기간",
    },
    {
      path: "/quality",
      permission: "quality.read",
      title: "품질 검사·보류",
      scope: "현재 상태",
    },
  ];
  const holds = data.summary.find((m) => m.label === "미해결 보류");
  return (
    <>
      <div className="dashboard-context">
        <div>
          <strong>{ctx.site.name}</strong>
          <p>
            {data.start_date} ~ {data.end_date} · 한국 표준시
          </p>
        </div>
        <span>마지막 집계 {date(data.generated_at)}</span>
      </div>
      <div className="business-metrics dashboard-metrics">
        {data.summary.map((m, i) => {
          const target = links[i];
          return (
            <article
              key={m.label}
              className={
                m.label === "미해결 보류" && Number(m.value) > 0
                  ? "needs-attention"
                  : ""
              }
            >
              <span className="dashboard-scope">
                {target?.scope || "선택 기간"}
              </span>
              <h2>{m.label}</h2>
              <strong>
                {m.value}
                <small>{m.unit}</small>
              </strong>
              <p>{m.value === "—" ? "집계할 기록이 없습니다." : m.basis}</p>
              {m.target !== undefined && (
                <p>
                  설정된 목표 {m.target} {m.unit}
                </p>
              )}
              {target && ctx.can(target.permission) && (
                <Link className="text-button" href={target.path}>
                  {target.title} <ArrowRight size={14} />
                </Link>
              )}
            </article>
          );
        })}
      </div>
      <section className="panel dashboard-next" aria-label="운영 확인 사항">
        <div>
          <h2>
            {Number(holds?.value) > 0
              ? `미해결 품질 보류 ${holds?.value}건을 확인하세요`
              : "운영 확인 사항"}
          </h2>
          <p>
            {Number(holds?.value) > 0
              ? "보류 사유와 조치 이력을 확인한 뒤 해제 여부를 판단하세요. 보류 건수는 현재 상태 기준입니다."
              : "미해결 품질 보류가 없습니다. 생산 진행과 출하 현황을 관련 업무에서 확인하세요."}
          </p>
        </div>
        <div className="ops-actions">
          {ctx.can("quality.read") && (
            <Link className="button secondary" href="/quality">
              품질 현황 확인
            </Link>
          )}
          {ctx.can("analytics.read") && (
            <Link className="button secondary" href="/monitoring/report">
              정기 리포트
            </Link>
          )}
        </div>
      </section>
    </>
  );
}
export function ReportPage({ ctx, config }: { ctx: Context; config: Nav }) {
  const isBoard = config.path === "/c/status-board";
  const isDashboard = config.path === "/dashboard" || isBoard;
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [today] = useState(() =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }),
  );
  const [start, setStart] = useState(() =>
      config.view === "daily" || isDashboard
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
  const requestId = useRef(0);
  const validPeriod = !!start && !!end && start <= end;
  const load = useCallback(
    async (background = false) => {
      const id = ++requestId.current;
      setError(null);
      if (!start || !end || start > end) {
        setLoading(false);
        setData(null);
        setError(
          new Error(
            "시작일과 종료일을 확인하세요. 종료일은 시작일보다 빠를 수 없습니다.",
          ),
        );
        return;
      }
      if (!background) setLoading(true);
      try {
        const result = await ctx.request<Report>(
          `/business/reports/${config.view}?start_date=${start}&end_date=${end}`,
        );
        if (id === requestId.current) setData(result);
      } catch (e) {
        if (id === requestId.current) {
          setError(e as Error);
          setData(null);
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [ctx, config.view, start, end],
  );
  useLoad(load);
  useEffect(() => {
    if (!isBoard || !autoRefresh || loading || !validPeriod) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [isBoard, autoRefresh, loading, validPeriod, load]);
  const rows = (data?.items || []).filter((r) =>
    Object.values(r).some((v) =>
      pretty(v).toLowerCase().includes(query.trim().toLowerCase()),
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
    <section
      className={`business-report ${isDashboard ? "operations-dashboard" : ""} ${isBoard ? "status-board" : ""}`}
    >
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
        description={
          isBoard
            ? "핵심 운영 지표를 먼저 확인하고 필요한 업무로 이동하세요."
            : config.subtitle
        }
        action={
          <div className="ops-actions">
            {isBoard && (
              <label className="board-auto">
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                />
                30초 자동 갱신
              </label>
            )}
            <button
              className="secondary"
              disabled={loading || !validPeriod}
              onClick={() => void load()}
            >
              <RefreshCw size={16} />
              {isDashboard ? "새로고침" : "조회"}
            </button>
            {config.view === "telemetry" && ctx.can("equipment.write") && (
              <button className="primary" onClick={() => setEventOpen(true)}>
                수집 이벤트 등록
              </button>
            )}
            <button
              className="secondary"
              disabled={!data || loading || !validPeriod}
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
      {!loading && data && (
        <>
          {isDashboard ? (
            <DashboardSummary data={data} ctx={ctx} />
          ) : (
            <>
              <div className="notice">{data.notice}</div>
              <Metrics metrics={data.summary} />
            </>
          )}
        </>
      )}
      {isBoard && (
        <nav className="board-shortcuts" aria-label="현황판 업무 바로가기">
          {[
            {
              path: "/monitoring/work-orders",
              title: "작업지시 현황",
              text: "발행·진행·완료 확인",
              permission: "production.read",
            },
            {
              path: "/quality",
              title: "품질 검사·보류",
              text: "검사 기록과 보류 확인",
              permission: "quality.read",
            },
            {
              path: "/monitoring/sales",
              title: "판매 실적",
              text: "확정 출하 수량 확인",
              permission: "shipping.read",
            },
            {
              path: "/c/equipment-monitoring",
              title: "설비 통합 모니터링",
              text: "연결·가동 상태 확인",
              permission: "equipment.read",
            },
          ]
            .filter((item) => ctx.can(item.permission))
            .map((item) => (
              <Link key={item.path} href={item.path}>
                <strong>
                  {item.title}
                  <ArrowRight size={16} />
                </strong>
                <span>{item.text}</span>
              </Link>
            ))}
        </nav>
      )}
      {isDashboard && (
        <div className="dashboard-periods" aria-label="조회 기간 빠른 선택">
          {[
            ["오늘", 0],
            ["최근 7일", 6],
            ["이번 달", -1],
          ].map(([name, days]) => {
            const d = new Date(today + "T00:00:00Z");
            if (days === -1) d.setUTCDate(1);
            else d.setUTCDate(d.getUTCDate() - Number(days));
            const from = d.toISOString().slice(0, 10);
            return (
              <button
                key={name}
                type="button"
                className={
                  start === from && end === today ? "primary" : "secondary"
                }
                aria-pressed={start === from && end === today}
                onClick={() => {
                  setStart(from);
                  setEnd(today);
                }}
              >
                {name}
              </button>
            );
          })}
          <span>기간을 바꾸면 자동으로 조회됩니다.</span>
        </div>
      )}
      <form
        className="panel ops-toolbar report-search-toolbar"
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
        <label className="report-result-search">
          결과 검색
          <input
            aria-label="결과 검색"
            placeholder={
              isDashboard ? "거래 유형·단위 검색" : "번호·품목·설비 검색"
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {isDashboard && query && (
          <button
            type="button"
            className="secondary"
            onClick={() => setQuery("")}
          >
            검색 초기화
          </button>
        )}
      </form>
      <ErrorBox error={error} retry={() => void load()} />
      {notice && <Notice>{notice}</Notice>}
      {loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <section className="panel">
              <div className="ops-toolbar">
                <h2>{isDashboard ? "기간 내 재고 거래 요약" : "조회 결과"}</h2>
                <span>
                  {rows.length}건 · {date(data.generated_at)}
                </span>
              </div>
              {isDashboard && (
                <p className="dashboard-table-note">
                  {data.notice} 검색은 아래 거래 요약에만 적용됩니다.
                </p>
              )}
              {!rows.length ? (
                <Empty
                  message={
                    query
                      ? "검색 조건에 맞는 결과가 없습니다."
                      : "선택 기간에 등록된 업무 데이터가 없습니다."
                  }
                  hint="조회 기간을 넓히거나 검색어를 지워 주세요. 원본 업무가 등록된 후 집계 결과가 표시됩니다."
                />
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
                <summary>
                  {isDashboard ? "집계 기준과 근거 건수 확인" : "집계 근거"}
                </summary>
                {isDashboard && (
                  <p>
                    검사·출하·재고 거래는 선택 기간 기준입니다. 작업지시
                    완료율은 전체 기록, 미해결 보류는 현재 상태 기준입니다.
                  </p>
                )}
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
export function EventDialog({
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
