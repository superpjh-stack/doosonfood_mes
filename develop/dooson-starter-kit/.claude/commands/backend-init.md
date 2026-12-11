---
description: FastAPI 기반과 계약 점검
argument-hint: "<작업 스펙 경로 또는 요청 내용>"
---

대상: $ARGUMENTS

킷 기본 위치는 `develop/dooson-starter-kit/`이다. 외부 설치 시 실제 위치를 확인한다.
앱 루트 규칙과 킷 AGENTS.md/CLAUDE.md, docs/sources.md, 관련 스펙을 먼저 읽는다.
자료 분석은 소스 없이 진행할 수 있다. 구현·실행이 필요한데 앱이 없으면 문서 작업만 수행하고 누락 소스와 차단 범위를 보고한다.
배포본·과거 FastAPI·Express 프로토타입의 계약을 혼용하지 않는다. 승인된 작업 범위에서 진행하고 미확정 업무 규칙은 질문으로 기록한다.

1. 킷 backend/CLAUDE.md와 앱 services/api의 실제 구조·pyproject·잠금 파일을 확인한다.
2. 인증·권한·DB 세션·도메인 라우터·Alembic·테스트 설정을 확인한다.
3. 다수 과거 API의 인증 미적용 가능성, CCP 시정조치 TODO, 실제 AI 구현 수준을 점검한다.
4. 기존 앱을 재생성하지 않는다. 신규 구성이 요청된 경우에만 확정한 구조로 초기화한다.
5. DB 초기화·시드 없이 점검하고 실제 실행 가능한 명령과 누락을 보고한다.
