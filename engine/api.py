"""Private, single-job HTTP interface for a small CPU instance."""
import hmac,json,os,secrets,shutil,signal,subprocess,sys,tempfile,threading,time
from pathlib import Path
from fastapi import FastAPI,Request,HTTPException
from fastapi.responses import FileResponse
from pipeline import canonical,HERE

app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
KEY=os.environ.get("CLIP_KEY","")
jobs={}
lock=threading.Lock()
def auth(r):
    if not KEY or not hmac.compare_digest(r.headers.get("authorization",""),"Bearer "+KEY):
        raise HTTPException(403,"Нет доступа")

def purge(id):
    folder,proc,_=jobs.pop(id)
    if proc.poll() is None:
        try:os.killpg(proc.pid,signal.SIGKILL)
        except ProcessLookupError:pass
        proc.wait(timeout=10)
    shutil.rmtree(folder,ignore_errors=True)

def sweep():
    while True:
        time.sleep(60)
        with lock:
            for id,(folder,proc,last) in list(jobs.items()):
                if time.monotonic()-last>1800:purge(id)
threading.Thread(target=sweep,daemon=True).start()

@app.get('/healthz')
def health():return {"ready":bool(KEY)}

@app.post('/jobs')
async def new(r:Request):
    auth(r)
    if int(r.headers.get('content-length','0'))>4096:raise HTTPException(413)
    try:
        cfg=await r.json()
        cfg=dict(url=canonical(cfg['url']),length=int(cfg['length']),count=int(cfg['count']),focus=cfg['focus'],start=float(cfg['start']))
        if not (10<=cfg["length"]<=90 and 1<=cfg['count']<=5 and cfg['focus'] in ('all','fight','fun','wow') and -1<=cfg["start"]<=21600):raise ValueError()
    except Exception:raise HTTPException(400,"Проверь ссылку и параметры нарезки")
    with lock:
        if any(p.poll() is None for _,p,_ in jobs.values()):raise HTTPException(409,"Уже идёт обработка записи")
        for prior in list(jobs):purge(prior)
        id=secrets.token_hex(16)
        folder=Path(tempfile.mkdtemp(prefix="clipring-"))
        (folder/'config.json').write_text(json.dumps(cfg))
        env=dict(os.environ);env.pop("CLIP_KEY",None)
        proc=subprocess.Popen([sys.executable,str(HERE/'pipeline.py'),str(folder)],start_new_session=True,env=env)
        jobs[id]=(folder,proc,time.monotonic())
    return {"id":id}

@app.get('/jobs/{id}')
def status(id:str,r:Request):
    auth(r)
    with lock:
        if id not in jobs:raise HTTPException(404,"Сеанс завершён. Начни заново.")
        folder,proc,_=jobs[id]
        jobs[id]=(folder,proc,time.monotonic())
        state=folder/'state.json'
        if proc.poll() not in (0,None):
            return dict(progress=-1,message="Сервер остановил обработку. Попробуй более короткую запись.")
        return json.loads(state.read_text()) if state.exists() else dict(progress=1,message='Запуск')

@app.get('/jobs/{id}/{i}')
def video(id:str,i:int,r:Request):
    auth(r)
    with lock:
        if id not in jobs or not 0<=i<=4:raise HTTPException(404)
        folder,proc,_=jobs[id]
        path=folder/f'{i}.mp4'
        if not path.exists():raise HTTPException(404)
        return FileResponse(path,media_type="video/mp4",headers={"Cache-Control":"no-store"})

@app.delete('/jobs/{id}')
def delete(id:str,r:Request):
    auth(r)
    with lock:
        if id in jobs:purge(id)
    return {"ok":True}
