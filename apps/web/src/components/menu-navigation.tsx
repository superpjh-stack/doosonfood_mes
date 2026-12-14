"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ChevronRight,
  ChevronDown,
  LayoutDashboard,
  ShoppingCart,
  Boxes,
  Factory,
  ScanLine,
  Database,
  Wrench,
  Sparkles,
  Settings,
} from "lucide-react";
import { nav, type Nav } from "@/lib/navigation";
import { visibleNav } from "@/lib/plan-navigation";
import { menuGroup, menuGroups } from "@/lib/menu-groups";
import type { Context } from "./mes-app";
const icons = [
  Database,
  ShoppingCart,
  Boxes,
  Factory,
  ScanLine,
  ScanLine,
  Settings,
  LayoutDashboard,
  Wrench,
  Factory,
  Sparkles,
  LayoutDashboard,
  Settings,
];
export function MenuNavigation({
  ctx,
  active,
  close,
  query,
  compact,
  expand,
}: {
  ctx: Context;
  active?: Nav;
  close: () => void;
  query: string;
  compact: boolean;
  expand: () => void;
}) {
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const allowed = visibleNav.filter((n) => ctx.can(n.permission));
  const matches = allowed.filter((n) =>
    words.every((word) =>
      `${n.title} ${n.subtitle} ${menuGroup(n)}`
        .toLocaleLowerCase()
        .includes(word),
    ),
  );
  const activeGroup = active ? menuGroup(active) : "대시보드";
  return (
    <nav aria-label="주 메뉴">
      {words.length > 0 && (
        <p className="menu-count" role="status">
          메뉴 {matches.length}개
        </p>
      )}
      {[...menuGroups, "추가 업무"].map((group, index) => {
        const items = matches.filter((n) => menuGroup(n) === group);
        if (!items.length) return null;
        const Icon = icons[index];
        return (
          <details
            className="nav-section"
            key={`${group}-${activeGroup}-${!!words.length}-${compact}`}
            open={
              !compact &&
              (!!words.length ||
                group === activeGroup ||
                group === expandedGroup)
            }
          >
            <summary
              title={group}
              onClick={(e) => {
                if (compact) {
                  e.preventDefault();
                  setExpandedGroup(group);
                  expand();
                }
              }}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="nav-group-title">{group}</span>
              <ChevronDown
                size={14}
                className="nav-chevron"
                aria-hidden="true"
              />
            </summary>
            {items.map((n) => (
              <Link
                key={n.path}
                href={n.path}
                onClick={close}
                className={`nav-link ${active?.path === n.path ? "selected" : ""}`}
                aria-current={active?.path === n.path ? "page" : undefined}
              >
                {n.title}
                {active?.path === n.path && (
                  <ChevronRight size={14} aria-hidden="true" />
                )}
              </Link>
            ))}
          </details>
        );
      })}
      {!matches.length && (
        <div className="menu-no-results">
          일치하는 메뉴가 없습니다.
          <br />
          다른 업무 이름으로 검색해 주세요.
        </div>
      )}
    </nav>
  );
}

