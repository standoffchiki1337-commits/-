'use strict'
let ytKey='',ytOriginal=null,ytDuration=0,ytRequest=null,ytSequence=0
function youtubeId(u){
 if(!u||!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)return null
 const host=u.hostname.toLowerCase(),path=u.pathname.replace(/\/$/,'')
 let id=''
 if(host==='youtu.be'||host==='www.youtu.be')id=path.slice(1)
 if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host)){
  id=path==='/watch'?u.searchParams.get('v'):path.match(/^\/(?:shorts|embed|live|v)\/([^/]+)$/)?.[1]
 }
 return id&&/^[\w-]{11}$/.test(id)?id:null
}
function parseLink(raw){
 let u
 try{u=new URL(raw.includes('://')?raw:'https://'+raw)}catch{return null}
 const id=youtubeId(u)
 if(id)return 'yt:'+id
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||!/(^|\.)twitch\.tv$/.test(u.hostname))return null
 return u.pathname.match(/^\/(?:[A-Za-z0-9_]+\/)?(?:videos|v)\/(\d{1,15})\/?$/)?.[1]||null
}
// A shared selection can carry peaks, so another visit can still use the
// chosen moments if the public replay graph is no longer available.
function savedMoments(key){
 const params=new URLSearchParams(location.hash.slice(1))
 if(key!=='yt:'+params.get('yt'))return null
 const duration=Number(params.get('duration'))
 if(!Number.isFinite(duration)||duration<1||duration>604800)return null
 const peaks=(params.get('peaks')||'').split(',').slice(0,5).map(Number)
 if(!peaks.length||!peaks.every(t=>t>0&&t<duration))return null
 return {id:key,duration,peaks,heat:[],chapters:[],title:'YouTube',author:'Подборка',direct:false}
}
function withSavedMoments(meta){
 const saved=savedMoments(meta.id)
 if(!saved||meta.duration&&Math.abs(meta.duration-saved.duration)>5)return meta
 return {...meta,duration:meta.duration||saved.duration,peaks:saved.peaks}
}
function ytURL(key){return 'https://www.youtube.com/watch?v='+key.slice(3)}
function timeLabel(t){return t>=3600?longTime(t):longTime(t).slice(3)}
// Place the replay peak slightly before the middle, so the reaction is included.
function highlights(meta,length,wanted,duration=meta.duration){
 const heat=meta.heat||[],chapters=meta.chapters||[]
 const sorted=[...(meta.scenes||[])],chosen=[]
 const len=duration?Math.min(length,duration):length
 const limit=duration?Math.max(1,Math.min(wanted,Math.floor(duration/len))):wanted
 const perChapter=t=>chapters.findLast(c=>c.t<=t)
 for(const [i,peak] of (meta.peaks||[]).entries())sorted.push({peak,score:5-i*.1,reason:heat.length?'Пик пересмотров':'Момент из ссылки',clipTitle:perChapter(peak)?.title||''})
 const allScores=heat.map(h=>h.v)
 if(heat.length&&Math.max(...allScores)-Math.min(...allScores)>.015){
  heat.forEach((point,i)=>{
   const prev=heat[i-1]?.v??0,next=heat[i+1]?.v??0
   if(point.v<prev||point.v<next||point.v<.02)return
   const middle=point.t+point.d/2
   const score=(.8*point.v+.12*(point.v-(prev+next)/2)+.08*Math.max(prev,next))*(i===0&&duration>length*2 ? .35 : 1)
   sorted.push({peak:middle,score,reason:'Пик пересмотров',clipTitle:perChapter(middle)?.title||''})
  })
 }
 for(const ch of chapters){
  const punch=/финал|кульминац|неожидан|опасн|рекорд|шок|драк|спор|смех|разоблач|сюрприз|битв|побед|провал|прыж|решающ|final|challenge|reveal|reaction/i.test(ch.title)
  const intro=/вступлен|интро|введени|introduction|intro\b|реклам|спонсор|прощани|outro/i.test(ch.title)
  if(intro)continue
  sorted.push({peak:ch.t+len*.4,score:(punch?-.1:-.5)+.01*ch.t/Math.max(duration||ch.t,1),reason:'Глава',clipTitle:ch.title})
 }
 for(const item of sorted.sort((a,b)=>b.score-a.score)){
  const start=Math.max(0,Math.min(Math.round(item.peak-.4*len),duration?Math.floor(duration-len):Infinity))
  const end=Math.min(start+len,duration||Infinity)
  if(chosen.some(p=>start<p.end&&end>p.start))continue
  chosen.push({...item,start,end})
  if(chosen.length>=limit)break
 }
 if(!chosen.length&&duration&&duration<=length)chosen.push({start:0,end:duration,reason:'Весь ролик'})
 return chosen
}
function spacedPicks(duration,length,wanted){
 if(!duration||duration<=0)return []
 const len=Math.min(length,duration),k=Math.max(1,Math.min(wanted,Math.floor(duration/len)))
 return Array.from({length:k},(_,i)=>{
  const start=Math.floor((i+.5)*duration/k-len/2)
  return {start,end:start+len,reason:'Из разных частей видео'}
 })
}
function sceneScores(grid,cols,frames,duration,step){
 const rows=[],w=16,h=9,stride=w*cols
 const at=(i,x,y)=>4*((Math.floor(i/cols)*h+y)*stride+(i%cols)*w+x)
 const delta=step||duration/frames
 for(let i=1;i<frames;i++){
  const peak=(i-.5)*delta
  if(peak<duration*.03||peak>duration*.97)continue
  let change=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const a=at(i-1,x,y),b=at(i,x,y)
   for(let c=0;c<3;c++)change+=Math.abs(grid[a+c]-grid[b+c])
  }
  const score=change/(3*w*h)
  if(score>20)rows.push({peak,score:score/510-.8,reason:'Смена сцены в превью'})
 }
 return rows.sort((a,b)=>b.score-a.score)
}
async function scanBoard(key,meta,signal){
 const {cols,rows,frames,step}=meta.board
 const response=await callApi('youtube-board',{id:key.slice(3)},signal)
 const url=URL.createObjectURL(await response.blob())
 try{
  const sheet=new Image();sheet.src=url;await sheet.decode()
  const canvas=document.createElement('canvas')
  canvas.width=16*cols;canvas.height=9*rows
  const g=canvas.getContext('2d')
  g.drawImage(sheet,0,0,canvas.width,canvas.height)
  return sceneScores(g.getImageData(0,0,canvas.width,canvas.height).data,cols,frames,meta.duration,step)
 }finally{URL.revokeObjectURL(url)}
}
function segmentLink(key,pick){
 const u=new URL('https://www.youtube.com/embed/'+key.slice(3))
 u.searchParams.set('start',Math.floor(pick.start))
 u.searchParams.set('end',Math.ceil(pick.end))
 u.searchParams.set('playsinline','1')
 return u.href
}
function sourceLabels(){
 const yt=!!ytKey
 $('youtubeBox').hidden=!yt
 $('focusBox').hidden=yt||!$('auto').checked
 $('automaticLabel').textContent=!web?'Автоподбор по звуку':yt?'Автоподбор моментов':'Автоподбор по чату и клипам'
 $('remoteInfo').textContent=yt?'Оставь вкладку открытой при экспорте MP4.':'Twitch · клипы и чат. YouTube · пересмотры и главы. Не закрывай страницу до сохранения клипа.'
 if(!busy)$('create').lastElementChild.textContent=web&&yt&&!ytOriginal&&!$('ytDirect').value.trim()&&ytMeta()&&!ytMeta().direct?'Проверить доступ к MP4':'Создать нарезку'
}
function ytMeta(){return ytKey&&lastMeta?.id===ytKey?lastMeta:ytKey?savedMoments(ytKey):null}
function selectedMoments(meta,duration){
 if(!$('auto').checked){
  const start=n('start')
  return start<0||duration&&start>=duration?[]:[{start,end:Math.min(start+n('length'),duration||Infinity),reason:'Вручную'}]
 }
 const picks=highlights(meta,n('length'),count,duration)
 return picks.length||ytOriginal?picks:spacedPicks(duration,n('length'),count)
}
function clearYoutubePreview(){
 $('ytEmbed').replaceChildren()
 $('ytEmbed').hidden=true
}
function showYoutubePreview(key,pick){
 clearYoutubePreview()
 const frame=document.createElement('iframe')
 frame.title='YouTube · '+timeLabel(pick.start)+' – '+timeLabel(pick.end)
 frame.allowFullscreen=true
 frame.referrerPolicy='strict-origin-when-cross-origin'
 frame.allow='fullscreen; picture-in-picture; encrypted-media'
 frame.src=segmentLink(key,pick).replace('www.youtube.com','www.youtube-nocookie.com')
 $('ytEmbed').append(frame);$('ytEmbed').hidden=false
}
function renderYoutube(){
 sourceLabels()
 clearYoutubePreview()
 const items=$('ytClips'),bars=$('ytGraph'),meta=ytMeta()
 bars.replaceChildren();items.replaceChildren();bars.hidden=true
 if(!ytKey)return
 $('ytAttach').textContent=ytOriginal?'Заменить оригинал':'Выбрать оригинал'
 $('ytFileInfo').textContent=ytOriginal?ytOriginal.name+' · '+longTime(ytDuration):$('ytDirect').value.trim()?'Возьму фрагменты по прямой ссылке на MP4.':meta?.direct&&!meta.failed?'Сервер запросит только выбранные фрагменты.':meta?'YouTube не отдал видео для монтажа. Для экспорта добавь ссылку на MP4 или выбери файл.':'Проверяем доступ к видео и звуку…'
 if(!meta&&!ytOriginal)return
 const duration=ytDuration||meta?.duration||0
 if($('auto').checked&&meta?.duration&&ytDuration&&Math.abs(ytDuration-meta.duration)>Math.max(5,meta.duration*.006)){
  items.textContent='Длина файла отличается от YouTube. Сравню звук и кадры файла.'
  return
 }
 const picks=selectedMoments(meta||{},duration)
 if(meta?.heat?.length&&$('auto').checked){
  bars.hidden=false
  for(const h of meta.heat){
   const bar=document.createElement('i')
   bar.style.height=(6+94*h.v)+'%'
   if(picks.some(p=>p.start<h.t+h.d&&p.end>h.t))bar.className='chosen'
   bars.append(bar)
  }
 }
 for(const pick of picks){
  const row=document.createElement('div'),play=document.createElement('button'),jump=document.createElement('a'),caption=document.createElement('small')
  row.className='ytPick'
  play.type='button';play.innerHTML=icon('play')
  play.append(timeLabel(pick.start)+' – '+timeLabel(pick.end))
  play.onclick=()=>{showYoutubePreview(ytKey,pick);for(const b of items.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===play))}
  jump.textContent='На YouTube';jump.target='_blank';jump.rel='noopener noreferrer'
  jump.href=ytURL(ytKey)+'&t='+Math.floor(pick.start)+'s'
  caption.textContent=pick.reason+(pick.clipTitle?' · '+cleanLine(pick.clipTitle):'')
  const copy=document.createElement('button')
  copy.type='button';copy.className='copySegment';copy.textContent='Скопировать ссылку на отрывок'
  const href=segmentLink(ytKey,pick)
  copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(href);copy.textContent='Ссылка скопирована'}
   catch{const input=document.createElement('input');input.readOnly=true;input.value=href;copy.replaceWith(input);input.select()}
  }
  row.append(play,jump,caption,copy);items.append(row)
 }
 if(!picks.length)items.textContent=$('auto').checked?(ytOriginal?'При монтаже сравню звук и кадры файла.':'Нет таймкодов. Укажи начало в разделе «Дополнительно».'):'Проверь время начала.'
}
function changeYoutube(key){
 if(key!==ytKey){ytSequence++;ytOriginal=null;ytDuration=0;ytKey=key;$('ytDirect').value='';$('ytRemote').open=false}
 renderYoutube()
}
async function loadYoutubeMeta(key,signal){
 if(lastMeta?.id===key)return lastMeta
 if(ytRequest?.id===key)return ytRequest.promise
 const req={id:key}
 req.promise=(async()=>{
  const data=await (await callApi('youtube',{id:key.slice(3)},signal)).json()
  const meta=withSavedMoments({...data,id:key})
  if(meta.board&&meta.duration&&!meta.peaks?.length&&!meta.heat?.length&&!meta.chapters?.length){
   if(ytKey===key)message('Сравниваю кадры предпросмотра…')
   try{meta.scenes=await scanBoard(key,meta,signal)}catch{if(signal?.aborted)throw signal.reason}
  }
  if(ytKey===key)lastMeta=meta
  return meta
 })().catch(error=>{
  const saved=savedMoments(key)
  if(!saved||signal?.aborted)throw error
  if(ytKey===key)lastMeta=saved
  return saved
 }).finally(()=>{if(ytRequest===req)ytRequest=null})
 ytRequest=req
 return req.promise
}
function useOriginal(autoRun){
 if(busy||loading||!ytKey)return
 const input=$('ytFile'),key=ytKey
 input.value=''
 input.onchange=async()=>{
  const f=input.files?.[0]
  if(!f||ytKey!==key||!web||loading||busy)return
  const serial=++ytSequence,probe=document.createElement('video'),url=URL.createObjectURL(f)
  loading++
  let ready=false
  try{
   status('Открываю оригинал…')
   probe.preload='metadata';probe.playsInline=true;probe.muted=true
   const loaded=wait(probe,'loadedmetadata',20000)
   probe.src=url;probe.load();await loaded
   if(serial!==ytSequence||!web)return
   if(!probe.videoWidth||!Number.isFinite(probe.duration)||probe.duration<.25)throw Error('Выбери видео MP4 с дорожкой H.264.')
   ytOriginal=f;ytDuration=probe.duration;$('ytDirect').value='';$('ytRemote').open=false
   clean();renderYoutube();ready=true
  }catch(e){if(serial===ytSequence)status(e.message,true)}
  finally{probe.removeAttribute('src');probe.load();URL.revokeObjectURL(url);loading--}
  if(autoRun&&ready)$('create').click()
 }
 input.click()
}
function mp4Link(raw){
 let url
 try{url=new URL(raw)}catch{return null}
 if(url.protocol!=='https:'||url.port||url.username||url.password||!url.hostname.includes('.')||
    /^(?:[\d.]+|.*\.(?:local|localhost|internal|home|lan))$/i.test(url.hostname))return null
 return url.href
}
async function linkedPart(href,start,length){
 const {makeFragment}=await import('/fragment.mjs')
 try{
  const {data,offset}=await makeFragment({url:href,signal:controller.signal},start,length)
  return {blob:new Blob([data],{type:'video/mp4'}),offset}
 }catch(e){
  interrupted()
  if(e.message==='size')throw Error('Фрагмент больше 22 МБ. Уменьши длительность клипа.')
  throw Error('Не удалось прочитать MP4. Проверь прямую ссылку, доступ из браузера и поддержку загрузки по частям.')
 }
}
async function renderRemote(key,meta,external){
 if(!meta.duration&&$('auto').checked)throw Error('Длительность неизвестна. Выключи автоподбор и задай начало в разделе «Дополнительно».')
 const picks=selectedMoments(meta,meta.duration)
 if(!picks.length)throw Error('Проверь время начала клипа.')
 remoteClip=true;sizeForExport()
 for(const [i,pick] of picks.entries()){
  interrupted()
  const title=pick.reason+' · '+longTime(pick.start)
  status('Клип '+(i+1)+' из '+picks.length+(external?' · Читаю фрагмент MP4…':' · Сервер собирает фрагмент со звуком…'))
  let blob,offset
  if(external){
   const part=await linkedPart(external,pick.start,n('length'))
   blob=part.blob;offset=part.offset
  }else try{
   const res=await callApi('youtube-fragment',{id:key.slice(3),quality:lightMode()?480:720,start:pick.start,length:n('length')},controller.signal)
   offset=Number(res.headers.get('X-Offset')||0)
   blob=await res.blob()
   if(!blob.size||blob.type!=='video/mp4')throw Error('Нет MP4')
  }catch(e){
   interrupted()
   // For small progressive files some providers support only a full GET.
   if(i===0&&meta.duration>0&&meta.duration<=300){
    try{return await publicYoutubeFile(key)}catch{interrupted()}
   }
   meta.failed=true;renderYoutube()
   throw Error(e.message+' Можно открыть отрывок под ссылкой.')
  }
  const url=URL.createObjectURL(blob)
  try{
   v.preload='metadata'
   const loaded=wait(v,'loadedmetadata',25000)
   v.src=url;v.load();await loaded
   interrupted()
   if(!v.videoWidth||!Number.isFinite(v.duration)||v.duration-offset<.1)throw Error('Не удалось прочитать фрагмент.')
   $('demo').hidden=true
   selectedTarget={total:picks.length,i,title}
   const info=document.createElement('small');info.textContent='YouTube · '+title;$('results').append(info)
   await exportOne(offset,i,blob,pick);record=null
  }finally{selectedTarget=null;v.removeAttribute('src');v.load();URL.revokeObjectURL(url)}
 }
 return null
}
async function publicYoutubeFile(key){
 const response=await callApi('youtube-media',{id:key.slice(3),quality:lightMode()?480:720},controller.signal)
 const limit=(lightMode()?55:115)*1048576
 const reader=response.body.getReader(),blocks=[]
 let total=0
 try{
  if(+response.headers.get('Content-Length')>limit)throw Error('Слишком большой файл')
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   total+=value.byteLength
   if(total>limit)throw Error('Слишком большой файл')
   blocks.push(value)
   status('YouTube · загружено '+(total/1048576).toFixed(1)+' МБ')
  }
 }finally{await reader.cancel().catch(()=>{})}
 if(!total)throw Error('Нет видео')
 return new Blob(blocks,{type:'video/mp4'})
}
async function youtubeClips(key){
 clearTimeout(waiting);checking++;clearYoutubePreview()
 status('Проверяю видео YouTube…')
 const raw=$('ytDirect').value.trim(),external=mp4Link(raw)
 if(raw&&!external)throw Error('Нужна прямая HTTPS-ссылка на MP4.')
 if(!external&&!ytOriginal&&lastMeta?.id===key&&(!lastMeta.direct||lastMeta.failed))lastMeta=null
 let meta=ytMeta()
 if(!meta||(!ytOriginal&&meta.author==='Подборка'))try{meta=await loadYoutubeMeta(key,controller.signal)}catch{interrupted()}
 if(!meta)meta={id:key,heat:[],chapters:[],duration:0}
 interrupted()
 if(meta.title)showTitle(meta)
 let blob=ytOriginal
 if(!blob&&(external||meta.direct)){
  renderYoutube()
  blob=await renderRemote(key,meta,external)
  if(!blob)return
 }
 renderYoutube()
 if(!blob)throw Error('YouTube не предоставил видео со звуком. Открой отрывок под ссылкой или добавь оригинал для MP4.')
 let url
 try{
  url=URL.createObjectURL(blob)
  v.preload='metadata'
  const loaded=wait(v,'loadedmetadata',25000)
  v.src=url;v.load();await loaded
  interrupted()
  if(!Number.isFinite(v.duration)||v.duration<.25||!v.videoWidth)throw Error('Не удалось открыть оригинал. Выбери MP4 со звуком AAC.')
  const mismatch=meta.duration&&Math.abs(v.duration-meta.duration)>Math.max(5,meta.duration*.006)
  let picks=selectedMoments(meta,v.duration)
  if(!$('auto').checked&&!picks.length)throw Error('Начало выходит за пределы видео.')
  if($('auto').checked&&(mismatch||!picks.length)){
   if(mismatch)message('Длина оригинала отличается от YouTube. Сравниваю звук и кадры файла.')
   picks=await soundPicks(blob,v.duration,n('length'),count)
  }
  remoteClip=true;sizeForExport();$('demo').hidden=true
  for(const [i,pick] of picks.entries()){
   interrupted()
   const title=pick.reason+' · '+longTime(pick.start)
   selectedTarget={total:picks.length,i,title}
   const info=document.createElement('small');info.textContent='YouTube · '+title;$('results').append(info)
   await exportOne(pick.start,i,blob,pick);record=null
  }
 }finally{selectedTarget=null;if(url)URL.revokeObjectURL(url)}
}

