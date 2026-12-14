"""로컬 DS-DEMO에 연결된 주요 업무 샘플 100건 생성. 설비에는 쓰지 않는다.

재실행 시 .local/sample100/manifest.json을 사용한다. 주요 기록 수에는 자동 생성
LOT/작업지시/출하를 포함하고, 기준정보·개정·BOM·원장·감사는 별도 집계한다.
"""
import http.cookiejar
import json
from collections import Counter
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
PREFIX = 'SAMPLE100'
BASE = 'http://localhost:3000'
MANIFEST = ROOT / '.local/sample100/manifest.json'


def main():
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    state = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {
        'date': datetime.now(ZoneInfo('Asia/Seoul')).date().isoformat(), 'steps': {}, 'records': {}}
    client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    headers = {'Content-Type': 'application/json', 'Origin': BASE}

    def save():
        temporary = MANIFEST.with_suffix('.tmp')
        temporary.write_text(json.dumps(state, ensure_ascii=False, indent=2))
        temporary.chmod(0o600)
        temporary.replace(MANIFEST)

    def request(path, data=None, key=None):
        h = dict(headers)
        if key:
            h['Idempotency-Key'] = PREFIX + ':' + key
        req = urllib.request.Request(BASE + '/api/v1' + path, headers=h,
                                     data=json.dumps(data).encode() if data is not None else None)
        try:
            with client.open(req) as response:
                return json.load(response)
        except urllib.error.HTTPError as e:
            body = json.load(e)
            raise RuntimeError(f"{path}: {e.code} {body.get('error', {}).get('message', 'request failed')}") from None

    credentials = dict(line.split('=', 1) for line in (ROOT / '.local/login.txt').read_text().strip().splitlines())
    auth = request('/auth/login', {k: credentials[k] for k in ['username', 'password']})
    headers['X-CSRF-Token'] = auth['csrf_token']
    me = request('/auth/me')
    site = next(s for s in me['sites'] if s['code'] == 'DS-DEMO')
    assert {'master.write', 'product.write', 'production.write', 'quality.write', 'sales.write', 'purchase.write', 'document.write'} <= set(site['permissions'])
    headers['X-Site-ID'] = site['id']
    assert state.get('site', site['id']) == site['id']
    state['site'] = site['id']

    def step(key, path, data):
        if key not in state['steps']:
            state['steps'][key] = request(path, data, key)
            save()
        return state['steps'][key]

    def count(kind, obj):
        state['records'][obj['id']] = kind
        save()
        return obj

    def master(kind, code, name, **kwargs):
        found = request(f'/masters/{kind}?q={code}&page_size=100')['items']
        old = next((r for r in found if r['code'] == code), None)
        return old or step('master-' + code, '/masters/' + kind, dict(code=code, name=name, **kwargs))

    kg = master('units', 'KG', '킬로그램', dimension='MASS')
    ea = master('units', 'EA', '개', dimension='COUNT')
    raw_wh = master('warehouses', PREFIX+'-WH-R', '샘플 원료 창고')
    fg_wh = master('warehouses', PREFIX+'-WH-F', '샘플 완제품 창고')
    line = master('lines', PREFIX+'-LINE', '샘플 업무 흐름 라인 (실제 설비 연결 없음)')
    supplier = master('customers', PREFIX+'-SUP', '샘플 원료 공급처')
    customers = [master('customers', f'{PREFIX}-CUS-{i}', f'샘플 납품처 {i}') for i in range(1, 4)]
    products = []
    for code, name, kind, unit in [('RAW', '샘플 쌀 배합 원료', 'RAW', kg), ('DRINK', '샘플 마시는죽', 'FG', ea), ('BABY', '샘플 이유식', 'FG', ea), ('PORRIDGE', '샘플 전통죽', 'FG', ea)]:
        code = PREFIX+'-'+code
        found = request('/products?q='+code)['items']
        product = next((r for r in found if r['code'] == code), None) or step('product-'+code, '/products', dict(code=code, name=name, type=kind, unit_id=unit['id']))
        detail = request('/products/'+product['id'])
        revision = detail['revisions'][0]
        if revision['status'] != 'PUBLISHED':
            step('revision-'+code, '/revisions/'+revision['id']+'/publish', {'version': revision['version']})
        products.append((product, revision))
    raw = products[0][0]
    boms = []
    for product, revision in products[1:]:
        key = 'bom-'+product['code']
        existing = request('/products/'+product['id'])['boms']
        bom = existing[0] if existing else step(key, '/boms', {'revision_id': revision['id'], 'items': [{'material_id': raw['id'], 'unit_id': kg['id'], 'quantity': '0.2'}]})
        if bom['status'] != 'PUBLISHED':
            bom = step(key+'-publish', '/boms/'+bom['id']+'/publish', {'version': bom['version']})
        boms.append(bom)

    def business(key, kind, title, data):
        return count(kind, step(key, '/business/records/'+kind, {'code': PREFIX+'-'+key, 'title': '샘플 · '+title, 'data': data}))

    def action(key, obj, act, **kwargs):
        return step(key, f"/business/records/{obj['kind']}/{obj['id']}/actions", {'version': obj['version'], 'action': act, **kwargs})

    today = datetime.fromisoformat(state['date']).date()
    batches = []
    for i in range(1, 11):
        tag=f'{i:02}'
        due=(today+timedelta(days=[-3,-2,-1,0,1,2,0,-1,3,5][i-1])).isoformat()
        quantity=100+i*10
        raw_qty=Decimal(quantity)*Decimal('0.2')+20
        product=products[1+(i-1)%3][0]
        bom=boms[(i-1)%3]
        purchase=business('PO-'+tag,'purchase',f'{tag} 원료 발주',{'partner_id':supplier['id'],'product_id':raw['id'],'quantity':str(raw_qty),'due_date':due,'notes':'합성 업무 학습용 발주, 실제 거래 아님'})
        purchase=action('PO-approve-'+tag,purchase,'approve')
        received=action('PO-receive-'+tag,purchase,'receive',lot_code=PREFIX+'-RAW-'+tag,warehouse_id=raw_wh['id'])
        raw_lot=received['result']['lot_id'];count('raw_lot',{'id':raw_lot})
        count('inspection',step('raw-inspection-'+tag,'/operations/inspections',{'lot_id':raw_lot,'result':'PASS','evidence':'샘플 합성 검사 판정. 실제 품질기준 또는 측정 결과가 아님.'}))
        plan=business('PLAN-'+tag,'plan',f'{tag} 생산계획',{'bom_id':bom['id'],'quantity':str(quantity),'due_date':due,'line_id':line['id'],'notes':'합성 BOM 0.2kg/개는 화면 검증용이며 실제 배합비 아님'})
        plan=action('PLAN-approve-'+tag,plan,'approve')
        plan=action('PLAN-launch-'+tag,plan,'launch')
        order_id=plan['result']['order_id'];count('work_order',{'id':order_id})
        if i<=9:
            step('issue-'+tag,f'/operations/orders/{order_id}/issue',{'allocations':[{'lot_id':raw_lot,'quantity':str(Decimal(quantity)*Decimal('0.2'))}]})
            mixing=business('MIX-'+tag,'mixing',f'{tag} 배합일지',{'order_id':order_id,'operator':'샘플 작업자','actual':'합성 BOM에 따른 원료 투입 기록. 실제 배합 작업 아님.','deviation':'샘플 검증: 투입량 일치'})
            action('MIX-approve-'+tag,mixing,'approve')
        good=quantity-(i%3)
        fg=None
        if i<=8:
            order=step('complete-'+tag,f'/operations/orders/{order_id}/complete',{'code':PREFIX+'-FG-'+tag,'warehouse_id':fg_wh['id'],'actual_quantity':str(good),'scrap_quantity':str(i%3),'loss_reason':'샘플 공정 손실 (실제 불량 아님)' if i%3 else ''})
            fg=order['output_lot_id'];count('finished_lot',{'id':fg})
            count('inspection',step('fg-inspection-'+tag,'/operations/inspections',{'lot_id':fg,'result':'PASS','evidence':'샘플 합성 완제품 검사 판정. 실제 식품안전 적합 판정이 아님.'}))
        sales=business('SO-'+tag,'sales',f'{tag} {product["name"]} 납품',{'partner_id':customers[(i-1)%3]['id'],'product_id':product['id'],'quantity':str(good-10),'due_date':due,'notes':'샘플 수주, 실제 계약·납품 아님'})
        sales=action('SO-approve-'+tag,sales,'approve')
        if i<=6:
            sales=action('SO-ship-'+tag,sales,'ship',lot_id=fg)
            count('shipment',{'id':sales['result']['shipment_id']})
        batches.append({'raw_lot':raw_lot,'fg_lot':fg,'order_id':order_id,'sales_id':sales['id'],'quantity':quantity,'good':good,'shipped':good-10 if i<=6 else 0})
        print(f'흐름 {tag}/10 완료',flush=True)
    for i in range(1,4):
        business(f'PO-DRAFT-{i}','purchase',f'추가 원료 발주 초안 {i}',{'partner_id':supplier['id'],'product_id':raw['id'],'quantity':str(50*i),'due_date':(today+timedelta(days=7+i)).isoformat(),'notes':'샘플 승인 대기'})
        business(f'SO-DRAFT-{i}','sales',f'추가 수주 초안 {i}',{'partner_id':customers[i-1]['id'],'product_id':products[i][0]['id'],'quantity':str(30*i),'due_date':(today+timedelta(days=10+i)).isoformat(),'notes':'샘플 승인 대기'})
    for key,lot in [('FG',batches[7]['fg_lot']),('RAW',batches[9]['raw_lot'])]:
        count('hold',step('hold-'+key,'/operations/holds',{'lot_id':lot,'reason':'샘플 보류: 표시사항 확인 대기. 실제 품질 문제 아님.'}))
    business('DOC-01','document','업무 흐름 사용 예시',{'category':'샘플 사용 안내','content':'합성 데이터 100건의 입고→검사→생산→검사→수주·출하 흐름 예시입니다. 품목, BOM, 수량, 판정은 실제 제조기준이 아닙니다. 설비 데이터는 추가하지 않습니다.','effective_date':state['date']})
    state['batches']=batches
    assert len(state['records'])==100, len(state['records'])
    state['counts']=dict(Counter(state['records'].values()))
    save()
    print(json.dumps({'site':'DS-DEMO','primary_records':len(state['records']),'counts':state['counts']},ensure_ascii=False))

if __name__=='__main__':
    main()
