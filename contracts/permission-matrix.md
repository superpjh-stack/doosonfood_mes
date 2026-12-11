# 권한 계약

실효 권한은 선택 사업장에서 사용자가 가진 역할들의 permission 합집합이다. 역할명 문자열로 인가하지 않는다. 권한 변경은 다음 요청에서 DB를 다시 조회해 반영한다.

| 권한 | 허용 기능 |
|---|---|
| master.read | 기준정보·접근 가능한 사이트 조회 |
| master.write | 기준정보 등록·수정·삭제 |
| product.read | 품목·개정·BOM 조회 |
| product.write | 품목·개정·BOM 초안 작성, 품목 사용 여부 |
| product.publish | 품목 개정·BOM 발행 |
| access.read | 사용자·그룹·권한 목록 조회 |
| access.write | 사용자·그룹 변경; 사업장 생성은 기본 관리자 추가 제한 |
| audit.read | 선택 사업장 감사 기록 조회 |

기본 관리자 그룹은 모든 권한을 가지며 그룹 자체를 수정할 수 없다. 마지막 활성 기본 관리자의 역할 제거·계정 비활성화를 차단한다. 본인 계정 비활성화도 차단한다.

로그인·프로필·로그아웃은 별도 업무 permission 없이 본인 세션 기준으로 처리한다. 로그인 외의 쓰기는 CSRF를 요구한다. 공개 가입 API는 없다.

기본 합성 역할: 관리자, 조회 전용(master.read/product.read), 기준정보 담당(master.read/master.write/product.read/product.write). 생산·품질·물류 역할의 상세 permission은 이후 도메인 구현 시 추가한다.

사용 가능한 UI/API 조합을 보장하기 위해 역할 저장 시 선행 권한을 검증한다: master.write→master.read, product.read→master.read, product.write/product.publish→product.read, access.write→access.read. 선행 권한이 빠진 역할은 422로 거부한다.

## 단계 B 권한

- inventory.read/write: LOT·원장 조회 / 원부재료 입고
- production.read/write: 작업지시 조회 / 지시 발행·투입·완료
- quality.read/write: 검사·보류 조회 / 수동 판정·보류·해제
- shipping.read/write: 출하 조회 / 확정 출하
- lot.read: 정역추적 및 관련 출하 이력 조회

write에는 같은 영역 read가 필요하다. inventory.read에는 product.read(및 master.read), production/quality/shipping.read와 lot.read에는 inventory.read가 필요하다. 보호된 관리자만 migration에서 확장되며 기존 조회·기준정보 역할에는 제조 권한이 자동 추가되지 않는다. 화면 숨김과 API 인가 모두 적용한다.

## 잔여 화면 권한

purchase, sales, document, equipment, analytics, ai, settings에 read/write 권한 추가. 기존 inventory/production/quality/shipping 영역 권한은 해당 확장 화면에도 적용한다.

- purchase.write에는 inventory.write, sales.write에는 shipping.write 필요.
- analytics.read에는 inventory/production/quality/shipping/equipment.read 필요. ai.read에는 analytics.read, ai.write에는 analytics.write 필요.
- 일반 재고·생산·영업 보고서는 해당 영역 read만으로 조회할 수 있다. 응답의 요약·원장 근거는 실제 보유 권한에 해당하는 항목만 포함한다. 납기 캘린더는 수주 일정만 제공한다.
- 업무 참조 목록은 해당 업무의 선언된 source만 허용한다. 등록·수정·발행 시 동일 사업장, 유형, 활성/발행 상태를 재검증한다.
- equipment.write로 수집 이벤트 등록. 미인증 장비 쓰기는 허용하지 않는다. 실제 장비 전용 인증·프로토콜 변환은 운영 연결 시 별도 구성한다.
