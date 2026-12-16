#!/usr/bin/env python3
import argparse, glob, json, os, signal, time
from datetime import datetime, timezone
from pathlib import Path

p=argparse.ArgumentParser()
p.add_argument('run_id'); p.add_argument('run_dir'); p.add_argument('--session-dir',required=True)
p.add_argument('--poll',type=float,default=1.0)
p.add_argument('--latest',action='store_true',help='attach to the first session active after sidecar start')
a=p.parse_args(); run=Path(a.run_dir); run.mkdir(parents=True,exist_ok=True)
out=run/'pi-session.jsonl'; log=run/'sidecar.log'; status=run/'sidecar-status.json'
stop=False
started_epoch=time.time()
def halt(*_):
    global stop
    stop=True
signal.signal(signal.SIGTERM,halt); signal.signal(signal.SIGINT,halt)
def note(msg):
    with log.open('a',encoding='utf-8') as f:
        f.write(datetime.now(timezone.utc).isoformat()+' '+msg+'\n')
def find_session():
    pattern='*.jsonl' if a.latest else f'*{a.run_id}*.jsonl'
    files=glob.glob(str(Path(a.session_dir)/pattern))
    files=[x for x in files if os.path.isfile(x)]
    if a.latest:
        files=[x for x in files if os.path.getmtime(x)>=started_epoch-0.5]
    return max(files,key=os.path.getmtime) if files else None
note(f'START run_id={a.run_id} session_dir={a.session_dir}')
path=None; pos=0; buffer=''; mirrored=0; last_notice=0
with out.open('a',encoding='utf-8') as dest:
    while not stop:
        if path is None:
            path=find_session()
            if path:
                note('FOUND '+path)
                (run/'source-session-path.txt').write_text(path+'\n')
                pos=0; buffer=''
            elif time.time()-last_notice>15:
                note('WAITING for Pi session file'); last_notice=time.time()
        if path:
            try:
                size=os.path.getsize(path)
                if size<pos:
                    note('TRUNCATED; restarting mirror'); pos=0; buffer=''
                if size>pos:
                    with open(path,'rb') as f:
                        f.seek(pos); chunk=f.read(); pos=f.tell()
                    buffer+=chunk.decode('utf-8',errors='replace')
                    while '\n' in buffer:
                        line,buffer=buffer.split('\n',1)
                        if not line.strip(): continue
                        json.loads(line)
                        dest.write(line+'\n'); dest.flush(); mirrored+=1
                    status.write_text(json.dumps({'source':path,'offset':pos,'records_mirrored':mirrored,
                        'updated':datetime.now(timezone.utc).isoformat()},indent=2)+'\n')
            except FileNotFoundError:
                note('SOURCE disappeared; waiting for recreation'); path=None
            except json.JSONDecodeError:
                # Keep an incomplete trailing record in buffer until the next write completes it.
                pass
            except Exception as e:
                note('ERROR '+repr(e)); time.sleep(2)
        time.sleep(a.poll)
    if buffer.strip():
        (run/'pi-session.partial').write_text(buffer)
note(f'STOP records_mirrored={mirrored}')
