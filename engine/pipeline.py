"""One recorded video per workspace, one model at a time."""
from pathlib import Path
import subprocess as sp
from urllib.parse import urlparse,parse_qs
import os,json,re,sys,math,html,shutil

HERE=Path(__file__).resolve().parent
def canonical(url):
    u=urlparse(url)
    if u.scheme!='https' or u.username or u.password or u.port not in (443,None):raise ValueError("URL")
    if u.hostname in ('youtube.com','www.youtube.com','m.youtube.com','youtu.be','music.youtube.com'):
        video_id=(parse_qs(u.query).get("v",[""])[0] if u.path=="/watch" else u.path.rstrip("/").split("/")[-1])
        if re.fullmatch(r'[A-Za-z0-9_-]{11}',video_id):
            return 'https://www.youtube.com/watch?v='+video_id
    if u.hostname in ('twitch.tv','www.twitch.tv','m.twitch.tv') and re.fullmatch(r'/videos/[0-9]{1,16}/?',u.path):
        return 'https://www.twitch.tv'+u.path.rstrip('/')
    raise ValueError("Нужна ссылка на запись YouTube или Twitch /videos/…")

def fetch(url,folder):
    url=canonical(url)
    command=[sys.executable,'-m','yt_dlp','--ignore-config','--no-playlist','--no-progress','--quiet',
             '--match-filter','!is_live & live_status!=?is_upcoming & duration<=21600','--max-filesize','4G',
             '--socket-timeout','20','--retries','2','--fragment-retries','2','--abort-on-unavailable-fragments',
             '-f','b[height<=720][ext=mp4]/bv[height<=720][vcodec^=avc]+ba/b[height<=720]/bv[height<=720]+ba',
             '-o',str(folder/'record.%(ext)s')]
    def video():
        return next((p for p in folder.glob("record.*") if p.suffix in (".mp4",".webm",".mkv",".mov",".ts") and p.name.count(".")==1),None)
    if 'youtube.com/' in url:
        sp.run(command+['--skip-download','--write-subs','--write-auto-subs','--sub-langs','ru,ru-orig','--sub-format','vtt','--',url],timeout=150,stderr=sp.DEVNULL)
    sp.run(command+['--',url],timeout=3600,check=True,stderr=sp.DEVNULL)
    src=video()
    if not src or src.stat().st_size>4*1024**3:raise ValueError('Видео недоступно или слишком большое.')
    return src

def captions(folder):
    for path in folder.glob("record.*.vtt"):
        if path.stat().st_size>12*1024**2:continue
        rows=[]
        for block in re.split(r'\n\s*\n',path.read_text(errors='replace')):
            m=re.search(r'(\d+:\d+:\d+[.]\d+) --> (\d+:\d+:\d+[.]\d+).*?\n(.+)',block,re.S)
            if not m:continue
            def seconds(x):
                h,m,s=map(float,x.split(':'));return h*3600+m*60+s
            a,b=seconds(m[1]),seconds(m[2])
            txt=html.unescape(re.sub('<[^>]+>','',m[3])).strip().splitlines()
            if txt:
                t=txt[-1].strip()
                if t and (not rows or t!=rows[-1][2]):rows.append([a,b,t[:280]])
        if rows:return rows
    return []

def inspect(src):
    data=json.loads(sp.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(src)]))
    duration=float(data['format']['duration'])
    if not .25<duration<=21610 or not any(x['codec_type']=='video' for x in data['streams']):raise ValueError("duration")
    return duration,any(x['codec_type']=='audio' for x in data['streams'])

def ranking(src,folder,cfg,report):
    dur,sound=inspect(src)
    if cfg["start"]>=0:
        if cfg["start"]>dur-.25:raise ValueError('Время начала за пределами записи.')
        return [dict(start=cfg["start"],reason="Вручную",quote="")]
    rows=captions(folder)
    words=folder/'speech.json'
    events=folder/'events.json'
    model=[sys.executable,str(HERE/'analyze.py')]
    if rows:words.write_text(json.dumps(rows,ensure_ascii=False))
    elif sound:
        report(20,"Распознаю русскую речь")
        with sp.Popen(model+['asr',str(src),str(words)],stdout=sp.PIPE,text=True) as proc:
            for l in proc.stdout:
                if l.startswith('speech '):report(20+int(40*min(int(l.split()[1])/dur,1)),"Распознаю русскую речь")
            if proc.wait():raise RuntimeError('speech')
    if words.exists():
        report(62,"Ищу шутки, споры и неожиданные реакции")
        sp.run(model+['nlp',str(words),str(events)],check=True)
    import numpy as np
    from analyze import choose
    peaks=[]
    if sound:
        report(74,"Сравниваю реакцию и громкость")
        with sp.Popen(['ffmpeg','-nostdin','-v','error','-i',str(src),'-vn','-ar','8000','-ac','1','-f','s16le','-'],stdout=sp.PIPE) as p:
            while raw:=p.stdout.read(16000):
                wave=np.frombuffer(raw,'<i2').astype(float)
                peaks.append(10*np.log10(1+np.mean(wave*wave)))
            if p.wait():raise ValueError('audio')
    return choose(json.loads(events.read_text()) if events.exists() else [],peaks,dur,cfg["length"],cfg["count"],cfg["focus"])

def segment(src,out,t,length):
    # Accurate cut to H.264 and AAC for phone playback.
    sp.run(['ffmpeg','-nostdin','-v','error','-y','-threads','1','-filter_threads','1','-ss',str(t),'-i',str(src),
            '-t',str(length),'-map','0:v:0','-map','0:a:0?','-vf','fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-c:v','libx264','-threads','1','-preset','ultrafast','-tune','zerolatency','-crf','21','-maxrate','3000k','-bufsize','3600k',
            '-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',str(out)],check=True,timeout=1200)
    if Path(out).stat().st_size<256:raise ValueError("clip")

def process(folder):
    cfg=json.loads((folder/'config.json').read_text())
    def report(progress,message,items=None):
        tmp=folder/'state.part'
        tmp.write_text(json.dumps(dict(progress=progress,message=message,clips=items or []),ensure_ascii=False))
        tmp.replace(folder/'state.json')
    report(5,"Загружаю запись")
    try:
        src=fetch(cfg['url'],folder)
    except Exception:
        report(-1,"Платформа не отдала запись. Проверь доступ к видео, длительность до 6 часов и размер до 4 ГБ. Можно попробовать Colab или файл.")
        return
    try:
        report(18,"Проверяю запись")
        picks=ranking(src,folder,cfg,report)
        for i,pick in enumerate(picks):
            report(78+int(20*i/len(picks)),f"Готовлю фрагмент {i+1} из {len(picks)}")
            segment(src,folder/f'{i}.mp4',pick['start'],cfg['length'])
        report(100,"Фрагменты готовы",picks)
    except Exception:
        report(-1,"Не удалось разобрать запись. Попробуй более короткое видео или Colab.")
    finally:
        src.unlink(missing_ok=True)

if __name__=="__main__":process(Path(sys.argv[1]))
