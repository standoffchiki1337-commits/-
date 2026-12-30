'use strict';
// The VOD's fragment timestamps refer to a long-running stream.
// Rebase both tracks to a shared origin without re-encoding the source.
function normalizeMP4(array){
 const view=new DataView(array),n=view.byteLength
 function boxes(a,b){
  const list=[]
  while(a+8<=b){
   let size=view.getUint32(a),header=8
   const name=String.fromCharCode(...new Uint8Array(array,a+4,4))
   if(size===1){size=Number(view.getBigUint64(a+8));header=16}
   if(size===0)size=b-a
   if(size<header||a+size>b)throw Error('Twitch прервал передачу фрагмента. Повтори попытку.')
   list.push({name,from:a,a:a+header,b:a+size});a+=size
  }
  return list
 }
 const inside=(p,t)=>boxes(p.a,p.b).filter(x=>x.name===t)
 const all=boxes(0,n),moov=all.find(x=>x.name==='moov')
 if(!moov)throw Error('Не удалось прочитать фрагмент Twitch.')
 const tracks=new Map()
 for(const trak of inside(moov,'trak')){
  const tk=inside(trak,'tkhd')[0],md=inside(inside(trak,'mdia')[0],'mdhd')[0]
  const read=p=>view.getUint32(p.a+(view.getUint8(p.a)===1?20:12))
  tracks.set(read(tk),{scale:read(md),prev:0,carry:0})
 }
 const times=[];let origin=Infinity,idx=0
 for(const frag of all.filter(x=>x.name==='moof')){
  const mf=inside(frag,'mfhd')[0]
  if(mf)view.setUint32(mf.a+4,++idx)
  for(const traf of inside(frag,'traf')){
   const tf=inside(traf,'tfhd')[0],dt=inside(traf,'tfdt')[0]
   if(!dt||!tf)continue
   const tr=tracks.get(view.getUint32(tf.a+4))
   if(!tr?.scale)throw Error('Неизвестный формат звука или видео.')
   const wide=view.getUint8(dt.a)===1,at=dt.a+4
   const raw=wide?Number(view.getBigUint64(at)):view.getUint32(at)
   if(!wide&&raw<tr.prev-0x80000000)tr.carry+=0x100000000
   tr.prev=raw
   const time=raw+tr.carry
   origin=Math.min(origin,time/tr.scale)
   times.push({at,wide,time,scale:tr.scale})
  }
 }
 if(!times.length)throw Error('В загруженной записи нет видеокадров.')
 for(const {at,wide,time,scale} of times){
  const t=Math.max(0,Math.round(time-origin*scale))
  if(wide)view.setBigUint64(at,BigInt(t));else view.setUint32(at,t)
 }
 // Discard event boxes and obsolete indices with timestamps from the full archive.
 const output=all.filter(x=>['ftyp','moov','moof','mdat'].includes(x.name))
 return new Blob(output.map(x=>new Uint8Array(array,x.from,x.b-x.from)),{type:'video/mp4'})
}

// A TS playlist has no EXT-X-MAP. Keep both tracks on the same timeline
// while moving the original AVC/AAC packets into a seekable MP4 for Safari.
async function remuxTransportStream(blob,signal){
 const m=await mediaTools()
 const input=new m.Input({formats:[m.MPEG_TS],source:new m.BlobSource(blob)})
 const {target,finish}=clipTarget(m)
 const output=new m.Output({format:new m.Mp4OutputFormat({fastStart:false}),target})
 let task
 function abort(){if(task?.state==='executing')task.cancel().catch(()=>{})}
 try{
  signal.throwIfAborted()
  const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
  if(!video)throw Error('missing video')
  task=await m.Conversion.init({input,output,tracks:'primary',copy:{mode:'forced',shiftTolerance:Infinity}})
  if(!task.isValid||!task.utilizedTracks.includes(video)||(audio&&!task.utilizedTracks.includes(audio)))throw Error('unsupported track')
  signal.throwIfAborted()
  signal.addEventListener('abort',abort,{once:true})
  await task.execute()
  signal.throwIfAborted()
  const blob=finish('video/mp4')
  if(!blob.size)throw Error('empty result')
  return blob
 }catch(e){
  signal.throwIfAborted()
  throw Error('Не удалось собрать дорожки Twitch в MP4. Попробуй сдвинуть начало клипа на 10 секунд.',{cause:e})
 }finally{
  signal.removeEventListener('abort',abort)
  input.dispose()
 }
}

// Stream completed blocks into immutable Blobs. The muxer can seek backwards
// to patch a header without growing or copying an ArrayBuffer for the whole movie.
function clipTarget(m){
 const size=512*1024,pages=new Map()
 let length=0
 function write({position,data}){
  let at=0
  while(at<data.byteLength){
   const index=Math.floor(position/size),offset=position%size
   const take=Math.min(size-offset,data.byteLength-at)
   const prev=pages.get(index)||new Blob()
   const pieces=[prev.slice(0,offset)]
   if(prev.size<offset)pieces.push(new Uint8Array(offset-prev.size))
   pieces.push(data.subarray(at,at+take))
   if(prev.size>offset+take)pieces.push(prev.slice(offset+take))
   pages.set(index,new Blob(pieces))
   position+=take;at+=take
  }
  length=Math.max(length,position)
 }
 const target=new m.StreamTarget(new WritableStream({write}),{chunked:true,chunkSize:size})
 function finish(type){
  const blocks=[]
  for(let i=0;i*size<length;i++){
   const page=pages.get(i),required=Math.min(size,length-i*size)
   if(page)blocks.push(page)
   if((page?.size||0)<required)blocks.push(new Uint8Array(required-(page?.size||0)))
  }
  pages.clear()
  return new Blob(blocks,{type})
 }
 return {target,finish}
}
