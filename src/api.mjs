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
async function gql(query,ms=17000){
 const r=await request('https://gql.twitch.tv/gql',{method:'POST',headers:{'Client-ID':'ue6666qo983tsx6so1t0vnawi233wa','Content-Type':'application/json'},body:JSON.stringify({query})},ms)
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
// A viewer clip is an interval. Its upload time and a delayed chat response
// are both poor proxies for the beginning of a scene.
async function clips(id,deadline){
 let after=''
 const found=new Map()
 for(let i=0;i<8&&Date.now()<deadline;i++){
  const d=await gql('{video(id:"'+id+'"){clips(first:100'+(after?',after:'+JSON.stringify(after):'')+'){pageInfo{hasNextPage} edges{cursor node{title viewCount durationSeconds videoOffsetSeconds}}}}}',Math.min(4500,deadline-Date.now())).catch(()=>null)
  const page=d?.video?.clips
  if(!page?.edges?.length)break
  for(const {node:x,cursor} of page.edges){
   if(!Number.isFinite(x?.videoOffsetSeconds)||x.videoOffsetSeconds<0)continue
   const start=x.videoOffsetSeconds,span=clamp(Number(x.durationSeconds)||20,1,90)
   const title=(x.title||'').slice(0,120),views=Math.max(0,Number(x.viewCount)||0)
   found.set(cursor||[start,span,title].join('|'),{start,end:start+span,title,views})
  }
  const cursor=page.edges.at(-1)?.cursor
  if(!page.pageInfo?.hasNextPage||!cursor||cursor===after)break
  after=cursor
 }
 return [...found.values()]
}
const cues=[
 /ссор|срач|спор|драк|агрится|бесит|обид|наезд|орал|ор[её]т|руг[а-я]|токсик|хейт|конфликт|заткнись|скандал|разнос|взорвалс|послал|душнил|осужда|бань|мут[аи]|зли[тш]|сварк|суперечк/iu,
 /[ахпфы]{4,}|(?:ha){2,}|(?:ah){2,}|[зхвъыафэщжпьі]{7,}|lol|хах|кек|рж[уа]|сме[хш]|угар|рофл|шутк|прикол|ору|клоун|xdd|lmao|kekw|lul|😂|🤣|мем|умор|кринж|смі[хш]|регочу/iu,
 /чтоо|(?<![а-яё])ого+(?![а-яё])|шок|афиг|офиг|охуе|жесть|чего|неожидан|ужас|капец|сюрприз|удив|реакци|вау|красав|найс|жёстк|жестк|побед|страш|wow|pog|😱|[!?]{2,}|^w{3,}$|що+\?/iu
]
const labels=['Спор','Юмор','Реакция']
function matches(text){return cues.map(c=>Number(c.test(text)))}
function clipGroups(all,topic,duration){
 const groups=[]
 for(const x of all.filter(x=>x.start<duration).sort((a,b)=>a.end-b.end)){
  const t=Math.min(duration-1,x.end)
  let g=groups.at(-1)
  if(!g||t-g.first>24){
   g={first:t,items:[],votes:[0,0,0],views:0,title:'',titles:new Set()}
   groups.push(g)
  }
  if(!g.items.length||x.views>g.views){g.title=x.title;g.views=x.views}
  g.items.push(x)
  if(!g.titles.has(x.title.toLowerCase())){
   g.titles.add(x.title.toLowerCase())
   matches(x.title).forEach((v,j)=>g.votes[j]+=v)
  }
 }
 for(const g of groups){
  const median=values=>values.sort((a,b)=>a-b)[Math.floor((values.length-1)/2)]
  g.start=median(g.items.map(x=>x.start))
  g.end=Math.min(duration-1,median(g.items.map(x=>x.end)))
  g.t=Math.max(g.start,g.end-Math.min(8,(g.end-g.start)*.22))
  const votes=topic<0?Math.max(...g.votes):g.votes[topic]
  g.base=1+Math.min(4,Math.log1p(g.views)*.55)+Math.log1p(g.items.length-1)*2.1+
   Math.min(2,votes)*(topic<0 ? .65 : 2.4)
  if(/реклам|розыгрыш|промокод|^!|https?:|начало стрима|конец стрима/iu.test(g.title))g.base*=.28
 }
 return groups.sort((a,b)=>b.base-a.base)
}
// Several offsets per candidate are essential on busy channels where a page
// may cover only a few seconds. Retain one copy per message across overlaps.
async function chatPages(id,offsets,until,messages=new Map()){
 let next=0
 async function worker(){
  while(next<offsets.length&&Date.now()<until){
   const slice=offsets.slice(next,next+4);next+=slice.length
   const fields=slice.map((t,i)=>'p'+i+':comments(contentOffsetSeconds:'+t+'){edges{node{id contentOffsetSeconds commenter{id} message{fragments{text}}}}}')
   const data=await gql('{video(id:"'+id+'"){'+fields.join(' ')+'}}',Math.min(4500,until-Date.now())).catch(()=>null)
   if(!data?.video)continue
   for(let i=0;i<slice.length;i++){
    for(const {node:m} of data.video['p'+i]?.edges||[]){
     const t=m?.contentOffsetSeconds
     if(!Number.isFinite(t)||t<slice[i]-2||t>slice[i]+52)continue
     const text=(m.message?.fragments||[]).map(f=>f.text).join('').toLowerCase().trim().slice(0,160)
     if(!text||/^!|https?:\/\/|www\.|промокод|подписался на канал|подарил подписк/iu.test(text))continue
     const key=m.id||[t,m.commenter?.id,text].join(':')
     if(!messages.has(key))messages.set(key,{t,who:m.commenter?.id||key,text,hits:matches(text)})
    }
   }
  }
 }
 await Promise.all([worker(),worker(),worker()])
 return [...messages.values()].sort((a,b)=>a.t-b.t)
}
// Compare a short reaction window with the preceding local activity, not
// absolute chat speed alone. Repeated messages from one viewer count once.
function chatWaves(messages,topic,duration){
 const waves=[]
 let left=0,prior=0,right=0
 for(let a=0;a<messages.length;){
  const t=Math.floor(messages[a].t)
  while(a<messages.length&&messages[a].t<t+1)a++
  if(t>=duration)break
  while(messages[prior]?.t<t-24)prior++
  while(messages[left]?.t<t)left++
  while(right<messages.length&&messages[right].t<t+8)right++
  const viewers=new Map(),copies=new Map()
  for(let i=left;i<right;i++){
   const m=messages[i]
   const old=viewers.get(m.who)
   if(old){for(let j=0;j<3;j++)old.hits[j]|=m.hits[j];continue}
   const repeats=copies.get(m.text)||0
   copies.set(m.text,repeats+1)
   if(repeats>=(m.hits.some(Boolean)?10:3))continue
   viewers.set(m.who,{t:m.t,hits:[...m.hits]})
  }
  const size=viewers.size
  if(size<3)continue
  const audience=[...viewers.values()]
  const prev=new Set(messages.slice(prior,left).map(m=>m.who)).size/3
  const rates=labels.map((_,j)=>audience.reduce((z,m)=>z+m.hits[j],0))
  const best=rates.indexOf(Math.max(...rates))
  const idx=topic>=0&&rates[topic]>=2?topic:best
  const reactions=rates[idx],ratio=reactions/size
  // Missing history at a sample boundary is not evidence of a sudden spike.
  const comparable=left-prior>=3&&messages[prior].t<=t-10
  const rise=comparable?Math.min(5,(size+2)/(prev+2)):1
  if(reactions<2&&(size<7||rise<1.7))continue
  if(reactions>=2&&ratio<.08&&rise<1.6)continue
  const active=reactions>=2?audience.filter(x=>x.hits[idx]):audience
  const peak=active[Math.floor(active.length*.5)].t
  if(peak>=duration)continue
  const score=Math.log1p(size)*.88+Math.log1p(reactions)*2.5+
    ratio*Math.min(3,reactions*.65)+Math.log(Math.max(.5,rise))*1.55+
    (topic<0?0:idx===topic&&reactions>=2?3.5:-2)
  waves.push({t:peak,first:active[0].t,last:active.at(-1).t,idx,score,size,reactions})
 }
 return waves
}
function rankTwitch(all,messages,{duration,length,count,focus}){
 const topic=['fight','fun','wow'].indexOf(focus)
 const groups=clipGroups(all,topic,duration)
 const waves=chatWaves(messages,topic,duration)
 const candidates=[]
 for(const w of waves){
  const g=groups.find(g=>w.t>=g.start-10&&w.t<=g.end+12&&Math.abs(g.t-w.t)<=38)
  const score=w.score+(g?g.base*.74:0)+(topic>=0&&g?.votes[topic]?1.8:0)
  candidates.push({w,g,score,peak:w.t,reason:w.reactions>=2?labels[w.idx]:'Всплеск чата'})
 }
 for(const g of groups){
  if(waves.some(w=>w.t>=g.start-10&&w.t<=g.end+12&&Math.abs(g.t-w.t)<=38))continue
  const idx=topic<0?g.votes.indexOf(Math.max(...g.votes)):topic
  candidates.push({g,score:g.base,peak:g.t,reason:g.votes[idx]?labels[idx]:'Клип зрителей'})
 }
 const chosen=[]
 const limit=Math.max(0,Math.floor(duration-length))
 for(const item of candidates.sort((a,b)=>b.score-a.score||a.peak-b.peak)){
  const {w,g,peak,reason}=item
  // Follow the same wave backwards to its first burst. Keep the payoff
  // and a short reaction tail even if the viewer selected a short clip.
  let onset=peak
  if(w){
   onset=w.first
   for(const earlier of waves.filter(v=>v.idx===w.idx&&v.t<peak&&v.t>=peak-Math.min(26,length*.45)&&v.reactions>=2).sort((a,b)=>b.t-a.t)){
    if(earlier.last>=onset-7)onset=Math.min(onset,earlier.first)
   }
  }
  const tail=clamp(length*.17,2,12)
  const before=clamp(length*.72+Math.min(length*.12,(peak-onset)*.48),length*.68,length-tail)
  let start=peak-before
  if(g&&g.start<peak&&peak-g.start<length)start=Math.min(start,g.start-Math.min(4,length*.08))
  const firstPossible=peak-length+Math.max(1.5,tail*.75)
  start=clamp(Math.round(Math.max(firstPossible,start)),0,limit)
  if(chosen.some(x=>Math.abs(x.start-start)<length||Math.abs(x.peak-peak)<Math.max(28,length*.9)))continue
  chosen.push({start,peak:Math.floor(peak),clipTitle:g?.title||'',reason,views:g?.views||0,messages:w?.size||0,clips:g?.items.length||0})
  if(chosen.length===count)break
 }
 return {chosen,analyzed:all.length,samples:messages.length}
}
async function picks(id,cfg){
 const {duration,focus}=cfg
 const now=Date.now(),deadline=now+25500
 const all=await clips(id,now+9000)
 const groups=clipGroups(all,['fight','fun','wow'].indexOf(focus),duration)
 const offsets=[]
 function sample(x){
  const t=clamp(Math.floor(x),0,Math.max(0,duration-1))
  if(offsets.every(s=>Math.abs(s-t)>=7))offsets.push(t)
 }
 // Probe before and around viewer clips, including late clips of the same
 // incident. Also sample the rest of the broadcast for un-clipped events.
 for(const g of groups.slice(0,16)){sample(g.t-10);sample(g.t-38)}
 for(const g of groups.slice(0,8)){sample(g.t-23);sample(g.t+2)}
 const n=groups.length?20:64
 for(let i=0;i<n;i++)sample(duration*(i+.35)/n-12)
 const collected=new Map()
 const messages=await chatPages(id,offsets,Math.min(deadline,now+21000),collected)
 // Fill missing context around shortlisted peaks. In dense chats the
 // first page can stop in the middle of a reaction.
 const initial=rankTwitch(all,messages,cfg)
 if(!initial.chosen.length||Date.now()+500>=deadline)return initial
 const original=offsets.length
 for(const x of initial.chosen){
  for(const delta of [-25,-13,-4,4]){
   const t=x.peak+delta
   if(!messages.some(m=>m.t>=t&&m.t<t+5))sample(t)
  }
 }
 if(offsets.length===original)return initial
 return rankTwitch(all,await chatPages(id,offsets.slice(original),deadline,collected),cfg)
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
  if(action==='/api/picks'&&Number.isInteger(count)&&count>=1&&count<=5&&Number.isFinite(body.duration)&&body.duration>0&&body.duration<1000000)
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
