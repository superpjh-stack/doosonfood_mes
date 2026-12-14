"""잔여 화면의 입력 계약. 선언된 필드 외 임의 JSON을 저장하지 않는다."""


def field(key, label, type="text", required=True, options=None, source=None):
    return dict(key=key, label=label, type=type, required=required, options=options, source=source)


def ref(key, label, source, required=True):
    return field(key, label, "reference", required, source=source)


def note(key="notes", label="내용·근거", required=True):
    return field(key, label, "textarea", required)


def choice(key, label, values):
    return field(key, label, "select", options=values)


def qty(key="quantity", label="수량 (품목 기준 단위)"):
    return field(key, label, "decimal")


def day(key="due_date", label="예정일"):
    return field(key, label, "date")


PRODUCT = ref("product_id", "품목", "products")
LOT = ref("lot_id", "LOT", "lots")
PARTNER = ref("partner_id", "거래처", "customers")
EQUIPMENT = ref("equipment_id", "설비", "equipment")
ORDER = ref("order_id", "작업지시", "orders")
WAREHOUSE = ref("warehouse_id", "창고", "warehouses")
RESULT = choice("result", "확인 결과", ["PASS", "FAIL"])

CATALOG = {}


def register(kind, title, path, group, permission, fields, actions=None, description=""):
    CATALOG[kind] = dict(
        kind=kind,
        title=title,
        path=path,
        group=group,
        permission=permission,
        fields=fields,
        actions=actions or ["approve", "close", "cancel"],
        description=description,
    )


