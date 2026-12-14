"use client";
import { useCallback, useEffect, useState, useRef } from "react";
import Link from "next/link";
import { SystemOverview } from "./system-overview";
import { MasterOverview, masterGuides } from "./master-overview";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Pencil,
  ArrowUpRight,
  Trash2,
} from "lucide-react";
import { Row, PageData, text, label, date } from "@/lib/api";
import { Nav, permissionLabels } from "@/lib/navigation";
import { Context } from "./mes-app";
import { Badge, Empty, ErrorBox, Heading, Loading, Modal, Notice } from "./ui";
type Option = { value: string; label: string };
type Field = {
  key: string;
  label: string;
  type?: string;
  options?: Option[];
  required?: boolean;
  readOnly?: boolean;
};
type Column = { key: string; title: string };
export async function allRows(ctx: Context, path: string): Promise<Row[]> {
  let page = 1;
  const rows: Row[] = [];
  while (true) {
    const data = await ctx.request<PageData>(
      path + (path.includes("?") ? "&" : "?") + `page=${page}&page_size=100`,
    );
    rows.push(...data.items);
    if (!data.total || rows.length >= data.total || !data.items.length)
      return rows;
    page++;
  }
}
const option = (rows: Row[]): Option[] =>
  rows.map((r) => ({
    value: r.id,
    label: `${r.code ? text(r.code) + " · " : ""}${text(r.name)}`,
  }));
