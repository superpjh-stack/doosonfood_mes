"""저장소 루트에서 python3 scripts/setup.py. 기존 .env/DB/계정은 덮어쓰지 않는다."""
import os
import secrets
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / 'services/api'
WEB = ROOT / 'apps/web'
os.chdir(ROOT)
(ROOT / '.local').mkdir(exist_ok=True)
infra_env = ROOT / 'infra/.env'
api_env = API / '.env'
if infra_env.exists() != api_env.exists():
    raise SystemExit('infra/.env와 services/api/.env 중 하나만 있습니다. 기존 연결 설정을 확인하세요.')
if not infra_env.exists():
    password=secrets.token_urlsafe(24)
    infra_env.write_text(f'POSTGRES_PASSWORD={password}\n')
    api_env.write_text(f'DATABASE_URL=postgresql+asyncpg://dooson:{password}@127.0.0.1:55432/dooson\nTEST_DATABASE_URL=postgresql+asyncpg://dooson:{password}@127.0.0.1:55432/dooson_test\nALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000\n')
    infra_env.chmod(0o600)
    api_env.chmod(0o600)


def run(args,cwd=ROOT):
    subprocess.run(args,cwd=cwd,check=True)


compose=['docker','compose','--env-file','infra/.env','-f','infra/compose.yml']
run(compose+['up','-d','--wait'])
exists=subprocess.check_output(compose+['exec','-T','db','psql','-U','dooson','-d','postgres','-tAc',"SELECT 1 FROM pg_database WHERE datname='dooson_test'"],text=True).strip()
if exists!='1':
    run(compose+['exec','-T','db','createdb','-U','dooson','dooson_test'])
run(['uv','sync','--frozen','--python','3.12'],API)
run(['uv','run','alembic','upgrade','head'],API)
if not (ROOT/'.local/login.txt').exists():
    run(['uv','run','python','-m','app.bootstrap','--demo','--credential-file','../../.local/login.txt'],API)
run(['npm','ci'],WEB)
run(['npm','run','build'],WEB)
print('준비 완료. python3 scripts/dev.py start 로 시작하세요. 로그인 정보: .local/login.txt')
