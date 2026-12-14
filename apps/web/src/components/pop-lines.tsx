"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Context } from "./mes-app";
import type { BusinessRow } from "./business";
import { Row, text } from "@/lib/api";
import { allRows } from "./directory";
import { Heading, Loading, ErrorBox, Empty, Badge } from "./ui";
export function PopLines({ ctx }: { ctx: Context }) {
  const [lines, setLines] = useState<Row[]>([]),
    [plans, setPlans] = useState<BusinessRow[]>([]),
    [selected, setSelected] = useState(""),
    [query, setQuery] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [l, p] = await Promise.all([
        allRows(ctx, "/masters/lines"),
        ctx.can("production.read")
          ? allRows(ctx, "/business/records/plan")
          : Promise.resolve([]),
      ]);
      setLines(l);
      setPlans(p as BusinessRow[]);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [ctx]);
  useEffect(() => {
    let stop = false;
    void Promise.resolve().then(() => {
      if (!stop) void load();
    });
    return () => {
      stop = true;
    };
  }, [load]);
  const visible = lines.filter((r) =>
    `${r.code} ${r.name}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const line = lines.find((r) => r.id === selected),
    linked = plans
      .filter((p) => p.data.line_id === selected)
      .sort((a, b) => b.data.due_date.localeCompare(a.data.due_date));
  return (
    <section className="pop-lines">
      <Heading
        title="라인선택"
        description="등록된 생산 라인을 선택해 연결된 계획과 작업지시를 조회하세요."
        action={
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            새로고침
          </button>
        }
      />
      <ErrorBox error={error} retry={() => void load()} />
      <div className="heating-metrics">
        <article>
          <h2>등록 라인</h2>
          <strong>{loading || error ? "—" : lines.length}</strong>
        </article>
        <article>
          <h2>사용 중</h2>
          <strong>
            {loading || error ? "—" : lines.filter((r) => r.active).length}
          </strong>
        </article>
        <article>
          <h2>현재 조회 라인</h2>
          <strong className="pop-line-name">
            {line ? text(line.name) : "선택 전"}
          </strong>
        </article>
      </div>
      <section className="panel">
        <div className="ops-toolbar purchase-filter-bar">
          <h2>생산 라인 목록</h2>
          <label className="purchase-search">
            라인 검색
            <input
              placeholder="라인 코드·이름"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {query && (
            <button className="secondary" onClick={() => setQuery("")}>
              검색 초기화
            </button>
          )}
        </div>
        {loading ? (
          <Loading />
        ) : error ? null : !visible.length ? (
          <Empty
            message="조회할 라인이 없습니다."
            hint="검색 조건이나 생산라인 기준정보를 확인하세요."
          />
        ) : (
          <div className="pop-line-grid">
            {visible.map((r) => (
              <button
                key={r.id}
                className={selected === r.id ? "selected" : ""}
                aria-pressed={selected === r.id}
                onClick={() => setSelected(r.id)}
              >
                <strong>{text(r.name)}</strong>
                <span>{text(r.code)}</span>
                <small>{r.active ? "사용 중" : "사용 중지 · 이력 조회"}</small>
              </button>
            ))}
          </div>
        )}
      </section>
      {line && !loading && !error && (
        <section className="panel">
          <div className="ops-toolbar">
            <h2>{text(line.name)} · 연결 생산계획</h2>
            <button className="secondary" onClick={() => setSelected("")}>
              라인 선택 해제
            </button>
          </div>
          <p className="equipment-caption">
            라인을 명시한 생산계획과 그 계획에서 생성된 작업지시만 표시합니다.
            직접 발행한 작업지시는 임의로 라인에 연결하지 않습니다.
          </p>
          {!ctx.can("production.read") ? (
            <p className="notice">
              연결 생산계획 조회에는 생산 조회 권한이 필요합니다.
            </p>
          ) : !linked.length ? (
            <Empty
              message="이 라인에 연결된 생산계획이 없습니다."
              hint="라인 정보만 조회한 상태입니다. 현장 작업 세션이나 장비 배정은 변경되지 않았습니다."
            />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {["계획 번호·제목", "계획일", "상태", "작업지시"].map(
                      (n) => (
                        <th key={n}>{n}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {linked.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.code}
                        <small className="purchase-title">{p.title}</small>
                      </td>
                      <td>{p.data.due_date}</td>
                      <td>
                        <Badge value={p.status} />
                      </td>
                      <td>
                        {p.result.order_code ? (
                          <Link
                            className="button secondary"
                            href={`/production?menu=plan-45&q=${encodeURIComponent(String(p.result.order_code))}`}
                          >
                            {String(p.result.order_code)} 진행 확인
                          </Link>
                        ) : (
                          "작업지시 미생성"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
