# 두손푸드 MES 스타터킷

기준일: 2026-12-11. 두손푸드 식품 MES를 개발하기 위한 문서·AI 작업 규칙·명령 템플릿이다. 실행 앱, DB, 최신 배포 소스는 포함하지 않는다.

## 바로 시작

1. [바이브코딩 가이드](docs/guide.md)와 [자료 기준](docs/sources.md)을 읽는다.
2. [79개 화면 목록](docs/screen-map.md)에서 작업할 화면을 고른다.
3. [미결 질문](docs/spec/00-open-questions.md)에서 개발 대상 버전과 누락 자료를 확인한다.
4. [작업 스펙](docs/spec/_TEMPLATE.md)을 복사하거나 [LOT 예시 스펙](docs/spec/01-lot-trace.md)으로 시작한다.
5. 실제 앱 저장소에 필요한 `.claude/commands/` 파일만 검토·병합한다. Codex는 `AGENTS.md`, Claude Code는 `CLAUDE.md`를 참고한다. 기존 루트 규칙은 덮어쓰지 않는다.
6. `/ingest` → `/backlog` → `/feature <스펙 경로>` → `/lot-scenario` → `/docgen` 순서로 진행한다.

현재 작업 폴더에는 참고자료와 템플릿만 있다. 앱 저장소 확보 전에는 자료 정리·스펙 작성까지 수행할 수 있다. 아래 기술 구조는 참고자료의 FastAPI 소스 계보 기준이며 최신 배포 소스 확인 후 대조한다.

- 웹: Next.js App Router, TypeScript, Tailwind CSS — `apps/web/`
- API: Python 3.12 이상, FastAPI, SQLAlchemy async, Pydantic, Alembic — `services/api/`
- DB: PostgreSQL. 실제 버전·포트·환경변수·패키지 관리자는 확보한 소스와 잠금 파일로 확정한다.
- 업무: 수주·발주·입고·생산계획·작업지시·배합·품질·재고·출하·회수 추적, 설비 IoT, AI 분석.

## 구성

| 경로 | 용도 |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | 공통 개발 규칙 |
| `backend/CLAUDE.md`, `frontend/CLAUDE.md` | 역할별 참고 지침; 실행 소스 폴더가 아님 |
| `.claude/commands/` | 9개 작업 명령 템플릿 |
| `.claude/settings.json` | 검토·병합용 최소 권한 설정 예시 |
| `docs/sources.md` | 원문 링크·버전 차이·근거 수준 |
| `docs/screen-map.md` | 화면정의서의 79개 항목과 경로 |
| `docs/asis-to-tobe.md` | 재구현·개선 시 유지할 업무와 확인 사항 |
| `docs/backlog.md` | 단계별 개발 순서와 완료 조건 |
| `docs/spec/`, `docs/adr/` | 작업 스펙·미결 질문·설계 결정 |
| `docs/input/`, `docs/wireframe/` | 자료·화면 증빙 수집 안내 |
| `sample-data/lot-trace-demo.json` | 두손용 합성 LOT 시나리오, API 요청 본문 아님 |
| `tools/docgen/README.md` | 산출물 작성 안내 |

원문 링크는 이 킷이 `develop/dooson-starter-kit/`에 있는 구조를 기준으로 한다. 다른 저장소로 옮길 때 `ref/`를 함께 준비하거나 자료 경로를 수정한다.
