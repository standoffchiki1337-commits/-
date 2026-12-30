'use strict';
let bunny,adFile=null,pausedAt=0
async function mediaTools(){return bunny??=await import('/mediabunny.mjs')}
function interrupted(){if(cancel||controller?.signal.aborted)throw Error('Отменено')}
async function readMedia(blob){
 const m=await mediaTools(),input=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(blob)})
 try{
  const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
  if(!video)throw Error('Видео не найдено')
  const first=await video.getFirstTimestamp()
  const origin=Math.min(first,audio?await audio.getFirstTimestamp():first)
  return {input,video,audio,first,origin,blob}
 }catch(e){input.dispose();throw e}
}
// Place decoded blocks on the same clock as presentation timestamps, preserving gaps.
async function audioSlice(source,blob,start,len,rate=48000,channels=2){
 const result=new AudioBuffer({length:Math.ceil(len*rate),numberOfChannels:channels,sampleRate:rate})
 function insert(buffer,offset){
  const dst=Array.from({length:channels},(_,i)=>result.getChannelData(i))
  const src=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i))
  const at=Math.round(offset*rate),size=Math.round(buffer.length*rate/buffer.sampleRate)
  for(let i=Math.max(0,-at);i<Math.min(size,result.length-at);i++){
   const j=Math.min(buffer.length-1,Math.floor(i*buffer.sampleRate/rate))
   const a=src[0][j],b=src[1]?.[j]??a
   dst[0][at+i]=channels===1?(a+b)*.5:a
   if(channels===2)dst[1][at+i]=b
  }
 }
 if(source&&!source.audio)return result
 try{
  if(source?.audio&&await source.audio.canDecode()){
   const m=await mediaTools(),sink=new m.AudioBufferSink(source.audio),base=source.origin+start
   for await(const part of sink.buffers(base,base+len)){
    interrupted();insert(part.buffer,part.timestamp-base)
   }
   return result
  }
 }catch{interrupted()}
 if(blob.size>135*1048576)throw Error('Для этой записи выбери файл поменьше или обнови браузер.')
 const offline=new OfflineAudioContext(channels,1,rate)
 let decoded
 try{decoded=await offline.decodeAudioData(await blob.arrayBuffer())}
 catch{throw Error('Не удалось прочитать звук. Попробуй MP4 со звуком AAC.')}
 insert(decoded,-start)
 return result
}
function mixSlice(main,commercial,events,from,frames){
 const rate=48000
 const audio=new AudioBuffer({numberOfChannels:2,length:frames,sampleRate:rate})
 const a=audio.getChannelData(0),b=audio.getChannelData(1)
 const get=buf=>buf?[buf.getChannelData(0),buf.getChannelData(1)]:null
 const content=get(main),ad=get(commercial)
 // Copy whole audio ranges, splitting at the exact sample of each ad
 // boundary. No transient arrays or timeline lookup per PCM sample.
 let cursor=from,shift=0
 function copy(src,origin,end){
  const limit=Math.min(from+frames,end)
  if(cursor>=limit)return
  if(src){
   const begin=cursor-origin,stop=limit-origin
   a.set(src[0].subarray(begin,stop),cursor-from)
   b.set(src[1].subarray(begin,stop),cursor-from)
  }
  cursor=limit
 }
 for(const cut of plan.cuts){
  const when=Math.round((cut+shift)*rate)
  copy(content,Math.round(shift*rate),when)
  shift+=plan.hold
  copy(ad,when,Math.round((cut+shift)*rate))
  if(cursor>=from+frames)break
 }
 copy(content,Math.round(shift*rate),from+frames)
 for(const {when,broken} of events){
  const start=Math.round(when*rate)-from,span=broken?.29:.12
  for(let j=Math.max(0,-start);j<Math.min(frames-start,span*rate);j++){
   const dt=j/rate
   const x=.078*Math.exp(-7*dt/span)*Math.sin(2*Math.PI*dt*(broken?815+Math.min(220,dt*2700):465-Math.min(82,dt*1100)))
   a[start+j]+=x;b[start+j]+=x
  }
 }
 return audio
}
// Request one frozen source frame for an entire ad, even for long inserts.
// Repeated timestamp queries would queue hundreds of clones of that frame.
function frameSchedule(total){
 const stamps=[],unique=[]
 let last=-1
 for(let k=0;k<total;k++){
  const [t,a]=at(k/30),advance=t!==last
  stamps.push({t,a,advance})
  if(advance)unique.push(t)
  last=t
 }
 return {stamps,unique}
}
async function encodeFrames(source,banner,main,commercial,i){
 const m=await mediaTools()
 const videoOpts={width:canvas.width,height:canvas.height,bitrate:videoRate()}
 const audioOpts={numberOfChannels:2,sampleRate:48000,bitrate:160000}
 let pair
 for(const [vc,ac] of [['avc','aac'],['vp9','opus'],['vp8','opus']]){
  if(await bounded(m.canEncodeVideo(vc,videoOpts))&&await bounded(m.canEncodeAudio(ac,audioOpts))){pair=[vc,ac];break}
 }
 if(!pair||!await bounded(source.video.canDecode())||banner&&!await bounded(banner.video.canDecode()))throw Error('Кодек не поддерживается')
 const mp4=pair[0]==='avc',ext=mp4?'mp4':'webm'
 const {target,finish}=clipTarget(m)
 const output=new m.Output({format:mp4?new m.Mp4OutputFormat({fastStart:false}):new m.WebMOutputFormat(),target})
 const picture=new m.CanvasSource(canvas,{codec:pair[0],bitrate:videoOpts.bitrate,keyFrameInterval:2})
 const track=new m.AudioBufferSource({codec:pair[1],bitrate:audioOpts.bitrate})
 output.addVideoTrack(picture,{frameRate:30});output.addAudioTrack(track)
 const frames=Math.ceil(plan.total*30-1e-6)
 const {stamps,unique}=frameSchedule(frames)
 const sink=new m.VideoSampleSink(source.video)
 const list=sink.samplesAtTimestamps(unique.map(t=>Math.max(source.first,source.origin+plan.start+t)))
 const adSink=banner?new m.VideoSampleSink(banner.video):null
 let adList,previous=-1,from=0,events=[],frame,adFrame
 ring=makeGame(plan.game,broken=>{if($('sfx').checked)events.push({when:pos,broken})})
 try{
  await bounded(output.start())
  for(let k=0;k<frames;k++){
   interrupted()
   pos=k/30
   const {t,a,advance}=stamps[k]
   if(advance){
    frame?.close();frame=null
    frame=(await bounded(list.next())).value
    if(!frame)throw Error('Нет кадра')
   }
   let overlay=plan.banner
   if(adSink&&a>=0){
    if(previous<0){
     const targets=[]
     for(let q=k;q<frames&&stamps[q].a>=0;q++)targets.push(Math.max(banner.first,banner.origin+stamps[q].a))
     adList=adSink.samplesAtTimestamps(targets)
    }
    adFrame=(await bounded(adList.next())).value;overlay=adFrame
    if(!overlay)throw Error('Нет кадра рекламы')
   }else if(previous>=0){if(adList)await bounded(adList.return());adList=null}
   previous=a
   draw(t,a,frame,overlay)
   adFrame?.close();adFrame=null
   if(stamps[k+1]?.advance!==false){frame.close();frame=null}
   await bounded(picture.add(pos,1/30))
   if(k%6===5||k===frames-1){
    const until=(k+1)*1600
    await bounded(track.add(mixSlice(main,commercial,events,from,until-from)))
    from=until;events=events.filter(e=>e.when+.3>pos)
    if(lightMode()&&k%30===29)await new Promise(r=>setTimeout(r,0))
    updateBar()
    const ratio=(k+1)/frames,target=selectedTarget
    $('progress').value=target?.total ? .15+.85*(target.i+ratio)/target.total:ratio
    status('Монтаж · клип '+(i+1)+' · '+Math.floor(100*ratio)+'%')
   }
  }
  status('Сохраняю клип '+(i+1)+'…')
  await bounded(output.finalize())
  interrupted()
  const blob=finish('video/'+ext)
  if(!blob.size)throw Error('Пустой файл')
  download('Скачать клип '+(i+1)+' · '+ext.toUpperCase()+' · '+(blob.size/1048576).toFixed(1)+' МБ',blob,'Clip_by_Artik_'+(i+1)+'.'+ext)
 }finally{
  frame?.close();adFrame?.close()
  const cleanup=[list.return(),adList?.return()]
  if(output.state==='started')cleanup.push(output.cancel())
  await bounded(Promise.allSettled(cleanup),1000).catch(()=>{})
 }
}
async function exportOne(start,i,blob=file,pick={start}){
 plan=makePlan(start);pos=0;currentText=null
 let source,banner,main,commercial
 try{
  status('Подготавливаю клип '+(i+1)+'…')
  const compat=exportWidth()===540&&window.MediaRecorder&&canvas.captureStream
  try{
   if(!compat||$('subs').checked&&!skipSpeech)source=await bounded(readMedia(blob))
  }catch{interrupted()}
  if(compat&&source&&!source.audio){source.input.dispose();source=null}
  await prepareText(pick,i,async()=>{
   const speech=await bounded(audioSlice(source,blob,start,plan.len,16000,1))
   if(compat){source?.input.dispose();source=null}
   return speech.getChannelData(0).slice()
  })
  interrupted()
  try{
   if(compat||!source)throw Error('Совместимый режим')
   status('Подготавливаю звук…')
   main=await bounded(audioSlice(source,blob,start,plan.len))
   if(plan.banner===av){
    banner=await bounded(readMedia(adFile))
    commercial=await bounded(audioSlice(banner,adFile,0,plan.hold))
   }
   interrupted()
   await encodeFrames(source,banner,main,commercial,i)
  }catch{
   interrupted()
   source?.input.dispose();banner?.input.dispose()
   source=banner=main=commercial=null
   if(!window.MediaRecorder||!canvas.captureStream)throw Error('Обнови Safari или Chrome для экспорта.')
   if(lightMode()&&exportWidth()!==540){
    chooseSize(540);sizeForExport()
    const note=document.createElement('small')
    note.textContent='Для продолжения монтажа включён совместимый режим 540p.'
    $('results').append(note)
   }
   status('Запись в реальном времени · оставь вкладку открытой.')
   while(document.hidden&&!cancel)await new Promise(r=>setTimeout(r,300))
   interrupted()
   if(web&&v.readyState<2){
    v.preload='auto'
    const ready=wait(v,'loadeddata',30000)
    if(v.networkState!==2)v.load()
    await ready
   }
   interrupted()
   await bounded(sound(),8000,'Не удалось включить звук. Нажми «Создать нарезку» ещё раз.')
   await recordOne(start,i)
  }
  if(!cancel)offerCaptions(i)
 }finally{
  source?.input.dispose();banner?.input.dispose()
 }
}
