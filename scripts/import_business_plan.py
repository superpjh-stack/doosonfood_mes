"""사업계획 기준을 로컬 MES에 등록. 기존 자료/발행본을 덮어쓰지 않는다."""
import argparse
import http.cookiejar
import json
from pathlib import Path
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site', required=True, help='대상 사업장 코드')
    args = parser.parse_args()
    base = 'http://localhost:3000'
    client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    headers = {'Content-Type': 'application/json', 'Origin': base}

    def request(path, data=None):
        h = dict(headers)
        if data is not None:
            h['Idempotency-Key'] = str(uuid.uuid4())
        req = urllib.request.Request(base + '/api/v1' + path,
                                     data=json.dumps(data).encode() if data is not None else None,
                                     headers=h)
        with client.open(req) as response:
            return json.load(response)

    creds = dict(line.split('=', 1) for line in (ROOT / '.local/login.txt').read_text().strip().splitlines())
    auth = request('/auth/login', {'username': creds['username'], 'password': creds['password']})
    headers['X-CSRF-Token'] = auth['csrf_token']
    me = request('/auth/me')
    site = next((s for s in me['sites'] if s['code'] == args.site), None)
    if site is None:
        raise SystemExit('접근 가능한 사업장 코드를 확인하세요.')
    headers['X-Site-ID'] = site['id']
    plan = json.loads((ROOT / 'apps/web/src/lib/business-plan.json').read_text())
    counts = {'created': 0, 'retained': 0}

    def create(path, payload):
        existing = request(path + '?page_size=100&q=' + payload['code'])
        if any(x['code'] == payload['code'] for x in existing['items']):
            counts['retained'] += 1
        else:
            request(path, payload)
            counts['created'] += 1

    for i, process in enumerate(plan['processes'], 1):
        create('/masters/processes', {'code': f'DS26-PR-{i:02}', 'name': process['name']})
    for i, product in enumerate(plan['products'], 1):
        create('/masters/codes', {'code': f'DS26-GROUP-{i:02}', 'name': product + ' (제품군)'})
    for equipment in plan['equipment']:
        for n in range(1, equipment['count'] + 1):
            create('/business/records/equipment', {
                'code': f"DS26-{equipment['code']}-{n:02}",
                'title': f"{equipment['name']} {n:02} · 계획서 기준",
                'data': {'model': equipment['model'],
                         'specification': f"{equipment['scope']}. {equipment['data']}. 출처: 사업계획서 11·32쪽. 설치·연결 미검증. 제조번호 및 설치 라인은 현장 확인 후 입력."}})
    print(json.dumps({'site': args.site, **counts}, ensure_ascii=False))


if __name__ == '__main__':
    main()
