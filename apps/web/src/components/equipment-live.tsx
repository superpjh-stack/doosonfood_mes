"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RefreshCw, Printer } from "lucide-react";
import type { Context } from "./mes-app";
import { date } from "@/lib/api";
import { Heading, Loading, ErrorBox, Empty, Notice } from "./ui";
import { EventDialog } from "./business";
type Device = {
  "라인 ID"?: string;
  "생산 라인"?: string;
  "장비 분류": string;
  "공정·용도": string;
  "관리 항목": string;
  모델: string;
  "등록 상태": string;
  id: string;
  설비: string;
  이름: string;
  상태: string;
  카운터: string;
  "수집 상태": string;
  "가동 상태": string;
  "마지막 관측": string;
  "마지막 수신": string;
  "수집 건수": string;
};
type Report = { items: Device[]; generated_at: string };
const states: Record<string, string> = {
  RUNNING: "가동 중",
  IDLE: "대기",
  STOPPED: "정지",
  FAULT: "이상",
};
const stamp = (s: string) => (s && s !== "—" ? date(s) : "수신 기록 없음");
export function EquipmentLivePage({
  ctx,
  lineView = false,
  equipmentView = false,
  pop = false,
}: {
  ctx: Context;
  lineView?: boolean;
  equipmentView?: boolean;
  pop?: boolean;
}) {
  const [line, setLine] = useState("");
  const [display, setDisplay] = useState(lineView || pop ? "cards" : "table");
  const [group, setGroup] = useState("");
  const [data, setData] = useState<Report | null>(null),
    [loading, setLoading] = useState(true),
    [refreshing, setRefreshing] = useState(false),
    [error, setError] = useState<Error | null>(null);
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [auto, setAuto] = useState(true),
    [eventOpen, setEventOpen] = useState(false),
    [notice, setNotice] = useState(""),
    [page, setPage] = useState(1);
  const pending = useRef(false);
  const load = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setRefreshing(true);
    setError(null);
    try {
      setData(await ctx.request<Report>("/business/reports/telemetry"));
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
      setRefreshing(false);
      pending.current = false;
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
  useEffect(() => {
    if (!auto) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !eventOpen) void load();
    }, 30000);
    return () => clearInterval(timer);
  }, [auto, eventOpen, load]);
  const items = data?.items || [],
    words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const attention = (r: Device) =>
    ["미연결", "수집 지연"].includes(r["수집 상태"]) ||
    r["가동 상태"] === "FAULT";
  const match = (r: Device, value: string) =>
    !value ||
    (value === "attention"
      ? attention(r)
      : value === "RUNNING"
        ? r["수집 상태"] === "정상 수신" && r["가동 상태"] === "RUNNING"
        : r["수집 상태"] === value || r["가동 상태"] === value);
  const rows = items
    .filter(
      (r) =>
        match(r, filter) &&
        (!group || r["장비 분류"] === group) &&
        (!line || (r["라인 ID"] || "unassigned") === line) &&
        words.every((w) =>
          `${r["생산 라인"] || "라인 미지정"} ${r.설비} ${r.이름} ${r.모델} ${r["공정·용도"]} ${r["수집 상태"]} ${states[r["가동 상태"]] || ""}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .sort(
      (a, b) =>
        Number(attention(b)) - Number(attention(a)) ||
        a.설비.localeCompare(b.설비),
    );
  const lineGroups = Array.from(
    new Set(items.map((r) => r["라인 ID"] || "unassigned")),
  )
    .map((id) => {
      const devices = items.filter(
        (r) => (r["라인 ID"] || "unassigned") === id,
      );
      return { id, name: devices[0]?.["생산 라인"] || "라인 미지정", devices };
    })
    .sort(
      (a, b) =>
        Number(b.id === "unassigned") - Number(a.id === "unassigned") ||
        a.name.localeCompare(b.name),
    );
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    current = Math.min(page, pages);
  return (
    <section className="equipment-live-page">
      <Heading
        title={
          pop
            ? "설비목록"
            : lineView
              ? "라인가동현황조회"
              : equipmentView
                ? "설비가동현황조회"
                : "설비 통합 모니터링"
        }
        description={
          lineView
            ? "라인별 설비 연결 현황과 최근 수신 상태를 확인하세요. 미연결 설비의 현재 가동 여부는 판단하지 않습니다."
            : "사업계획서의 장비 구성과 실시간 수신 현황을 한곳에서 확인하세요."
        }
        action={
          <div className="ops-actions">
            <button
              className="secondary"
              disabled={refreshing}
              onClick={() => void load()}
            >
              <RefreshCw size={16} />
              {refreshing ? "갱신 중…" : "새로고침"}
            </button>
            <button
              className="secondary"
              disabled={!data || loading}
              onClick={() => window.print()}
            >
              <Printer size={16} />
              인쇄
            </button>
            {ctx.can("equipment.write") &&
              !lineView &&
              !equipmentView &&
              !pop && (
                <button className="primary" onClick={() => setEventOpen(true)}>
                  수집 이벤트 등록
                </button>
              )}
          </div>
        }
      />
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
      <ErrorBox error={error} retry={() => void load()} />
      {notice && <Notice>{notice}</Notice>}
      {error && data && (
        <p className="notice">
          갱신하지 못해 마지막 성공 조회 결과를 표시합니다. 아래 마지막 조회
          시각을 확인하세요.
        </p>
      )}
      {loading ? (
        <Loading />
      ) : (
        data && (
          <>
            <div className="purchase-context">
              <strong>
                {ctx.site.name} · 등록 장비 {items.length}대
              </strong>
              <span>마지막 조회 {date(data.generated_at)}</span>
            </div>
            <div className="purchase-status-cards" aria-label="설비 상태 요약">
              {[
                ["", "전체 설비"],
                ["RUNNING", "정상 수신·가동 중"],
                ["attention", "확인 필요"],
                ["수집 지연", "수집 지연"],
                ["연결 준비", "연결 준비"],
              ].map(([value, title]) => (
                <button
                  key={value}
                  className={filter === value ? "selected" : ""}
                  aria-pressed={filter === value}
                  onClick={() => {
                    setFilter(value);
                    setPage(1);
                  }}
                >
                  <span>{title}</span>
                  <strong>
                    {items.filter((r) => match(r, value)).length}
                    <small>대</small>
                  </strong>
                </button>
              ))}
            </div>
            <p className="equipment-caption">
              확인 필요는 미연결·수집 지연·마지막 가동 상태가 이상인 설비입니다.
              수집 지연·미연결 건수와 중복될 수 있습니다.
            </p>
            {lineView && (
              <section className="line-overview" aria-label="라인별 연결 현황">
                <div className="ops-toolbar">
                  <h2>라인별 설비 연결 현황</h2>
                  {line && (
                    <button
                      className="secondary"
                      onClick={() => {
                        setLine("");
                        setPage(1);
                      }}
                    >
                      전체 라인 보기
                    </button>
                  )}
                </div>
                <p className="equipment-caption">
                  설비에 등록된 라인만 표시합니다. 라인이 미지정된 장비는 임의
                  배정하지 않습니다. 아래 건수는 설비 수이며 라인 전체의
                  가동률이 아닙니다.
                </p>
                <div className="line-status-grid">
                  {lineGroups.map((l) => (
                    <button
                      key={l.id}
                      className={`line-status-card ${line === l.id ? "selected" : ""}`}
                      aria-pressed={line === l.id}
                      onClick={() => {
                        setLine(l.id);
                        setFilter("");
                        setGroup("");
                        setQuery("");
                        setPage(1);
                      }}
                    >
                      <strong>{l.name}</strong>
                      <span>등록 장비 {l.devices.length}대</span>
                      <dl>
                        <div>
                          <dt>정상 수신·가동 중</dt>
                          <dd>
                            {
                              l.devices.filter(
                                (r) =>
                                  r["장비 분류"] !== "운영·네트워크" &&
                                  match(r, "RUNNING"),
                              ).length
                            }
                            대
                          </dd>
                        </div>
                        <div>
                          <dt>확인 필요</dt>
                          <dd>{l.devices.filter(attention).length}대</dd>
                        </div>
                        <div>
                          <dt>연결 준비</dt>
                          <dd>
                            {
                              l.devices.filter(
                                (r) => r["수집 상태"] === "연결 준비",
                              ).length
                            }
                            대
                          </dd>
                        </div>
                      </dl>
                      <small>
                        {l.id === "unassigned"
                          ? "설비 정보에서 실제 생산 라인을 확인하세요"
                          : "선택하면 이 라인의 설비만 표시합니다"}
                      </small>
                    </button>
                  ))}
                </div>
                <nav className="order-flow" aria-label="라인 후속 업무">
                  {ctx.can("master.read") && (
                    <Link href="/factory-line">생산라인 정보 확인 →</Link>
                  )}
                  <Link href="/equipment/master?menu=plan-08">
                    설비·라인 연결 확인 →
                  </Link>
                </nav>
              </section>
            )}
            <div className="tabs equipment-display-tabs" aria-label="장비 분류">
              {["", "생산 설비", "수집·제어", "운영·네트워크"].map((value) => (
                <button
                  key={value}
                  className={group === value ? "active" : ""}
                  aria-pressed={group === value}
                  onClick={() => {
                    setGroup(value);
                    setPage(1);
                  }}
                >
                  {value || "전체 장비"}{" "}
                  {
                    items.filter((r) => !value || r["장비 분류"] === value)
                      .length
                  }
                  대
                </button>
              ))}
            </div>
            <p className="equipment-caption">
              사업계획서 장비는 초안도 표시합니다. 연결 준비는 고장이 아니며,
              운영·네트워크 장비는 생산 가동률에 포함하지 않습니다. 온도·압력
              등은 관리 예정 항목이고 실제 측정값이 아닙니다.
            </p>
            {equipmentView && (
              <nav className="order-flow" aria-label="설비 점검·조치 연결">
                <Link href="/equipment/check?menu=plan-39">점검 등록 →</Link>
                <Link href="/equipment/check?menu=plan-40">점검 이력 →</Link>
                <Link href="/maintenance?menu=plan-41">이상·보전 등록 →</Link>
                <Link href="/maintenance?menu=plan-42">고장·보전 이력 →</Link>
              </nav>
            )}
            <section className="panel">
              <div className="ops-toolbar purchase-filter-bar">
                {lineView && (
                  <label>
                    생산 라인
                    <select
                      aria-label="생산 라인"
                      value={line}
                      onChange={(e) => {
                        setLine(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">전체 라인</option>
                      {lineGroups.map((l) => (
                        <option value={l.id} key={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  상태 필터
                  <select
                    aria-label="설비 상태"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">전체 상태</option>
                    <option value="attention">확인 필요</option>
                    <option value="정상 수신">정상 수신</option>
                    <option value="수집 지연">수집 지연</option>
                    <option value="미연결">미연결</option>
                    <option value="연결 준비">연결 준비</option>
                    <option value="운영 장비">운영 장비</option>
                    {Object.entries(states).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="equipment-auto">
                  <input
                    type="checkbox"
                    checked={auto}
                    onChange={(e) => setAuto(e.target.checked)}
                  />
                  30초 자동 갱신
                </label>
                <label className="purchase-search">
                  설비 검색
                  <input
                    aria-label="설비 검색"
                    placeholder="라인·설비 코드·이름·모델 검색"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                {(query || filter || group || line) && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setQuery("");
                      setFilter("");
                      setGroup("");
                      setLine("");
                      setPage(1);
                    }}
                  >
                    검색 초기화
                  </button>
                )}
              </div>
              <div className="ops-toolbar">
                <h2>
                  {lineView
                    ? `${lineGroups.find((l) => l.id === line)?.name || "전체 라인"} · 설비 수신 현황`
                    : "설비별 수신 현황"}
                </h2>
                <span role="status">
                  검색 결과 {rows.length}대 · 확인 필요 우선
                </span>
              </div>
              {
                <div
                  className="tabs equipment-display-tabs"
                  aria-label="설비 보기 방식"
                >
                  <button
                    className={display === "table" ? "active" : ""}
                    aria-pressed={display === "table"}
                    onClick={() => setDisplay("table")}
                  >
                    표로 비교
                  </button>
                  <button
                    className={display === "cards" ? "active" : ""}
                    aria-pressed={display === "cards"}
                    onClick={() => setDisplay("cards")}
                  >
                    상세 카드
                  </button>
                </div>
              }
              {!rows.length ? (
                <Empty
                  message={
                    query || filter || group
                      ? "검색 조건에 맞는 설비가 없습니다."
                      : "등록된 장비가 없습니다."
                  }
                  hint={
                    query || filter || group
                      ? "검색 초기화로 전체 설비를 확인하세요."
                      : "설비관리에서 설비를 등록·확정한 뒤 수집 연결을 확인하세요."
                  }
                />
              ) : display === "table" ? (
                <div className="table-scroll equipment-monitor-table">
                  <table>
                    <thead>
                      <tr>
                        <th>설비 코드·이름</th>
                        <th>분류·용도·모델</th>
                        <th>등록·수집 상태</th>
                        <th>마지막 가동 상태</th>
                        <th>최근 카운터</th>
                        <th>마지막 정상 수신</th>
                        <th>마지막 관측</th>
                        <th>정상 수집</th>
                        <th>확인</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice((current - 1) * 10, current * 10).map((r) => (
                        <tr
                          key={r.id}
                          className={attention(r) ? "attention" : ""}
                        >
                          <td>
                            <strong>{r.설비}</strong>
                            <small className="purchase-title">{r.이름}</small>
                            {lineView && (
                              <small className="purchase-title">
                                {r["생산 라인"] || "라인 미지정"}
                              </small>
                            )}
                          </td>
                          <td>
                            {r["장비 분류"]}
                            <small className="purchase-title">
                              {r["공정·용도"]} · {r.모델}
                            </small>
                            <small className="purchase-title">
                              관리 항목: {r["관리 항목"]}
                            </small>
                          </td>
                          <td>
                            <small className="purchase-title">
                              {r["등록 상태"]}
                            </small>
                            <span className="equipment-connection">
                              {r["수집 상태"]}
                            </span>
                          </td>
                          <td>
                            {states[r["가동 상태"]] || "확인 불가"}
                            {r["수집 상태"] === "수집 지연" && (
                              <small className="purchase-title">
                                현재 상태 확인 필요
                              </small>
                            )}
                          </td>
                          <td>{r.카운터}</td>
                          <td>{stamp(r["마지막 수신"])}</td>
                          <td>{stamp(r["마지막 관측"])}</td>
                          <td>{r["수집 건수"]}건</td>
                          <td>
                            <Link
                              className="text-button"
                              href={`/equipment/master?q=${encodeURIComponent(r.설비)}`}
                            >
                              설비 정보 확인
                            </Link>
                            {equipmentView && (
                              <Link
                                className="text-button"
                                href={`/equipment/check?menu=plan-40&q=${encodeURIComponent(r.설비)}`}
                              >
                                점검 이력 확인
                              </Link>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="equipment-cards">
                  {rows.slice((current - 1) * 10, current * 10).map((r) => (
                    <article
                      className={`equipment-card ${attention(r) ? "attention" : ""}`}
                      key={r.id}
                    >
                      <div className="equipment-card-head">
                        <h3>
                          {r.이름}
                          <small>{r.설비}</small>
                        </h3>
                        <span className="equipment-connection">
                          {r["수집 상태"]}
                        </span>
                      </div>
                      <p>
                        {lineView && (
                          <>
                            <strong>{r["생산 라인"] || "라인 미지정"}</strong>
                            <br />
                          </>
                        )}
                        {r["장비 분류"]} · {r["공정·용도"]} · {r["등록 상태"]}
                        <br />
                        {r.모델}
                        <br />
                        관리 항목: {r["관리 항목"]}
                      </p>
                      <dl>
                        <div>
                          <dt>
                            {r["수집 상태"] === "정상 수신"
                              ? "가동 상태"
                              : "마지막 가동 상태"}
                          </dt>
                          <dd>{states[r["가동 상태"]] || "확인 불가"}</dd>
                        </div>
                        <div>
                          <dt>최근 카운터</dt>
                          <dd>{r.카운터}</dd>
                        </div>
                        <div>
                          <dt>마지막 정상 수신</dt>
                          <dd>{stamp(r["마지막 수신"])}</dd>
                        </div>
                        <div>
                          <dt>마지막 관측</dt>
                          <dd>{stamp(r["마지막 관측"])}</dd>
                        </div>
                        <div>
                          <dt>정상 수집 이력</dt>
                          <dd>{r["수집 건수"]}건</dd>
                        </div>
                      </dl>
                      <p>
                        {r["수집 상태"] === "연결 준비"
                          ? "사업계획서 등록 장비입니다. 설치·연결 확인 후 실제 수집 상태를 표시합니다."
                          : r["수집 상태"] === "운영 장비"
                            ? "현장 운영을 지원하는 장비입니다. 생산 설비의 가동 상태와 구분합니다."
                            : r["수집 상태"] === "미연결"
                              ? "정상 수신 기록이 없습니다. 연결 설정과 이벤트 전송을 확인하세요."
                              : r["수집 상태"] === "수집 지연"
                                ? "마지막 정상 이벤트 수신 후 5분이 지났습니다. 표시된 가동 상태는 현재 상태로 단정할 수 없습니다."
                                : r["가동 상태"] === "FAULT"
                                  ? "설비가 이상 상태를 보고했습니다. 현장 상태와 점검 기록을 확인하세요."
                                  : "최근 정상 수신한 이벤트의 상태입니다."}
                      </p>
                      <Link
                        className="text-button"
                        href={`/equipment/master?q=${encodeURIComponent(r.설비)}`}
                      >
                        설비 정보 확인
                      </Link>
                    </article>
                  ))}
                </div>
              )}
              <div className="ops-toolbar">
                <span>
                  {current} / {pages}페이지 · 페이지당 10대
                </span>
                <div className="ops-actions">
                  <button
                    className="secondary"
                    disabled={current <= 1}
                    onClick={() => setPage(current - 1)}
                  >
                    이전
                  </button>
                  <button
                    className="secondary"
                    disabled={current >= pages}
                    onClick={() => setPage(current + 1)}
                  >
                    다음
                  </button>
                </div>
              </div>
            </section>
            <p className="equipment-caption">
              실제 수신된 이벤트만 표시합니다. 확정 생산 설비에 수신 기록이
              없으면 미연결, 마지막 수신 후 5분을 넘으면 수집 지연으로
              표시합니다. 숨겨진 탭과 이벤트 입력 중에는 자동 갱신을 잠시
              멈춥니다.
            </p>
          </>
        )
      )}
    </section>
  );
}
