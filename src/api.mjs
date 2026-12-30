import {makeFragment,packTwitch} from './fragment.mjs'
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
const json=(data,status=200)=>Response.json(data,{status,headers})
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const fail=message=>{throw new Error(message)}
async function request(url,opts={},ms=17000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms)
 try{
  const response=await fetch(url,{...opts,redirect:'error',signal:controller.signal})
  if(!response.ok){await response.body?.cancel();fail('Площадка не отдала видео ('+response.status+'). Проверь доступ к записи.')}
  return response
 }finally{clearTimeout(timer)}
}
async function gql(query){
 const r=await request('https://gql.twitch.tv/gql',{method:'POST',headers:{'Client-ID':'ue6666qo983tsx6so1t0vnawi233wa','Content-Type':'application/json'},body:JSON.stringify({query})})
 const response=await r.json()
 if(!response.data)fail('Twitch не ответил на запрос. Попробуй ещё раз.')
 return response.data
}
async function info(id){
 const data=await gql('{video(id:"'+id+'"){id title lengthSeconds owner{login}}}')
 const v=data.video
 if(!v||!v.lengthSeconds)fail('Запись недоступна. Проверь, что она опубликована и сохранилась на Twitch.')
 return {duration:v.lengthSeconds,author:v.owner?.login||'Twitch',title:v.title}
}
async function clips(id){
 let after='',list=[]
 for(let i=0;i<8;i++){
  const d=await gql('{video(id:"'+id+'"){clips(first:100'+(after?',after:'+JSON.stringify(after):'')+'){pageInfo{hasNextPage} edges{cursor node{title viewCount durationSeconds videoOffsetSeconds}}}}}')
  const page=d.video?.clips
  if(!page?.edges?.length)break
  for(const {node:x} of page.edges){
   if(Number.isFinite(x?.videoOffsetSeconds))list.push({t:x.videoOffsetSeconds+Math.min(25,(x.durationSeconds||20)*.6),rating:Math.log1p(x.viewCount||0),title:x.title||'',views:x.viewCount||0})
  }
  const cursor=page.edges.at(-1)?.cursor
  if(!page.pageInfo?.hasNextPage||!cursor||cursor===after)break
  after=cursor
 }
 return list
}
const cues=[
 /ссор|срач|спор|драк|агр|бесит|обид|наезд|орал|ор[её]т|руг[а-я]|токсик|хейт|конфликт|заткнись|скандал|разнос|взорвалс|послал|душнил|база|осужда|бань|мут[аи]|зли[тш]/iu,
 /[ахпфы]{4,}|lol|хах|кек|рж[уа]|сме[хш]|угар|рофл|шутк|прикол|ору|клоун|xdd|lmao|kekw|lul|😂|🤣|мем|умор|умер со смеху|кринж/iu,
 /чтоо|ого|шок|афиг|офиг|охуе|жесть|чего|неожидан|ужас|капец|хорош|сюрприз|удив|реакци|вау|красав|найс|жёстк|жестк|побед|страш|wow|pog|😱|[!?]{2,}/iu
]
const labels=['Спор','Юмор','Реакция']
function matches(text){return cues.map(c=>Number(c.test(text)))}
async function chat(id,group){
 const parts=group.map((x,i)=>'p'+i+':comments(contentOffsetSeconds:'+Math.max(0,Math.floor(x.t-5))+'){edges{node{contentOffsetSeconds message{fragments{text}}}}}')
 const data=await gql('{video(id:"'+id+'"){'+parts.join(' ')+'}}')
 group.forEach((c,i)=>{
  const edges=data.video?.['p'+i]?.edges||[]
  const msgs=edges.map(e=>e.node).filter(x=>x&&Math.abs(x.contentOffsetSeconds-c.t)<32)
  const rates=[0,0,0],seen=new Map()
  for(const m of msgs){
   let text=m.message?.fragments?.map(f=>f.text).join('').toLowerCase().trim().slice(0,180)
   if(!text)continue
   const qty=seen.get(text)||0;seen.set(text,qty+1)
   if(qty>=4)continue
   matches(text).forEach((hit,j)=>rates[j]+=hit)
  }
  c.chat=rates;c.messages=msgs.length
  c.speed=msgs.length/Math.max(5,(msgs.at(-1)?.contentOffsetSeconds||0)-(msgs[0]?.contentOffsetSeconds||0))
 })
}
async function picks(id,{duration,length,count,focus}){
 const all=await clips(id).catch(()=>[])
 const topic=['fight','fun','wow'].indexOf(focus)
 const gap=Math.min(32,length*.65)
 for(const x of all){
  x.votes=matches(x.title)
  x.base=x.rating+Math.log1p(all.filter(y=>Math.abs(y.t-x.t)<17).length)*1.5+(topic<0?Math.max(...x.votes):x.votes[topic])*4
 }
 all.sort((a,b)=>b.base-a.base)
 const shortlist=[]
 function append(x){
  if(x.t>=0&&x.t<duration&&shortlist.every(y=>Math.abs(y.t-x.t)>=gap))shortlist.push(x)
 }
 for(const x of all){append(x);if(shortlist.length>=18)break}
 const n=Math.min(all.length?10:28,Math.max(1,Math.floor(duration/gap)))
 for(let i=0;i<n;i++)append({t:duration*(i+.48)/n,base:0,votes:[0,0,0],views:0})
 for(let i=0;i<shortlist.length;i+=12){
  await Promise.all([0,4,8].map(j=>shortlist.slice(i+j,i+j+4)).filter(g=>g.length).map(g=>chat(id,g).catch(()=>{})))
 }
 for(let x of shortlist){
  const rates=x.votes.map((a,i)=>a*3.1+Math.log1p(x.chat?.[i]||0)*1.65)
  const peak=Math.max(...rates),idx=topic<0?rates.indexOf(peak):topic
  x.score=x.base*.65+Math.log1p(x.speed||0)+rates[idx]*(topic<0?1:2.5)
  x.reason=rates[idx]>=1.6?labels[idx]:x.views?'Клип зрителей':x.messages?'Активность чата':'Фрагмент'
 }
 const chosen=[]
 for(const x of shortlist.sort((a,b)=>b.score-a.score)){
  const start=clamp(Math.round(x.t-length*.52),0,Math.max(0,Math.floor(duration-length)))
  if(chosen.some(y=>Math.abs(y.start-start)<length))continue
  chosen.push({start,clipTitle:(x.title||"").slice(0,120),reason:x.reason,views:x.views,messages:x.messages||0})
  if(chosen.length===count)break
 }
 if(!chosen.length)chosen.push({start:0,reason:'Начало записи'})
 return {chosen,analyzed:all.length,samples:shortlist.filter(x=>x.messages).length}
}
function trusted(raw,base){
 const u=new URL(raw,base)
 if(u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)(cloudfront\.net|ttvnw\.net|twitch\.tv|twitchcdn\.net)$/.test(u.hostname))fail('Неизвестный адрес видео Twitch.')
 return u.href
}
async function playlist(id,quality){
 const grant=(await gql('{videoPlaybackAccessToken(id:"'+id+'",params:{platform:"web",playerBackend:"mediaplayer",playerType:"site"}){value signature}}')).videoPlaybackAccessToken
 if(!grant?.value||!grant.signature)fail('У Twitch нет общедоступной версии этой записи.')
 const params=new URLSearchParams({sig:grant.signature,token:grant.value,allow_source:'true',supported_codecs:'h264',platform:'web',player:'twitchweb'})
 const master='https://usher.ttvnw.net/vod/'+id+'.m3u8?'+params
 const lines=(await (await request(master)).text()).trim().split(/\r?\n/)
 const tracks=[]
 lines.forEach((line,i)=>{
  let h=Number(line.match(/RESOLUTION=\d+x(\d+)/)?.[1])
  if(line.startsWith('#EXT-X-STREAM-INF:')&&h&&lines[i+1]&&!/av01|hvc1/.test(line))tracks.push({h,url:trusted(lines[i+1],master)})
 })
 if(!tracks.length)fail('Нет доступной видеодорожки. Возможно, запись ограничена владельцем.')
 const best=tracks.sort((a,b)=>Math.abs(a.h-quality)-Math.abs(b.h-quality))[0]
 const data=await (await request(best.url)).text()
 if(/#EXT-X-KEY:METHOD=(?!NONE)/.test(data))fail('Защищённые записи не поддерживаются.')
 return {lines:data.split(/\r?\n/),url:best.url,h:best.h}
}
function selectParts(source,start,length){
 let time=0,dur=0,init='',parts=[],offset=0,muted=false,head
 for(const raw of source.lines){
  const l=raw.trim()
  if(l.startsWith('#EXT-X-MAP:')){
   const uri=l.match(/URI="([^"]+)"/)?.[1]
   if(!uri)fail('Twitch вернул неполное описание дорожки.')
   init=trusted(uri,source.url)
  }
  if(l.startsWith('#EXTINF:'))dur=parseFloat(l.slice(8))
  if(!l||l[0]==='#'||!dur)continue
  if(time+dur>start+.001&&time<start+length-.001){
   if(!parts.length){offset=Math.max(0,start-time);head=init}
   if(head!==init)fail('В этой части записи меняется формат. Сдвинь начало на несколько секунд.')
   parts.push(trusted(l,source.url))
   if(l.includes('muted'))muted=true
  }
  time+=dur;dur=0
  if(time>=start+length)break
 }
 if(!parts.length||parts.length>35)fail('Фрагмент за пределами записи.')
 // Twitch serves both CMAF (a separate initialization segment) and MPEG-TS.
 return {urls:head?[head,...parts]:parts,format:head?'fmp4':'ts',count:parts.length,offset,muted}
}
async function media(id,start,length,quality,pack){
 const source=await playlist(id,quality)
 const plan=selectParts(source,start,length)
 let index=0,reader
 const stream=new ReadableStream({
  async pull(c){
   if(!reader){
    if(index>=plan.urls.length){c.close();return}
    const part=await request(plan.urls[index++],{},30000)
    reader=part.body.getReader()
   }
   const next=await reader.read()
   if(next.done){reader.releaseLock();reader=null;return this.pull(c)}
   c.enqueue(next.value)
  },
  cancel(){return reader?.cancel()}
 })
 const meta={...headers,'Content-Type':'application/octet-stream','X-Offset':String(plan.offset),'X-Muted':String(plan.muted),'X-Parts':String(plan.count),'X-Format':plan.format,'X-Quality':String(source.h)}
 if(!pack||plan.format!=='ts')return new Response(stream,{headers:meta})
 const readerIn=stream.getReader(),blocks=[]
 let size=0
 try{
  for(;;){
   const {done,value}=await readerIn.read()
   if(done)break
   size+=value.length
   if(size>16*1048576)fail('Попробуй более короткий клип.')
   blocks.push(value)
  }
 }finally{await readerIn.cancel().catch(()=>{})}
 const data=new Uint8Array(size)
 let at=0
 for(const block of blocks){data.set(block,at);at+=block.length}
 blocks.length=0
 const mp4=await packTwitch(data)
 return new Response(mp4,{headers:{...meta,'X-Format':'mp4','Content-Type':'video/mp4'}})
}
// Only use metadata published on the public watch page. Never request sign-in,
// send user cookies or try to decipher protected media.
function watchValue(html,key,from=0){
 const pos=html.indexOf(key,from)
 if(pos<0)return null
 const begin=html.indexOf('{',pos+key.length)
 if(begin<0||begin-pos>key.length+30)return null
 let level=0,quoted=false
 for(let j=begin;j<Math.min(html.length,begin+2000000);j++){
  const c=html[j]
  if(quoted&&c==='\\'){j++;continue}
  if(c==='"'){quoted=!quoted;continue}
  if(!quoted&&c==='{')level++
  if(!quoted&&c==='}'&&--level===0){
   try{return JSON.parse(html.slice(begin,j+1))}catch{return null}
  }
 }
 return null
}
function youtubeData(html,id){
 const player=watchValue(html,'ytInitialPlayerResponse =')||watchValue(html,'ytInitialPlayerResponse=')||watchValue(html,'"ytInitialPlayerResponse":')||{}
 const details=player.videoDetails||{},overlay=watchValue(html,'"playerOverlayVideoDetailsRenderer":')||{}
 const value=x=>x?.simpleText||x?.runs?.[0]?.text||''
 let heat=[],chapters=[]
 for(const m of html.matchAll(/"markersList"\s*:/g)){
  const list=watchValue(html,m[0],m.index)
  if(list?.markerType!=='MARKER_TYPE_HEATMAP'||!Array.isArray(list.markers))continue
  heat=list.markers.slice(0,1000).map(x=>({t:Number(x.startMillis)/1000,d:Number(x.durationMillis)/1000,v:Number(x.intensityScoreNormalized)}))
   .filter(x=>x.t>=0&&x.t<604800&&x.d>0&&x.d<7200&&x.v>=0&&x.v<=1)
  if(heat.length)break
 }
 for(const m of html.matchAll(/"chapterRenderer"\s*:/g)){
  const ch=watchValue(html,m[0],m.index)
  const t=Number(ch?.timeRangeStartMillis)/1000,title=value(ch?.title).slice(0,120)
  if(t>=0&&t<604800&&title&&!chapters.some(x=>x.t===t))chapters.push({t,title})
  if(chapters.length>=240)break
 }
 // Some pages put chapters in the description or use legacy heat markers.
 if(!heat.length)for(const m of html.matchAll(/"heatMarkerRenderer"\s*:/g)){
  const h=watchValue(html,m[0],m.index)
  const t=Number(h?.timeRangeStartMillis)/1000,d=Number(h?.markerDurationMillis)/1000,v=Number(h?.heatMarkerIntensityScoreNormalized)
  if(t>=0&&t<604800&&d>0&&d<7200&&v>=0&&v<=1)heat.push({t,d,v})
  if(heat.length>=1000)break
 }
 for(const line of (details.shortDescription||'').split('\n')){
  const m=line.match(/^\s*[-–—•]?\s*(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\s*[-–—|:]?\s+(.+)/)
  if(!m||chapters.length>=240)continue
  const t=+(m[1]||0)*3600+(+m[2])*60+(+m[3])
  if(t<Number(details.lengthSeconds)&&!chapters.some(c=>c.t===t))chapters.push({t,title:m[4].trim().slice(0,120)})
 }
 chapters.sort((a,b)=>a.t-b.t)
 const end=heat.at(-1)
 const duration=Number(details.lengthSeconds)||(end?Math.round((end.t+end.d)*100)/100:0)
 const title=details.title||value(overlay.title),author=details.author||value(overlay.subtitle)
 const ok=player.playabilityStatus?.status==='OK'&&details.videoId===id&&!details.isLive
 const stream=ok?player.streamingData||{}:{}
 function allowed(f){
  if(!f.url||f.signatureCipher||f.cipher||f.drmFamilies||f.licenseInfos||f.drmTracks||f.isDrc)return false
  try{
   const u=new URL(f.url)
   return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname.endsWith('.googlevideo.com')&&u.pathname==='/videoplayback'
  }catch{return false}
 }
 const formats=(stream.formats||[]).filter(f=>allowed(f)&&/^video\/mp4/i.test(f.mimeType)&&(/mp4a/i.test(f.mimeType)||f.audioQuality))
 const adaptive=(stream.adaptiveFormats||[]).filter(allowed)
 const audio=adaptive.filter(f=>/^audio\/mp4.*mp4a/i.test(f.mimeType)&&(!f.audioTrack||f.audioTrack.audioIsDefault)).sort((a,b)=>b.bitrate-a.bitrate)[0]
 if(audio)for(const f of adaptive)if(/^video\/mp4.*avc1/i.test(f.mimeType)&&f.height<=1080)formats.push({...f,sound:audio})
 const board=ok?storyboard(player.storyboards?.playerStoryboardSpecRenderer?.spec,id):null
 return {meta:{title:title.slice(0,200),author:author.slice(0,100),heat,chapters,duration,direct:formats.length>0,board:board?.layout},formats,board}
}
function storyboard(spec,id){
 if(typeof spec!=='string')return null
 const [template,...levels]=spec.split('|')
 for(const [level,row] of levels.entries()){
  const [w,h,n,x,y,interval,name,sig]=row.split('#')
  if(![w,h,n,x,y].every(t=>Number.isInteger(+t)&&+t>0)||+n<6||+n>+x*y||+x*w>2400||+y*h>2400)continue
  try{
   const u=new URL(template.replaceAll('$L',String(level)).replaceAll('$N',name).replaceAll('$M','0'))
   if(u.origin!=='https://i.ytimg.com'||u.username||u.password||!u.pathname.startsWith('/sb/'+id+'/'))continue
   if(sig)u.searchParams.set('sigh',sig)
   return {url:u.href,layout:{cols:+x,rows:+y,frames:+n,step:+interval/1000||0}}
  }catch{}
 }
 return null
}
// The build can include previously observed public metadata, never media URLs.
function replaySnapshot(id){
 if(typeof REPLAY_DATA==='undefined'||!Object.hasOwn(REPLAY_DATA,id))return null
 return {...REPLAY_DATA[id],snapshot:true,direct:false}
}
async function youtubeRequest(id,action,body){
 const {quality}=body
 const mediaRequested=action==='/api/youtube-media'
 if(typeof id!=='string'||!/^[-_A-Za-z0-9]{11}$/.test(id))return json({detail:'Проверь ссылку YouTube.'},400)
 const noMedia='YouTube не отдал видео для монтажа. Выбери оригинал под ссылкой.'
 let diagnostic='no-page'
 try{
  let pageData={meta:{title:'',author:'',duration:0,heat:[],chapters:[],direct:false},formats:[]}
  const watch='https://www.youtube.com/watch?v='+id
  try{
   let url=watch
   for(let hop=0;hop<3;hop++){
    const page=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(10500)})
    diagnostic='watch-'+page.status
    if(page.ok){
     pageData=youtubeData(await page.text(),id)
     break
    }
    await page.body?.cancel()
    if(page.status<300||page.status>=400||!page.headers.has('location'))break
    // Follow only canonical watch-page redirects for the same video.
    const dest=new URL(page.headers.get('location'),url)
    if(!['https://www.youtube.com','https://youtube.com','https://m.youtube.com'].includes(dest.origin)||dest.username||dest.password||dest.pathname!=='/watch'||dest.searchParams.get('v')!==id)break
    url=dest.href
   }
  }catch(e){diagnostic+='-'+e.name}
  const {meta,formats}=pageData
  if(action==='/api/youtube-board'){
   if(!pageData.board)return json({detail:'Нет кадров предпросмотра.'},404)
   const image=await request(pageData.board.url,{},9000)
   if(!/^image\/(jpeg|webp)$/i.test(image.headers.get('Content-Type'))||+image.headers.get('content-length')>2500000){
    await image.body?.cancel()
    return json({detail:'Нет кадров предпросмотра.'},404)
   }
   return new Response(image.body,{headers:{...headers,'Content-Type':image.headers.get('Content-Type')}})
  }
  if(action==='/api/youtube-fragment'){
   const {start,length}=body
   if(!Number.isFinite(start)||start<0||start>=604800||meta.duration&&start>=meta.duration||!Number.isInteger(length)||length<10||length>90)return json({detail:'Проверь время клипа.'},400)
   const desired=quality===720?720:480
   const rank=f=>Math.abs((f.height||360)-desired)+(f.bitrate>1650000?500:0)
   const ordered=formats.sort((a,b)=>rank(a)-rank(b))
   const best=ordered[0]
   const backup=best&&(ordered.find(f=>!!f.sound!==!!best.sound)||ordered.find(f=>f.height<best.height))
   for(const format of [best,backup].filter(Boolean)){
    try{
     const part=await makeFragment(format,start,length)
     return new Response(part.data,{headers:{...headers,'Content-Type':'video/mp4','X-Offset':String(part.offset)}})
    }catch{}
   }
   return json({detail:formats.length?'Не удалось получить фрагмент со звуком. Выбери оригинал или повтори попытку.':noMedia},422)
  }
  if(mediaRequested){
   const desired=quality===720?720:480
   const best=formats.filter(f=>!f.sound).sort((a,b)=>Math.abs(a.height-desired)-Math.abs(b.height-desired))[0]
   if(!best)return json({detail:noMedia},422)
   const response=await request(best.url,{},24000)
   if(!/^video\/mp4/i.test(response.headers.get('Content-Type')||'')){
    await response.body?.cancel()
    return json({detail:noMedia},422)
   }
   const size=response.headers.get('content-length')
   return new Response(response.body,{headers:{...headers,'Content-Type':'video/mp4',...(size?{'Content-Length':size}:{})}})
  }
  if(!meta.heat.length&&!meta.direct){
   const snapshot=replaySnapshot(id)
   if(snapshot)return json({...meta,...snapshot,diagnostic})
  }
  if(!meta.title){
   try{
    const publicInfo=await request('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent(watch),{},6000)
    const embed=await publicInfo.json()
    meta.title=embed.title||'';meta.author=embed.author_name||''
   }catch(e){diagnostic+='-embed-'+(e.message.match(/\d{3}/)?.[0]||e.name)}
  }
  if(!meta.title&&!meta.heat.length&&!meta.chapters.length)throw Error('metadata unavailable')
  return json({...meta,diagnostic})
 }catch{return json({diagnostic,detail:mediaRequested?noMedia:'YouTube не предоставил данные ролика. Проверь ссылку или выбери оригинал.'},502)}
}

