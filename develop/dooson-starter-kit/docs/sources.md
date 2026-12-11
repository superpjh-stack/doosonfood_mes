# 참고자료와 버전 기준

기준일: 2026-12-11. 아래 내용은 제공된 로컬 문서에서 확인했다. 이번 작업에서 배포 시스템 접속, GitHub 소스 확보, 서버 실행은 수행하지 않았다. 문서에 적힌 “클론 완료”는 원문 작성자의 기록이며 이 작업 폴더에 코드가 있다는 뜻이 아니다.

## 원문

- [01_SupplAI_MES_리버스엔지니어링_분석서](../../../ref/01_SupplAI_MES_리버스엔지니어링_분석서.docx)
- [02_SupplAI_MES_화면정의서_79화면](../../../ref/02_SupplAI_MES_화면정의서_79화면.docx)
- [03_SupplAI_MES_소스정리](../../../ref/03_SupplAI_MES_소스정리.docx)
- [두손푸드_AI-MES_API명세서_ERD_FastAPI](../../../ref/두손푸드_AI-MES_API명세서_ERD_FastAPI.docx)
- [두손푸드_MES_프로토타입_46테이블_ERD](../../../ref/두손푸드_MES_프로토타입_46테이블_ERD.docx)

## 자료별 적용 범위

| 자료 | 확인 가능한 내용 | 적용 한계 |
|---|---|---|
| 01 리버스 엔지니어링 분석서 | 당시 DEV 메뉴·네트워크 응답·권한 관찰 | Spring Boot 추정은 03 소스 정리에서 정정됨. 배포 백엔드의 현재 구현은 미확인 |
| 02 화면정의서 | 9개 메뉴 그룹, 79개 화면 항목·경로·필터·동작 | 화면의 존재가 API와 업무 검증 완료를 보증하지 않음 |
| 03 소스 정리 | Dooson_Food의 Next.js/FastAPI 계보, 폴더 구조 | 공개 소스 시점과 배포본 시점이 다름. 프런트 package.json 미확보 기록 |
| FastAPI API 명세·ERD | 2026-05-04 소스 기준 61개 엔드포인트(도메인 59 + health + WS), 20개 테이블·29개 FK | 최신 배포본 API/DB 명세가 아님 |
| 프로토타입 ERD | Express/pg 기준 46개 테이블·59개 선언 FK | 별도 프로토타입. FastAPI 마이그레이션에 그대로 합치지 않음 |

## 반드시 분리할 세 계보

| 대상 | 구조 | API | 인증·응답 |
|---|---|---|---|
| 배포본 관찰 | Next.js, 백엔드 최신 소스 미확보 | `/api/base/*`, `/api/auth/*` | 세션, 세분 권한, `{success,data}`, 목록 `content/totalElements` 등 관찰 |
| FastAPI 과거 소스 | `apps/web`, `services/api` | `/api/v1/*`, `/health`, `/ws/notifications` | JWT, ADMIN/OPERATOR/QUALITY/VIEWER. 목록은 배열 또는 일부 `{items,total}` |
| Express 프로토타입 | `client/index.html`, `server` | `/api/<table>` | `{data,total,page,limit}`. 46개 테이블 CRUD |

배포본 화면 경로로 API 경로를 추측하지 않는다. 예를 들어 화면 `/work-orders`와 과거 API `/api/v1/production/work-orders`는 서로 다른 계층이다. `/api/base/work-order`는 배포본 분석에서 관찰한 별도 계약이다.

## 사실·제안·미확인 표기

- **원문 확인**: 문서에서 관찰/소스 분석한 내용. 해당 문서·절·시점을 명시한다.
- **제안**: 이 킷의 개발 순서·테스트 조건·설계 방향. 구현 완료나 승인된 상세 계약을 의미하지 않는다.
- **미확인**: 최신 코드, 실제 DB, 인증 적용, 테스트 결과 등 아직 확인하지 못한 항목.

향후 작업에서는 대상 커밋·실제 소스·OpenAPI·마이그레이션을 먼저 확인한다. 문서와 다르면 차이를 스펙과 ADR에 기록하고 대상 버전의 계약을 확정한다. 기존 원문은 수정하지 않는다.
