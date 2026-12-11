# 두손푸드 API 개발 지침

앱 루트 규칙과 킷의 공통 규칙·대상 스펙을 먼저 읽는다. 아래 경로는 과거 FastAPI 계보의 앱 루트 기준이다.

1. `services/api/pyproject.toml`, `app/domains/`, `app/infrastructure/`, `alembic/`, `tests/`를 확인한다.
2. router/service/schemas/models 역할을 유지한다. 실제 SQLAlchemy 세션·커밋 방식을 확인한다.
3. 입력 범위·상태전이·권한·사이트 격리를 서버에서 검증한다. 공개 사용자 등록으로 임의 ADMIN 생성이 가능한지도 점검한다.
4. LOT 계보·품질 보류·알림·재고 변경의 원자성을 보장하고 중복·동시 요청을 검증한다.
5. 과거 CCP 시정조치 TODO를 구현 완료로 취급하지 않는다. 저장값과 감사 이력까지 검증한다.
6. migration은 기존 데이터를 보존한다. 프로토타입 DDL을 FastAPI DB에 실행하지 않는다.
7. 대상 프로젝트에 실제 정의된 테스트 명령을 사용한다. API 명세·구현·테스트의 버전을 맞춘다.
