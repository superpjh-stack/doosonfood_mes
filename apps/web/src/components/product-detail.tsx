"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Plus,
  Send,
  Layers,
  Trash2,
  Save,
  History,
  Package,
} from "lucide-react";
import { Context } from "./mes-app";
import { Row, text, label } from "@/lib/api";
import { Badge, Empty, ErrorBox, Heading, Loading, Modal, Notice } from "./ui";
import { allRows, Editor } from "./directory";
type Detail = Row & { revisions: Row[]; boms: Row[] };
export function ProductDetail({ ctx, id }: { ctx: Context; id: string }) {
  const router = useRouter();
  const [data, setData] = useState<Detail | null>(null),
    [units, setUnits] = useState<Row[]>([]),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [edit, setEdit] = useState<Row | null | undefined>(undefined),
    [publishTarget, setPublishTarget] = useState<Row | null>(null);
  const load = useCallback(async () => {
    try {
      const [p, u] = await Promise.all([
        ctx.request<Detail>("/products/" + id),
        allRows(ctx, "/masters/units"),
      ]);
      setData(p);
      setUnits(u);
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  }, [ctx, id]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);
  const action = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
      setNotice("처리했습니다.");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  if (!data)
    return (
      <>
        <ErrorBox error={error} retry={load} />
        {!error && <Loading />}
      </>
    );
  const published = data.revisions.find((r) => r.status === "PUBLISHED");
  return (
    <>
      <Link href="/product" className="back-link">
        <ArrowLeft size={16} />
        품목 목록
      </Link>
      <Heading
        title={text(data.name)}
        description={`${data.code} · ${label(data.type)} · 기본 단위 ${units.find((u) => u.id === data.unit_id)?.code || "미지정"}`}
        action={<Badge value={data.active} />}
      />
      <ErrorBox error={error} retry={load} />
      {notice && <Notice>{notice}</Notice>}
      <div className="detail-meta">
        <div>
          <small>품목코드</small>
          <strong>{text(data.code)}</strong>
        </div>
        <div>
          <small>품목 유형</small>
          <strong>{label(data.type)}</strong>
        </div>
        <div>
          <small>현재 발행 개정</small>
          <strong>{published ? `Rev. ${published.number}` : "발행 전"}</strong>
        </div>
        <div>
          <small>기준 단위</small>
          <strong>
            {text(units.find((u) => u.id === data.unit_id)?.code)}
          </strong>
        </div>
        {ctx.can("product.write") && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              action(() =>
                ctx.request("/products/" + id, "PATCH", {
                  version: data.version,
                  active: !data.active,
                }),
              )
            }
          >
            {data.active ? "사용 중지" : "사용 재개"}
          </button>
        )}
      </div>
      <section className="panel">
        <div className="panel-title">
          <h2>
            <History size={19} />
            품목 개정
          </h2>
          {ctx.can("product.write") && (
            <button className="secondary" onClick={() => setEdit(null)}>
              <Plus size={16} />새 개정
            </button>
          )}
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>개정</th>
                <th>품목명</th>
                <th>상태</th>
                <th>비고</th>
                <th className="align-right">관리</th>
              </tr>
            </thead>
            <tbody>
              {data.revisions.map((r) => (
                <tr key={r.id}>
                  <td className="code-cell">Rev. {text(r.number)}</td>
                  <td>{text(r.name)}</td>
                  <td>
                    <Badge value={r.status} />
                  </td>
                  <td>{text(r.notes) || "—"}</td>
                  <td className="row-actions">
                    {r.status === "DRAFT" && (
                      <>
                        {ctx.can("product.write") && (
                          <button
                            className="text-button"
                            onClick={() => setEdit(r)}
                          >
                            수정
                          </button>
                        )}
                        {ctx.can("product.publish") && (
                          <button
                            className="secondary small"
                            disabled={busy}
                            onClick={() => setPublishTarget(r)}
                          >
                            <Send size={14} />
                            발행
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel-note">
          발행된 개정은 수정할 수 없습니다. 새 개정을 발행하면 기존 개정과 BOM은
          이전 이력으로 보존됩니다.
        </div>
      </section>
      <section className="panel mt">
        <div className="panel-title">
          <h2>
            <Layers size={19} />
            BOM 구성
          </h2>
          {ctx.can("product.write") && published && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  const b = await ctx.request<Row>("/boms", "POST", {
                    revision_id: published.id,
                    items: [],
                  });
                  router.push("/bom/" + b.id);
                })
              }
            >
              <Plus size={16} />
              BOM 작성
            </button>
          )}
        </div>
        {data.boms.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>BOM 번호</th>
                  <th>상태</th>
                  <th>버전</th>
                  <th>상세</th>
                </tr>
              </thead>
              <tbody>
                {data.boms.map((b) => (
                  <tr key={b.id}>
                    <td>BOM {text(b.number)}</td>
                    <td>
                      <Badge value={b.status} />
                    </td>
                    <td>{text(b.version)}</td>
                    <td>
                      <Link className="table-link" href={"/bom/" + b.id}>
                        자재 구성 열기 →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            message={
              published
                ? "등록된 BOM이 없습니다."
                : "품목 개정을 발행한 후 BOM을 작성하세요."
            }
          />
        )}
      </section>
      {edit !== undefined && (
        <Modal
          title={edit ? "개정 초안 수정" : "새 품목 개정"}
          onClose={() => setEdit(undefined)}
        >
          <Editor
            initial={
              edit || { name: data.name, unit_id: data.unit_id, notes: "" }
            }
            fields={[
              { key: "name", label: "개정 품목명", required: true },
              { key: "notes", label: "변경 사유·비고" },
            ]}
            cancel={() => setEdit(undefined)}
            save={async (values) => {
              await ctx.request(
                edit
                  ? "/revisions/" + edit.id
                  : "/products/" + id + "/revisions",
                edit ? "PATCH" : "POST",
                {
                  name: values.name,
                  notes: values.notes || "",
                  unit_id: data.unit_id,
                  ...(edit ? { version: edit.version } : {}),
                },
              );
              setEdit(undefined);
              setNotice("개정 초안을 저장했습니다.");
              await load();
            }}
          />
        </Modal>
      )}
      {publishTarget && (
        <Modal title="품목 개정 발행" onClose={() => setPublishTarget(null)}>
          <div className="modal-body">
            <p>
              개정 {text(publishTarget.number)}을 발행할까요? 이전 발행 개정과
              BOM은 이력으로 전환되며, 새 개정은 직접 수정할 수 없습니다.
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  await ctx.request(
                    "/revisions/" + publishTarget.id + "/publish",
                    "POST",
                    { version: publishTarget.version },
                  );
                  setPublishTarget(null);
                })
              }
            >
              발행 확정
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
type Item = { material_id: string; unit_id: string; quantity: string };
type BomData = Row & {
  items: Row[];
  product_name: string;
  product_code: string;
};
export function BomDetail({ ctx, id }: { ctx: Context; id: string }) {
  const [data, setData] = useState<BomData | null>(null),
    [products, setProducts] = useState<Row[]>([]),
    [units, setUnits] = useState<Row[]>([]),
    [items, setItems] = useState<Item[]>([]),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState(false),
    [dirty, setDirty] = useState(false);
  const load = useCallback(async () => {
    try {
      const [b, p, u] = await Promise.all([
        ctx.request<BomData>("/boms/" + id),
        allRows(ctx, "/products"),
        allRows(ctx, "/masters/units"),
      ]);
      setData(b);
      setProducts(p);
      setUnits(u);
      setItems(
        b.items.map((i) => ({
          material_id: text(i.material_id),
          unit_id: text(i.unit_id),
          quantity: text(i.quantity),
        })),
      );
      setDirty(false);
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  }, [ctx, id]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  if (!data)
    return (
      <>
        <ErrorBox error={error} retry={load} />
        {!error && <Loading />}
      </>
    );
  const editable = data.status === "DRAFT" && ctx.can("product.write");
  const update = (index: number, patch: Partial<Item>) => {
    setItems((old) =>
      old.map((i, n) => (n === index ? { ...i, ...patch } : i)),
    );
    setDirty(true);
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await ctx.request("/boms/" + id, "PATCH", {
        version: data.version,
        items,
      });
      await load();
      setNotice("BOM 자재 구성을 저장했습니다.");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Link href="/bom" className="back-link">
        <ArrowLeft size={16} />
        BOM 목록
      </Link>
      <Heading
        title={data.product_name}
        description={`${data.product_code} · BOM ${data.number} · 품목 개정 ${data.revision_number}`}
        action={
          <div className="button-row">
            <Badge value={data.status} />
            {data.status === "DRAFT" && ctx.can("product.publish") && (
              <button
                className="primary"
                disabled={busy || dirty}
                onClick={() => setConfirm(true)}
              >
                <Send size={16} />
                BOM 발행
              </button>
            )}
          </div>
        }
      />
      <ErrorBox error={error} />
      {notice && <Notice>{notice}</Notice>}
      <div className="notice info">
        <Package size={20} />
        <span>
          아래 소요량은 산출 품목 <strong>기본 단위 1개분</strong>의 자재
          구성입니다.{" "}
          {editable
            ? "초안을 저장한 후 발행할 수 있습니다."
            : "발행된 구성은 이력으로 보존됩니다."}
        </span>
      </div>
      <section className="panel">
        <div className="panel-title">
          <h2>
            자재 구성 <span className="count">{items.length}</span>
          </h2>
          {editable && (
            <button
              className="secondary"
              onClick={() => {
                setItems([
                  ...items,
                  { material_id: "", unit_id: "", quantity: "" },
                ]);
                setDirty(true);
              }}
            >
              <Plus size={16} />
              자재 추가
            </button>
          )}
        </div>
        {items.length ? (
          <div className="table-scroll">
            <table className="bom-table">
              <thead>
                <tr>
                  <th>자재 품목</th>
                  <th>소요량</th>
                  <th>단위</th>
                  {editable && <th>삭제</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={index}>
                    <td>
                      {editable ? (
                        <select
                          aria-label={`자재 ${index + 1}`}
                          value={item.material_id}
                          onChange={(e) => {
                            const p = products.find(
                              (p) => p.id === e.target.value,
                            );
                            update(index, {
                              material_id: e.target.value,
                              unit_id: String(p?.unit_id || ""),
                            });
                          }}
                        >
                          <option value="">자재를 선택하세요</option>
                          {products
                            .filter((p) => p.id !== data.product_id && p.active)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {text(p.code)} · {text(p.name)}
                              </option>
                            ))}
                        </select>
                      ) : (
                        text(
                          products.find((p) => p.id === item.material_id)?.name,
                        )
                      )}
                    </td>
                    <td>
                      {editable ? (
                        <input
                          aria-label={`소요량 ${index + 1}`}
                          type="number"
                          min="0.000001"
                          step="0.000001"
                          value={item.quantity}
                          onChange={(e) =>
                            update(index, { quantity: e.target.value })
                          }
                        />
                      ) : (
                        item.quantity
                      )}
                    </td>
                    <td>
                      {editable ? (
                        <select
                          aria-label={`단위 ${index + 1}`}
                          value={item.unit_id}
                          onChange={(e) =>
                            update(index, { unit_id: e.target.value })
                          }
                        >
                          <option value="">단위 선택</option>
                          {units
                            .filter((u) => u.active)
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {text(u.code)} · {text(u.name)}
                              </option>
                            ))}
                        </select>
                      ) : (
                        text(units.find((u) => u.id === item.unit_id)?.code)
                      )}
                    </td>
                    {editable && (
                      <td>
                        <button
                          className="icon-button danger-icon"
                          aria-label={`자재 ${index + 1} 삭제`}
                          onClick={() => {
                            setItems(items.filter((_, n) => n !== index));
                            setDirty(true);
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty message="자재를 추가해 BOM을 구성하세요." />
        )}
        <div className="panel-actions">
          <span>
            {dirty
              ? "저장하지 않은 변경사항이 있습니다."
              : "현재 저장된 구성입니다."}
          </span>
          {editable && (
            <button
              className="primary"
              disabled={busy || !dirty}
              onClick={save}
            >
              <Save size={16} />
              {busy ? "저장 중…" : "구성 저장"}
            </button>
          )}
        </div>
      </section>
      <div className="panel-note">
        자재 기본 단위와 다른 단위를 쓰려면 해당 방향의 환산이 등록되어 있어야
        합니다. 중복 자재·순환 참조·0 이하 수량은 저장할 수 없습니다.
      </div>
      {confirm && (
        <Modal title="BOM 발행" onClose={() => setConfirm(false)}>
          <div className="modal-body">
            <p>
              현재 구성을 발행할까요? 발행 후 수정할 수 없으며 기존 발행 BOM은
              이전 이력으로 전환됩니다.
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await ctx.request("/boms/" + id + "/publish", "POST", {
                    version: data.version,
                  });
                  setConfirm(false);
                  await load();
                  setNotice("BOM을 발행했습니다.");
                } catch (e) {
                  setError(e as Error);
                  setConfirm(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              발행 확정
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
