"""ClipRing CPU analysis. Run ASR and sentence embeddings sequentially in separate processes."""
import sys, os, json, subprocess as sp, re
from pathlib import Path
import numpy as np

def models(name):
    folder=Path(os.environ.get("CLIP_MODELS","models")) / name
    files={"whisper":("Systran/faster-whisper-tiny",["config.json","model.bin","tokenizer.json","vocabulary.txt"]),
           "encoder":("Xenova/paraphrase-multilingual-MiniLM-L12-v2",["tokenizer.json","onnx/model_quantized.onnx"])}
    repo,assets=files[name]
    folder.mkdir(parents=True,exist_ok=True)
    for asset in assets:
        path=folder/Path(asset).name
        if not path.is_file():
            import requests
            tmp=path.with_suffix(".part")
            with requests.get(f"https://huggingface.co/{repo}/resolve/main/{asset}",stream=True,timeout=180) as r:
                r.raise_for_status()
                with tmp.open("wb") as fd:
                    for part in r.iter_content(2**19):
                        fd.write(part)
            tmp.replace(path)
    return folder

def transcribe(source,target):
    from faster_whisper import WhisperModel
    model=WhisperModel("small" if os.environ.get("CLIP_STRONG") else str(models("whisper")),device="cpu",compute_type="int8",cpu_threads=2)
    timed=[]
    # Decode in chunks to keep memory independent of stream length.
    with sp.Popen(["ffmpeg","-v","error","-nostdin","-i",source,"-vn","-ac","1","-ar","16000","-f","s16le","-"],stdout=sp.PIPE) as p:
        offset=0
        while raw:=p.stdout.read(16000*2*90):
            samples=np.frombuffer(raw,"<i2").astype(np.float32)/32768
            if len(samples)>3200 and np.max(np.abs(samples))>.001:
                parts,_=model.transcribe(samples,language="ru",beam_size=1,condition_on_previous_text=False,
                                          vad_filter=True,vad_parameters=dict(min_silence_duration_ms=600))
                for v in parts:
                    if v.text.strip() and v.no_speech_prob<.8:
                        timed.append([round(offset+v.start,2),round(offset+v.end,2),v.text.strip()])
            offset+=len(samples)/16000
            print("speech",int(offset),flush=True)
        if p.wait():raise ValueError("audio")
    Path(target).write_text(json.dumps(timed,ensure_ascii=False))

def encode(texts):
    from tokenizers import Tokenizer
    import onnxruntime as rt
    model=models("encoder")
    tok=Tokenizer.from_file(str(model/"tokenizer.json"))
    tok.enable_truncation(max_length=100)
    tokens=[tok.encode(x) for x in texts]
    del tok
    import ctypes,gc
    gc.collect()
    if sys.platform=="linux":ctypes.CDLL("libc.so.6").malloc_trim(0)
    opts=rt.SessionOptions()
    opts.add_session_config_entry("session.disable_prepacking","1")
    opts.intra_op_num_threads=2
    opts.inter_op_num_threads=1
    opts.enable_cpu_mem_arena=False
    opts.graph_optimization_level=rt.GraphOptimizationLevel.ORT_DISABLE_ALL
    session=rt.InferenceSession(str(model/"model_quantized.onnx"),sess_options=opts,providers=["CPUExecutionProvider"])
    embeddings=[]
    for item in tokens:
        arrays={"input_ids":item.ids,"attention_mask":item.attention_mask,"token_type_ids":item.type_ids}
        inp={k.name:np.array([arrays[k.name]],dtype=np.int64) for k in session.get_inputs()}
        vec=session.run(None,inp)[0][0].mean(axis=0)
        embeddings.append(vec/(np.linalg.norm(vec)+1e-8))
    return np.stack(embeddings)

