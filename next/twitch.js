'use strict';
let lastMeta=null,checking=0,waiting=0,selectedTarget=null
function longTime(t){
 const z=n=>String(Math.floor(n)).padStart(2,'0')
 return z(t/3600)+':'+z(t/60%60)+':'+z(t%60)
}
function vod(){
 const raw=$('url').value.trim()
 if(!raw)throw Error('Сначала вставь ссылку на запись Twitch.')
 let u;try{u=new URL((raw.includes('://')?'':'https://')+raw)}catch{}
 const m=u?.pathname.match(/^\/(?:[A-Za-z0-9_]+\/)?videos\/(\d{1,15})\/?$/)
 if(!u||!m||!['https:','http:'].includes(u.protocol)||!/(^|\.)twitch\.tv$/.test(u.hostname)||u.username||u.password||u.port)throw Error('Вставь ссылку twitch.tv/videos/… Для YouTube выбери сохранённое видео во вкладке «Файл».')
 return m[1]
}
async function callApi(action,params,signal){
 let res
 try{
  res=await fetch('/api/'+action,{method:'POST',headers:{'X-ClipRing':'1','Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(params),signal})
 }catch{throw Error('Проверь интернет и повтори попытку.')}
 if(!res.ok){
  const msg=await res.json().catch(()=>({}))
  throw Error(msg.detail||'Сайт не получил ответ от Twitch. Обнови страницу и попробуй снова.')
 }
 if(res.headers.get('content-type')?.includes('text/html'))throw Error('Обнови страницу и войди в аккаунт, чтобы открыть запись.')
 return res
}
function message(text,error=false){
 $('recordInfo').textContent=text;$('recordInfo').classList.toggle('error',error)
}
async function metadata(id,signal){
 if(lastMeta?.id===id)return lastMeta
 const d=await (await callApi('info',{id},signal)).json()
 if(!d.duration)throw Error('Twitch не сообщил длину записи.')
 lastMeta={...d,id}
 return lastMeta
}
function showTitle(m){
 message(m.author+'  ·  '+longTime(m.duration)+'\n'+m.title)
}
function inspectURL(){
 clearTimeout(waiting);clean();const seq=++checking
 if(!$('url').value.trim()){message('');return}
 message('Проверяю запись…')
 waiting=setTimeout(async()=>{
  try{
   const meta=await metadata(vod())
   if(seq===checking)showTitle(meta)
  }catch(e){if(seq===checking)message(e.message,true)}
 },420)
}
async function getFragment(cfg,i,total){
 let last
 for(const quality of [720,480]){
  if(cancel)return
  try{
   const note='Клип '+(i+1)+' из '+total+' · '+longTime(cfg.start)
   status(note+' · '+(quality===720?'Получаю видео…':'Повторяю в 480p…'))
   const response=await callApi('media',{...cfg,quality},controller.signal)
   const offset=Number(response.headers.get('x-offset')||0)
   const stream=response.body.getReader(),blocks=[]
   let size=0
   for(;;){
    const {value,done}=await stream.read()
    if(done)break
    size+=value.length
    if(size>115*1024*1024){await stream.cancel();throw Error('Фрагмент слишком большой. Сократи длительность.')}
    blocks.push(value)
    status(note+' · Загружено '+(size/1048576).toFixed(1)+' МБ')
   }
   if(!size)throw Error('Twitch вернул пустой фрагмент.')
   const body=new Uint8Array(size);let offsetBytes=0
   for(const chunk of blocks){body.set(chunk,offsetBytes);offsetBytes+=chunk.length}
   blocks.length=0
   return {blob:normalizeMP4(body.buffer),offset,muted:response.headers.get('x-muted')==='true'}
  }catch(e){last=e;if(cancel)return}
 }
 throw last
}
async function autoClips(){
 const id=vod();controller=new AbortController()
 const signal=controller.signal
 let tempURL
 try{
  status('Проверяю запись Twitch…')
  const meta=await metadata(id,signal)
  showTitle(meta)
  const cfg={id,length:n('length'),count,duration:meta.duration,focus}
  let chosen
  if(!$('auto').checked){
   if(n('start')>=meta.duration-.25)throw Error('Начало выходит за пределы записи.')
   chosen=[{start:n('start'),reason:'Вручную'}]
  }else{
   $('progress').value=.04
   status('Ищу моменты по клипам зрителей и чату. Это может занять минуту…')
   const scan=await (await callApi('picks',cfg,signal)).json()
   chosen=scan.chosen
   if(!scan.analyzed&&!scan.samples)status('Чат и клипы недоступны. Беру фрагменты из разных частей записи.')
  }
  canvas.width=1080;canvas.height=1920;remoteClip=true
  for(const [i,pick] of chosen.entries()){
   if(cancel)return
   $('progress').value=.15+.85*i/chosen.length
   const part=await getFragment({...cfg,start:pick.start},i,chosen.length)
   if(cancel)return
   if(tempURL)URL.revokeObjectURL(tempURL)
   tempURL=URL.createObjectURL(part.blob)
   const loaded=wait(v,'loadeddata',30000)
   v.src=tempURL;v.load();await loaded
   if(!Number.isFinite(v.duration)||v.duration<=part.offset+.1)throw Error('Не удалось прочитать фрагмент. Выбери другое начало.')
   if(cancel)return
   $('demo').hidden=true
   const title=pick.reason+' · '+longTime(pick.start)
   const info=document.createElement('small')
   info.textContent=title+(part.muted?' · Twitch отключил часть звука':'')
   $('results').append(info)
   selectedTarget={total:chosen.length,i,title}
   status('Монтирую '+(i+1)+' из '+chosen.length+' · '+title)
   await exportOne(part.offset,i);record=null
  }
 }finally{
  selectedTarget=null
  if(tempURL)URL.revokeObjectURL(tempURL)
 }
}
function initLink(){
 const hash=location.hash.match(/^#(?:vod=)?(\d{1,15})$/)
 if(hash){$('url').value='https://www.twitch.tv/videos/'+hash[1];inspectURL()}
}
