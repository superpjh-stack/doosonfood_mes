# 두손푸드 화면 목록

출처: [자료 기준](sources.md)의 02 화면정의서(2026-12-11), 1~79번. 아래는 원문에서 추출한 79개 화면 항목이며 현재 코드 구현 상태는 모두 미확인이다. 번호는 문서 항목 번호이며 공식 기능 ID가 아니다. 메뉴 별칭·탭은 독립 URL과 구별한다.

| 원문 번호 | 그룹 | 화면 | 화면 경로 |
|---|---|---|---|
| 1 | 모니터링 | 대시보드 | `/` |
| 2 | 모니터링 | 알람 | `/alarms` |
| 3 | 모니터링 | 발주 현황 | `/monitoring/order` |
| 4 | 모니터링 | 수주 현황 | `/monitoring/sales-order` |
| 5 | 모니터링 | 판매 실적 | `/monitoring/sales` |
| 6 | 모니터링 | 작업지시 현황 | `/monitoring/work-orders` |
| 7 | 모니터링 | 정기 리포트 | `/monitoring/report` |
| 8 | 모니터링 | 수율·로스 | `/monitoring/yield` |
| 9 | 모니터링 | 설비 실시간 | `/monitoring/line-realtime` |
| 10 | 모니터링 | 설비 모니터링 (커스텀) | `/c/equipment-monitoring` |
| 11 | 모니터링 | 현황판 (커스텀) | `/c/status-board` |
| 12 | 기준정보 | 공통코드 | `/master-code` |
| 13 | 기준정보 | 단위 환산 | `/unit-conversion` |
| 14 | 기준정보 | 품목마스터 | `/product` |
| 15 | 기준정보 | BOM 관리 | `/bom` |
| 16 | 기준정보 | 고객사 | `/customer` |
| 17 | 기준정보 | 라인 | `/factory-line` |
| 18 | 기준정보 | 창고 | `/warehouse` |
| 19 | 기준정보 | 공정 | `/process` |
| 20 | 기준정보 | 작업자 | `/worker` |
| 21 | 기준정보 | 문서 관리 | `/document` |
| 22 | 자재·재고 | 발주관리 | `/order` |
| 23 | 자재·재고 | 재고 현황 | `/inventory` |
| 24 | 자재·재고 | 재고 원장 | `/inventory/movements` |
| 25 | 자재·재고 | 입고 이력 | `/inventory/receipts` |
| 26 | 자재·재고 | 재고 할당 | `/inventory/allocation` |
| 27 | 자재·재고 | 재고 체류 (Aging) | `/inventory/aging` |
| 28 | 자재·재고 | 포장 박스 | `/inventory/packaging` |
| 29 | 자재·재고 | 원자재 재고관리 | `/inventory/raw-material` |
| 30 | 자재·재고 | 완제품 재고관리 | `/inventory/finished` |
| 31 | 영업관리 | 수주관리 | `/sales-order` |
| 32 | 영업관리 | 납기 캘린더 | `/sales-order/calendar` |
| 33 | 영업관리 | 출하관리 | `/shipment` |
| 34 | 영업관리 | 반품관리 | `/shipment/returns` |
| 35 | 영업관리 | 출고 점검·기사 인수 (커스텀) | `/c/shipment-check` |
| 36 | 생산 | 생산계획 | `/production-plan` |
| 37 | 생산 | 작업지시 | `/work-orders` |
| 38 | 생산 | 생산 실적 | `/production` |
| 39 | 생산 | 배합 일지 (커스텀) | `/c/mixing-log` |
| 40 | 품질 | 검사 | `/quality/inspection` |
| 41 | 품질 | 검사기준서 | `/quality/inspection-standard` |
| 42 | 품질 | 부적합 | `/quality/nonconformance` |
| 43 | 품질 | 시정조치 (CAPA) | `/quality/capa` |
| 44 | 품질 | 추적 (Trace) | `/quality/trace` |
| 45 | 품질 | 계측기 | `/quality/instrument` |
| 46 | 품질 | 품질 성적서 (COA) | `/quality/coa` |
| 47 | 품질 | 고객 클레임 | `/quality/complaint` |
| 48 | 품질 | 원부재료 입고 검사일지 (커스텀) | `/c/dpr23-incoming` |
| 49 | 품질 | 교육·회수훈련·검증 (커스텀) | `/c/governance` |
| 50 | 품질 | 위생·환경 점검 (커스텀) | `/c/hygiene` |
| 51 | 품질 | 멸균 CCP·X-RAY·공정체크 (커스텀) | `/c/process-log` |
| 52 | 품질 | X-Ray 검사결과조회 | `/quality/xray` |
| 53 | 설비·보전 | 설비 현황 | `/equipment` |
| 54 | 설비·보전 | 설비 마스터 | `/equipment/master` |
| 55 | 설비·보전 | 사이트 | `/site` |
| 56 | 설비·보전 | 게이트웨이 | `/gateway` |
| 57 | 설비·보전 | 카운터 보류 | `/equipment/counter-hold` |
| 58 | 설비·보전 | 일상점검 | `/equipment/check` |
| 59 | 설비·보전 | 보전 | `/maintenance` |
| 60 | 설비·보전 | 보전 계획 | `/maintenance/plan` |
| 61 | AI 분석 | AI 질의 등록 | `/ai/queries` |
| 62 | AI 분석 | AI 응답 조회 | `/ai/answers` |
| 63 | AI 분석 | 생산 요약 | `/ai/summary/production` |
| 64 | AI 분석 | 불량 요약 | `/ai/summary/defect` |
| 65 | AI 분석 | 비가동 요약 | `/ai/summary/downtime` |
| 66 | AI 분석 | 일일 리포트 생성 | `/ai/reports/daily` |
| 67 | AI 분석 | 주간 리포트 생성 | `/ai/reports/weekly` |
| 68 | AI 분석 | AI 분석 이력 | `/ai/history` |
| 69 | AI 분석 | AI 설정 | `/ai/settings` |
| 70 | 설정 | 일반 설정 | `/settings` |
| 71 | 설정 | KPI 목표 | `/settings/kpi-target` |
| 72 | 설정 | 감사 로그 | `/settings/audit-log` |
| 73 | 설정 | 사용자 관리 | `/settings/users` |
| 74 | 설정 | 프로필 | `/settings/profile` |
| 75 | 설정 | 권한 관리 | `/settings/permissions` |
| 76 | 설정 | POP 단말 관리 | `/settings/pop-terminals` |
| 77 | 설정 | 자사 정보 | `/settings/company` |
| 78 | 설정 | 인스턴스 설정 | `/settings/instance` |
| 79 | 설정 | 사용자별 권한 조회 | `/settings/user-permissions` |

`/quality/xray?tab=rejects`는 원문 52번의 불합격 이력 탭이다. 별도 80번째 화면으로 추가하지 않는다. 화면 경로를 API 경로로 사용하지 않는다. 필터·컬럼·액션 상세는 원문 해당 번호를 확인한다.
