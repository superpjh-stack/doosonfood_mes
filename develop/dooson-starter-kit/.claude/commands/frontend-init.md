---
description: Next.js 화면 공통 기반 점검
argument-hint: "<작업 스펙 경로 또는 요청 내용>"
---

대상: $ARGUMENTS

킷 기본 위치는 `develop/dooson-starter-kit/`이다. 외부 설치 시 실제 위치를 확인한다.
앱 루트 규칙과 킷 AGENTS.md/CLAUDE.md, docs/sources.md, 관련 스펙을 먼저 읽는다.
자료 분석은 소스 없이 진행할 수 있다. 구현·실행이 필요한데 앱이 없으면 문서 작업만 수행하고 누락 소스와 차단 범위를 보고한다.
배포본·과거 FastAPI·Express 프로토타입의 계약을 혼용하지 않는다. 승인된 작업 범위에서 진행하고 미확정 업무 규칙은 질문으로 기록한다.

1. 킷 frontend/CLAUDE.md와 apps/web의 실제 package.json·잠금 파일·App Router를 확인한다.
2. 레이아웃·테이블·폼·권한·API 클라이언트·스타일을 점검한다.
3. 대상 API 버전의 인증·응답·페이지네이션을 연결한다. 누락 버전을 추측하지 않는다.
4. 필요한 보완만 수행하고 관련 타입·빌드·화면 확인 결과를 보고한다.
