"""로컬 웹/API 프로세스 관리. 이 스크립트로 시작한 프로세스만 종료한다."""
import argparse
import json
import os
import signal
import subprocess
import time
import urllib.request
import socket
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
LOCAL=ROOT/'.local'
LOCAL.mkdir(exist_ok=True)
STATE=LOCAL/'processes.json'
SERVICES={
    'api':(['uv','run','uvicorn','app.main:app','--host','127.0.0.1','--port','8000'],ROOT/'services/api',8000,'http://127.0.0.1:8000/health'),
    'web':(['npm','run','start'],ROOT/'apps/web',3000,'http://localhost:3000/login'),
}


def fingerprint(pid):
    return subprocess.run(['ps','-p',str(pid),'-o','lstart=','-o','command='],capture_output=True,text=True).stdout.strip()


def stop(state):
    for name, entry in state.items():
        if fingerprint(entry['pid'])==entry['fingerprint']:
            os.killpg(entry['pid'],signal.SIGTERM)
            print(name+': 중지 요청')
    # SIGTERM 이후 서버가 소켓을 반납할 때까지 기다려 즉시 재시작의 포트 충돌을 방지한다.
    for _ in range(50):
        listening = False
        for name in state:
            with socket.socket() as sock:
                listening |= sock.connect_ex(('127.0.0.1', SERVICES[name][2])) == 0
        if not listening:
            STATE.unlink(missing_ok=True)
            return
        time.sleep(.1)
    raise RuntimeError('서비스가 아직 종료 중입니다. 상태 파일을 보존했습니다.')


parser=argparse.ArgumentParser()
parser.add_argument('action',choices=['start','stop','status'])
args=parser.parse_args()
state=json.loads(STATE.read_text()) if STATE.exists() else {}
if args.action=='stop':
    stop(state)
elif args.action=='status':
    for name in SERVICES:
        entry=state.get(name)
        print(name+': '+('실행중' if entry and fingerprint(entry['pid'])==entry['fingerprint'] else '관리 프로세스 없음'))
else:
    if any(fingerprint(e['pid'])==e['fingerprint'] for e in state.values()):
        raise SystemExit('관리 중인 서비스가 있습니다. status 또는 stop을 사용하세요.')
    for _,(_,_,port,_) in SERVICES.items():
        with socket.socket() as sock:
            if sock.connect_ex(('127.0.0.1',port))==0:
                raise SystemExit(f'{port} 포트가 이미 사용 중입니다. 다른 프로세스는 종료하지 않았습니다.')
    state={}
    try:
        for name,(command,cwd,_,url) in SERVICES.items():
            with (LOCAL/(name+'.log')).open('a') as log:
                process=subprocess.Popen(command,cwd=cwd,stdout=log,stderr=log,start_new_session=True)
            time.sleep(.3)
            state[name]={'pid':process.pid,'fingerprint':fingerprint(process.pid)}
            STATE.write_text(json.dumps(state))
            for attempt in range(50):
                if process.poll() is not None:
                    raise RuntimeError(name+' 시작 실패. .local 로그를 확인하세요.')
                try:
                    with urllib.request.urlopen(url,timeout=1) as response:
                        if response.status==200:
                            break
                except Exception:
                    time.sleep(.2)
            else:
                raise RuntimeError(name+' 응답 시간 초과')
            # uv는 준비 중 exec할 수 있어 실행 이후 지문을 다시 저장한다.
            state[name]['fingerprint']=fingerprint(process.pid)
            STATE.write_text(json.dumps(state))
        print('웹: http://localhost:3000 · API: http://127.0.0.1:8000/docs')
        print('로그인 정보: .local/login.txt · 종료: python3 scripts/dev.py stop')
    except Exception:
        stop(state)
        raise
