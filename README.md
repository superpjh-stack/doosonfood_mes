# 두손푸드 new MES

승인된 기획·디자인을 바탕으로 만든 Next.js + FastAPI + PostgreSQL 기반 로컬 개발 시스템입니다. 현재 **공통·권한·기준정보와 생산·재고·품질·LOT·출하의 핵심 흐름**을 구현했습니다. 로컬 예시 사업장은 합성 데이터입니다. 수주·발주·계획·문서·품질·설비·집계·AI·설정을 포함해 원문 79개 항목에 대응하는 로컬 기본 화면을 제공합니다. 실제 장비·원격 AI 서비스의 운영 연결은 아직 검증하지 않았습니다.

## 운영 배포

- Hostinger VPS: [두손푸드 MES](https://doosonfood.187.52.127.215.sslip.io)
- Docker 프로젝트: `doosonfood-mes` (웹·API·DB 3개 컨테이너)
- 운영 사업장: `DS-001` 두손푸드. 개발용 합성 데이터와 분리된 새 DB입니다.
- 배포·백업·복구: [Hostinger 운영 가이드](docs/deployment/hostinger.md)

## 로컬 접속

- 웹: http://localhost:3000
- API 문서: http://127.0.0.1:8000/docs
- 초기 로그인 정보: `.local/login.txt` (로컬에서만 보관, 파일 권한 0600)

고정 비밀번호를 코드에 넣지 않습니다. 최초 설치 때 무작위 비밀번호를 생성하며, 로그인 후 내 프로필에서 변경할 수 있습니다.

## 처음 실행

사전 도구: Node.js 24, npm, uv, Docker 엔진, Python 3(설정 스크립트용). API는 uv가 프로젝트 전용 Python 3.12를 사용합니다.

저장소 루트에서:

```bash
python3 scripts/setup.py
python3 scripts/dev.py start
```

setup은 이 프로젝트의 PostgreSQL 컨테이너를 생성하고 의존성·migration·명시적 합성 데이터·웹 빌드를 준비합니다. 기존 `.env`와 계정은 덮어쓰지 않습니다. 기존 서비스가 포트를 사용하면 종료하지 않고 충돌을 알립니다.

```bash
python3 scripts/dev.py status
python3 scripts/dev.py stop
```

DB를 일시 중지하려면:

```bash
docker compose --env-file infra/.env -f infra/compose.yml stop
```

DB 포트 55432, 전용 Compose 프로젝트 `dooson-new-mes`, 데이터 볼륨을 사용합니다. `down -v`는 데이터를 삭제하므로 일상 종료에 사용하지 않습니다. 재시작 전에 `docker compose --env-file infra/.env -f infra/compose.yml up -d --wait`로 DB를 켭니다.

## 개발 실행

API 터미널 (`services/api`):

```bash
uv sync --frozen
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

웹 터미널 (`apps/web`):

```bash
npm ci
npm run dev
```

관리 스크립트로 시작한 서비스와 개발 서버를 동시에 같은 포트에서 실행하지 않습니다. 로그는 `.local/api.log`, `.local/web.log`에 있습니다. 실제 비밀값은 환경변수 파일에만 둡니다.

## 검증

API 위치 `services/api`:

```bash
uv run ruff check app tests
uv run pytest -q
uv run alembic check
```

테스트는 `TEST_DATABASE_URL`의 별도 `dooson_test` DB를 사용합니다. 고유 코드로 합성 fixture를 추가하며 운영 DB를 초기화하지 않습니다.

웹 위치 `apps/web`:

```bash
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

E2E는 실행 중인 로컬 앱에 `.local/login.txt`로 로그인합니다. 제품/BOM/라인/조회 사용자와 입고·검사·생산·보류·출하 합성 레코드를 추가하므로 운영 환경에 사용하지 않습니다. 비밀번호를 바꾼 경우 E2E용 로컬 로그인 파일도 직접 갱신해야 합니다. 테스트 결과 및 제한은 [단계 A 검증 보고서](docs/verification/phase-a-results.md)와 [제조 흐름 검증 보고서](docs/verification/phase-b-core-results.md), [잔여 화면 검증 보고서](docs/verification/remaining-screens-results.md)에 기록합니다.

## 주요 기능

- 로그인·로그아웃·프로필·비밀번호 변경, 쿠키 세션·Origin·CSRF 검증
- 사업장별 조회/변경 범위, 사용자·역할·실효 권한, 마지막 관리자 보호
- 품목 등록·개정 작성/발행·이전 개정 보존·사용 여부 관리
- BOM 자재 구성·단위·양수 수량·순환 검증, 발행 후 수정 차단
- 공통코드·단위/환산·거래처·라인·창고·공정·작업자 기본 관리
- 사업장 업무 감사 기록, 조건 검색, 중복·version 충돌 처리
- 모바일 탐색, 빈 상태·오류 복구, 직접 링크와 필터 유지

## 문서

- [기획·설계·계획](docs/README.md)
- [API 계약](contracts/api-contract.md)
- [DB 구조](contracts/db-schema.md)
- [권한표](contracts/permission-matrix.md)
- [원문 화면별 범위](docs/planning/screen-delivery-map.md)

## 적용 범위

기존 SupplAI 배포 API와 호환되는 복제본이 아닙니다. 최신 배포 코드·실제 품질 기준·IoT 규약·AI 연결은 제공되지 않아 연결하지 않았습니다. 현재 로그인 rate limit은 단일 프로세스용이며, 다중 프로세스 운영에는 공유 저장소가 필요합니다. TLS·보안 쿠키·외부 노출·백업/복구·부하·장비 연계는 운영 배포 전 별도 검증 대상입니다.

기술 참고: [Next.js 설치](https://nextjs.org/docs/app/getting-started/installation), [FastAPI 비밀번호 해시](https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/), [SQLAlchemy 비동기 세션](https://docs.sqlalchemy.org/en/20/orm/extensions/asyncio.html). 실제 의존성 버전은 package-lock.json과 uv.lock에 고정되어 있습니다.

## 제조 흐름 사용 순서

1. 품목과 BOM을 발행합니다. BOM 수량은 산출 품목 기준 단위 1당 소요량입니다.
2. **재고·입고**에서 원부재료 LOT를 등록하고 **품질 검사·보류**에서 담당자가 검사 근거와 판정을 기록합니다.
3. **생산 작업지시**에서 발행 BOM과 수량을 선택합니다. 소요량·처리에서 LOT별 소요량 전부를 투입하고 생산 LOT·창고를 지정해 완료합니다.
4. 산출 LOT의 검사를 기록합니다. 보류는 사유마다 독립적으로 해제해야 합니다. 원료 계보의 보류도 출하를 차단합니다.
5. **출하 관리**에서 거래처·완제품 LOT·수량을 확정합니다. **LOT 정·역추적**에서 원료·산출·출하 연결을 확인합니다.

검사 기준은 자동 설정되지 않습니다. 수동 판정은 승인된 기준서와 측정 결과를 확인한 담당자가 입력해야 합니다. 테스트의 적합 기록은 명시적 합성 근거입니다.

## 추가 업무 화면

- 발주 → 승인 → 신규 LOT 입고, 수주 → 승인 → LOT 출하, 생산계획 → 승인 → 작업지시 전환.
- 재고 할당 → 투입·출하 가용량 차감 → 해제, 반품 → 원 출하량 검증 → 격리 LOT 입고.
- 문서·검사기준·성적서는 초안/발행/개정으로 관리합니다. 확정 기록은 직접 수정할 수 없습니다.
- 품질·교육·배합·공정·설비 일지는 종류별 입력·참조 검증을 적용합니다. 장비를 등록한 것만으로 가동 상태를 표시하지 않습니다.
- `/dashboard`와 홈의 운영 지표, 발주·수주·작업지시·재고 체류·수율·비가동·납기·알람은 실제 저장 데이터에 근거합니다.
- 생산 최종 완료 시 양품/손실 수량과 손실 사유를 입력할 수 있습니다. 양품만 재고에 반영합니다. 여러 차례 부분 완료·재작업은 지원하지 않습니다.
- AI는 기본 로컬 집계 모드이며 원장 근거를 저장합니다. 선택적 원격 연결은 서버 환경변수 `AI_ENDPOINT`(HTTPS chat-completion 형식), `AI_MODEL`, `AI_API_KEY` 설정 및 AI 설정의 REMOTE 확정이 필요합니다. 현재 연결 자격증명이 없으므로 실제 원격 요청을 수행하지 않았습니다. 원격 어댑터는 모의 응답으로 검증했습니다.
- 설비 수집 API는 인증·사업장·equipment.write·Origin·CSRF·Idempotency-Key를 요구합니다. 실제 PLC·게이트웨이 프로토콜 어댑터와 장비 전용 인증은 운영 설치에서 구성해야 합니다. 수동 수집 기록은 설비 현황 화면에서 입력할 수 있습니다.

## 사업계획서 기준정보

제공된 사업계획서의 공정·제품군·장비 구성 및 KPI 목표를 반영했습니다. [반영 근거와 확인 대기 항목](docs/reference/2026-12-13-business-plan-alignment.md)을 참고하세요. 로컬 개발 사업장에 `python3 scripts/import_business_plan.py --site DS-DEMO`로 중복 없이 등록할 수 있습니다. 계획 장비는 초안이며 실제 가동·설치 완료를 뜻하지 않습니다.

## 연결된 업무 샘플 100건

로컬 DS-DEMO에 `python3 scripts/seed_workflow_samples.py`로 프로세스가 연결된 주요 업무 샘플 100건을 준비할 수 있습니다. `SAMPLE100` 코드로 검색하세요. 기준정보·자동 원장·감사는 별도이며 설비 샘플은 추가하지 않습니다. 재실행 중복 방지를 위해 `.local/sample100/manifest.json`을 보존하세요. [구성 및 검증 결과](docs/verification/2026-12-13-workflow-samples-100.md).