export function Directory({ ctx, config }: { ctx: Context; config: Nav }) {
  const search = useSearchParams(),
    pathname = usePathname(),
    router = useRouter();
  const opener = useRef<HTMLElement | null>(null);
  const query = search.get("q") || "",
    active = search.get("active") || "",
    page = Math.max(1, Number(search.get("page")) || 1),
    tab = search.get("tab") === "conversions" ? "conversions" : "units",
    result = search.get("result") || "",
    since = search.get("since") || "",
    until = search.get("until") || "";
  const [input, setInput] = useState(query),
    [data, setData] = useState<PageData | null>(null),
    [error, setError] = useState<Error | null>(null),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{
      row: Row | null;
      fields: Field[];
      initial: Record<string, unknown>;
      opener: HTMLElement | null;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [toDelete, setToDelete] = useState<Row | null>(null);
  const isUnits = pathname === "/unit-conversion",
    kind = isUnits ? tab : config.kind;
  const endpoint = isUnits ? "/masters/" + kind : config.endpoint;
  const isProduct = endpoint === "/products",
    isBom = endpoint === "/boms",
    isUsers = endpoint === "/users",
    isRoles = endpoint === "/roles",
    isSites = endpoint === "/sites",
    isAudit = endpoint === "/audit-events",
    isEffective = pathname === "/settings/user-permissions";
  const salesAudit = isAudit && search.get("menu") === "plan-10";
  const writePermission =
    isProduct || isBom
      ? "product.write"
      : isUsers || isRoles || isSites
        ? "access.write"
        : "master.write";
  const writable = ctx.can(writePermission) && !isAudit && !isEffective;
  const masterKind = isProduct ? "products" : isBom ? "boms" : kind || "";
  const hasOverview = !!masterGuides[masterKind];
  const [overview, setOverview] = useState<Row[] | null>(null);
  const paginated = !!kind || isProduct || isAudit;
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        q: query,
        page: String(page),
        page_size: "20",
      });
      if (salesAudit) params.set("scope", "sales");
      if (active) params.set("active", active);
      if (result) params.set("result", result);
      if (since) params.set("since", since);
      if (until) params.set("until", until);
      const response = await ctx.request<PageData>(
        endpoint + (paginated ? "?" + params : ""),
      );
      setData(response);
      if (hasOverview) setOverview(await allRows(ctx, endpoint!));
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [
    ctx,
    query,
    page,
    active,
    endpoint,
    paginated,
    result,
    since,
    until,
    hasOverview,
    salesAudit,
  ]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);
  const change = (values: Record<string, string>) => {
    const params = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(values)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    router.push(pathname + "?" + params.toString());
  };
  const openEditor = async (row: Row | null) => {
    opener.current = document.activeElement as HTMLElement;
    setBusy(true);
    setError(null);
    try {
      let fields: Field[] = [
        { key: "code", label: "코드", required: true, readOnly: !!row },
        {
          key: "name",
          label: hasOverview ? `${masterGuides[masterKind].name}명` : "이름",
          required: true,
        },
      ];
      let initial: Record<string, unknown> = row
        ? { ...row }
        : { active: true };
      if (kind === "units")
        fields.push({
          key: "dimension",
          label: "단위 차원",
          type: "select",
          required: true,
          options: ["MASS", "VOLUME", "COUNT", "TIME"].map((x) => ({
            value: x,
            label: label(x),
          })),
        });
      if (kind === "processes")
        fields.push({
          key: "parent_id",
          label: "생산 라인",
          type: "select",
          options: option(await allRows(ctx, "/masters/lines?active=true")),
        });
      if (kind === "conversions") {
        const units = option(await allRows(ctx, "/masters/units?active=true"));
        fields.push(
          {
            key: "source_id",
            label: "변환 전 단위",
            type: "select",
            required: true,
            options: units,
          },
          {
            key: "target_id",
            label: "변환 후 단위",
            type: "select",
            required: true,
            options: units,
          },
          { key: "factor", label: "환산계수", type: "number", required: true },
        );
      }
      if (kind && row)
        fields.push({ key: "active", label: "사용 여부", type: "checkbox" });
      if (isProduct) {
        fields.push(
          {
            key: "type",
            label: "품목 유형",
            type: "select",
            required: true,
            options: ["RAW", "WIP", "FG", "PACK"].map((x) => ({
              value: x,
              label: label(x),
            })),
          },
          {
            key: "unit_id",
            label: "기본 단위",
            type: "select",
            required: true,
            options: option(await allRows(ctx, "/masters/units?active=true")),
          },
        );
      }
      if (isBom) {
        const products = await allRows(ctx, "/products?active=true");
        const details = await Promise.all(
          products.map((p) =>
            ctx.request<Row & { revisions: Row[] }>("/products/" + p.id),
          ),
        );
        const revisions = details.flatMap((p) =>
          p.revisions
            .filter((r) => r.status === "PUBLISHED")
            .map((r) => ({
              value: r.id,
              label: `${p.code} · ${p.name} / 개정 ${r.number}`,
            })),
        );
        fields = [
          {
            key: "revision_id",
            label: "발행된 품목 개정",
            type: "select",
            required: true,
            options: revisions,
          },
        ];
        initial = { items: [] };
      }
      if (isUsers) {
        fields = [
          ...(!row
            ? [
                { key: "username", label: "아이디", required: true },
                {
                  key: "password",
                  label: "초기 비밀번호 (12자 이상)",
                  type: "password",
                  required: true,
                },
              ]
            : []),
          { key: "name", label: "이름", required: true },
          {
            key: "role_ids",
            label: "권한그룹",
            type: "checks",
            options: option((await ctx.request<PageData>("/roles")).items),
          },
          ...(row
            ? [{ key: "active", label: "계정 활성", type: "checkbox" }]
            : []),
        ];
      }
      if (isRoles) {
        fields = [
          { key: "name", label: "권한그룹 이름", required: true },
          {
            key: "permissions",
            label: "허용 권한",
            type: "checks",
            options: Object.entries(permissionLabels).map(([value, label]) => ({
              value,
              label,
            })),
          },
        ];
      }
      if (isSites) {
        fields = row
          ? [{ key: "name", label: "사업장 이름", required: true }]
          : fields;
      }
      setEditor({ row, fields, initial, opener: opener.current });
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const save = async (values: Record<string, unknown>) => {
    const row = editor?.row;
    const payload: Record<string, unknown> = {};
    for (const field of editor?.fields || []) {
      const value = values[field.key];
      payload[field.key] =
        field.type === "checks"
          ? value || []
          : field.type === "checkbox"
            ? Boolean(value)
            : value === "" && !field.required
              ? null
              : value;
    }
    if (row) payload.version = row.version;
    if (isSites && row) payload.active = true;
    if (isBom) payload.items = [];
    const result = await ctx.request<Row>(
      endpoint + (row ? "/" + row.id : ""),
      row ? "PATCH" : "POST",
      payload,
    );
    setEditor(null);
    setNotice("저장했습니다.");
    await load();
    if (isSites || isUsers || isRoles) await ctx.refreshMe();
    if (isProduct) router.push("/product/" + result.id);
    if (isBom) router.push("/bom/" + result.id);
  };
  let columns: Column[] = [
    { key: "code", title: "코드" },
    { key: "name", title: "이름" },
    ...(kind === "units" ? [{ key: "dimension", title: "차원" }] : []),
    ...(kind === "conversions"
      ? [
          { key: "source_code", title: "변환 전 단위" },
          { key: "target_code", title: "변환 후 단위" },
          { key: "factor", title: "환산계수" },
        ]
      : []),
    ...(kind === "processes"
      ? [{ key: "parent_name", title: "생산 라인" }]
      : []),
    { key: "active", title: "상태" },
    { key: "version", title: "버전" },
  ];
  if (isProduct)
    columns = [
      { key: "code", title: "품목코드" },
      { key: "name", title: "품목명" },
      { key: "type", title: "유형" },
      { key: "unit_code", title: "기본 단위" },
      { key: "active", title: "사용 상태" },
      { key: "version", title: "버전" },
    ];
  if (isBom)
    columns = [
      { key: "product_code", title: "품목코드" },
      { key: "product_name", title: "품목명" },
      { key: "revision_number", title: "품목 개정" },
      { key: "number", title: "BOM 번호" },
      { key: "status", title: "상태" },
    ];
  if (isUsers)
    columns = [
      { key: "username", title: "아이디" },
      { key: "name", title: "이름" },
      { key: "roles", title: "권한 출처" },
      {
        key: isEffective ? "permissions" : "active",
        title: isEffective ? "실효 권한" : "계정 상태",
      },
    ];
  if (isRoles)
    columns = [
      { key: "name", title: "권한그룹" },
      { key: "permissions", title: "허용 권한" },
      { key: "protected", title: "기본 그룹" },
      { key: "version", title: "버전" },
    ];
  if (isAudit)
    columns = [
      { key: "created_at", title: "발생 시각 (KST)" },
      { key: "actor_name", title: "행위자" },
      { key: "action", title: "동작" },
      {
        key: salesAudit ? "target_label" : "target",
        title: salesAudit ? "수주번호·제목" : "대상",
      },
      { key: "result", title: "결과" },
    ];
  let items = data?.items || [];
  if (!paginated && query)
    items = items.filter((r) =>
      `${Object.values(r).join(" ")} ${Array.isArray(r.permissions) ? r.permissions.map((p) => permissionLabels[String(p)] || p).join(" ") : ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
  if (isUsers && active)
    items = items.filter((r) => r.active === (active === "true"));
  if (isRoles && active)
    items = items.filter((r) =>
      active === "protected" ? !!r.protected : !r.protected,
    );
  if (isBom && active) items = items.filter((r) => r.status === active);
  const total = paginated ? data?.total || 0 : items.length;
  return (
    <>
      <Heading
        title={config.title}
        description={config.subtitle}
        action={
          writable ? (
            <button
              className="primary"
              disabled={busy}
              onClick={() => openEditor(null)}
            >
              <Plus size={17} />
              {isProduct
                ? "품목 등록"
                : isBom
                  ? "BOM 작성"
                  : isUsers
                    ? "사용자 등록"
                    : isRoles
                      ? "권한그룹 등록"
                      : isSites
                        ? "사업장 등록"
                        : masterGuides[masterKind]
                          ? `${masterGuides[masterKind].name} 등록`
                          : "새로 등록"}
            </button>
          ) : (
            <span className="read-only">조회 전용</span>
          )
        }
      />
      <MasterOverview
        kind={masterKind}
        rows={overview}
        loading={loading || !!error}
        selected={active}
        onSelect={(value) => change({ active: value, page: "" })}
      />
      {(isUsers || isRoles) && (
        <SystemOverview
          users={isUsers}
          rows={data?.items || []}
          loading={loading || !!error}
          selected={active}
          onSelect={(value) => change({ active: value, page: "" })}
          register={["plan-29", "plan-31"].includes(search.get("menu") || "")}
        />
      )}
      {isAudit && !salesAudit && (
        <section className="quality-guide" aria-label="시스템 로그 안내">
          <h2>언제 · 누가 · 어떤 작업을 처리했는지 확인하세요</h2>
          <p>
            선택 사업장의 업무 변경과 접근 거부 기록입니다. 기간·결과를 선택하고
            처리자·동작·대상으로 검색하세요. 변경 전후 값이나 모든 시스템 장애를
            기록하는 서버 로그는 아닙니다.
          </p>
          <strong>
            조회 조건에 맞는 로그{" "}
            {loading || error ? "—" : total.toLocaleString()}건
          </strong>
          <div className="order-flow">
            <button
              className="secondary"
              onClick={() => {
                const day = new Date().toLocaleDateString("en-CA", {
                  timeZone: "Asia/Seoul",
                });
                change({
                  since: day + "T00:00:00+09:00",
                  until: day + "T23:59:59.999999+09:00",
                  page: "",
                });
              }}
            >
              오늘 로그
            </button>
            <button
              className="secondary"
              onClick={() => change({ result: "FAILURE", page: "" })}
            >
              실패 기록 보기
            </button>
          </div>
        </section>
      )}
      {salesAudit && (
        <section className="master-guide" aria-label="수주 이력 안내">
          <div>
            <h2>누가 · 언제 · 어떤 처리를 했는지 확인하세요</h2>
            <p>
              선택 사업장의 수주 등록·수정·승인·취소·출하 처리 이력입니다.
              수주번호·제목 또는 처리자로 검색할 수 있습니다. 변경 전후 값은
              저장된 이력에 포함되지 않습니다.
            </p>
            <strong>
              조회 조건에 맞는 이력 {loading ? "—" : total.toLocaleString()}건
            </strong>
          </div>
          <Link className="text-button" href="/sales-order?menu=plan-09">
            수주 목록으로 →
          </Link>
        </section>
      )}
      {notice && <Notice>{notice}</Notice>}
      <ErrorBox error={error} retry={load} />
      {isUnits && (
        <div className="tabs">
          <button
            className={tab === "units" ? "active" : ""}
            onClick={() => change({ tab: "units", page: "", q: "" })}
          >
            기준 단위
          </button>
          <button
            className={tab === "conversions" ? "active" : ""}
            onClick={() => change({ tab: "conversions", page: "", q: "" })}
          >
            단위 환산
          </button>
        </div>
      )}
      <section className="panel directory">
        <div className="table-heading">
          <div>
            검색결과 <strong>{total.toLocaleString()}</strong>건
          </div>
          <span>
            {ctx.site.code} · {isAudit ? "변경 이력" : "선택 사업장 기준"}
          </span>
        </div>
        <form
          className={
            hasOverview || isUsers || isRoles || isAudit
              ? "filter-bar master-filter"
              : "filter-bar"
          }
          onSubmit={(e) => {
            e.preventDefault();
            change({ q: input, page: "" });
          }}
        >
          {isUsers && (
            <select
              aria-label="계정 상태 필터"
              value={active}
              onChange={(e) => change({ active: e.target.value, page: "" })}
            >
              <option value="">전체 계정</option>
              <option value="true">사용 중</option>
              <option value="false">사용 중지</option>
            </select>
          )}
          {isRoles && (
            <select
              aria-label="역할 유형 필터"
              value={active}
              onChange={(e) => change({ active: e.target.value, page: "" })}
            >
              <option value="">전체 역할</option>
              <option value="protected">기본 역할</option>
              <option value="custom">사용자 정의</option>
            </select>
          )}
          {(kind || isProduct) && (
            <select
              aria-label="사용 상태 필터"
              value={active}
              onChange={(e) => change({ active: e.target.value, page: "" })}
            >
              <option value="">전체 상태</option>
              <option value="true">사용중</option>
              <option value="false">사용 중지</option>
            </select>
          )}
          {isAudit && (
            <>
              <select
                aria-label="결과 필터"
                value={result}
                onChange={(e) => change({ result: e.target.value, page: "" })}
              >
                <option value="">전체 결과</option>
                <option value="SUCCESS">성공</option>
                <option value="FAILURE">실패</option>
              </select>
              <input
                type="date"
                aria-label="시작일"
                value={since.slice(0, 10)}
                onChange={(e) =>
                  change({
                    since: e.target.value
                      ? e.target.value + "T00:00:00+09:00"
                      : "",
                    page: "",
                  })
                }
              />
              <input
                type="date"
                aria-label="종료일"
                value={until.slice(0, 10)}
                onChange={(e) =>
                  change({
                    until: e.target.value
                      ? e.target.value + "T23:59:59.999999+09:00"
                      : "",
                    page: "",
                  })
                }
              />
            </>
          )}
          <div className="search-box">
            <Search size={17} />
            <input
              aria-label="검색어"
              placeholder={
                isAudit
                  ? salesAudit
                    ? "수주번호·제목·처리자 검색"
                    : "행위자, 동작 또는 대상 검색"
                  : isUsers
                    ? "아이디·이름·역할 검색"
                    : isRoles
                      ? "역할 이름·권한 검색"
                      : "코드 또는 이름으로 검색"
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </div>
          <button className="secondary" type="submit">
            검색
          </button>
          <button
            className="secondary"
            type="button"
            aria-label="검색 초기화"
            onClick={() => {
              setInput("");
              change({
                q: "",
                active: "",
                page: "",
                result: "",
                since: "",
                until: "",
              });
            }}
          >
            <RotateCcw size={17} /> 초기화
          </button>
        </form>
        {loading ? (
          <Loading />
        ) : !items.length ? (
          <Empty
            message={
              query || active || result || since || until
                ? "검색 조건에 맞는 결과가 없습니다."
                : `${config.title}에 등록된 데이터가 없습니다.`
            }
            hint={
              query || active || result || since || until
                ? "검색어·상태·기간을 초기화하면 전체 목록을 다시 볼 수 있습니다."
                : isAudit
                  ? "업무를 처리하면 감사 이력이 이곳에 표시됩니다."
                  : "화면 상단에서 새 항목을 등록하세요. 등록 권한이 없다면 사업장 관리자에게 요청하세요."
            }
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th className="row-number">No.</th>
                  {columns.map((col) => (
                    <th key={col.key}>{col.title}</th>
                  ))}
                  {writable && <th className="align-right">관리</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((row, index) => (
                  <tr key={row.id}>
                    <td className="row-number">
                      {(page - 1) * 20 + index + 1}
                    </td>
                    {columns.map((col, i) => (
                      <td key={col.key} className={i === 0 ? "code-cell" : ""}>
                        {["active", "status", "result"].includes(col.key) ? (
                          <Badge value={row[col.key]} />
                        ) : salesAudit && col.key === "action" ? (
                          (
                            {
                              BUSINESS_CREATE: "수주 등록",
                              BUSINESS_UPDATE: "수주 수정",
                              BUSINESS_APPROVE: "수주 승인",
                              BUSINESS_CANCEL: "수주 취소",
                              BUSINESS_SHIP: "출하 처리",
                            } as Record<string, string>
                          )[text(row.action)] || label(row.action)
                        ) : col.key === "protected" ? (
                          row.protected ? (
                            "기본 관리자"
                          ) : (
                            "사용자 정의"
                          )
                        ) : col.key === "created_at" ? (
                          date(row[col.key])
                        ) : col.key === "permissions" &&
                          Array.isArray(row[col.key]) ? (
                          <details className="system-permissions">
                            <summary>
                              허용 권한 {(row[col.key] as string[]).length}개
                              보기
                            </summary>
                            <div className="tags">
                              {(row[col.key] as string[]).map((v) => (
                                <span key={v}>{permissionLabels[v] || v}</span>
                              ))}
                            </div>
                          </details>
                        ) : Array.isArray(row[col.key]) ? (
                          <div className="tags">
                            {(row[col.key] as string[]).map((v) => (
                              <span key={v}>{permissionLabels[v] || v}</span>
                            ))}
                          </div>
                        ) : (isProduct && col.key === "name") ||
                          (isBom && col.key === "product_name") ? (
                          <Link
                            className="table-link"
                            href={(isProduct ? "/product/" : "/bom/") + row.id}
                          >
                            {text(row[col.key])}
                            <ArrowUpRight size={14} />
                          </Link>
                        ) : (
                          label(row[col.key])
                        )}
                      </td>
                    ))}
                    {writable && (
                      <td className="row-actions">
                        {isProduct || isBom ? (
                          <Link
                            className="text-button"
                            href={(isProduct ? "/product/" : "/bom/") + row.id}
                          >
                            상세
                          </Link>
                        ) : (
                          !row.protected &&
                          (!isSites || row.id === ctx.site.id) && (
                            <button
                              className={
                                hasOverview || isUsers || isRoles
                                  ? "secondary"
                                  : "icon-button"
                              }
                              aria-label={`${text(row.name)} 수정`}
                              onClick={() => openEditor(row)}
                            >
                              <Pencil size={16} />
                              {(hasOverview || isUsers || isRoles) && "수정"}
                            </button>
                          )
                        )}
                        {kind && (
                          <button
                            className="icon-button danger-icon"
                            aria-label={`${text(row.name)} 삭제`}
                            onClick={() => setToDelete(row)}
                          >
                            <Trash2 size={15} />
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
        <div className="pagination">
          <span>
            {paginated ? "페이지당 20건" : "전체 목록"} · {total}건
          </span>
          {paginated && (
            <div>
              <button
                className="icon-button"
                aria-label="이전 페이지"
                disabled={page <= 1}
                onClick={() => change({ page: String(page - 1) })}
              >
                <ChevronLeft size={17} />
              </button>
              <strong>{page}</strong>
              <span>/ {Math.max(1, Math.ceil(total / 20))}</span>
              <button
                className="icon-button"
                aria-label="다음 페이지"
                disabled={page * 20 >= total}
                onClick={() => change({ page: String(page + 1) })}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </div>
      </section>
      {editor && (
        <Modal
          returnFocus={editor.opener}
          title={
            isUsers
              ? `사용자 계정 ${editor.row ? "수정" : "등록"}`
              : isRoles
                ? `권한 역할 ${editor.row ? "수정" : "등록"}`
                : hasOverview
                  ? `${masterGuides[masterKind].name} ${editor.row ? "수정" : isBom ? "초안 작성" : "등록"}`
                  : editor.row
                    ? "정보 수정"
                    : "새 정보 등록"
          }
          onClose={() => setEditor(null)}
        >
          {(isUsers || isRoles) && (
            <div className="notice">
              {isUsers
                ? "아이디와 초기 비밀번호를 확인하고 현재 사업장에서 사용할 역할을 선택하세요. 이름·계정 상태 변경은 다른 소속 사업장에도 영향을 줄 수 있습니다."
                : "조회와 관리 권한을 구분해 필요한 항목만 선택하세요. 변경 내용은 이 역할을 사용하는 계정에 적용됩니다."}
            </div>
          )}
          {hasOverview && (
            <div className="notice">{masterGuides[masterKind].hint}</div>
          )}
          <Editor
            fields={editor.fields}
            initial={editor.initial}
            save={save}
            cancel={() => setEditor(null)}
          />
        </Modal>
      )}
      {toDelete && (
        <Modal title="기준정보 삭제" onClose={() => setToDelete(null)}>
          <div className="modal-body">
            <p>
              <strong>{text(toDelete.name)}</strong>을 삭제할까요? 참조 중인
              정보는 삭제할 수 없습니다.
            </p>
            <button
              className="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await ctx.request(
                    endpoint +
                      "/" +
                      toDelete.id +
                      "?version=" +
                      toDelete.version,
                    "DELETE",
                  );
                  setToDelete(null);
                  setNotice("삭제했습니다.");
                  await load();
                } catch (e) {
                  setError(e as Error);
                  setToDelete(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              삭제
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Editor({
  fields,
  initial,
  save,
  cancel,
}: {
  fields: Field[];
  initial: Record<string, unknown>;
  save: (values: Record<string, unknown>) => Promise<void>;
  cancel: () => void;
}) {
  const [permissionQuery, setPermissionQuery] = useState("");
  const [values, setValues] = useState(initial),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await save(values);
        } catch (e) {
          setError(e as Error);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="modal-body">
        <ErrorBox error={error} />
        <div className="form-grid">
          {fields.map((f) => (
            <div
              className={`field ${f.type === "checks" ? "full" : ""}`}
              key={f.key}
            >
              {f.type === "checks" ? (
                <fieldset>
                  <legend>{f.label}</legend>
                  <div className="system-check-filter">
                    <span>
                      선택 {((values[f.key] as string[]) || []).length}개 / 전체{" "}
                      {f.options?.length || 0}개
                    </span>
                    <label>
                      {f.label} 검색
                      <input
                        value={permissionQuery}
                        onChange={(e) => setPermissionQuery(e.target.value)}
                        placeholder="권한·역할 이름 검색"
                      />
                    </label>
                    {permissionQuery && (
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => setPermissionQuery("")}
                      >
                        목록 전체 보기
                      </button>
                    )}
                  </div>
                  <div className="checkbox-grid">
                    {f.options
                      ?.filter((o) =>
                        `${o.label} ${o.value}`
                          .toLowerCase()
                          .includes(permissionQuery.trim().toLowerCase()),
                      )
                      .map((o) => (
                        <label className="check-label" key={o.value}>
                          <input
                            type="checkbox"
                            checked={(
                              (values[f.key] as string[]) || []
                            ).includes(o.value)}
                            onChange={(e) => {
                              const old = (values[f.key] as string[]) || [];
                              setValues({
                                ...values,
                                [f.key]: e.target.checked
                                  ? [...old, o.value]
                                  : old.filter((x) => x !== o.value),
                              });
                            }}
                          />
                          {o.label}
                        </label>
                      ))}
                  </div>
                </fieldset>
              ) : f.type === "checkbox" ? (
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={Boolean(values[f.key])}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.checked })
                    }
                  />
                  {f.label}
                </label>
              ) : (
                <label>
                  {f.label}
                  {f.required && (
                    <span className="required" aria-hidden="true">
                      {" "}
                      *
                    </span>
                  )}
                  {f.type === "select" ? (
                    <select
                      required={f.required}
                      value={String(values[f.key] || "")}
                      onChange={(e) =>
                        setValues({ ...values, [f.key]: e.target.value })
                      }
                    >
                      <option value="">선택하세요</option>
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required={f.required}
                      readOnly={f.readOnly}
                      type={f.type || "text"}
                      min={f.type === "number" ? "0.000001" : undefined}
                      step={f.type === "number" ? "0.000001" : undefined}
                      minLength={f.type === "password" ? 12 : undefined}
                      maxLength={f.type === "password" ? 128 : 120}
                      autoComplete={
                        f.type === "password" ? "new-password" : undefined
                      }
                      value={String(values[f.key] ?? "")}
                      onChange={(e) =>
                        setValues({ ...values, [f.key]: e.target.value })
                      }
                    />
                  )}
                </label>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="modal-actions">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={cancel}
        >
          취소
        </button>
        <button className="primary" disabled={busy}>
          {busy ? "저장 중…" : "저장"}
        </button>
      </div>
    </form>
  );
}
