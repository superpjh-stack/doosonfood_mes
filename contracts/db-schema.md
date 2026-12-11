# DB 설계와 불변조건

기준: services/api의 SQLAlchemy 모델 및 `bc08a75ff67c_foundation` 마이그레이션. PostgreSQL 17, 총 11개 업무 테이블(별도 alembic_version 제외).

| 테이블 | 책임·주요 제약 |
|---|---|
| sites | 사업장, code 전역 고유 |
| users | 계정, username 전역 고유, Argon2 해시, 활성·version |
| roles | 사업장별 역할명 고유, permission 배열, 기본 관리자 보호 |
| memberships | 사용자/사업장/역할 복합키, 역할의 사업장 FK |
| sessions | 해시 토큰 고유, CSRF, 만료 시각 |
| audit_events | 행위자·사업장·동작·대상·결과·요청 ID·발생 시각 |
| masters | 사업장/kind/code 고유, 참조의 사업장 복합 FK, 양수 환산계수 |
| products | 사업장/code 고유, 단위 사업장 복합 FK, RAW/WIP/FG/PACK 제한 |
| product_revisions | 품목/개정번호 고유, 사업장 복합 FK, 상태 제한, 품목당 유효 발행본 unique partial index |
| boms | 품목/BOM번호 고유, 사업장 복합 FK, 상태 제한, 품목당 유효 발행본 unique partial index |
| bom_items | BOM/자재 고유, 모든 참조의 사업장 복합 FK, 양수 Decimal 수량 |

자동 점검 시 실제 metadata/table 수를 기준으로 확인한다.

수정 충돌은 요청 version 검사 및 사업장 행 잠금으로 보호한다. 사용자 전역 상태 변경은 추가 advisory lock으로 직렬화한다. 데이터 변경과 성공 감사 기록은 같은 transaction에 commit하며 요청 실패 기록은 롤백 후 별도 transaction으로 저장한다.

기준정보 참조가 있는 삭제는 서비스·FK에서 차단한다. 단위 차원은 참조가 생긴 뒤 변경할 수 없다. 품목 기본 단위는 서비스에서 불변으로 관리한다. 실제 재고·생산·품질·출하 테이블은 아직 생성하지 않았다.

인증 이벤트처럼 선택 사업장이 없는 이벤트는 site_id가 null이다. 현재 UI는 사업장 업무 감사만 표시하고 전역 인증 이벤트를 노출하지 않는다. 실패 기록에는 입력 payload·비밀번호·토큰을 저장하지 않는다.

## 단계 B 핵심 제조

Migration `3493346c48bb` → 기존 데이터 유지하며 8개 테이블 추가.

| 테이블 | 관계·제약 |
|---|---|
| lots | 사업장별 코드 유일, 품목·창고 복합 FK, Numeric(18,6) 잔액 >= 0 |
| work_orders | 사업장별 지시번호 유일, BOM·품목·산출 LOT 복합 FK, 양수 지시량, JSON 소요량 snapshot, RELEASED→IN_PROGRESS→COMPLETED |
| stock_movements | LOT·작업지시 복합 FK, 입고/생산 양수, 투입/출하 음수. API 수정·삭제 없음 |
| lot_edges | 투입→산출 LOT 및 지시 복합 FK, 양수 투입량, 부모/자식 유일. 산출은 항상 신규 LOT |
| inspections | LOT 복합 FK, PASS/FAIL, 근거·시각. API 수정·삭제 없음 |
| quality_holds | LOT 복합 FK, 독립 원인·해제 사유·시각. 해제는 한 번만 가능 |
| shipments | 사업장별 출하번호 유일, LOT·거래처 복합 FK, 양수 수량 |
| idempotency_records | 사업장/사용자/키 유일, 요청 경로+본문 SHA256, 응답 JSON |

사업장 행 잠금 아래 재고 검증·원장·잔액·계보·감사·멱등 응답을 같은 트랜잭션으로 커밋한다. 실패는 전부 롤백하며 별도 실패 감사만 기록한다. 잔액 직접 수정 API는 없다. 관리자 보호 역할에는 신규 권한을 migration으로 추가하고 기존 사용자 지정 역할은 변경하지 않는다.

## 잔여 화면 확장

Migration `e769157a46d5`: `business_records`(종류별 검증 JSON 본문, 상태, 개정, 낙관적 version, 결과), `business_links`(본문 참조의 사업장 복합 FK), `stock_reservations`(LOT별 활성 할당), `equipment_events`(게이트웨이 이벤트키 유일·시간대 관측·카운터·처리 상태) 추가. shipments 사업장/id 유일 제약 추가, 원장 RETURN 양수 허용. 관리자 보호 역할에만 7개 영역 read/write 권한을 추가했다.

Migration `d25f7e79ac41`: work_orders에 actual_quantity/scrap_quantity/loss_reason 추가. 이전 완료 데이터는 소급해서 손실 0으로 추정하지 않고 NULL 유지한다.

business_records는 사업장/종류/코드/개정 유일. 확정·종결 본문 수정 API와 삭제 API는 없다. 단일 사업장 쓰기 잠금으로 동시 이행·개정·할당을 직렬화한다. 신규 기본 설정은 해당 사업장의 최근 확정본을 사용한다. 장비 이벤트와 AI 결과가 원장·품질 상태를 임의 수정하지 않는다.
