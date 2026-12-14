import Link from "next/link";
import { Row } from "@/lib/api";
export const masterGuides: Record<
  string,
  { name: string; steps: string[]; hint: string; href: string; link: string }
> = {
  products: {
    name: "품목",
    steps: ["품목과 기본 단위 등록", "상세에서 개정 작성", "검토 후 개정 발행"],
    hint: "원재료·반제품·완제품·포장재를 구분하세요. 발행된 품목 개정으로 BOM을 작성합니다.",
    href: "/bom?menu=plan-02",
    link: "BOM 관리로 이동",
  },
  boms: {
    name: "BOM",
    steps: [
      "발행된 품목 개정 선택",
      "원재료와 소요량 입력",
      "검토 후 BOM 발행",
    ],
    hint: "품목명을 누르면 원재료 구성과 개정 내용을 확인할 수 있습니다. 발행본 변경은 새 개정으로 진행하세요.",
    href: "/product?menu=plan-01",
    link: "품목 관리로 이동",
  },
  customers: {
    name: "거래처",
    steps: ["거래처 코드 등록", "거래처명 확인", "수주·출하에서 선택"],
    hint: "중복 등록 전 코드와 거래처명을 검색하세요. 더 이상 거래하지 않는 항목은 수정에서 사용 여부를 해제할 수 있습니다.",
    href: "/sales-order",
    link: "수주 업무로 이동",
  },
  workers: {
    name: "작업자",
    steps: ["작업자 코드 등록", "이름 확인", "사용 여부 관리"],
    hint: "작업자 기준정보와 시스템 로그인 계정은 별도로 관리합니다. 퇴사·전환 시 사용 여부를 확인하세요.",
    href: "/settings/users",
    link: "로그인 사용자 관리",
  },
  codes: {
    name: "공통코드",
    steps: ["기존 코드 검색", "코드와 명칭 등록", "사용 여부 확인"],
    hint: "업무에서 구분할 명칭을 일관되게 관리하세요. 이미 사용한 코드는 삭제 전에 연결된 업무를 확인하세요.",
    href: "/unit-conversion",
    link: "단위·환산 관리",
  },
  document: {
    name: "작업표준",
    steps: ["표준 내용과 적용일 작성", "검토 후 확정", "변경 시 새 개정 작성"],
    hint: "초안은 수정할 수 있습니다. 확정된 작업표준은 새 개정으로 변경하여 이전 내용을 보존합니다.",
    href: "/process",
    link: "공정 기준정보 확인",
  },
  standard: {
    name: "품질기준",
    steps: [
      "대상 품목과 검사항목 선택",
      "단위·허용범위·방법 입력",
      "검토 후 확정",
    ],
    hint: "실제 승인된 품질기준을 입력하세요. 확정 전에 하한·상한과 검사 단위를 함께 확인하세요.",
    href: "/product?menu=plan-01",
    link: "대상 품목 확인",
  },
  equipment: {
    name: "설비",
    steps: [
      "사업계획서 장비 확인",
      "실제 모델·라인 정보 보완",
      "확정 후 연결 상태 확인",
    ],
    hint: "등록 상태는 장비 가동 상태와 다릅니다. 사업계획서 장비의 미확인 정보는 현장에서 확인한 뒤 입력하세요.",
    href: "/c/equipment-monitoring",
    link: "통합 설비 모니터링",
  },
};
export function MasterOverview({
  kind,
  rows,
  loading,
  selected,
  onSelect,
}: {
  kind: string;
  rows: Row[] | null;
  loading: boolean;
  selected: string;
  onSelect: (value: string) => void;
}) {
  const guide = masterGuides[kind];
  if (!guide) return null;
  const revision = ["boms", "document", "standard", "equipment"].includes(kind);
  const filters = revision
    ? [
        ["", "전체 등록"],
        ["DRAFT", "작성 중"],
        [
          kind === "boms" ? "PUBLISHED" : "ACTIVE",
          kind === "equipment" ? "등록 확정" : "발행·확정",
        ],
        ["other", "종료·이전 이력"],
      ]
    : [
        ["", "전체 등록"],
        ["true", "사용 중"],
        ["false", "사용 중지"],
      ];
  const count = (value: string) =>
    rows?.filter(
      (r) =>
        !value ||
        (revision
          ? value === "other"
            ? !["DRAFT", kind === "boms" ? "PUBLISHED" : "ACTIVE"].includes(
                String(r.status),
              )
            : r.status === value
          : r.active === (value === "true")),
    ).length;
  return (
    <section className="master-overview" aria-label={`${guide.name} 현황`}>
      <div className="master-summary">
        {filters.map(([value, name]) => (
          <button
            type="button"
            key={value}
            className={selected === value ? "selected" : ""}
            aria-pressed={selected === value}
            disabled={value === "other"}
            onClick={() => onSelect(value)}
          >
            <span>{name}</span>
            <strong>
              {loading || !rows ? "—" : count(value)?.toLocaleString()}
              <small>건</small>
            </strong>
          </button>
        ))}
      </div>
      <div className="master-guide">
        <div>
          <h2>{guide.name} 관리 순서</h2>
          <ol>
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p>{guide.hint}</p>
        </div>
        <div className="master-links">
          <Link className="text-button" href={guide.href}>
            {guide.link} →
          </Link>
          {kind === "equipment" && (
            <Link className="text-button" href="/factory-line">
              생산라인 기준정보 →
            </Link>
          )}
        </div>
      </div>
      <p className="master-scope">
        선택 사업장 전체 기준 · 검색 조건과 관계없는 현황
      </p>
    </section>
  );
}
