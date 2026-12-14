import Link from "next/link";
import { Row } from "@/lib/api";
export function SystemOverview({
  users,
  rows,
  loading,
  selected,
  onSelect,
  register,
}: {
  users: boolean;
  rows: Row[];
  loading: boolean;
  selected: string;
  onSelect: (v: string) => void;
  register: boolean;
}) {
  const cards = users
    ? [
        ["", "전체 계정", rows.length],
        ["true", "사용 중", rows.filter((r) => r.active).length],
        ["false", "사용 중지", rows.filter((r) => !r.active).length],
      ]
    : [
        ["", "전체 역할", rows.length],
        ["protected", "기본 역할", rows.filter((r) => r.protected).length],
        ["custom", "사용자 정의", rows.filter((r) => !r.protected).length],
      ];
  return (
    <section
      className="system-overview"
      aria-label={users ? "계정 현황" : "역할 현황"}
    >
      <div className="purchase-status-cards">
        {cards.map(([v, n, count]) => (
          <button
            key={v}
            className={selected === v ? "selected" : ""}
            aria-pressed={selected === v}
            onClick={() => onSelect(String(v))}
          >
            <span>{n}</span>
            <strong>
              {loading ? "—" : count}
              <small>개</small>
            </strong>
          </button>
        ))}
      </div>
      <p className="equipment-caption">
        선택 사업장 전체 기준 · 검색 조건 적용 전 현황
      </p>
      <div className="quality-guide">
        <h2>
          {users
            ? register
              ? "계정 정보 입력 → 역할 선택 → 등록 확인"
              : "이름·아이디 검색 → 사용 상태·역할 확인"
            : register
              ? "역할 이름 입력 → 필요한 권한 선택 → 저장"
              : "역할 검색 → 허용 권한 확인 → 사용자 배정 확인"}
        </h2>
        <p>
          {users
            ? "역할은 현재 사업장 기준입니다. 이름과 계정 활성 상태는 다른 소속 사업장에도 영향을 줄 수 있습니다. 초기 비밀번호는 12자 이상으로 설정하세요."
            : "조회 권한과 관리 권한을 구분해 선택하세요. 기본 관리자 역할은 수정할 수 없으며 역할 변경은 해당 역할이 배정된 사용자에게 적용됩니다."}
        </p>
      </div>
      <nav className="order-flow" aria-label="계정 권한 후속 업무">
        <Link href="/settings/users?menu=plan-30">계정 조회 →</Link>
        <Link href="/settings/permissions?menu=plan-32">역할 조회 →</Link>
        <Link href="/settings/user-permissions">사용자별 실효 권한 →</Link>
      </nav>
    </section>
  );
}
