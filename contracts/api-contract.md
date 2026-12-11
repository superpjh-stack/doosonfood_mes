# new MES API 계약 v0.1

현재 범위: 단계 A. 신규 구현 계약으로 과거 FastAPI·배포본과의 호환을 보장하지 않는다. 상세 요청/응답 필드와 필수 제약은 실행 앱 `/openapi.json` 및 `/docs`와 함께 확인한다.

## 공통

- `/api/v1`, JSON. 웹은 같은 오리진의 Next.js 프록시로 호출한다.
- 인증: HttpOnly `mes_session` 쿠키. `/auth/me`가 CSRF 토큰과 접근 가능한 사업장·권한을 반환한다.
- 쓰기: 허용 Origin 필수. 로그인 이외 쓰기는 `X-CSRF-Token` 필수.
- 업무 요청: `X-Site-ID` 필수. 미로그인 401, 권한 부족 403, 범위 밖 ID 404.
- 오류: `{error:{code,message,field_errors,request_id}}`. 검증 실패 422, 중복·참조·상태·version 충돌 409.
- 수정·발행은 본문의 version 필수. 삭제는 쿼리 version 필수.
- 품목·기준정보·감사 목록: `q`, `page>=1`, `page_size=1..100`(기본20), `{items,total,page,page_size}`. 품목은 type/active, 기준정보는 active, 감사는 result/since/until 필터를 지원한다.
- 역할·사용자·사이트·BOM은 초기 기준정보 규모의 전체 `{items}` 목록이다. 대규모 운영 전 서버 페이지네이션으로 확장해야 한다.
- Decimal 수량·환산계수는 문자열 응답. 시간은 UTC 저장, UI는 KST 표시.
- 초기 기준정보 쓰기는 사업장 행 잠금으로 직렬화하며 version 충돌을 거부한다. 새 생성은 고유 코드, 발행은 상태+version으로 중복 변경을 방지한다. Idempotency-Key 응답 재생은 현재 미구현이며 단계 B 거래 API 구현의 선행 항목이다.

## 라우트

| 메서드 | 경로 | 기능 |
|---|---|---|
| POST | `/auth/login` | 로그인, 기존 쿠키 세션 교체 |
| GET | `/auth/me` | 현재 사용자·CSRF·사업장·권한 |
| POST | `/auth/logout` | 현재 세션 폐기 |
| PATCH | `/auth/profile` | 본인 이름 변경 |
| POST | `/auth/password` | 현재 비밀번호 확인 후 변경, 모든 세션 폐기 |
| GET, POST | `/sites` | 접근 가능한 사업장 목록, 기본 관리자의 신규 사업장 생성 |
| PATCH | `/sites/{id}` | 선택 사업장 이름 수정; 비활성화는 단계 A에서 거부 |
| GET, POST | `/users`, `/roles` | 사업장 사용자·권한그룹 목록/등록 |
| PATCH | `/users/{id}`, `/roles/{id}` | 사용자/그룹 수정; 마지막 관리자·기본 관리자 그룹 보호 |
| GET | `/permissions` | 구현된 권한 코드 |
| GET, POST | `/masters/{kind}` | 기준정보 목록/등록 |
| PATCH, DELETE | `/masters/{kind}/{id}` | 수정/삭제; 참조 중 삭제 차단 |
| GET, POST | `/products` | 품목 목록/등록, 초안 개정 자동 생성 |
| GET, PATCH | `/products/{id}` | 품목 상세/사용 여부 변경 |
| POST | `/products/{id}/revisions` | 새 품목 개정 작성 |
| PATCH | `/revisions/{id}` | 초안 개정 수정 |
| POST | `/revisions/{id}/publish` | 개정 발행, 이전 개정·BOM 이력 전환 |
| GET, POST | `/boms` | 목록/초안 생성; 발행된 품목 개정 필요 |
| GET, PATCH | `/boms/{id}` | 상세/초안 자재 구성 교체 |
| POST | `/boms/{id}/publish` | BOM 발행 |
| GET | `/audit-events` | 선택 사업장의 감사 조회 |
| GET | `/health` | API와 DB 연결 확인(API 프리픽스 밖) |

기준정보 kind: codes, units, conversions, customers, lines, warehouses, processes, workers.
초기 고객사·작업자·공통코드는 코드/이름/활성 관리다. 상세 사업자 정보·작업자 자격·다단계 공통코드 분류는 추가 구현 대상으로 구분한다.

