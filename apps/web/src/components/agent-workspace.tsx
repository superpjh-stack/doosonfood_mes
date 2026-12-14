"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  FileText,
  MessageSquare,
  RefreshCw,
  Search,
  Printer,
  CheckCircle2,
  Clock3,
} from "lucide-react";
import type { Context } from "./mes-app";
import type { Nav } from "@/lib/navigation";
import { mutate, type BusinessRow } from "./business";
import { date, type Row } from "@/lib/api";
import { allRows } from "./directory";
import { Empty, ErrorBox, Loading, Modal } from "./ui";
import { quantityText, quantityValue } from "@/lib/production-quantity";

type Metric = { label: string; value: string; unit: string; basis: string };
type Report = {
  summary: Metric[];
  items: Row[];
  evidence: Record<string, string[]>;
  notice: string;
  generated_at: string;
  start_date: string;
  end_date: string;
};
const topics: Record<string, [string, string]> = {
  PRODUCTION: [
    "생산",
    "선택 기간의 생산 수량을 단위별로 요약하고 작업지시 완료 현황을 알려주세요.",
  ],
  QUALITY: [
    "품질",
    "선택 기간의 검사 적합·부적합 건수와 현재 보류 현황을 정리해주세요.",
  ],
  DOWNTIME: ["비가동", "선택 기간에 확정된 비가동 기록과 원인을 정리해주세요."],
  INVENTORY: ["재고", "현재 재고와 장기 체류 LOT를 확인해주세요."],
  SHIPPING: ["출하", "선택 기간의 확정 출하 실적을 정리해주세요."],
};
const screens = [
  ["/ai/queries", "질문하기"],
  ["/ai/answers", "응답 읽기"],
  ["/ai/summary/production", "생산"],
  ["/ai/summary/defect", "불량"],
  ["/ai/summary/downtime", "비가동"],
  ["/ai/reports/daily", "일일 보고"],
  ["/ai/reports/weekly", "주간 보고"],
  ["/ai/history", "분석 이력"],
];
const evidenceNames: Record<string, string> = {
  movement_ids: "기간 재고 이동",
  inspection_ids: "기간 검사",
  shipment_ids: "기간 출하",
  order_ids: "전체 작업지시",
};
const statusNames: Record<string, string> = {
  DRAFT: "분석 대기",
  CLOSED: "분석 완료",
  CANCELLED: "취소",
};
function dayOffset(value: string, days: number) {
  const d = new Date(value + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function mode(value: unknown) {
  return value === "REMOTE"
    ? "외부 AI 참고 요약"
    : value === "LOCAL_AGGREGATE"
      ? "로컬 집계"
      : "분석 전";
}
function Evidence({ value }: { value: Record<string, unknown> }) {
  return (
    <div className="agent-evidence">
      {Object.entries(value).map(([key, ids]) =>
        Array.isArray(ids) ? (
          <details key={key}>
            <summary>
              {evidenceNames[key] || key} <strong>{ids.length}건</strong>
            </summary>
            <p>{ids.length ? ids.join(" · ") : "근거 기록 없음"}</p>
          </details>
        ) : null,
      )}
    </div>
  );
}
function Answer({ row }: { row: BusinessRow }) {
  const result = row.result;
  return (
    <article className="agent-answer" aria-label="분석 결과 상세">
      <div className="agent-result-meta">
        <span>{mode(result.mode)}</span>
        <span>{statusNames[row.status] || row.status}</span>
      </div>
      <h2>{row.title}</h2>
      <p className="agent-muted">
        {row.data.start_date} ~ {row.data.end_date} · {row.code}
      </p>
      <blockquote>{row.data.question || row.data.purpose}</blockquote>
      {row.status === "CLOSED" ? (
        <>
          <div className="agent-response">
            {String(result.text || "저장된 응답 본문이 없습니다.")}
          </div>
          <p className="agent-muted">
            {String(
              result.notice || "집계 근거를 확인한 뒤 업무 판단에 활용하세요.",
            )}
          </p>
          <h3>결과에 사용한 근거</h3>
          <Evidence
            value={(result.evidence as Record<string, unknown>) || {}}
          />
        </>
      ) : (
        <Empty
          message={
            row.status === "DRAFT"
              ? "질문이 준비되었습니다."
              : "취소된 분석입니다."
          }
          hint={
            row.status === "DRAFT"
              ? "내용과 기간을 확인한 뒤 분석을 실행하세요."
              : "이 기록은 분석을 실행할 수 없습니다."
          }
        />
      )}
    </article>
  );
}

export function AgentWorkspace({ ctx, config }: { ctx: Context; config: Nav }) {
  const queryScreen = config.path === "/ai/queries",
    answers = config.path === "/ai/answers",
    history = config.path === "/ai/history";
  const recordsScreen = queryScreen || answers || history,
    daily = config.view === "daily",
    weekly = config.view === "weekly",
    reportScreen = daily || weekly;
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });
  const [start, setStart] = useState(
      daily ? today : dayOffset(today, weekly ? -6 : -29),
    ),
    [end, setEnd] = useState(today);
  const [records, setRecords] = useState<BusinessRow[]>([]),
    [data, setData] = useState<Report | null>(null),
    [selected, setSelected] = useState<BusinessRow | null>(null);
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [topic, setTopic] = useState("PRODUCTION"),
    [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(true),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [run, setRun] = useState<BusinessRow | null>(null),
    [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const [draftCode, setDraftCode] = useState(() =>
    crypto.randomUUID().slice(0, 12),
  );
  const [editing, setEditing] = useState<BusinessRow | null>(null);
  const [cancelRow, setCancelRow] = useState<BusinessRow | null>(null);
  const [reason, setReason] = useState("");
  const pending = useRef(false),
    generation = useRef(0);
  const invalid =
    !start ||
    !end ||
    start > end ||
    (new Date(end).getTime() - new Date(start).getTime()) / 86400000 > 366;
  const load = useCallback(async () => {
    const seq = ++generation.current;
    setError(null);
    setLoading(true);
    try {
      if (recordsScreen) {
        const [questions, reports] = await Promise.all([
          allRows(ctx, "/business/records/query"),
          !queryScreen && ctx.can("analytics.read")
            ? allRows(ctx, "/business/records/report")
            : Promise.resolve([]),
        ]);
        const rows = [
          ...questions,
          ...reports.filter((r) => r.status === "CLOSED"),
        ].sort((a, b) =>
          String(b.updated_at).localeCompare(String(a.updated_at)),
        );
        if (seq === generation.current) setRecords(rows as BusinessRow[]);
      } else {
        if (invalid) {
          setData(null);
          return;
        }
        const result = await ctx.request<Report>(
          `/business/reports/${config.view}?start_date=${start}&end_date=${end}`,
        );
        if (seq === generation.current) setData(result);
      }
    } catch (e) {
      if (seq === generation.current) {
        setError(e as Error);
        setData(null);
      }
    } finally {
      if (seq === generation.current) setLoading(false);
    }
  }, [ctx, recordsScreen, queryScreen, invalid, config.view, start, end]);
  useEffect(() => {
    let stopped = false;
    void Promise.resolve().then(() => {
      if (!stopped) void load();
    });
    return () => {
      stopped = true;
    };
  }, [load]);
  const shown = records.filter(
    (r) =>
      (!answers || r.status === "CLOSED") &&
      (!filter || r.status === filter) &&
      `${r.title} ${r.code} ${r.data.question} ${r.result.text || ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const current = Math.min(page, Math.max(1, Math.ceil(shown.length / 10)));
  const active = selected || shown[0] || null;
  async function save() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const kind = reportScreen ? "report" : "query";
      const title = reportScreen
        ? `${daily ? "일일" : "주간"} 리포트 ${start} ~ ${end}`
        : question.trim().slice(0, 80);
      const row = await mutate<BusinessRow>(
        ctx,
        `/business/records/${kind}${editing ? "/" + editing.id : ""}`,
        editing ? "PUT" : "POST",
        {
          ...(editing
            ? { version: editing.version }
            : { code: (reportScreen ? "REPORT-" : "ASK-") + draftCode }),
          title,
          data: reportScreen
            ? {
                period: daily ? "DAILY" : "WEEKLY",
                start_date: start,
                end_date: end,
                purpose: "기간 업무 실적 검토",
              }
            : {
                topic,
                start_date: start,
                end_date: end,
                question: question.trim(),
              },
        },
      );
      setDraftCode(crypto.randomUUID().slice(0, 12));
      setEditing(null);
      setSelected(row);
      setRun(row);
      setNotice("초안을 저장했습니다. 분석 실행 전 내용을 확인하세요.");
      if (recordsScreen) await load();
    } catch (e) {
      setError(e as Error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function analyze() {
    if (!run || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const row = await mutate<BusinessRow>(
        ctx,
        `/business/records/${reportScreen ? "report" : "query"}/${run.id}/actions`,
        "POST",
        { action: "analyze", version: run.version },
      );
      setSelected(row);
      setRun(null);
      setNotice("분석 결과와 근거를 저장했습니다.");
      if (recordsScreen) await load();
    } catch (e) {
      setError(e as Error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function cancelDraft() {
    if (!cancelRow || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const row = await mutate<BusinessRow>(
        ctx,
        `/business/records/query/${cancelRow.id}/actions`,
        "POST",
        { action: "cancel", version: cancelRow.version, reason },
      );
      setSelected(row);
      setCancelRow(null);
      setReason("");
      setNotice("질문 초안을 취소했습니다.");
      await load();
    } catch (e) {
      setError(e as Error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const visibleData = !loading && !error && !invalid ? data : null;
  return (
    <section className="agent-workspace">
      <header className="agent-header">
        <div>
          <span className="agent-eyebrow">두손푸드 · 업무 분석</span>
          <h1>{config.title}</h1>
          <p>
            {queryScreen
              ? "궁금한 업무를 선택하고 질문하세요. 저장된 데이터에서 확인을 시작합니다."
              : answers
                ? "답변과 근거를 나란히 확인하고 다음 업무로 이어가세요."
                : history
                  ? "질문과 저장한 보고서의 분석 결과를 시간순으로 확인하세요."
                  : reportScreen
                    ? "회의에 바로 사용할 수 있는 기간 업무 브리핑입니다."
                    : "핵심 수치에서 근거까지, 현재 업무를 한눈에 읽어보세요."}
          </p>
        </div>
        <button
          className="secondary"
          onClick={() => void load()}
          disabled={loading || busy}
        >
          <RefreshCw size={17} />
          새로고침
        </button>
      </header>
      <nav className="agent-navigation" aria-label="Agent 화면 이동">
        {screens.map(([href, title], i) => (
          <Link
            href={`${href}?menu=plan-${49 + i}`}
            key={href}
            aria-current={config.path === href ? "page" : undefined}
          >
            {title}
          </Link>
        ))}
      </nav>
      <ErrorBox error={error} retry={() => void load()} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {recordsScreen ? (
        <>
          <div className="agent-overview">
            <div>
              <MessageSquare size={23} />
              <span>
                {queryScreen ? "저장한 질문" : "저장한 분석"}{" "}
                <strong>{loading || error ? "—" : records.length}</strong>
              </span>
            </div>
            <div>
              <CheckCircle2 size={23} />
              <span>
                분석 완료{" "}
                <strong>
                  {loading || error
                    ? "—"
                    : records.filter((r) => r.status === "CLOSED").length}
                </strong>
              </span>
            </div>
            <div>
              <Clock3 size={23} />
              <span>
                분석 대기{" "}
                <strong>
                  {loading || error
                    ? "—"
                    : records.filter((r) => r.status === "DRAFT").length}
                </strong>
              </span>
            </div>
          </div>
          {queryScreen && (
            <div className="agent-compose-layout">
              <section className="agent-composer">
                <h2>{editing ? "질문 초안 수정" : "무엇을 확인할까요?"}</h2>
                {editing && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setEditing(null);
                      setQuestion("");
                    }}
                  >
                    수정 취소
                  </button>
                )}
                <div className="agent-topics" aria-label="분석 주제">
                  {Object.entries(topics).map(([key, [title]]) => (
                    <button
                      key={key}
                      aria-pressed={topic === key}
                      onClick={() => setTopic(key)}
                    >
                      {title}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save();
                  }}
                >
                  <label>
                    질문·분석 목적
                    <textarea
                      aria-label="질문·분석 목적"
                      required
                      minLength={2}
                      maxLength={500}
                      placeholder="예: 이번 달 생산 현황과 검사 결과를 확인하고 싶어요."
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="agent-suggestion"
                    onClick={() => setQuestion(topics[topic][1])}
                  >
                    추천 질문 사용 <ArrowRight size={16} />
                    <span>{topics[topic][1]}</span>
                  </button>
                  <Period
                    start={start}
                    end={end}
                    setStart={setStart}
                    setEnd={setEnd}
                  />
                  {invalid && (
                    <p role="alert">
                      시작일부터 종료일까지 366일 이내로 선택하세요.
                    </p>
                  )}
                  <div className="agent-compose-footer">
                    <span>초안 저장 후 분석을 실행합니다.</span>
                    <button
                      className="primary"
                      disabled={
                        !ctx.can("ai.write") ||
                        busy ||
                        invalid ||
                        question.trim().length < 2
                      }
                    >
                      {editing ? "질문 수정하고 검토" : "질문 저장하고 검토"}{" "}
                      <ArrowRight size={17} />
                    </button>
                  </div>
                </form>
              </section>
              <aside className="agent-method">
                <span>분석을 읽는 기준</span>
                <h2>
                  숫자는 원장에서. <br />
                  판단은 근거와 함께.
                </h2>
                <p>
                  로컬 모드는 등록된 수치를 집계합니다. 자유로운 대화나 원인
                  추론을 수행하지 않습니다.
                </p>
                <p>
                  원격 모드에서는 질문과 집계 수치를 설정된 AI 공급자에게 보내
                  참고 요약을 받습니다.
                </p>
                <p>
                  생산·품질 판정이나 재고 변경은 원 업무 화면에서 처리합니다.
                </p>
              </aside>
            </div>
          )}
          <div className="agent-search">
            <h2>
              {queryScreen
                ? "내 질문 이어가기"
                : history
                  ? "분석 타임라인"
                  : "저장된 응답"}
            </h2>
            <label>
              <Search size={17} />
              <input
                aria-label="질문·응답 검색"
                placeholder="질문, 응답 내용, 기록 번호 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelected(null);
                  setPage(1);
                }}
              />
            </label>
            {!answers && (
              <select
                aria-label="분석 상태"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setSelected(null);
                  setPage(1);
                }}
              >
                <option value="">전체 상태</option>
                {Object.entries(statusNames).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {loading ? (
            <Loading />
          ) : error ? null : !shown.length ? (
            <Empty
              message={
                answers
                  ? "아직 저장된 응답이 없습니다."
                  : "조회 조건에 맞는 질문이 없습니다."
              }
              hint="질문하기에서 초안을 저장하고 분석을 실행하면 응답과 근거가 남습니다."
            />
          ) : (
            <div className={`agent-reader ${history ? "agent-history" : ""}`}>
              <div className="agent-record-list" aria-label="분석 기록">
                {shown.slice((current - 1) * 10, current * 10).map((r) => (
                  <button
                    key={r.id}
                    className={active?.id === r.id ? "selected" : ""}
                    aria-pressed={active?.id === r.id}
                    onClick={() => setSelected(r)}
                  >
                    <span>
                      {statusNames[r.status] || r.status} ·{" "}
                      {topics[r.data.topic]?.[0] ||
                        (r.kind === "report" ? "보고서" : "업무")}
                    </span>
                    <strong>{r.title}</strong>
                    <small>
                      {date(String(r.updated_at))} · {mode(r.result.mode)}
                    </small>
                    <small>{r.code}</small>
                  </button>
                ))}
                <div className="agent-pagination">
                  <button
                    disabled={current === 1}
                    onClick={() => setPage(current - 1)}
                  >
                    이전
                  </button>
                  <span>
                    {current} / {Math.max(1, Math.ceil(shown.length / 10))}
                  </span>
                  <button
                    disabled={current * 10 >= shown.length}
                    onClick={() => setPage(current + 1)}
                  >
                    다음
                  </button>
                </div>
              </div>
              {active && (
                <div>
                  <Answer row={active} />
                  {active.status === "DRAFT" && ctx.can("ai.write") && (
                    <div className="ops-actions agent-run">
                      {queryScreen && (
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => {
                            setEditing(active);
                            setQuestion(active.data.question);
                            setTopic(active.data.topic);
                            setStart(active.data.start_date);
                            setEnd(active.data.end_date);
                            document
                              .querySelector(".agent-composer")
                              ?.scrollIntoView({ behavior: "auto" });
                          }}
                        >
                          질문 수정
                        </button>
                      )}
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => {
                          setCancelRow(active);
                          setReason("");
                        }}
                      >
                        초안 취소
                      </button>
                      <button
                        className="primary agent-run"
                        disabled={busy}
                        onClick={() => setRun(active)}
                      >
                        이 질문 분석하기 <ArrowRight size={17} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {loading ? (
            <Loading />
          ) : visibleData ? (
            <Insights data={visibleData} view={config.view || ""} ctx={ctx} />
          ) : null}
          <section className="agent-period-panel">
            <div>
              <h2>{reportScreen ? "보고 기간" : "조회 기간"}</h2>
              <p>
                한국 표준시 기준 ·{" "}
                {weekly
                  ? "기본 조회 기간은 최근 7일입니다."
                  : "날짜를 바꾸면 해당 기간으로 다시 집계합니다."}
              </p>
            </div>
            <Period
              start={start}
              end={end}
              setStart={setStart}
              setEnd={setEnd}
            />
            <button
              className="secondary"
              onClick={() => {
                setStart(dayOffset(today, weekly ? -6 : 0));
                setEnd(today);
              }}
            >
              {weekly ? "최근 7일" : "오늘"}
            </button>
          </section>
          {invalid && (
            <p className="notice" role="alert">
              시작일부터 종료일까지 366일 이내로 선택하세요.
            </p>
          )}
          {visibleData && (
            <section className="agent-report-paper">
              <div className="agent-paper-title">
                <div>
                  <span>업무 브리핑 · {ctx.site.name}</span>
                  <h2>
                    {reportScreen
                      ? `${daily ? "일일" : "주간"} 업무 리포트`
                      : "집계 근거 확인"}
                  </h2>
                  <p>
                    {data?.start_date} ~ {data?.end_date} · 집계{" "}
                    {date(data?.generated_at || "")}
                  </p>
                </div>
                <FileText size={36} />
              </div>
              <p>{visibleData.notice}</p>
              {reportScreen ? (
                <div className="agent-briefing">
                  {visibleData.summary.map((m) => (
                    <section key={m.label}>
                      <h3>{m.label}</h3>
                      <strong>
                        {m.value} <small>{m.unit}</small>
                      </strong>
                      <p>{m.basis}</p>
                    </section>
                  ))}
                </div>
              ) : (
                <DataTable rows={visibleData.items} view={config.view || ""} />
              )}
              <details className="agent-source-details">
                <summary>집계에 사용한 기록 확인</summary>
                <Evidence value={visibleData.evidence} />
              </details>
              <div className="agent-report-actions">
                <button className="secondary" onClick={() => window.print()}>
                  <Printer size={16} />
                  인쇄 / PDF
                </button>
                {reportScreen &&
                  ctx.can("analytics.write") &&
                  ctx.can("analytics.read") && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => void save()}
                    >
                      보고서 초안 저장 <ArrowRight size={16} />
                    </button>
                  )}
              </div>
              {reportScreen && (
                <p className="agent-muted">
                  현재 화면은 조회 시점의 집계입니다. 보고서 초안을 저장하고
                  분석을 실행하면 결과와 근거가 보존됩니다.
                </p>
              )}
            </section>
          )}
          {reportScreen && selected && (
            <>
              <Answer row={selected} />
              {selected.status === "DRAFT" && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => setRun(selected)}
                >
                  저장한 보고서 분석 재개
                </button>
              )}
            </>
          )}
        </>
      )}
      {cancelRow && (
        <Modal
          title="질문 초안 취소"
          onClose={() => {
            if (!busy) setCancelRow(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void cancelDraft();
            }}
          >
            <div className="modal-body">
              <h3>{cancelRow.title}</h3>
              <label>
                취소 사유
                <textarea
                  required
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <ErrorBox error={error} />
            </div>
            <div className="modal-actions">
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() => setCancelRow(null)}
              >
                돌아가기
              </button>
              <button className="primary" disabled={busy || !reason.trim()}>
                취소 확정
              </button>
            </div>
          </form>
        </Modal>
      )}
      {run && (
        <Modal
          title="분석 실행 확인"
          onClose={() => {
            if (!busy) setRun(null);
          }}
        >
          <div className="modal-body">
            <h3>{run.title}</h3>
            <p>
              {run.data.start_date} ~ {run.data.end_date}
            </p>
            <p>{run.data.question || run.data.purpose}</p>
            <p className="notice">
              로컬 모드는 수치를 집계합니다. AI 설정이 원격 모드이면 질문·보고
              목적과 집계 수치를 지정된 공급자에게 전송합니다. 완료된 결과는
              직접 수정할 수 없습니다.
            </p>
            <ErrorBox error={error} />
          </div>
          <div className="modal-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setRun(null)}
            >
              나중에 실행
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => void analyze()}
            >
              {busy ? "분석 중…" : "분석 실행"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
function Period({
  start,
  end,
  setStart,
  setEnd,
}: {
  start: string;
  end: string;
  setStart: (s: string) => void;
  setEnd: (s: string) => void;
}) {
  return (
    <div className="agent-dates">
      <label>
        시작일
        <input
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          required
        />
      </label>
      <span>—</span>
      <label>
        종료일
        <input
          type="date"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          required
        />
      </label>
    </div>
  );
}
function Insights({
  data,
  view,
  ctx,
}: {
  data: Report;
  view: string;
  ctx: Context;
}) {
  const production = view === "production_summary",
    quality = view === "quality_summary",
    down = view === "downtime_summary";
  const rows = production
    ? data.items.filter((r) => r["거래"] === "PRODUCTION")
    : data.items;
  const total = quality
    ? rows.reduce((sum, r) => sum + Number(r["검사 건수"] || 0), 0)
    : 0;
  const minutes = down
    ? rows.reduce(
        (sum, r) => sum + (quantityValue(r["비가동 분"]) || BigInt(0)),
        BigInt(0),
      )
    : BigInt(0);
  const destination = production
    ? ["/production", "production.read", "생산 작업 확인"]
    : quality
      ? ["/quality", "quality.read", "검사·보류 확인"]
      : down
        ? ["/maintenance?menu=plan-42", "equipment.read", "보전 기록 확인"]
        : ["/monitoring/report", "analytics.read", "저장한 리포트 확인"];
  return (
    <div className="agent-insights">
      <section className="agent-key-message">
        <span>
          {data.start_date} — {data.end_date}
        </span>
        <h2>
          {production
            ? "단위별 생산 실적"
            : quality
              ? "검사 결과를 먼저 확인하세요"
              : down
                ? "비가동 기록과 원인을 한곳에서"
                : "업무 현황 브리핑"}
        </h2>
        <p>
          {production
            ? "생산 입고로 기록된 수량입니다. 서로 다른 단위는 합산하지 않습니다."
            : quality
              ? "제품 불량률이 아닌 검사 건수 기준입니다. 재검사도 포함됩니다."
              : down
                ? "확정·종결된 보전 기록의 시간입니다. 겹치는 시간은 포함되며 설비 가동률을 의미하지 않습니다."
                : "기간 실적과 현재 상태를 구분해 읽으세요. 업무 원장의 집계 결과입니다."}
        </p>
        {ctx.can(destination[1]) && (
          <Link href={destination[0]}>
            {destination[2]} <ArrowRight size={17} />
          </Link>
        )}
      </section>
      <div className="agent-insight-values">
        {production ? (
          rows.length ? (
            rows.map((r) => (
              <article key={r.id}>
                <span>기간 생산 입고</span>
                <strong>
                  {String(r["수량"])} <small>{String(r["단위"])}</small>
                </strong>
              </article>
            ))
          ) : (
            <Empty
              message="기간 내 생산 기록이 없습니다."
              hint="기간이나 생산 완료 기록을 확인하세요."
            />
          )
        ) : quality ? (
          <>
            <article>
              <span>전체 검사</span>
              <strong>
                {total} <small>건</small>
              </strong>
            </article>
            {rows.map((r) => (
              <article
                key={r.id}
                className={r["판정"] === "FAIL" ? "attention" : ""}
              >
                <span>
                  {r["판정"] === "PASS"
                    ? "적합"
                    : r["판정"] === "FAIL"
                      ? "부적합"
                      : String(r["판정"])}
                </span>
                <strong>
                  {String(r["검사 건수"])} <small>건</small>
                </strong>
                <meter
                  min={0}
                  max={Math.max(total, 1)}
                  value={Number(r["검사 건수"])}
                  aria-label={`${r["판정"]} 검사 비중`}
                />
              </article>
            ))}
          </>
        ) : down ? (
          <>
            <article>
              <span>기록된 비가동 합계</span>
              <strong>
                {quantityText(minutes)} <small>분</small>
              </strong>
            </article>
            <article>
              <span>확정 보전 기록</span>
              <strong>
                {rows.length} <small>건</small>
              </strong>
            </article>
          </>
        ) : (
          data.summary.map((m) => (
            <article key={m.label}>
              <span>{m.label}</span>
              <strong>
                {m.value} <small>{m.unit}</small>
              </strong>
              <p>{m.basis}</p>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
function DataTable({ rows, view }: { rows: Row[]; view: string }) {
  const relevant =
    view === "production_summary"
      ? rows.filter((r) => r["거래"] === "PRODUCTION")
      : view === "downtime_summary"
        ? [...rows].sort(
            (a, b) => Number(b["비가동 분"]) - Number(a["비가동 분"]),
          )
        : rows;
  const columns = Object.keys(relevant[0] || {}).filter((k) => k !== "id");
  return relevant.length ? (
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
          {relevant.map((r) => (
            <tr key={r.id}>
              {columns.map((c) => (
                <td key={c}>
                  {r[c] === "PRODUCTION"
                    ? "생산 입고"
                    : r[c] === "PASS"
                      ? "적합"
                      : r[c] === "FAIL"
                        ? "부적합"
                        : String(r[c] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty
      message="선택 기간에 집계할 기록이 없습니다."
      hint="날짜 범위를 변경하거나 원 업무 기록을 확인하세요."
    />
  );
}