// Sample across the whole recording rather than decoding hours of audio into
// a single buffer. Measure changes relative to the surrounding sound level.
async function soundPicks(blob,duration,length,wanted){
 if(duration<=length)return [{start:0,reason:'Весь ролик'}]
 const k=Math.min(wanted,Math.floor(duration/length))
 const ranked=[]
 let source
 function score(samples,rate,offset){
  const level=[]
  const block=Math.round(rate/4)
  for(let i=0;i<samples.length;i+=block){
   const stop=Math.min(samples.length,i+block)
   let sum=0
   for(let j=i;j<stop;j+=3)sum+=samples[j]*samples[j]
   level.push(10*Math.log10(1e-8+sum*3/(stop-i)))
  }
  for(let i=1;i<level.length;i++){
   const near=level.slice(Math.max(0,i-12),i)
   const context=near.reduce((a,b)=>a+b,0)/near.length
   const impact=level.slice(i,i+3)
   const peak=impact.reduce((a,b)=>a+b,0)/impact.length
   if(peak< -49||peak-context<2)continue
   const start=Math.max(0,Math.min(Math.round(offset+i*.25-length*.38),Math.floor(duration-length)))
   ranked.push({start,peak:offset+i*.25,score:peak+1.6*Math.min(20,peak-context),reason:'Всплеск звука'})
  }
 }
 try{
  source=await readMedia(blob)
  if(source.audio&&await source.audio.canDecode()){
   const blocks=Math.min(lightMode()?32:54,Math.ceil(duration/12))
   const span=Math.min(12,duration/blocks)
   for(let i=0;i<blocks;i++){
    interrupted()
    const offset=(i+.5)*duration/blocks-span/2
    status('Ищу всплески звука · '+(i+1)+' из '+blocks)
    const b=await audioSlice(source,blob,offset,span,16000,1)
    score(b.getChannelData(0),b.sampleRate,offset)
   }
  }else if(source.audio&&duration<=240&&blob.size<48*1048576){
   const b=await new OfflineAudioContext(1,1,16000).decodeAudioData(await blob.arrayBuffer())
   score(b.getChannelData(0),b.sampleRate,0)
  }
 }catch{interrupted()}
 try{await scenePicks(source,duration,length,ranked)}catch{interrupted()}finally{source?.input.dispose()}
 const picks=[]
 for(const item of ranked.sort((a,b)=>b.score-a.score)){
  if(picks.every(p=>Math.abs(p.start-item.start)>=length))picks.push(item)
  if(picks.length===k)return picks
 }
 // No usable signal or not enough room between the peaks.
 for(let i=0;i<k&&picks.length<k;i++){
  const start=Math.floor((i+.5)*duration/k-length/2)
  if(picks.every(p=>Math.abs(p.start-start)>=length))picks.push({start,reason:'Фрагмент записи'})
 }
 return picks
}

