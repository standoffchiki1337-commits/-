'use strict';
let lastMeta=null,checking=0,waiting=0,selectedTarget=null
function longTime(t){
 const z=n=>String(Math.floor(n)).padStart(2,'0')
 return z(t/3600)+':'+z(t/60%60)+':'+z(t%60)
}
function vod(){
 const key=parseLink($('url').value.trim())
 if(!key)throw Error('Вставь ссылку на видео YouTube или запись Twitch.')
 return key
}
async function callApi(action,params,signal){
 let res
 try{
  res=await fetch('/api/'+action,{method:'POST',headers:{'X-ClipRing':'1','Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(params),signal})
 }catch{throw Error('Проверь интернет и повтори попытку.')}
 if(!res.ok){
  const msg=await res.json().catch(()=>({}))
  throw Error(msg.detail||'Сайт не получил ответ от площадки. Обнови страницу и попробуй снова.')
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
 message([cleanLine(m.author),m.duration?longTime(m.duration):'',m.snapshot?'Сохранённый график':''].filter(Boolean).join('  ·  ')+'\n'+cleanLine(m.title))
}
function inspectURL(){
 clearTimeout(waiting);clean();const seq=++checking
 const key=parseLink($('url').value.trim())
 changeYoutube(key?.startsWith('yt:')?key:'')
 if(!$('url').value.trim()){message('');return}
 message('Проверяю запись…')
 waiting=setTimeout(async()=>{
  try{
   const meta=ytKey?await loadYoutubeMeta(ytKey):await metadata(vod())
   if(seq===checking){showTitle(meta);if(ytKey)renderYoutube()}
  }catch(e){if(seq===checking)message(e.message,true)}
 },420)
}
async function getFragment(cfg,i,total){
 let last
 const qualities=lightMode()?[480,360]:[720,480]
 for(const quality of qualities){
  if(cancel)return
  const pack=lightMode()&&quality===qualities[0]
  const attempt=new AbortController(),parent=controller.signal
  const stop=()=>attempt.abort()
  parent.addEventListener('abort',stop,{once:true})
  try{
   const note='Клип '+(i+1)+' из '+total+' · '+longTime(cfg.start)
   status(note+' · '+(pack?'Сервер готовит видео и звук…':quality===qualities[0]?'Получаю видео…':'Повторяю в '+quality+'p…'))
   const response=await bounded(callApi('media',{...cfg,quality,pack},attempt.signal),40000,'Twitch долго не отвечает. Повтори попытку.')
   const offset=Number(response.headers.get('x-offset')||0)
   const stream=response.body.getReader(),blocks=[]
   let size=0
   for(;;){
    const {value,done}=await bounded(stream.read(),20000,'Загрузка Twitch прервалась.')
    if(done)break
    size+=value.length
    if(size>(lightMode()?55:115)*1024*1024){await stream.cancel();throw Error('Фрагмент слишком большой. Сократи длительность.')}
    blocks.push(value)
    status(note+' · Загружено '+(size/1048576).toFixed(1)+' МБ')
   }
   if(!size)throw Error('Twitch вернул пустой фрагмент.')
   const muted=response.headers.get('x-muted')==='true'
   // A Blob backed by the received chunks avoids an extra full TS copy on mobile.
   const format=response.headers.get('x-format')
   if(format==='mp4')return {blob:new Blob(blocks,{type:'video/mp4'}),offset,muted}
   if(format==='ts'||(!format&&blocks[0]?.[0]===0x47)){
    status(note+' · Собираю видео и звук в MP4…')
    const transport=new Blob(blocks,{type:'video/mp2t'})
    blocks.length=0
    return {blob:await bounded(remuxTransportStream(transport,attempt.signal),24000,'Сборка MP4 прервалась. Попробуй более короткий клип.'),offset,muted}
   }
   const body=new Uint8Array(size);let offsetBytes=0
   for(const chunk of blocks){body.set(chunk,offsetBytes);offsetBytes+=chunk.length}
   blocks.length=0
   return {blob:normalizeMP4(body.buffer),offset,muted}
  }catch(e){last=e;if(cancel)return}finally{stop();parent.removeEventListener('abort',stop)}
 }
 throw last
}
async function autoClips(){
 const id=vod();if(id.startsWith('yt:'))return youtubeClips(id)
 const signal=controller.signal
 let tempURL
 try{
  status('Проверяю запись Twitch…')
  const meta=await bounded(metadata(id,signal),25000,'Twitch не ответил вовремя. Повтори попытку.')
  showTitle(meta)
  const cfg={id,length:n('length'),count,duration:meta.duration,focus}
  let chosen
  if(!$('auto').checked){
   if(n('start')>=meta.duration-.25)throw Error('Начало выходит за пределы записи.')
   chosen=[{start:n('start'),reason:'Вручную'}]
  }else{
   $('progress').value=.04
   status('Ищу моменты по клипам зрителей и чату. Это может занять минуту…')
   const scan=await bounded(callApi('picks',cfg,signal).then(r=>r.json()),35000,'Не удалось получить моменты Twitch. Укажи начало вручную.')
   chosen=scan.chosen
   if(!scan.analyzed&&!scan.samples)status('Чат и клипы недоступны. Беру фрагменты из разных частей записи.')
  }
  sizeForExport();remoteClip=true
  for(const [i,pick] of chosen.entries()){
   if(cancel)return
   $('progress').value=.15+.85*i/chosen.length
   if(tempURL){v.removeAttribute('src');v.load();URL.revokeObjectURL(tempURL);tempURL=null}
   jobStage('video')
   const part=await getFragment({...cfg,start:pick.start},i,chosen.length)
   if(cancel)return
   tempURL=URL.createObjectURL(part.blob)
   status('Открываю клип '+(i+1)+' из '+chosen.length+'…')
   v.preload=exportWidth()===540?'auto':lightMode()?'metadata':'auto'
   const loaded=wait(v,lightMode()?'loadedmetadata':'loadeddata',30000)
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
   jobStage('export')
   await exportOne(part.offset,i,part.blob,pick);record=null
  }
 }finally{
  selectedTarget=null
  if(tempURL)URL.revokeObjectURL(tempURL)
 }
}
function initLink(){
 const params=new URLSearchParams(location.hash.slice(1)),yt=params.get('yt')
 if(yt&&/^[\w-]{11}$/.test(yt)){
  $('url').value=ytURL('yt:'+yt)
  const length=Number(params.get('length'))
  if(length>=10&&length<=90&&length%5===0){$('length').value=length;$('length').dispatchEvent(new Event('input',{bubbles:true}))}
  const amount=Number(params.get('count'))
  if(Number.isInteger(amount)&&amount>=1&&amount<=5)$('count').children[amount-1].click()
  inspectURL();return
 }
 const hash=location.hash.match(/^#(?:vod=)?(\d{1,15})$/)
 if(hash){$('url').value='https://www.twitch.tv/videos/'+hash[1];inspectURL()}
}