## 발행·단위 정책

품목 기본 단위는 최초 등록 후 변경하지 않는다. 품목 개정 이름·비고는 DRAFT에서만 수정한다. 발행은 이전 발행본을 RETIRED로 전환하고 새 발행본을 PUBLISHED로 만든다. 새 품목 개정을 발행하면 이전 BOM도 RETIRED로 전환한다.

BOM 소요량은 산출 품목 기본 단위 1개분 기준이다. 자재 중복·순환·0 이하 수량을 거부한다. 자재 기본 단위가 아닌 경우 같은 차원이고 지정 방향의 활성 직접 환산이 존재해야 한다. BOM 항목의 수량은 입력 단위로 보존한다. 실제 투입량 계산·환산 적용은 단계 B의 거래 계약에서 확정한다.

사업장 생성 시 생성자에게 해당 사업장의 기본 관리자 역할을 부여한다. 다른 사업장의 기존 사용자를 임의 연결하는 API는 제공하지 않는다. 여러 사업장에 속한 사용자 전역 정보 변경에는 해당 사업장 모두의 관리권한이 필요하다.

## 단계 B 핵심 제조 API (신규 계약)

접두 `/api/v1/operations`. 모든 POST는 Origin·CSRF·사업장 헤더와 8~100자 `Idempotency-Key`가 필수다. 성공 200, 양수·정밀도·필수 입력 오류 422, 상태·보류·재고·키 충돌 409. 사용자/사업장별 같은 키와 같은 경로·본문은 최초 응답을 반환하며 다른 내용은 거부한다. 실패 요청은 키를 소비하지 않는다.

| 경로 | 메서드 | 권한 | 본문 / 응답 |
|---|---|---|---|
| `/receipts` | POST | inventory.write | code(신규 LOT), product_id, warehouse_id, quantity, reference → LOT |
| `/orders` | POST | production.write | code, bom_id, quantity → 발행 지시 및 기준 단위 소요량 snapshot |
| `/orders/{id}/issue` | POST | production.write | allocations[{lot_id,quantity}] → 진행 지시 |
| `/orders/{id}/complete` | POST | production.write | code(신규 생산 LOT), warehouse_id → 완료 지시/output_lot_id |
| `/inspections` | POST | quality.write | lot_id, result(PASS/FAIL), evidence → 수동 검사. FAIL은 보류도 생성 |
| `/holds` | POST | quality.write | lot_id, reason → 독립 보류 |
| `/holds/{id}/release` | POST | quality.write | reason → 해제 사유·시각 |
| `/shipments` | POST | shipping.write | code, lot_id, customer_id, quantity → 확정 출하 |
| `/lots`, `/movements` | GET | inventory.read | page/page_size, q(LOT 코드) → 페이지 |
| `/orders` | GET | production.read | page/page_size, q(지시 코드) → 페이지 |
| `/inspections`, `/holds` | GET | quality.read | page/page_size → 페이지 |
| `/shipments` | GET | shipping.read | page/page_size, q(출하 코드) → 페이지 |
| `/lots/{id}/trace` | GET | lot.read | root_id, ancestors, descendants, lots, edges, shipments |

수량은 품목의 기준 단위 십진 문자열이다. BOM은 산출 기준 단위 1당 자재량으로 해석한다. 지시 발행 시 직접 환산계수로 소요량을 고정한다. 투입은 전체 소요량 일치, 생산 완료는 지시 전량·산출 LOT 1개만 지원한다. 부분 실적/손실/취소는 아직 제공하지 않는다.

LOT 조회는 product_name/product_code/unit, inspection_result(PENDING/PASS/FAIL), held(원료 계보 포함), available_balance를 포함한다. 현재고와 가용량을 구분한다. 적합 기록이 없거나 보류 또는 비활성 품목이면 가용량 0. 출하는 활성 완제품만 허용한다. 추적의 shipments는 선택 LOT와 파생 LOT의 출하 이력이며 회수 실행이나 문서 발행을 의미하지 않는다.

## 잔여 화면 확장 계약

접두 `/api/v1/business`. 화면 계약은 `GET /catalog`의 종류별 필드·선택지·참조·권한·허용 작업으로 제공한다. 상세 입력 정의는 `app/domains/business/catalog.py`가 단일 기준이며 34개 업무 종류, 22개 조회 화면을 정의한다. 알 수 없는 종류·추가 입력 필드는 거부한다.