// Look at tiny frame pairs near audio peaks and across quieter parts. Keep
// only one downscaled image and close each video sample before the next.
async function scenePicks(source,duration,length,ranked){
 if(!source?.video||!await source.video.canDecode())return
 const m=await mediaTools(),sensor=document.createElement('canvas')
 sensor.width=32;sensor.height=18
 const g=sensor.getContext('2d',{alpha:false,willReadFrequently:true})
 const points=[],total=lightMode()?14:24
 const add=(t,hit=null)=>{
  if(t>.4&&t<duration-.4&&points.every(x=>Math.abs(x.t-t)>.85))points.push({t,hit})
 }
 for(const hit of [...ranked].sort((a,b)=>b.score-a.score)){
  add(hit.peak,hit)
  if(points.length>=total/2)break
 }
 for(let i=0;i<total;i++)add(duration*(i+.5)/total)
 points.sort((a,b)=>a.t-b.t)
 const times=points.flatMap(({t})=>[t-.36,t+.36].map(s=>Math.max(source.first,s+source.origin)))
 let previous,index=0
 const sink=new m.VideoSampleSink(source.video)
 for await(const sample of sink.samplesAtTimestamps(times)){
  const point=points[Math.floor(index/2)]
  try{
   interrupted()
   if(!sample){previous=null;continue}
   sample.draw(g,0,0,32,18)
   const image=g.getImageData(0,0,32,18).data
   if(index%2===0){previous=image;continue}
   if(!previous)continue
   let delta=0,changed=0
   for(let j=0;j<image.length;j+=4){
    const value=(Math.abs(image[j]-previous[j])+Math.abs(image[j+1]-previous[j+1])+Math.abs(image[j+2]-previous[j+2]))/3
    delta+=value
    if(value>38)changed++
   }
   const pixels=image.length/4,motion=delta/pixels
   if(motion>19&&changed>pixels*.24){
    if(point.hit){point.hit.score+=Math.min(16,motion*.3);point.hit.reason='Реакция и смена кадра'}
    else ranked.push({start:Math.max(0,Math.min(Math.round(point.t-length*.38),Math.floor(duration-length))),score:-31+Math.min(25,motion*.24),reason:'Смена кадра'})
   }
   status('Сравниваю кадры · '+Math.ceil((index+1)/2)+' из '+points.length)
  }finally{sample?.close();index++}
 }
}
