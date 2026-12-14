"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Context } from "./mes-app";
import { Row, date, text } from "@/lib/api";
import { allRows } from "./directory";
import { Heading, ErrorBox, Loading, Empty, Badge } from "./ui";
export function BackupHistory({ ctx }: { ctx: Context }) {
  const [rows, setRows] = useState<Row[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [query, setQuery] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await allRows(ctx, "/business/records/instance"));
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [ctx]);
  useEffect(() => {
    let stopped = false;
    void Promise.resolve().then(() => {
      if (!stopped) void load();
    });
    return () => {
      stopped = true;
    };
  }, [load]);
  const filtered = rows.filter((r) =>
    `${r.code} ${r.title} ${JSON.stringify(r.data)}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="backup-history">
      <Heading
        title="데이터백업이력조회"
        description="백업 실행 확인과 저장된 운영 정책을 구분해서 확인하세요."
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
      <div className="heating-metrics" aria-label="백업 확인 상태">
        {["최근 백업 시각", "백업 성공 여부", "복구 검증 결과"].map((n) => (
          <article key={n}>
            <h2>{n}</h2>
            <strong>—</strong>
            <p>실행 이력 미연결</p>
          </article>
        ))}
      </div>
      <div className="quality-guide">
        <h2>백업 실행 여부는 현재 화면에서 확인할 수 없습니다</h2>
        <p>현재 백업 실행 이력 수집·조회 기능은 구현되지 않았습니다.</p>
        <p>
          아래 정책을 저장·확정해도 백업이 실행되지는 않습니다. 운영 담당자가
          실제 백업 도구의 실행 로그·보관 위치·복구 검증 결과를 확인해야 합니다.
        </p>
        <Link className="text-button" href="/settings/instance">
          기존 백업 정책 설정 열기
        </Link>
      </div>
      <ErrorBox error={error} retry={() => void load()} />
      <section className="panel">
        <div className="ops-toolbar">
          <h2>저장된 백업·복구 정책</h2>
          <span>백업 실행 이력이 아닙니다</span>
        </div>
        <div className="ops-toolbar page-search-toolbar">
          <span>
            {loading ? "조회 중" : "검색 결과 " + filtered.length + "건"}
          </span>
          <label className="purchase-search">
            정책 검색
            <input
              placeholder="정책 이름·담당자·내용"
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
        ) : error ? null : !filtered.length ? (
          <Empty
            message="조회할 운영 정책이 없습니다."
            hint="검색어를 확인하거나 기존 백업 정책 설정에서 담당자와 운영 정책을 등록하세요."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "번호·정책",
                    "운영 담당",
                    "백업·복구 정책",
                    "등록 상태",
                    "수정 시각",
                  ].map((n) => (
                    <th key={n}>{n}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const d = r.data as Record<string, string>;
                  return (
                    <tr key={r.id}>
                      <td>
                        {text(r.code)}
                        <small className="purchase-title">
                          {text(r.title)}
                        </small>
                      </td>
                      <td>{d.owner}</td>
                      <td className="system-policy-text">{d.backup_policy}</td>
                      <td>
                        <Badge value={r.status} />
                      </td>
                      <td>{date(r.updated_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
