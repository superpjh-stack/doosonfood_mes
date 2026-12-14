import plan from "@/lib/business-plan.json";

export function BusinessPlan({ path }: { path: string }) {
  const equipment = path === "/equipment/master" || path === "/gateway";
  const kpi = path === "/settings/kpi-target" || path === "/c/status-board";
  const process = ["/process", "/c/process-log", "/c/mixing-log", "/quality/xray"].includes(path);
  if (!equipment && !kpi && !process) return null;
  return (
    <section className="plan-reference" aria-label="사업계획서 기준">
      <div className="plan-reference-heading"><strong>두손푸드 사업계획 기준</strong><span>마시는죽 · 이유식 · 전통죽</span></div>
      {kpi && <div className="plan-kpis">{plan.kpis.map(k => <article key={k.metric}><h3>{k.name}</h3><p>{k.baseline.toLocaleString()} → <strong>{k.target.toLocaleString()}</strong> {k.unit}</p><span>{k.improvement} 목표 · 가중치 0.5</span><small>{k.formula}</small></article>)}</div>}
      {kpi && <p>위 수치는 계획서의 기준·목표입니다. 실제 달성률은 근무시간과 공정별 투입·불량 수량이 확보된 뒤 산출합니다. 검사 적합률·작업지시 완료율과 구분합니다.</p>}
      <details><summary>{equipment ? "장비 23대 구성·규격 보기" : process ? "7개 공정의 수집 데이터 보기" : "성과지표 산정 근거 보기"}</summary>
        {equipment ? <div className="table-wrap"><table><thead><tr><th>장비</th><th>수량</th><th>모델·규격</th><th>구분 / 수집 정보</th></tr></thead><tbody>{plan.equipment.map(e => <tr key={e.code}><td>{e.name}</td><td>{e.count}대</td><td>{e.model}</td><td>{e.scope}<br/>{e.data}</td></tr>)}</tbody></table></div> : process ? <div className="table-wrap"><table><thead><tr><th>공정</th><th>수집 방식</th><th>관리 데이터</th></tr></thead><tbody>{plan.processes.map(p => <tr key={p.name}><td>{p.name}</td><td>{p.method}</td><td>{p.data}</td></tr>)}</tbody></table></div> : <p>계획서 10~12쪽 기준. 목표 적용기간은 담당자가 KPI 목표 등록 시 지정합니다.</p>}
        <p>출처: {plan.source}, 8~12·32쪽. 등록 자료는 계획 기준이며 설치·연결 완료를 의미하지 않습니다.</p>
        {process && <p>가열조리기 수량·모델, X-Ray와 멸균의 최종 순서는 현장 확인이 필요합니다. 품질 한계값과 장비 제어는 자동 설정하지 않습니다.</p>}
      </details>
    </section>
  );
}