register(
    "purchase",
    "발주관리",
    "/order",
    "자재·재고",
    "purchase",
    [PARTNER, PRODUCT, qty(), day(), note(required=False)],
    ["approve", "receive", "cancel"],
    "발주 승인 후 입고 LOT·창고를 지정해 전량 입고합니다.",
)
register(
    "sales",
    "수주관리",
    "/sales-order",
    "영업·물류",
    "sales",
    [PARTNER, PRODUCT, qty(), day(), note(required=False)],
    ["approve", "ship", "cancel"],
    "수주 승인 후 적합 완제품 LOT로 전량 출하합니다.",
)
register(
    "plan",
    "생산계획",
    "/production-plan",
    "생산",
    "production",
    [
        ref("bom_id", "발행 BOM", "boms"),
        qty(),
        day(),
        ref("line_id", "생산 라인", "lines"),
        note(required=False),
    ],
    ["approve", "launch", "cancel"],
    "계획 확정 후 BOM 소요량을 고정한 작업지시를 생성합니다.",
)
register(
    "reservation",
    "재고 할당",
    "/inventory/allocation",
    "자재·재고",
    "inventory",
    [LOT, qty(), note("purpose", "할당 목적")],
    ["approve", "release", "cancel"],
    "활성 할당은 가용량에서 제외됩니다. 사용 전 해제하세요.",
)
register(
    "packaging",
    "포장 박스",
    "/inventory/packaging",
    "자재·재고",
    "inventory",
    [LOT, qty(), field("box_count", "박스 수", "integer"), note("label_text", "라벨 표시 내용")],
    ["approve", "close", "cancel"],
    "박스별 내용·수량을 기록합니다. 재고 이동은 발생하지 않습니다.",
)
register(
    "returns",
    "반품관리",
    "/shipment/returns",
    "영업·물류",
    "shipping",
    [ref("shipment_id", "원 출하", "shipments"), qty(), WAREHOUSE, note("reason", "반품 사유")],
    ["approve", "receive", "cancel"],
    "원 출하량 이내 반품을 신규 격리 LOT로 입고하고 품질 보류합니다.",
)
register(
    "handover",
    "출고 점검·기사 인수",
    "/c/shipment-check",
    "영업·물류",
    "shipping",
    [
        ref("shipment_id", "출하", "shipments"),
        field("driver", "인수자"),
        field("vehicle", "차량 번호"),
        RESULT,
        note("checks", "포장·온도·수량 점검 근거"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "document",
    "문서 관리",
    "/document",
    "품질·문서",
    "document",
    [field("category", "문서 분류"), note("content", "문서 본문"), day("effective_date", "시행일")],
    ["approve", "revise", "cancel"],
    "발행본은 불변이며 개정으로 변경합니다.",
)
register(
    "standard",
    "검사기준서",
    "/quality/inspection-standard",
    "품질·문서",
    "quality",
    [
        PRODUCT,
        field("test_name", "검사 항목"),
        field("unit", "측정 단위"),
        field("lower", "하한", "number"),
        field("upper", "상한", "number"),
        note("method", "시험 방법·승인 근거"),
    ],
    ["approve", "revise", "cancel"],
    "실제 승인된 수치 기준을 입력합니다. 미등록 기준은 자동 판정하지 않습니다.",
)
register(
    "ncr",
    "부적합 관리",
    "/quality/nonconformance",
    "품질·문서",
    "quality",
    [
        LOT,
        note("finding", "부적합 내용"),
        choice("severity", "심각도", ["MINOR", "MAJOR", "CRITICAL"]),
        note("containment", "봉쇄 조치"),
    ],
    ["approve", "close", "cancel"],
    "확정 시 LOT 보류를 생성합니다. 사건 종결만으로 보류를 해제하지 않습니다.",
)
register(
    "capa",
    "시정조치 (CAPA)",
    "/quality/capa",
    "품질·문서",
    "quality",
    [
        ref("ncr_id", "부적합 사건", "ncr"),
        note("root_cause", "원인 분석"),
        note("action", "시정·예방 조치"),
        field("owner", "담당자"),
        day(),
        note("verification", "효과 검증", False),
    ],
    ["approve", "close", "cancel"],
)
register(
    "instrument",
    "계측기",
    "/quality/instrument",
    "품질·문서",
    "quality",
    [
        field("serial", "제조번호"),
        field("unit", "측정 단위"),
        day("calibration_due", "교정 만료일"),
        note("certificate", "교정 성적서 참조"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "coa",
    "품질 성적서 (COA)",
    "/quality/coa",
    "품질·문서",
    "quality",
    [LOT, ref("standard_id", "발행 검사기준", "standard"), note("statement", "성적서 본문·검사 근거")],
    ["approve", "revise", "cancel"],
    "적합 검사와 미해결 보류 여부를 확인해 발행합니다. 화면에서 인쇄할 수 있습니다.",
)
register(
    "complaint",
    "고객 클레임",
    "/quality/complaint",
    "품질·문서",
    "quality",
    [
        PARTNER,
        LOT,
        note("complaint", "접수 내용"),
        field("owner", "담당자"),
        day(),
        note("resolution", "처리 결과", False),
    ],
    ["approve", "close", "cancel"],
)
register(
    "incoming",
    "원부재료 입고 검사일지",
    "/c/dpr23-incoming",
    "품질·문서",
    "quality",
    [
        LOT,
        ref("standard_id", "검사기준", "standard"),
        field("measurement", "측정값", "number"),
        note("evidence", "검사 근거"),
    ],
    ["approve", "cancel"],
    "등록된 발행 기준의 상·하한으로 기록을 판정합니다. 실패는 LOT를 보류합니다.",
)
register(
    "mixing",
    "배합 일지",
    "/c/mixing-log",
    "생산",
    "production",
    [
        ORDER,
        field("operator", "작업자"),
        note("actual", "실제 배합·투입 확인"),
        note("deviation", "이탈·조치 기록"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "governance",
    "교육·회수훈련·검증",
    "/c/governance",
    "품질·문서",
    "quality",
    [
        choice("category", "기록 종류", ["TRAINING", "RECALL_DRILL", "VALIDATION"]),
        day("performed_date", "실시일"),
        field("owner", "담당자"),
        note("participants", "대상·참여자"),
        note("result", "실시 결과·후속 조치"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "hygiene",
    "위생·환경 점검",
    "/c/hygiene",
    "품질·문서",
    "quality",
    [
        field("area", "구역"),
        day("performed_date", "점검일"),
        field("inspector", "점검자"),
        RESULT,
        note("evidence", "점검 항목·근거·조치"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "process_log",
    "멸균 CCP·X-Ray·공정체크",
    "/c/process-log",
    "품질·문서",
    "quality",
    [
        ORDER,
        LOT,
        choice("category", "공정 기록 종류", ["CCP", "XRAY", "PROCESS"]),
        ref("standard_id", "발행 검사기준", "standard"),
        field("measurement", "측정값", "number"),
        note("evidence", "원시 측정·확인 근거"),
    ],
    ["approve", "cancel"],
    "입력된 단일 수치 기준만 비교합니다. F값 계산·장비 자동 적합 판정은 수행하지 않습니다.",
)
register(
    "xray",
    "X-Ray 검사결과",
    "/quality/xray",
    "품질·문서",
    "quality",
    [
        LOT,
        EQUIPMENT,
        RESULT,
        field("rejected_count", "불합격 수량", "integer"),
        note("evidence", "검출·검증 근거"),
    ],
    ["approve", "cancel"],
)
register(
    "equipment",
    "설비 마스터",
    "/equipment/master",
    "설비·보전",
    "equipment",
    [
        ref("line_id", "생산 라인", "lines", required=False),
        field("model", "모델"),
        field("serial", "제조번호", required=False),
        note("specification", "설비 사양"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "gateway",
    "게이트웨이",
    "/gateway",
    "설비·보전",
    "equipment",
    [
        field("address", "접속 주소 (설정 정보)"),
        choice("protocol", "수집 프로토콜", ["HTTP_JSON", "MANUAL"]),
        note("description", "연결 설명"),
    ],
    ["approve", "close", "cancel"],
    "등록만으로 장비에 접속하지 않습니다. 인증된 수집 API로 받은 이벤트만 표시합니다.",
)
register(
    "counter",
    "카운터 보류",
    "/equipment/counter-hold",
    "설비·보전",
    "equipment",
    [
        EQUIPMENT,
        field("previous", "이전 카운터", "integer"),
        field("observed", "관측 카운터", "integer"),
        note("reason", "리셋·이상 원인"),
        note("resolution", "검토 조치", False),
    ],
    ["approve", "close", "cancel"],
    "수집 카운터 감소·역순 이벤트를 검토합니다. 조치 없이 자동 재고 반영하지 않습니다.",
)
register(
    "check",
    "설비 일상점검",
    "/equipment/check",
    "설비·보전",
    "equipment",
    [EQUIPMENT, day("performed_date", "점검일"), RESULT, note("checks", "점검 항목·조치")],
    ["approve", "close", "cancel"],
)
register(
    "maintenance",
    "보전 실적",
    "/maintenance",
    "설비·보전",
    "equipment",
    [
        EQUIPMENT,
        day("performed_date", "작업일"),
        field("downtime_minutes", "비가동 시간(분)", "integer"),
        note("cause", "원인"),
        note("work", "보전 작업·확인 결과"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "maintenance_plan",
    "보전 계획",
    "/maintenance/plan",
    "설비·보전",
    "equipment",
    [EQUIPMENT, day(), field("owner", "담당자"), note("work", "예정 작업")],
    ["approve", "close", "cancel"],
)
register(
    "query",
    "AI 질의 등록",
    "/ai/queries",
    "AI 분석",
    "ai",
    [
        choice("topic", "조회 주제", ["PRODUCTION", "QUALITY", "INVENTORY", "SHIPPING", "DOWNTIME"]),
        day("start_date", "시작일"),
        day("end_date", "종료일"),
        note("question", "질문·분석 목적"),
    ],
    ["analyze", "cancel"],
    "기본은 로컬 집계입니다. 원격 모드에서는 서버에 지정된 공급자에게 질문과 선택 사업장의 집계 수치·근거 건수를 전송해 참고 요약을 받습니다.",
)
register(
    "report",
    "정기 리포트",
    "/monitoring/report",
    "모니터링",
    "analytics",
    [
        choice("period", "리포트 종류", ["DAILY", "WEEKLY"]),
        day("start_date", "시작일"),
        day("end_date", "종료일"),
        note("purpose", "보고 목적"),
    ],
    ["analyze", "cancel"],
    "기간별 실적과 집계 근거를 저장하고 인쇄할 수 있습니다.",
)
register(
    "ai_settings",
    "AI 설정",
    "/ai/settings",
    "설정",
    "settings",
    [
        choice("mode", "분석 모드", ["LOCAL_AGGREGATE", "REMOTE"]),
        field("provider_label", "외부 공급자 메모", required=False),
        note("policy", "분석 사용 정책"),
    ],
    ["approve", "revise", "cancel"],
    "원격 모드는 서버의 HTTPS 엔드포인트·모델·비밀키 설정 후 사용할 수 있습니다. 비밀키를 화면에 입력하지 마세요.",
)
register(
    "general_settings",
    "일반 설정",
    "/settings",
    "설정",
    "settings",
    [
        choice("timezone", "표시 시간대", ["Asia/Seoul"]),
        field("site_label", "사업장 표시 이름"),
        note("notice", "운영 공지"),
    ],
    ["approve", "revise", "cancel"],
)
register(
    "kpi",
    "KPI 목표",
    "/settings/kpi-target",
    "설정",
    "settings",
    [
        choice(
            "metric",
            "지표",
            [
                "WORK_ORDER_COMPLETION",
                "INSPECTION_PASS",
                "SHIPMENT_COUNT",
                "HOURLY_PRODUCTION",
                "PROCESS_DEFECT_RATE",
            ],
        ),
        field("target", "목표값", "number"),
        day("start_date", "시작일"),
        day("end_date", "종료일"),
    ],
    ["approve", "revise", "cancel"],
)
register(
    "pop",
    "POP 단말 관리",
    "/settings/pop-terminals",
    "설정",
    "equipment",
    [
        ref("line_id", "생산 라인", "lines"),
        field("device_id", "단말 식별자"),
        field("location", "설치 위치"),
        note("usage", "운영 용도"),
    ],
    ["approve", "close", "cancel"],
)
register(
    "company",
    "자사 정보",
    "/settings/company",
    "설정",
    "settings",
    [
        field("company_name", "회사명"),
        field("registration", "사업자등록번호"),
        field("representative", "대표자"),
        field("address", "주소"),
        field("contact", "연락처"),
    ],
    ["approve", "revise", "cancel"],
)
register(
    "instance",
    "인스턴스 설정",
    "/settings/instance",
    "설정",
    "settings",
    [
        field("instance_name", "인스턴스 표시 이름"),
        field("owner", "운영 담당"),
        note("backup_policy", "백업·복구 운영 정책"),
    ],
    ["approve", "revise", "cancel"],
    "실행 환경은 읽기 전용으로 표시합니다. 정책 저장이 서버 설정 변경이나 백업 실행을 의미하지 않습니다.",
)

VIEWS = {
    "/dashboard": ("운영 대시보드", "모니터링", "analytics", "dashboard"),
    "/alarms": ("알람", "모니터링", "analytics", "alarms"),
    "/monitoring/order": ("발주 현황", "모니터링", "purchase", "purchase"),
    "/monitoring/sales-order": ("수주 현황", "모니터링", "sales", "sales"),
    "/monitoring/sales": ("판매 실적", "모니터링", "shipping", "shipments"),
    "/monitoring/work-orders": ("작업지시 현황", "모니터링", "production", "orders"),
    "/monitoring/yield": ("수율·로스", "모니터링", "production", "yield"),
    "/c/equipment-monitoring": ("설비 통합 모니터링", "모니터링", "equipment", "telemetry"),
    "/c/status-board": ("현황판", "모니터링", "analytics", "dashboard"),
    "/inventory/aging": ("재고 체류", "자재·재고", "inventory", "aging"),
    "/inventory/raw-material": ("원자재 재고관리", "자재·재고", "inventory", "raw"),
    "/inventory/finished": ("완제품 재고관리", "자재·재고", "inventory", "finished"),
    "/sales-order/calendar": ("납기 캘린더", "영업·물류", "sales", "calendar"),
    "/equipment": ("설비 현황", "설비·보전", "equipment", "telemetry"),
    "/ai/answers": ("AI 응답 조회", "AI 분석", "ai", "answers"),
    "/ai/summary/production": ("생산 요약", "AI 분석", "ai", "production_summary"),
    "/ai/summary/defect": ("불량 요약", "AI 분석", "ai", "quality_summary"),
    "/ai/summary/downtime": ("비가동 요약", "AI 분석", "ai", "downtime_summary"),
    "/ai/reports/daily": ("일일 리포트 생성", "AI 분석", "ai", "daily"),
    "/ai/reports/weekly": ("주간 리포트 생성", "AI 분석", "ai", "weekly"),
    "/ai/history": ("AI 분석 이력", "AI 분석", "ai", "answers"),
}
