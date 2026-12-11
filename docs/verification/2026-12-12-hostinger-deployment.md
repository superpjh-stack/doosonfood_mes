# Hostinger 배포 검증 — 2026-12-12 KST

- 주소: https://doosonfood.187.52.127.215.sslip.io
- VPS 1934103, Compose 프로젝트 `doosonfood-mes`, `/docker/doosonfood-mes`.
- 최초 배포 코드 `fe89e50`. 이후 변경은 대시보드의 개발용 안내 문구 수정과 배포 문서 추가다.
- 웹·API·PostgreSQL 컨테이너 모두 healthy. Hostinger Docker Manager에서 3 containers / Running 확인.
- 운영 사업장 DS-001과 관리자만 최초 구성. 합성 기준정보·생산·재고 거래를 운영 DB로 가져오지 않음.
- DB와 API는 호스트 포트를 공개하지 않음. 웹은 loopback 8043 및 기존 HTTPS 게이트웨이를 사용.
- 기존 게이트웨이 설정 백업 후 전용 호스트 블록만 추가, 검증·reload 완료. 기존 앱 컨테이너는 재시작하지 않음.
- Let's Encrypt 인증서 발급 성공. 기본 인증서 검증으로 TLS 1.3 연결 및 로그인 페이지 HTTP 200 확인.
- 관리자 API 로그인과 실제 브라우저 로그인 폼 통과. 운영 환경 값 production 확인.
- 인증 API 58개 조회 HTTP 200. 화면 URL 77개 순회, JavaScript 예외 및 API 오류 응답 0건.
- 인증 전 me 요청 401, Secure/HttpOnly/SameSite=Lax 세션 쿠키 확인. CSRF 누락 및 잘못된 Origin의 로그아웃 요청 각각 403, 정상 로그아웃 200.
- 데스크톱 1440px와 모바일 390px 화면 확인. 운영 DB의 빈 데이터 안내 정상.
- API pytest 33 passed. 웹 typecheck/lint 및 VPS Docker 내 production build 통과.
- 첫 운영 DB 백업을 서버의 `backups/initial-deployment.dump`에 제한 권한으로 저장. 정기 백업 스케줄은 아직 구성하지 않음.

## 검증 범위

운영 검증은 로그인·로그아웃과 읽기 중심이다. 생산 거래를 만드는 전체 E2E 시나리오는 개발용 별도 DB의 기존 검증을 따른다. 이번 배포로 실제 장비·외부 AI 연결이나 현장 품질 기준 검증을 완료한 것은 아니다. 비밀번호, DB 접속 비밀값, 세션 토큰과 운영 환경 파일은 Git에 포함하지 않는다.
