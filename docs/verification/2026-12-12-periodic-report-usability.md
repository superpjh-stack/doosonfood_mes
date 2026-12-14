# 정기 리포트 사용성 개선

- 대상: `/monitoring/report`
- 기간 선택 → 집계 실행 → 결과 확인 안내와 새 리포트 작성 버튼 추가.
- 전체 / 집계 대기 / 집계 완료 / 취소 필터, 조회 건수, 상태 배지, 내용 보기·결과 보기 제공.
- 새 초안의 번호·제목·일일 기간·보고 목적 기본 입력. 오늘 / 어제 / 최근 7일 빠른 선택 제공.
- 시작일보다 빠른 종료일은 저장 전 차단. 기존 초안 수정 지원.
- 집계 확인 창에서 종류·기간·목적 및 원격 AI 설정 적용 시 전송 안내 표시.
- 완료 결과와 집계 근거·인쇄 기능 유지. API 계약·권한·DB 변경 없음.

## 검증

- 웹 typecheck / ESLint / production build 통과.
- `uv run pytest -q tests/test_business.py`: 9 passed (4.56초).
- `playwright test e2e/reports.spec.ts e2e/business.spec.ts`: 최종 5 passed (9.1초).
- 신규 시나리오: 자동 번호, 최근 7일 범위, 역전 날짜 오류, 초안 저장, 집계 실행, 결과 지표, 완료 상태 필터, 모바일 가로 넘침 없음.
- 기존 56개 화면 로딩·문서·발주/AI·설비 시나리오 통과.
- 데스크톱 목록 및 390px 모바일 작성 창 스크린샷 확인. `.local/reports-desktop.png`, `.local/reports-mobile.png`.
- `git diff --check` 통과. 로컬 웹/API 실행 확인. 운영 서버 배포는 수행하지 않음.