const steps: Record<string, string[]> = {
  "/shipment/returns": [
    "요약에서 승인 대기·격리 입고 대기 반품을 확인하세요.",
    "원 출하량과 기입고 누계를 확인한 뒤 접수를 승인하세요.",
    "신규 LOT로 격리 입고하면 자동 품질 보류됩니다. 반품 LOT에서 이후 품질 상태를 확인하세요.",
  ],
  "/sales-order": [
    "상단에서 승인 대기·출하 대기·납기 지연 수주를 확인하세요.",
    "납기 기간과 거래처·품목으로 조회하고, 초안을 수정한 뒤 수주 승인하세요.",
    "승인된 수주는 동일 품목의 완제품 LOT로 전량 출하합니다. 완료 건에서 출하 번호를 확인하세요.",
  ],
  "/shipping": [
    "상단에서 전체 출하 이력과 현재 출하 가능·보류 LOT를 확인하세요.",
    "출하 준비 LOT에서 검사·가용량을 확인하고 이 LOT 출하로 등록하세요.",
    "출하 이력은 기간·거래처·품목으로 검색하고 LOT 추적으로 원료 이력을 확인하세요.",
  ],
  "/c/status-board": [
    "큰 요약 지표에서 생산·검사·출하·품질 보류 상태를 확인하세요.",
    "필요하면 요약 아래에서 조회 기간을 변경하세요. 전체/기간/현재 상태 기준을 구분해 보세요.",
    "업무 바로가기에서 상세 내용을 확인하세요. 자동 갱신은 30초 간격이며 끌 수 있습니다.",
  ],
  "/c/equipment-monitoring": [
    "사업계획서 장비를 생산 설비·수집 제어·운영 네트워크로 나누어 확인하세요.",
    "표와 상세 카드를 전환하고 모델·공정·설비명으로 검색하세요.",
    "계획 초안은 연결 준비로 표시하며 실제 수신 기록이 있을 때만 가동 상태를 표시합니다.",
  ],
  "/monitoring/yield": [
    "전체 완료 지시의 손실 발생·없음·미등록 건수를 확인하세요.",
    "손실 상태나 지시·품목·사유로 실적을 검색하세요.",
    "양품률과 손실률의 계산 기준을 확인하고 지시 확인에서 원본 기록을 검토하세요.",
  ],
  "/monitoring/work-orders": [
    "요약에서 발행·진행 중·완료 건수를 확인하세요.",
    "상태와 지시 번호·품목·산출 LOT로 검색하세요.",
    "‘지시 확인’으로 생산 작업지시에서 해당 지시를 확인하고 다음 작업을 진행하세요.",
  ],
  "/monitoring/sales": [
    "출하일 기준 조회 기간을 선택하세요.",
    "품목·거래처·출하 번호·LOT로 검색해 실적을 좁혀 보세요.",
    "품목별 수량을 확인하고 출하 상세에서 개별 내역을 검토하세요.",
  ],
  "/monitoring/sales-order": [
    "진행 상태와 납기 기간을 선택하고 수주 번호·품목으로 검색하세요.",
    "납기 지연과 출하 대기 수주를 우선 확인하세요.",
    "‘수주 확인’에서 원본 수주를 확인·처리한 뒤 현황을 새로고침하세요.",
  ],
  "/monitoring/order": [
    "진행 상태와 납기 기간을 선택하고 발주 번호·품목으로 검색하세요.",
    "납기 지연과 입고 대기 발주를 우선 확인하세요.",
    "‘발주 확인’에서 원본 발주를 확인·처리한 뒤 현황을 새로고침하세요.",
  ],
  "/alarms": [
    "알람 유형을 선택하고 대상 번호나 내용으로 검색하세요.",
    "알람의 확인 방법을 읽고 관련 업무 화면에서 조치하세요.",
    "조치 후 새로고침해 현재 미해결 상태가 반영되었는지 확인하세요.",
  ],
  "/production": [
    "품목 개정과 BOM을 먼저 발행하세요.",
    "작업지시를 발행한 뒤 ‘자재 투입’에서 투입할 원료 LOT를 선택하세요.",
    "자재 투입 후 생산을 완료하고 품질 검사로 이동하세요.",
  ],
  "/inventory": [
    "품목·단위·창고를 먼저 등록하세요.",
    "‘원부재료 입고’에서 LOT 번호와 수량을 입력하세요.",
    "LOT 재고에서 잔량을, 입출고 원장에서 수량 변동을 확인하세요.",
  ],
  "/quality": [
    "검사할 LOT와 확인 근거를 준비하세요.",
    "‘검사 기록’에서 적합 여부와 근거를 기록하세요.",
    "별도 관리가 필요한 LOT는 보류 등록하고, 조치 후 보류·해제 이력에서 해제하세요.",
  ],
  "/lot-trace": [
    "조회할 LOT를 선택하세요.",
    "원료 방향과 산출 방향으로 연결된 LOT를 확인하세요.",
    "파생 LOT의 출하 이력을 함께 확인하세요.",
  ],
  "/product": [
    "기준 단위를 먼저 등록하세요.",
    "품목의 코드·이름·유형·단위를 입력하세요.",
    "품목 상세에서 개정을 확인·발행한 뒤 BOM을 작성하세요.",
  ],
  "/bom": [
    "발행된 품목 개정과 원료 품목을 준비하세요.",
    "BOM을 작성하고 원료별 단위와 소요량을 확인하세요.",
    "내용을 검토해 발행하면 생산 작업지시에서 사용할 수 있습니다.",
  ],
  "/unit-conversion": [
    "기준 단위 탭에서 단위 코드와 질량·부피 등 차원을 등록하세요.",
    "단위 환산 탭에서 같은 차원의 출발·도착 단위와 환산 계수를 입력하세요.",
    "입력 수량이 기준 단위로 어떻게 변환되는지 확인한 뒤 업무에 사용하세요.",
  ],
  "/process": [
    "생산 라인을 먼저 등록하세요.",
    "공정 코드·이름과 연결할 생산 라인을 입력하세요.",
    "검색으로 등록 결과를 확인하고 사용 여부를 관리하세요.",
  ],
  "/worker": [
    "현장 작업자 코드와 이름을 등록하세요.",
    "동일한 작업자가 이미 등록되어 있는지 먼저 검색하세요.",
    "로그인이 필요하면 사용자 관리에서 별도 계정을 등록하세요.",
  ],
  "/site": [
    "현재 접근 가능한 사업장을 확인하세요.",
    "화면 상단의 사업장 선택에서 작업할 사업장을 바꿀 수 있습니다.",
    "사업장 등록·수정은 권한이 있는 관리자만 처리할 수 있습니다.",
  ],
  "/settings/profile": [
    "현재 로그인한 사용자 정보를 확인하세요.",
    "표시 이름을 수정하려면 ‘정보 저장’을 누르세요.",
    "비밀번호 변경 시 현재 비밀번호가 필요하며, 변경 후 다시 로그인해야 합니다.",
  ],
  "/settings/permissions": [
    "업무에 필요한 조회·관리 권한을 확인하세요.",
    "권한그룹을 등록하거나 기존 그룹의 권한을 조정하세요.",
    "사용자 관리에서 사업장과 권한그룹을 연결하고 사용자별 권한에서 결과를 확인하세요.",
  ],
  "/settings/user-permissions": [
    "확인할 사용자를 선택하세요.",
    "현재 사업장에서 적용되는 권한과 권한그룹 출처를 확인하세요.",
    "권한을 바꾸려면 사용자 관리 또는 권한 관리에서 연결 관계를 수정하세요.",
  ],
  "/settings/users": [
    "로그인 계정과 현장 작업자 정보를 구분해 등록하세요.",
    "사용자 상세에서 사업장과 권한그룹을 연결하세요.",
    "계정을 사용 중지하기 전에 담당 업무를 확인하세요.",
  ],
  "/settings/audit-log": [
    "조회 기간과 결과를 선택하세요.",
    "행위자·동작·대상으로 검색 범위를 좁히세요.",
    "문제 상황을 문의할 때 요청 번호를 함께 전달하세요.",
  ],
};
export function MenuGuide({ config, ctx }: { config: Nav; ctx: Context }) {
  const instructions =
    steps[config.path] ||
    (config.view
      ? [
          "조회할 기간을 지정하고 조회를 누르세요.",
          "결과와 집계 근거를 함께 확인하세요. 값이 없으면 해당 기간의 원본 업무 기록을 확인하세요.",
          "필요한 결과는 인쇄 기능으로 확인하거나 보관하세요.",
        ]
      : config.business
        ? [
            config.subtitle,
            "새 기록을 등록한 뒤 상세 화면에서 입력 내용과 처리 상태를 확인하세요.",
            "화면에 표시된 처리 버튼으로 다음 단계로 진행하세요. 확정 전 대상·수량·근거를 확인하세요.",
          ]
        : [
            config.subtitle,
            "코드·이름 또는 검색 조건으로 기존 등록 여부를 먼저 확인하세요.",
            "입력 화면의 필수 항목을 채우고 저장 결과를 확인하세요.",
          ]);
  const related = (
    config.group === "제조 운영"
      ? nav.filter((n) => n.group === "제조 운영")
      : nav.filter((n) => n.group === config.group)
  ).filter((n) => n.path !== config.path && ctx.can(n.permission));
  return (
    <details className="menu-guide" key={config.path}>
      <summary>
        <span>{config.title} 사용 안내</span>
        <small>처음 사용하시나요?</small>
      </summary>
      <ol>
        {instructions.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>
      {related.length > 0 && (
        <div className="related-menus">
          <span>함께 사용하는 메뉴</span>
          {related.slice(0, 4).map((n) => (
            <Link key={n.path} href={n.path}>
              {n.title} <ChevronRight size={13} />
            </Link>
          ))}
        </div>
      )}
    </details>
  );
}
