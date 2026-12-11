# 작업 예시: LOT 정·역추적

- 상태: 초안, 구현·실행 미검증
- 작업용 ID: DS-TRACE-001 (킷 내부 ID)
- 화면 근거: 화면정의서 44번 `/quality/trace`
- API 근거: FastAPI 명세 LOT 트레이서빌리티 절. 과거 버전 참고이며 배포본 연결은 별도 확정.
- 선행: Q-01 대상 버전, Q-03 API·권한, Q-06 LOT 규칙

## 사용자 행동

사용자가 LOT 식별자를 입력하면 원자재 방향, 파생 제품 방향, 회수 영향 범위를 확인한다. 조회 과정에서 LOT·재고·출하 데이터를 변경하지 않는다.

## 과거 FastAPI 참고 계약

- `GET /api/v1/lots/{lot_id}/trace/backward`
- `GET /api/v1/lots/{lot_id}/trace/forward`
- `POST /api/v1/lots/recall-simulation`

원문은 Closure Table 계보를 설명한다. 실제 반환 필드·인증·깊이·중복 규칙은 대상 소스에서 확인한다. 회수 시뮬레이션이 POST여도 실제 회수 실행과 구분하며 업무 데이터 변경 여부를 검증한다.

## 제안 수용 조건

1. `sample-data/lot-trace-demo.json`의 FG-A 역추적에서 WIP-A, RAW-A, RAW-B가 확인된다.
2. RAW-A 정추적에서 WIP-A, FG-A, FG-B가 중복 없이 식별된다. 이 목록 표현은 UI 수용 예시이며 API 원문 스키마가 아니다.
3. 존재하지 않는 LOT, 권한 없는 조회, 다른 사이트 LOT를 계약에 맞춰 처리한다.
4. 순환 관계 생성은 거부하고 여러 경로로 도달하는 LOT의 수량을 중복 집계하지 않는다.
5. 출하 연결이 지원되면 예시 출하 SHIP-A와 FG-A 잔여 재고를 구분한다. 미지원이면 미연결로 표시한다.
6. 화면·서비스·독립 DB 조회 결과를 같은 fixture로 비교한다.

## 검증 기록

미실행: 현재 작업공간에 앱·DB·테스트가 없다. 예시 fixture는 API에 직접 전송하거나 운영 시드로 실행하지 않는다.
