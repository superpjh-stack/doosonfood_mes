"""로컬 합성 E2E 품목과 감사 기록의 재시작 전후 일치 확인."""
import http.cookiejar
import json
import sys
import urllib.request
import urllib.parse
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
credentials=dict(line.split('=',1) for line in (ROOT/'.local/login.txt').read_text().splitlines())
opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
base='http://localhost:3000/api/v1'

def request(path,body=None,headers=None):
    req=urllib.request.Request(base+path,data=json.dumps(body).encode() if body is not None else None,
        headers={'Content-Type':'application/json','Origin':'http://localhost:3000',**(headers or {})})
    with opener.open(req) as response:
        return json.load(response)

request('/auth/login',credentials)
me=request('/auth/me')
site=next(site for site in me['sites'] if site['code']=='DS-DEMO')
headers={'X-Site-ID':site['id']}
rows=request('/products?q=E2E-&page_size=100',headers=headers)['items']
if not rows:
    raise SystemExit('먼저 브라우저 E2E에서 합성 품목을 등록하세요.')
record=max(rows,key=lambda row:row['code'])
detail=request('/products/'+record['id'],headers=headers)
audit=request('/audit-events?q='+urllib.parse.quote(record['id']),headers=headers)['items']
snapshot={'product':detail,'audit':audit}

def all_rows(path):
    result=[]
    page=1
    while True:
        batch=request(path+'?page_size=100&page='+str(page),headers=headers)
        result.extend(batch['items'])
        if len(result)>=batch['total']: return result
        page+=1

lots=all_rows('/operations/lots')
finished=[lot for lot in lots if lot['code'].startswith('FLOW-') and lot['code'].endswith('-FG')]
if finished:
    latest=max(finished,key=lambda row:row['code'])
    trace=request('/operations/lots/'+latest['id']+'/trace',headers=headers)
    ids={lot['id'] for lot in trace['lots']}
    snapshot['manufacturing']={'trace':trace, 'lots':[lot for lot in lots if lot['id'] in ids]}
    for resource in ['movements','inspections','holds','shipments']:
        snapshot['manufacturing'][resource]=[row for row in all_rows('/operations/'+resource) if row['lot_id'] in ids]
    snapshot['manufacturing']['orders']=[row for row in all_rows('/operations/orders') if row['output_lot_id']==latest['id']]

catalog=request('/business/catalog',headers=headers)
snapshot['business_records']={}
for spec in catalog['items']:
    snapshot['business_records'][spec['kind']]=all_rows('/business/records/'+spec['kind'])
p=ROOT/'.local/persistence.json'
if sys.argv[1]=='before':
    p.write_text(json.dumps(snapshot,sort_keys=True))
    print('재시작 전 기준정보·감사·제조 흐름 스냅샷 저장')
else:
    assert json.loads(p.read_text())==snapshot, '재시작 전후 데이터가 다릅니다.'
    print('PASS: 재시작 후 기준정보·감사·제조 흐름 데이터 일치')