| 경로 | 메서드 | 내용 |
|---|---|---|
| `/catalog` | GET | 허용 업무의 입력 계약, 보고서 목록, 환경·원격 AI 설정 여부(비밀값 제외) |
| `/records/{kind}` | GET | q, status, page/page_size(최대 100), 사업장별 업무 목록 |
| `/records/{kind}` | POST | code, title, data(계약에 선언된 필드) → 초안 |
| `/records/{kind}/{id}` | GET | 단건 업무·개정·결과 |
| `/records/{kind}/{id}` | PATCH | version, title, data → 초안만 수정 |
| `/records/{kind}/{id}/actions` | POST | version, action, 필요 시 reason/lot_code/lot_id/warehouse_id |
| `/options/{kind}/{source}` | GET | 업무에 선언된 참조 목록, 활성/발행 여부 포함 |
| `/reports/{view}` | GET | start_date/end_date(최대 366일), summary/items/evidence/notice |
| `/appearance` | GET | 확정된 공지·표시명·회사명·인스턴스명, 환경 |
| `/equipment-options` | GET | 확정 설비·게이트웨이 선택 목록 |
| `/equipment-events` | POST | equipment_id, gateway_id, event_key, observed_at(시간대 필수), counter, status |

업무 쓰기 및 수집 API는 기존 Origin/CSRF와 사업장·영역 권한, `Idempotency-Key`가 필수다. 상태: DRAFT→ACTIVE→CLOSED. 취소는 초안만 가능하며 사유 필수. 확정본은 수정 불가. 개정 지원 종류는 새 DRAFT를 만들고 새 발행 시 이전 ACTIVE를 RETIRED로 전환한다. 수정·전이는 version 불일치 시 409이며 이행·감사·멱등 응답은 원자적으로 저장한다.

### 업무 이행

- 발주 승인 → receive: 원부재료를 지시 수량 전부 신규 LOT로 입고, 발주 종결.
- 수주 승인 → ship: 동일 품목 완제품 LOT, 적합·보류·가용재고 검증 후 전량 출하, 수주 종결.
- 생산계획 승인 → launch: 발행 BOM을 고정한 작업지시 생성, 원 계획은 전환 완료로 종결.
- 할당 승인: 가용량 검증 후 Reservation 생성. release 시 가용량 반환. 생산 투입·출하 전에 해제해야 한다.
- 반품 승인 → receive: 누적 반품이 원 출하량 이내인지 검증, 새 반품 LOT에 양수 RETURN 원장과 독립 품질 보류 생성.
- 검사일지/공정체크 승인: 해당 품목의 발행 기준 스냅샷으로 단일 수치 상·하한 비교, Inspection 기록, 부적합 Hold 생성. 범용 수치 기록이며 F값·식품 안전 판단을 추정하지 않는다.
- NCR 승인: 독립 보류 생성. 사건/CAPA 종결은 보류 해제와 별개다.
- COA 승인: 최신 적합 검사·보류 상태 확인, 기준/검사 참조 고정. 전자서명·첨부·공인 양식은 별도 범위다.
- 카운터 수집: 동일 event_key·동일 내용은 중복 생성하지 않음, 내용 변경은 409. 역순/동시각 또는 감소 카운터는 HELD 및 검토 초안 생성. 수집에서 재고를 변경하지 않는다.
- query/report analyze: 선택 사업장·기간의 수치·원장 근거를 저장. AI 설정이 REMOTE이면 질문과 집계 수치·근거 건수만 서버 지정 HTTPS 공급자에 전송하며 응답은 참고 초안으로 저장. 원격 응답으로 업무 변경하지 않는다. 미설정/실패 시 명시적 오류 및 롤백.

### 생산 최종 실적 확장

`POST /operations/orders/{id}/complete`에 `actual_quantity`(생략 시 지시량), `scrap_quantity`(기본 0), `loss_reason`을 추가했다. 양품+손실=지시량, 양품>0, 손실 발생 시 사유 필수. 양품만 생산 입고하고 투입 계보는 유지한다. `/reports/yield`는 양품/지시량과 손실·사유를 표시한다. 반복 부분 실적과 재작업 처리는 아직 지원하지 않는다.