export async function route(req){
 try{
  if(req.method!=='POST'||req.headers.get('X-ClipRing')!=='1')return json({detail:'Неверный запрос'},403)
  const body=await req.json()
  const {id,length,count,start,focus,quality}=body
  const action=new URL(req.url).pathname
  if(['/api/youtube','/api/youtube-media','/api/youtube-fragment','/api/youtube-board'].includes(action))return await youtubeRequest(id,action,body)
  if(!/^\d{1,15}$/.test(id))fail('Проверь номер записи Twitch.')
  if(action==='/api/info')return json(await info(id))
  if(!Number.isInteger(length)||length<10||length>90)fail('Проверь длительность.')
  if(action==='/api/picks'&&Number.isInteger(count)&&count>=1&&count<=5&&body.duration>0&&body.duration<1000000)
   return json(await picks(id,body))
  if(action==='/api/media'&&Number.isFinite(start)&&start>=0&&start<1000000)return await media(id,start,length,[360,480].includes(quality)?quality:720,body.pack===true)
  return json({detail:'Проверь параметры клипа.'},400)
 }catch(e){return json({detail:/[а-я]/i.test(e.message)?e.message:'Twitch временно не отвечает. Повтори попытку.'},502)}
}
function studioResponse(req,game){
 const path=new URL(req.url).pathname
 if(path==='/'||path==='/index.html')return new Response(HTML.replace('__GAME__',game),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
 if(path.startsWith('/api/'))return route(req)
 return new Response(null,{status:404})
}
export default {async fetch(req,env){
 try{return await accessGate(req,env,studioResponse,GATE_HTML)}
 catch{return json({detail:'Не удалось проверить доступ. Повтори попытку.'},503)}
}}
