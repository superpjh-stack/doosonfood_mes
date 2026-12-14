# 두손푸드 new MES

사용자 승인 설계: docs/superpowers/specs/2026-12-11-dooson-new-mes-design.md.
현재 구현 범위는 단계 A/B와 잔여 화면의 로컬 업무 기능이다. 잔여 범위는 docs/superpowers/plans/2026-12-11-remaining-screens.md를 따른다. 단계 B 범위는 docs/superpowers/plans/2026-12-11-phase-b-core.md를 따른다. 이후 단계도 사용자 요청의 전체 목표에 포함되지만 품질 기준·실장비 규약을 추측하지 않는다.

- 웹: apps/web, Next.js/TypeScript/Tailwind. API: services/api, Python 3.12/FastAPI/SQLAlchemy/Alembic. DB: 이 프로젝트 전용 PostgreSQL.
- 참고자료와 develop의 기존 템플릿은 원문으로 보존한다. 과거 배포/프로토타입 API와 새 계약을 혼동하지 않는다.
- 실제 명령은 README를 따른다. .env·.local/login.txt 등 비밀값을 출력하거나 커밋하지 않는다.
- 모든 업무 API는 인증·권한·사업장 범위를 검사한다. 클라이언트 필터만으로 데이터 접근을 제어하지 않는다.
- 기존 테이블의 구조 변경은 Alembic migration을 만든다. 업무 DB를 초기화하지 않는다.
- 쓰기·감사 이력은 같은 트랜잭션으로 처리한다. 발행본은 수정하지 않고 새 개정으로 변경한다.
- 실제 테스트 결과를 docs/verification에 기록한다. 미검증 기능을 완료로 표시하지 않는다.
- 코드 변경 후 해당 범위의 API pytest, 웹 typecheck/lint/build, UI 변경 시 관련 Playwright 시나리오를 실행한다.

## 설비 데이터 운영 원칙 (2026-12-13 사용자 요청)

- 공유 로컬 사업장 DS-DEMO에는 사업계획서에서 추출한 설비를 유지하고 가공·합성 설비/게이트웨이/수집 이벤트를 추가하지 않는다.
- 설비 데이터를 쓰는 브라우저 테스트(`business.spec.ts`의 설비 수집 시나리오)는 공유 DS-DEMO에서 실행하지 않는다. 별도 격리 테스트 사업장/환경을 마련한 뒤 실행한다. 조회 전용 화면 검증과 전용 테스트 DB의 API 테스트는 가능하다.
