'use strict';
const $=id=>document.getElementById(id);
const paths={
 menu:'M2 5h20M2 12h20M2 19h20',bookmark:'M5 4q0-2 2-2h10q2 0 2 2v17l-7-5-7 5z',layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',plus:'M4 12h16M12 4v16',trash:'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
 pad:'M7 6h10c3 0 4 5 5 11 0 3-3 3-5 0l-2-2H9l-2 2c-2 3-5 3-5 0C3 11 4 6 7 6ZM6 11h4m-2-2v4m8-1h.1m2-2h.1',
 profile:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 6 0 1 1 16 0',
 scissors:'M9 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 9l13 11M8 15 21 4',
 
 
 type:'M4 8V5h16v3M12 5v14m-4 0h8',cc:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM10 10Q6 7 6 12T10 14M18 10Q14 7 14 12T18 14',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4.7 2.5q-1.7 1-1.7 2.5M12 17h.01',
 video:'M5 5h9q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM16 10l6-3v10l-6-3',
 file:'M4 5q0-2 2-2h8l6 6v10q0 2-2 2H6q-2 0-2-2ZM14 3v6h6',
 link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
 tune:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h3m4 0h11M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 image:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 5 5 5-6 3 3M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
 adjust:'M6 3v4m0 4v10M12 3v10m0 4v4M18 3v-0 5m0 4v9M4 7h4v4H4zM10 13h4v4h-4zM16 8h4v4h-4z',
 down:'M6 9l6 6 6-6', magic:'M3 18l12-12 3 3L6 21zM12 9l3 3M6 2v6M3 5h6M19 14v6m-3-3h6M20 2v3m-1.5-1.5h3',
 screen:'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM8 21h8M10 8l5 3-5 3Z',
 phone:'M7 4q0-2 2-2h6q2 0 2 2v16q0 2-2 2H9q-2 0-2-2ZM11 19h2',
 play:'M6 4l14 8-14 8Z',pause:'M6 4h4v16H6zM15 4h4v16h-4z',
 silent:'M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5',sound:'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 6q6 6 0 12',
 full:'M3 9V3h6M15 3h6v6M3 15v6h6m6 0h6v-6',close:'M5 5l14 14M19 5 5 19'
};
function icon(n){return '<svg viewBox="0 0 24 24" fill="'+(['play','pause'].includes(n)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[n]+'"/></svg>'}
document.querySelectorAll('i').forEach(e=>e.innerHTML=icon(e.dataset.i));
function control(id,n,label){$(id).querySelector('i').innerHTML=icon(n);$(id).setAttribute('aria-label',label)}
const v=$('video'),av=$('adVideo'),canvas=$('screen'),ctx=canvas.getContext('2d',{alpha:false}),seek=$('seek');
const n=id=>Number($(id).value),clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const percent=e=>e.style.setProperty('--p',100*(e.value-e.min)/(e.max-e.min)+'%');

let customTimes=false,focus='all',remoteClip=false,controller=null;
let web=false,file=null,ad=null,loading=0,count=1,busy=false,cancel=false,playing=false,muted=true;
let srcURL,adURL,ac,bus,listen,mix,ring,record,plan,pos=0,raf,token=0,outputs=[],soundActive=false;
function status(s='',err=false){$('status').textContent=s;$('status').className=err?'error':''}
function clean(){
 for(const player of $('results').querySelectorAll('video')){player.pause();player.removeAttribute('src');player.load()}
 outputs.forEach(URL.revokeObjectURL);outputs=[];$('results').replaceChildren();status()
}
function sound(){
 if(!ac){
  ac=new AudioContext();bus=ac.createGain();mix=ac.createMediaStreamDestination();listen=ac.createGain();
  for(let el of [v,av]){ac.createMediaElementSource(el).connect(bus);el.muted=false;el.volume=1}
  bus.connect(mix);bus.connect(listen);listen.connect(ac.destination)
 }
 listen.gain.value=muted||busy?0:1;return ac.resume()
}
function tick(breaks){
 if(!ac||!soundActive||!$('sfx').checked)return;
 const o=ac.createOscillator(),gain=ac.createGain(),t=ac.currentTime;
 o.connect(gain);gain.connect(bus);
 o.frequency.value=breaks?815:465;o.frequency.exponentialRampToValueAtTime(breaks?1250:300,t+.08);
 gain.gain.value=.088;gain.gain.exponentialRampToValueAtTime(.0001,t+(breaks?.29:.12));o.start();o.stop(t+.32)
}
function layoutOptions(mode){
 return {split:mode==='rings'||mode==='both',ads:mode==='banner'||mode==='both'}
}
function selectedLayout(){
 return document.querySelector('input[name="clipMode"]:checked').value
}
function syncFraming(){
 const hint=$('fitHint')
 if(hint)hint.textContent=$('fit').checked
  ?'Вебка в углу остаётся в кадре. Свободное место заполняет размытый фон.'
  :'Центр видео увеличен. Вебка и другие детали по краям могут обрезаться.'
}
function syncLayout(){
 syncFraming()
 const {split,ads}=layoutOptions(selectedLayout())
 $('ad').hidden=!ads
 $('sfxrow').hidden=!split
 if($('gamePicker'))$('gamePicker').hidden=!split
 $('screen').setAttribute('aria-label',split?'Видео сверху и игра внизу':'Видео на весь экран')
 $('layoutHint').textContent=(split?'Видео сверху, игра снизу.':'Видео на весь экран.')+(ads?' На время баннера видео ставится на паузу.':' Без рекламных пауз.')
}
function makePlan(start=0){
 let src=remoteClip||file&&!web?v:null,len=src?Math.min(n('length'),src.duration-start):n('length');
 const {split,ads}=layoutOptions(selectedLayout())
 let banner=ads?ad:null;
 let cuts=banner?[...new Set($('times').value.split(',').map(Number).filter(x=>x>0&&x<len))].sort((a,b)=>a-b):[];
 let hold=banner===av?av.duration:clamp(n('photo'),1,10);
 return {src,len,start,cuts,banner,hold,split,game:$('gamePicker')?.dataset.choice||'rings',total:len+hold*cuts.length}
}
function frameRect(w,h,y,height,whole){
 const scale=(whole?Math.min:Math.max)(540/w,height/h)
 const width=w*scale,visibleHeight=h*scale
 return {x:(540-width)/2,y:y+(height-visibleHeight)/2,width,height:visibleHeight}
}
// A tiny, smoothed copy provides the backdrop without a full-resolution
// blur pass on mobile. Reuse it and paint the sharp source only once.
let backdrop
function paintSource(g,el,sample,rect){
 const {x,y,width,height}=rect
 if(sample)el.draw(g,x,y,width,height)
 else g.drawImage(el,x,y,width,height)
}
function fit(g,el,y,h,whole,background=false){
 const sample=typeof el.draw==='function'&&el.displayWidth
 const w=sample?el.displayWidth:el.videoWidth||el.naturalWidth||el.width
 const h0=sample?el.displayHeight:el.videoHeight||el.naturalHeight||el.height
 if(!w||!h0)return
 const rect=frameRect(w,h0,y,h,whole)
 g.save();g.beginPath();g.rect(0,y,540,h);g.clip()
 g.fillStyle='#0c0b17';g.fillRect(0,y,540,h)
 if(background&&whole&&(rect.x>.25||rect.y-y>.25)){
  if(!backdrop){
   const buffer=document.createElement('canvas')
   buffer.width=18;buffer.height=32
   backdrop=buffer.getContext('2d',{alpha:false})
   backdrop.imageSmoothingQuality='medium'
  }
  const bh=Math.round(h/30)
  backdrop.setTransform(1/30,0,0,1/30,0,0)
  paintSource(backdrop,el,sample,frameRect(w,h0,0,h,false))
  g.imageSmoothingEnabled=true
  g.drawImage(backdrop.canvas,0,0,18,bh,0,y,540,h)
  g.fillStyle='rgba(10,9,23,.64)';g.fillRect(0,y,540,h)
 }
 paintSource(g,el,sample,rect)
 g.restore()
 return rect
}
function draw(t,offset=-1,frame=v,overlay=plan.banner){
 ctx.setTransform(canvas.width/540,0,0,canvas.width/540,0,0)
 let sourceRect
 if(plan.src)sourceRect=fit(ctx,frame,0,plan.split?480:960,$('fit').checked,true)
 else if(plan.split)avatar(ctx,t)
 else{
  ctx.save();ctx.translate(-270,0);ctx.scale(2,2);avatar(ctx,t);ctx.restore()
 }
 if(plan.split){
  const inset=gameInset($('fit').checked?sourceRect:null)
  ring.draw(ctx,t,inset)
 }
 drawTextLayer(ctx,t,offset,$('fit').checked?sourceRect:null)
 if(offset>=0&&plan.banner){
  let h=9.6*clamp(n('height'),40,50);fit(ctx,overlay,480-h/2,h,true)
 }
}
function at(p){
 let t=p;
 for(let c of plan.cuts){
  if(t<c)break;
  if(t<c+plan.hold-.00001)return [c,t-c]
  t-=plan.hold
 }
 return [clamp(t,0,plan.len),-1]
}
function updateBar(){
 seek.max=plan.total;seek.value=pos;percent(seek);$('now').textContent=clock(pos);$('end').textContent=clock(plan.total)
}
function stop(){
 interrupt?.();interrupt=null;token++;playing=false;soundActive=false;v.pause();av.pause();cancelAnimationFrame(raf);control('play','play','Воспроизвести')
}
function scrub(p){
 pos=clamp(p,0,plan.total);let [t,a]=at(pos);
 if(plan.src&&Math.abs(v.currentTime-plan.start-t)>.015)v.currentTime=plan.start+t;
 if(a>=0&&plan.banner===av)av.currentTime=a;
 draw(t,a);updateBar()
}
v.onseeked=av.onseeked=()=>{if(!playing&&plan)draw(...at(pos))}
$('showBanner').onclick=()=>{
 if(!plan.cuts.length||busy)return
 stop();scrub(plan.cuts[0]+Math.min(.1,plan.hold/2))
 $('preview').scrollIntoView({block:'center'})
}
function preview(){
 if(busy)return;
 stop();clean();
 const start=$('auto').checked||web||!file?0:clamp(n('start'),0,Math.max(0,v.duration-.25))
 const duration=file&&!web?Math.min(n('length'),v.duration-start):n('length')
 if(!customTimes)$('times').value=duration<=23?String(Math.max(.1,Math.floor(duration*5)/10)):'23, 50'
 plan=makePlan(start);ring=makeGame(plan.game,tick);$('demo').hidden=!!plan.src
 $('showBanner').hidden=!plan.cuts.length
 $('duration').value=n('length')+' сек';percent($('length'));scrub(0)
}
function wait(el,event,timeout=14000){
 return new Promise((ok,fail)=>{
  const signal=controller?.signal
  let id=setTimeout(bad,timeout)
  signal?.addEventListener('abort',bad,{once:true})
  function done(){clearTimeout(id);signal?.removeEventListener('abort',bad);el.removeEventListener(event,good);el.removeEventListener('error',bad)}
  function good(){done();ok()}
  function bad(){done();fail(Error('Не удалось прочитать видео. Попробуй MP4 с кодеком H.264.'))}
  el.addEventListener(event,good);el.addEventListener('error',bad)
 })
}
async function loadFile(f,isAd=false){
 if(!f||busy||loading)return;
 stop();clean();loading++;status('Открываю файл…')
 let el=isAd?av:v,url=URL.createObjectURL(f);
 if(isAd){ad=null;adFile=null;if(adURL){av.removeAttribute('src');av.load();URL.revokeObjectURL(adURL)}adURL=url;$('adInfo').textContent='Выбери баннер'}
 else{file=null;if(srcURL)URL.revokeObjectURL(srcURL);srcURL=url;$('fileName').textContent='Выбрать видео';$('fileInfo').textContent='MP4, MOV или WebM'}
 try{
  if(isAd&&f.type.startsWith('image/')){
   let pic=new Image();pic.src=url;await pic.decode();ad=pic
   if(Math.max(pic.naturalWidth,pic.naturalHeight)>1280){
    const small=document.createElement('canvas'),scale=1280/Math.max(pic.naturalWidth,pic.naturalHeight)
    small.width=Math.max(1,Math.round(pic.naturalWidth*scale));small.height=Math.max(1,Math.round(pic.naturalHeight*scale))
    small.getContext('2d').drawImage(pic,0,0,small.width,small.height)
    ad=small;pic.removeAttribute('src');URL.revokeObjectURL(adURL);adURL=null
   }
  }else{
   el.preload=isAd?'metadata':'auto'
   const ready=wait(el,isAd?'loadedmetadata':'loadeddata');el.src=url;el.load();await ready;
   if(el.duration===Infinity){await jump(el,1e9);await jump(el,0)}
   if(!el.videoWidth||!Number.isFinite(el.duration)||el.duration<.25)throw Error('Выбери видео длиной от 0,25 секунды.')
   if(isAd){if(av.duration>60.01)throw Error('Нужен видеобаннер до 60 секунд.');ad=av}
   else{file=f;$('fileName').textContent=f.name;$('fileInfo').textContent=clock(v.duration)+' · '+v.videoWidth+' × '+v.videoHeight+' · Заменить файл';$('start').value=0}
  }
  if(isAd){adFile=f;$('adInfo').textContent=f.name;$('photoLine').hidden=ad===av}
  preview()
 }catch(e){preview();status(e.message,true)}
 finally{loading--}
}
$('file').onchange=e=>{loadFile(e.target.files[0]);e.target.value=''}
$('art').onchange=e=>{loadFile(e.target.files[0],true);e.target.value=''}
$('drop').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();$('file').click()}}
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over')}
$('drop').ondragleave=()=>$('drop').classList.remove('over')
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');loadFile(e.dataTransfer.files[0])}
function mode(on){
 web=on;$('local').setAttribute('aria-pressed',!on);$('external').setAttribute('aria-pressed',on);
 $('web').hidden=!on;$('upload').hidden=on;
 $('photoLine').hidden=ad===av;
 sourceLabels()
 if(!on)clearYoutubePreview()
 else if(ytKey)renderYoutube()
 preview()
}
$('external').onclick=()=>mode(true);$('local').onclick=()=>mode(false)
$('count').onclick=e=>{
 if(e.target.tagName!=='BUTTON')return;
 count=+e.target.textContent;
 for(const b of $('count').children)b.setAttribute('aria-pressed',b===e.target);
 preview();if(web&&ytKey)renderYoutube()
}
$('focus').onclick=e=>{
 if(!e.target.dataset.mode)return;
 focus=e.target.dataset.mode;
 for(const b of $('focus').children)b.setAttribute('aria-pressed',b===e.target);
 clean()
}
function typeControls(){
 $('hookOptions').hidden=!$('hook').checked
 $('subOptions').hidden=!$('subs').checked
 $('hookTime').textContent=n('hookSeconds')+' сек'
 percent($('hookSeconds'))
}
typeControls()
$('settings').oninput=e=>{
 if(e.target.name==='game'){
  selectGame(e.target)
  if(plan){
   plan.game=e.target.value
   ring=makeGame(plan.game,tick)
   if(!playing)draw(...at(pos))
  }
  return
 }
 typeControls()
 if(['hook','subs','headline','hookSeconds'].includes(e.target.id)){
  if(!playing&&plan)draw(...at(pos))
  return
 }
 $('focusBox').hidden=!!ytKey||!$('auto').checked
 if(e.target===$('art'))return;
 if(web&&ytKey&&['length','auto','start'].includes(e.target.id))renderYoutube()
 if(e.target.id==='times')customTimes=true
 if(e.target.name==='clipMode')syncLayout()
 if(e.target.id==='fit'){
  syncFraming()
  if(!playing&&plan)draw(...at(pos))
  return
 }
 $('manual').hidden=$('auto').checked;$('quantity').hidden=!$('auto').checked;preview()
}
$('ytDirect').oninput=()=>{
 if($('ytDirect').value.trim()){ytOriginal=null;ytDuration=0}
 clean();renderYoutube()
}
$('ytAttach').onclick=()=>useOriginal(false)
$('url').oninput=inspectURL;$('help').onclick=()=>$('guide').showModal();$('close').onclick=()=>$('guide').close();
$('full').onclick=()=>{
 const full=$('preview').classList.toggle('big');document.body.style.overflow=full?'hidden':'';
 control('full',full?'close':'full',full?'Закрыть':'Увеличить')
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('preview').classList.contains('big'))$('full').click()})
$('mute').onclick=()=>{muted=!muted;sound();control('mute',muted?'silent':'sound',muted?'Включить звук':'Выключить звук')}
seek.oninput=()=>{stop();scrub(n('seek'))}
function validate(){
 if(!$('auto').checked&&(!$('start').checkValidity()||!$('start').value))throw Error('Укажи начало в секундах.')
 if(!web&&!$('auto').checked&&n('start')>=v.duration-.24)throw Error('Начало за пределами видео.');
 if(!layoutOptions(selectedLayout()).ads)return;
 if(!ad)throw Error('Выбери баннер или формат без рекламы.')
 let pts=$('times').value.split(',').map(Number)
 if(pts.length>12||!pts.every(t=>Number.isFinite(t)&&t>0)||!pts.some(t=>t<(web?n('length'):plan.len)))throw Error('Укажи до 12 моментов через запятую. Хотя бы один должен быть внутри клипа.')
 for(let key of ['height','photo'])if(!$(key).value||!$(key).checkValidity())throw Error('Выбери высоту от 40 до 50 % и длительность от 1 до 10 секунд.')
}
function link(text,url,name){
 const a=document.createElement('a');a.textContent=text;a.href=url;
 if(name)a.download=name;else{a.target='_blank';a.rel='noopener noreferrer'}
 $('results').append(a);return a
}
function download(text,blob,name){const url=URL.createObjectURL(blob);outputs.push(url)
 const player=document.createElement('video');player.preload=lightMode()?'none':'metadata';player.src=url;player.controls=true;player.playsInline=true;player.className='resultVideo';$('results').append(player)
 const a=link(text,url,name)
 const f=new File([blob],name,{type:blob.type})
 if(navigator.canShare?.({files:[f]})){
  const btn=document.createElement('button');btn.textContent='Поделиться или сохранить'
  btn.onclick=()=>navigator.share({files:[f]}).catch(e=>{if(e.name!=='AbortError')status('Используй кнопку скачивания.',true)})
  $('results').append(btn)
 }
 return a}