GROUPS={
 "fight":["Зачем ты меня обманываешь? Ты же обещал, а теперь всё испортил!","Ты вообще слышишь, что я говорю? Хватит меня перебивать!","Да пошёл ты, ты меня достал, я с тобой играть не буду!","Он начал спорить со мной, оскорблять и угрожать."],
 "fun":["Все смеются над нелепой шуткой, это очень смешно.","Я сейчас умру со смеху, ребята, это просто угар!","Он так смешно пошутил, я не могу перестать смеяться.","Ха ха, вот это прикол! Ну ты и выдал!"],
 "wow":["Невероятная победа в последний момент!","Да ладно, как такое вообще возможно? Я в шоке!","Я этого не ожидал, что сейчас произошло?","Я чуть не умер от страха, это было неожиданно!"],
 "other":["Давайте почитаем сообщения в чате и продолжим игру.","Всем привет, проверим звук и настройки.","Я сейчас открою меню и посмотрю, что там.","Подписывайтесь на канал, всем спасибо за просмотр.","Я просто иду по улице и рассказываю про свой день."]
}
NAMES=["Спор","Юмор","Неожиданный момент"]
CUES=[r'обманываешь|испортил|заткнись|пош[её]л ты|ты вр[её]шь|не ори|ты достал|ты виноват|не перебивай|ты охуел',
      r'ахах|ха[ -]ха|угар|смешн|ржу|со смеху|прикол|шутк',
      r'в шоке|как так|не может быть|не ожидал|вот это да|охренеть|ничего себе']
def classify(rows):
    if not rows:return []
    chunks=[]
    for i,(start,end,txt) in enumerate(rows):
        if chunks and start-chunks[-1][0]<3:continue
        context=" ".join(x[2] for x in rows[max(0,i-2):i+3] if x[1]>=start-5 and x[0]<end+4)
        chunks.append((start,end,context))
    anchors=sum(GROUPS.values(),[])
    vec=encode(anchors+[x[2] for x in chunks])
    sims=vec[len(anchors):]@vec[:len(anchors)].T
    scores=np.stack([m.max(axis=1) for m in np.split(sims,np.cumsum(list(map(len,GROUPS.values())))[:-1],axis=1)],axis=1)
    result=[]
    for (a,b,txt),s in zip(chunks,scores):
        rel=np.clip((s[:3]-.31)*1.35+(s[:3]-s[3])*.65 + (s[:3]-np.max(s[:3]))*.9,0,.92)
        for j,regex in enumerate(CUES):
            if re.search(regex,txt.lower()):rel[j]=min(1,rel[j]+.29)
        result.append([a,b,txt[:190],rel.tolist()])
    return result

def choose(events,levels,duration,length,count,focus):
    v=np.asarray(levels,dtype=float)
    activity=np.zeros(max(1,int(np.ceil(duration))))
    if len(v):
        local=np.convolve(np.pad(v,(12,12),mode="edge"),np.ones(25)/25,"valid")
        strength=np.clip((v-np.percentile(v,45)+v-local)/22,0,1)*np.clip((v-20)/35,0,1)
        activity[:min(len(v),len(activity))]=strength[:len(activity)]
    target={"fight":0,"fun":1,"wow":2}.get(focus)
    candidates=[]
    for a,b,context,rel in events:
        idx=int(np.argmax(rel)) if target is None else target
        peak=max(activity[max(0,int(a)-2):int(b)+4],default=0)
        score=.8*rel[idx]+.2*peak
        label=NAMES[idx] if rel[idx]>.31 else "Реакция"
        candidates.append((score,(a+b)/2,label,context))
    for t,score in enumerate(activity):
        candidates.append((score*(.28 if events else 1),t,"Всплеск звука" if score>.05 else "Фрагмент",""))
    result=[]
    for score,t,label,txt in sorted(candidates,key=lambda x:-x[0]):
        start=round(max(0,min(duration-length,t-length*.53)),2)
        if any(abs(x["start"]-start)<length-.001 for x in result):continue
        result.append(dict(start=start,reason=label,quote=txt))
        if len(result)>=count:break
    return result

if __name__=="__main__":
    mode=sys.argv[1]
    if mode=="models":models("whisper");models("encoder")
    elif mode=="asr":transcribe(*sys.argv[2:])
    elif mode=="nlp":
        src,dest=sys.argv[2:]
        Path(dest).write_text(json.dumps(classify(json.loads(Path(src).read_text())),ensure_ascii=False))
