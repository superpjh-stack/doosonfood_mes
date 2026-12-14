import Link from "next/link";
import type { Context } from "./mes-app";
const steps: Record<string, [string, string]> = {
  "plan-43": [
    "작업지시 확인 → 진행 관리로 이동",
    "진행 중인 작업부터 확인하세요. 작업지시 번호로 검색하면 해당 작업을 바로 찾을 수 있습니다.",
  ],
  "plan-44": [
    "라인 선택 → 연결된 생산계획·작업지시 확인",
    "조회용 라인 선택입니다. 작업자 세션 배정이나 실장비 라인 변경은 수행하지 않습니다.",
  ],
  "plan-45": [
    "자재 LOT 확인 → 투입 → 양품·손실 기록",
    "자재 투입과 생산 완료는 재고에 반영됩니다. 저장 전 작업지시·LOT·수량을 확인하세요. 실장비 가동/정지 명령은 제공하지 않습니다.",
  ],
  "plan-46": [
    "설비 상태 확인 → 필요한 점검·조치 확인",
    "수신 기록이 없는 장비는 현재 가동 여부를 판단하지 않습니다. 이 화면은 조회용이며 실장비를 제어하지 않습니다.",
  ],
  "plan-47": [
    "입고 대기 발주 확인 → 신규 LOT·창고 지정 → 전량 입고",
    "입고 시점에 발주 수량 전부를 새 LOT로 등록합니다. 분할 입고는 지원하지 않습니다.",
  ],
  "plan-48": [
    "승인 수주 확인 → 적합 완제품 LOT 선택 → 전량 출하",
    "승인된 수주를 출고 업무 기준으로 사용합니다. 별도 출고지시서 개체와 분할 출하는 지원하지 않습니다.",
  ],
};
export function PopWorkspace({ ctx, menu }: { ctx: Context; menu: string }) {
  const step = steps[menu];
  if (!step) return null;
  return (
    <section className="pop-workspace" aria-label="POP 현장 업무 안내">
      <div>
        <strong>현장 업무 · {ctx.site.name}</strong>
        <h2>{step[0]}</h2>
        <p>{step[1]}</p>
      </div>
      <nav aria-label="POP 작업 이동">
        {[
          [
            "/monitoring/work-orders?menu=plan-43",
            "작업지시",
            "production.read",
          ],
          ["/factory-line?menu=plan-44", "라인 조회", "master.read"],
          ["/production?menu=plan-45", "생산 진행", "production.read"],
          [
            "/c/equipment-monitoring?menu=plan-46",
            "설비 목록",
            "equipment.read",
          ],
          ["/order?menu=plan-47", "발주·입고", "purchase.read"],
          ["/sales-order?menu=plan-48", "출고 작업", "sales.read"],
        ]
          .filter(([, , permission]) => ctx.can(permission))
          .map(([href, name]) => (
            <Link key={href} href={href}>
              {name} →
            </Link>
          ))}
      </nav>
    </section>
  );
}