async function starts(){
 const len=n('length'),dur=v.duration;
 if(!$('auto').checked){
  if(n('start')>=dur-.24)throw Error('Начало за пределами видео.')
  return [n('start')]
 }
 const k=Math.min(count,Math.max(1,Math.floor(dur/len))),seq=Array.from({length:k},(_,i)=>i*len)
 if(dur<=len)return [0];
 if(dur>480||file.size>130*1024*1024)return seq;
 try{
  const buf=await ac.decodeAudioData(await file.arrayBuffer()),x=buf.getChannelData(0),scores=[];
  for(let i=0;i<x.length;i+=buf.sampleRate){
   const b=Math.min(i+buf.sampleRate,x.length);let power=0
   for(let j=i;j<b;j+=4)power+=x[j]*x[j];
   scores.push(10*Math.log10(1e-8+power/(b-i)))
  }
  if(Math.max(...scores)-Math.min(...scores)<.5)return seq;
  const ranked=scores.map((value,i)=>{
   let local=scores.slice(Math.max(0,i-12),i+13);
   return {i,score:value+1.6*(value-local.reduce((a,b)=>a+b)/local.length)}
  }).sort((a,b)=>b.score-a.score)
  let pick=[];
  for(const {i} of ranked){
   const t=clamp(Math.round(i-.38*len),0,dur-len);
   if(pick.every(t0=>Math.abs(t0-t)>=len))pick.push(t);
   if(pick.length===k)return pick
  }
  return seq
 }catch{return seq}
}
async function jump(el,t){
 if(Math.abs(el.currentTime-t)>.008)el.currentTime=t;
 if(el.seeking)await wait(el,'seeked')
}
let interrupt;
async function playMedia(el){
 try{await bounded(el.play(),12000,'Воспроизведение не началось. Открой сайт в Safari.')}catch(e){
  if(e.name!=='NotAllowedError')throw e
  await new Promise((ok,fail)=>{
   const btn=document.createElement('button');btn.textContent='Продолжить воспроизведение'
   $('results').append(btn)
   const release=()=>{btn.remove();controller?.signal.removeEventListener('abort',cancelPlay)}
   const cancelPlay=()=>{release();fail(Error('Остановлено'))}
   controller?.signal.addEventListener('abort',cancelPlay)
   btn.onclick=()=>{bounded(el.play(),12000).then(ok,fail);release()}
  })
 }
}
async function run(){
 const id=++token;
 playing=true;control('play','pause','Пауза')
 if(pos>=plan.total-.01)pos=0;
 let [t,a]=at(pos);
 if(plan.src)await jump(v,plan.start+t)
 if(plan.banner===av&&plan.cuts.length){
  if(av.readyState<2){
   const ready=wait(av,'loadeddata',15000)
   av.preload='auto';av.load();await ready
  }
  await jump(av,Math.max(a,0))
 }
 if(id!==token||cancel)return;
 draw(t,a);updateBar()
 
 soundActive=true;
 let previous=performance.now(),previousAd=a>=0,lastProgress=previous,frozen=t,retried=false;
 const current=()=>previousAd?(plan.banner===av?av:null):plan.src
 let el=current()
 if(el)await playMedia(el)
 if(record&&id===token&&!cancel){record.start(1000);if(document.hidden)document.dispatchEvent(new Event('visibilitychange'))}
 if(id!==token)return;
 previous=lastProgress=performance.now();
 await new Promise((resolve,reject)=>{
  interrupt=resolve
  function loop(now){
   if(id!==token||cancel)return resolve()
   try{
    let dt=now-previous>1500?0:Math.max(0,(now-previous)/1000);previous=now;
    let [base,adTime]=at(pos);
    if(el){
     let mediaTime=el.currentTime-(previousAd?0:plan.start)
     dt=el.ended?(previousAd?plan.hold-adTime:plan.len-base):Math.max(0,mediaTime-(previousAd?adTime:base))
    }
    if(dt>.0001){lastProgress=now;retried=false}
    if(pausedAt||document.hidden){lastProgress=previous=now;raf=requestAnimationFrame(loop);return}
    if(now-lastProgress>30000&&dt<1&&!document.hidden){if(el?.paused&&!el.ended&&!retried){retried=true;playMedia(el).catch(reject);lastProgress=now}else throw Error('Видео не воспроизводится. Попробуй другой фрагмент.')}
    pos=Math.min(plan.total,pos+dt)
    let [t,a]=at(pos);
    if(previousAd!==(a>=0)){
     if(el)el.pause()
     if(a>=0){frozen=t;pos-=a;a=0}
     else{pos-=t-frozen;t=frozen}
     previousAd=a>=0;el=current()
     if(el){el.currentTime=previousAd?0:plan.start+t;playMedia(el).catch(reject)}
    }
    draw(t,a);updateBar()
    if(busy){
     $('progress').value=selectedTarget?.total ? .15+.85*(selectedTarget.i+pos/plan.total)/selectedTarget.total : pos/plan.total
     if(selectedTarget)status('Монтаж · '+selectedTarget.title+' · '+Math.floor(100*pos/plan.total)+'%')
    }
    if(pos>=plan.total-.002)return resolve()
    raf=requestAnimationFrame(loop)
   }catch(e){reject(e)}
  }
  raf=requestAnimationFrame(loop)
 })
 if(id===token)stop()
}
$('play').onclick=async()=>{
 if(playing){stop();interrupt?.();return}
 try{await sound();await run()}catch(e){stop();status('Не удалось запустить просмотр. '+e.message,true)}
}
function recordOne(start,i){
 plan=makePlan(start);ring=makeGame(plan.game,tick);pos=0;
 const stream=canvas.captureStream(30);stream.addTrack(mix.stream.getAudioTracks()[0])
 const type=['video/mp4;codecs=avc1.42E033,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!type)throw Error('Браузер не поддерживает запись видео. Открой сайт в Safari или Chrome.')
 const chunks=[],rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:videoRate(),audioBitsPerSecond:160000})
 record=rec;
 let timer
 return new Promise((ok,fail)=>{
  let completed=false
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  rec.onerror=()=>fail(Error('Ошибка записи. Попробуй более короткий клип.'))
  rec.onstop=()=>{
   try{
    if(cancel)return ok()
    if(!completed)return fail(Error('Браузер прервал запись. Оставь вкладку открытой.'))
    const ext=type.includes('mp4')?'mp4':'webm'
    const blob=new Blob(chunks,{type:'video/'+ext})
    if(!blob.size)return fail(Error('Видео не записалось. Попробуй ещё раз.'))
    download('Скачать клип '+(i+1)+' · '+ext.toUpperCase()+' · '+(blob.size/1048576).toFixed(1)+' МБ',blob,'Clip_by_Artik_'+(i+1)+'.'+ext)
    ok()
   }catch(e){fail(e)}
  }
  run().then(()=>{
   if(cancel)return ok()
   if(rec.state==='inactive')return fail(Error('Запись прервалась до завершения клипа.'))
   completed=true;status('Сохраняю клип '+(i+1)+'…')
   timer=setTimeout(()=>fail(Error('Браузер не завершил запись. Попробуй более короткий клип.')),15000)
   rec.stop()
  }).catch(fail)
 }).finally(()=>{
  clearTimeout(timer)
  rec.ondataavailable=rec.onstop=rec.onerror=null
  if(rec.state!=='inactive')try{rec.stop()}catch{}
  stream.getVideoTracks().forEach(t=>t.stop())
 })
}
function lock(on){
 busy=on;document.body.classList.toggle('busy',on);
 for(const id of ['source','settings','burger','quick','keep','summary','screen'])$(id).inert=on;
 document.querySelector('.controls').inert=on;
 $('create').lastElementChild.textContent=on?'Отменить':'Создать нарезку'
 $('create').querySelector('i').innerHTML=icon(on?'close':'scissors')
 $('progress').hidden=!on
}
$('create').onclick=async()=>{
 if(busy){cancel=true;controller?.abort();interrupt?.();status('Останавливаю…');return}
 if(loading)return;
 if(!web&&!file){$('file').click();return}
 stop();clean();cancel=false;skipSpeech=false;let wake;
 try{
  validate()
  if(web)vod()
  controller=new AbortController()
  lock(true);$('progress').value=0;$('recovered').hidden=true;storeJob();
  status('Подбираю фрагменты…');await bounded(sound(),8000,'Не удалось запустить звук. Нажми «Создать нарезку» ещё раз.')
  const job=controller
  navigator.wakeLock?.request('screen').then(lock=>{
   if(controller===job)wake=lock
   else lock.release().catch(()=>{})
  }).catch(()=>{})
  if(web){
   await autoClips();status(cancel?'Запись остановлена.':'Готово! Сохрани клипы на устройство.');return
  }
  const points=await starts()
  sizeForExport()
  for(let i=0;i<points.length&&!cancel;i++){
   status('Клип '+(i+1)+' из '+points.length+' · с '+clock(points[i]))
   await exportOne(points[i],i);record=null
  }
  status(cancel?'Запись остановлена.':'Готово! Сохрани результат на устройство.')
 }catch(e){status(cancel?'Запись остановлена.':e.message,true)}
 finally{
  
  controller=null;releaseSpeech();currentText=null;pausedAt=0;
  if(busy){
   stop();record=null;wake?.release();lock(false);cancel=false;forgetJob();sourceLabels();
   if(web){v.preload='auto';remoteClip=false;$('demo').hidden=false;plan=makePlan(0);if(srcURL){v.src=srcURL;v.load()}else{v.removeAttribute('src');v.load()}}
   canvas.width=540;canvas.height=960;ring=makeGame(plan.game,tick);scrub(0);
   if(listen)listen.gain.value=muted?0:1
  }
 }
}
document.addEventListener('visibilitychange' ,()=>{
 if(!busy||cancel)return
 if(document.hidden&&record?.state==='recording'){
  pausedAt=Date.now();v.pause();av.pause();record.pause()
 }else if(!document.hidden&&pausedAt&&record?.state==='paused'){
  pausedAt=0
  const [,a]=at(pos)
  const el=a>=0?(plan.banner===av?av:null):v
  record.resume()
  if(el)playMedia(el).catch(()=>{status('Нажми «Продолжить» для воспроизведения.',true)})
 }
})
setupGames();setupSize();syncLayout();mode(true);setupFinder();initLink();recoverJob();updateFinder()
