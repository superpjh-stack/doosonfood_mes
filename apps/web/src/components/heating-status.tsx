"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Context } from "./mes-app";
import { date } from "@/lib/api";
import { Heading, ErrorBox, Loading, Empty } from "./ui";
type Device = {
  id: string;
  설비: string;
  이름: string;
  "장비 분류": string;
  "생산 라인"?: string;
  "수집 상태": string;
  "가동 상태": string;
  "마지막 수신": string;
  "마지막 관측": string;
  카운터: string;
  "수집 건수": string;
};
type Report = { items: Device[]; generated_at: string };
const states: Record<string, string> = {
  RUNNING: "가동 중",
  IDLE: "대기",
  STOPPED: "정지",
  FAULT: "이상",
};
export function HeatingStatusPage({ ctx }: { ctx: Context }) {
  const [data, setData] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [selected, setSelected] = useState(""),
    [query, setQuery] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await ctx.request<Report>("/business/reports/telemetry"));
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
  const devices = (data?.items || []).filter((r) =>
    ["생산 설비", "기타 설비"].includes(r["장비 분류"]),
  );
  const filtered = devices.filter((r) =>
    `${r.설비} ${r.이름} ${r["생산 라인"] || ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const device = devices.find((r) => r.id === selected);
  const timestamp = (s: string) =>
    s && s !== "—" ? date(s) : "수신 기록 없음";
  return (
    <section className="heating-status-page">
      <Heading
        title="가열조리가동현황조회"
        description="가열조리 공정의 수집 준비 상태와 설비 수신 참고 정보를 확인하세요."
        action={
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            {loading ? "조회 중…" : "새로고침"}
          </button>
        }
      />
      <section className="heating-readiness" aria-label="가열조리 수집 상태">
        <div>
          <span className="badge neutral">전용 수집 연결 전</span>
          <h2>가열조리 운전 상태는 아직 확인할 수 없습니다</h2>
          <p>
            가열조리 설비와 전용 측정값 수집이 아직 연결되지 않았습니다.
            온도·시간·교반 상태 및 기준 이탈을 자동 판정하지 않습니다.
          </p>
        </div>
        <strong>실시간 측정값 없음</strong>
      </section>
      <div className="heating-metrics" aria-label="가열조리 관리 항목">
        {[
          ["가열 온도", "온도 수집 미연결"],
          ["가열 시간", "시작·종료 기록 미연결"],
          ["교반 상태", "상태 신호 미연결"],
          ["기준 이탈", "측정값·승인 기준 확인 필요"],
        ].map(([name, hint]) => (
          <article key={name}>
            <h2>{name}</h2>
            <strong aria-label={`${name} 미수집`}>—</strong>
            <p>{hint}</p>
          </article>
        ))}
      </div>
      <p className="equipment-caption">
        사업계획서의 가열조리 관리 항목입니다. ‘—’는 0이나 정상 판정이 아닌
        미수집을 뜻합니다. 멸균(레토르트)과 가열조리는 별도 공정입니다.
      </p>
      <section className="panel heating-reference">
        <div className="ops-toolbar">
          <h2>설비 수신 참고</h2>
          <span>
            {data ? `마지막 조회 ${date(data.generated_at)}` : "조회 전"}
          </span>
        </div>
        <p className="equipment-caption">
          생산·기타 설비 중 현장에서 확인한 설비를 선택하세요. 아래 선택은 참고
          조회용이며 가열조리 설비로 등록하거나 연결하지 않습니다. 기존
          상태·카운터 기록으로 가열 온도나 시간을 추정하지 않습니다.
        </p>
        <ErrorBox error={error} retry={() => void load()} />
        {error && data && (
          <p className="notice">
            갱신에 실패했습니다. 마지막 성공 조회 기록을 표시합니다.
          </p>
        )}
        <div className="ops-toolbar purchase-filter-bar">
          <label>
            참고 설비
            <select
              aria-label="참고 설비"
              value={selected}
              disabled={loading}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">설비를 직접 선택하세요</option>
              {(device && !filtered.some((r) => r.id === device.id)
                ? [device, ...filtered]
                : filtered
              ).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.설비} · {r.이름}
                </option>
              ))}
            </select>
          </label>
          <label className="purchase-search">
            설비 검색
            <input
              value={query}
              placeholder="설비 코드·이름·라인 검색"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {(selected || query) && (
            <button
              className="secondary"
              onClick={() => {
                setSelected("");
                setQuery("");
              }}
            >
              선택·검색 초기화
            </button>
          )}
        </div>
        {loading && !data ? (
          <Loading />
        ) : !data ? null : device ? (
          <article className="heating-device">
            <div className="ops-toolbar">
              <div>
                <h3>{device.이름}</h3>
                <span>
                  {device.설비} · {device["생산 라인"] || "라인 미지정"}
                </span>
              </div>
              <span className="equipment-connection">
                {device["수집 상태"]}
              </span>
            </div>
            <dl>
              <div>
                <dt>마지막 수신 가동 상태</dt>
                <dd>{states[device["가동 상태"]] || "확인 불가"}</dd>
              </div>
              <div>
                <dt>최근 카운터</dt>
                <dd>{device.카운터}</dd>
              </div>
              <div>
                <dt>마지막 수신</dt>
                <dd>{timestamp(device["마지막 수신"])}</dd>
              </div>
              <div>
                <dt>마지막 관측</dt>
                <dd>{timestamp(device["마지막 관측"])}</dd>
              </div>
            </dl>
            <p className="notice">
              {device["수집 상태"] === "정상 수신"
                ? "선택 설비가 보고한 최근 상태입니다. 가열조리 진행 여부나 완료를 의미하지 않습니다."
                : device["수집 상태"] === "수집 지연"
                  ? "수신이 지연되고 있습니다. 표시된 가동 상태를 현재 상태로 판단하지 마세요."
                  : "실제 가동 여부를 확인할 수 없습니다. 연결 준비·미연결은 고장 판정이 아닙니다."}
            </p>
            <Link
              className="text-button"
              href={`/equipment/master?q=${encodeURIComponent(device.설비)}`}
            >
              선택 설비 정보 확인 →
            </Link>
          </article>
        ) : (
          <Empty
            message={
              query && !filtered.length
                ? "검색 조건에 맞는 설비가 없습니다."
                : "참고할 설비를 선택하세요."
            }
            hint="현재 목록에 가열조리 설비가 없으면 설비 정보에서 실물 장비와 등록 내용을 먼저 확인하세요."
          />
        )}
      </section>
      <section className="panel heating-preparation">
        <h2>가열조리 데이터 연결 전 확인할 사항</h2>
        <ol>
          <li>
            <strong>실제 설비와 생산 라인 확인</strong>
            <p>현장 장비와 등록된 모델·라인을 확인합니다.</p>
            <Link href="/equipment/master?menu=plan-08">설비 정보 확인 →</Link>
          </li>
          <li>
            <strong>작업표준과 승인 기준 확인</strong>
            <p>온도·시간·교반 조건은 승인된 문서를 기준으로 확인합니다.</p>
            {ctx.can("document.read") && (
              <Link href="/document?menu=plan-03">작업표준 확인 →</Link>
            )}
          </li>
          <li>
            <strong>수집 신호와 기록 근거 확인</strong>
            <p>
              전용 자동 수집은 미구현입니다. 기존 수동 공정기록은 자동 수집값과
              구분해 관리합니다.
            </p>
            {ctx.can("quality.read") && (
              <Link href="/c/process-log">공정기록 확인 →</Link>
            )}
          </li>
        </ol>
      </section>
    </section>
  );
}
