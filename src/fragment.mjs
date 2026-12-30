import * as mb from './vendor/mediabunny.mjs'

// Worker URLs come only from validated player responses. The optional
// direct MP4 field runs in the browser with CORS and no credentials.
async function inputFor(format,budget){
 const pageSize=1024*1024,cache=new Map()
 let size
 async function page(index){
  if(cache.has(index))return cache.get(index)
  const task=(async()=>{
   const start=index*pageSize,end=Math.min(start+pageSize,size??Infinity)-1
   if(++budget.requests>40)throw Error('range limit')
   const timeout=AbortSignal.timeout(18000)
   const signal=format.signal?(AbortSignal.any?AbortSignal.any([format.signal,timeout]):format.signal):timeout
   const opts={redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal}
   const res=await fetch(format.url,{...opts,headers:{Range:'bytes='+start+'-'+end}})
   let range=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('content-range')||'')
   const n=Number(res.headers.get('content-length'))
   // A CORS response can hide Content-Range. Read length separately.
   if(format.signal&&res.status===206&&!range&&n>0){
    if(!size){
     const head=await fetch(format.url,{...opts,method:'HEAD'})
     if(head.ok)size=Number(head.headers.get('content-length'))
    }
    if(size)range=['',start,start+n-1,size]
   }
   const whole=res.status===200&&start===0&&n>0&&n<=pageSize
   const total=whole?n:Number(range?.[3])
   const stop=Math.min(end+1,total)
   if(!/^(?:video|audio)\/mp4\b/i.test(res.headers.get('content-type')||'')||
     (!whole&&(res.status!==206||!range||+range[1]!==start||+range[2]!==stop-1))||
     !Number.isSafeInteger(total)||total<=start||size&&size!==total||n&&n!==stop-start){
    await res.body?.cancel()
    throw Error('range unavailable')
   }
   size=total
   const bytes=new Uint8Array(stop-start),reader=res.body.getReader()
   let pos=0
   try{
    while(true){
     const {value,done}=await reader.read()
     if(done)break
     bytes.set(value,pos);pos+=value.length
    }
   }finally{await reader.cancel().catch(()=>{})}
   if(pos!==bytes.length)throw Error('incomplete range')
   return bytes
  })()
  cache.set(index,task)
  if(cache.size>4)cache.delete(cache.keys().next().value)
  return task
 }
 await page(0)
 const source=new mb.CustomSource({getSize:()=>size,maxCacheSize:2*pageSize,prefetchProfile:'fileSystem',
  async read(start,end){
   if(end-start>8*pageSize)throw Error('large read')
   const data=new Uint8Array(end-start)
   for(let p=start;p<end;){
    const block=await page(Math.floor(p/pageSize)),offset=p%pageSize
    const part=block.subarray(offset,offset+end-p)
    data.set(part,p-start);p+=part.length
   }
   return data
  }
 })
 return new mb.Input({formats:[mb.MP4],source})
}

// Copy encoded AVC and AAC without a codec or a frame buffer on the worker.
// Include the previous keyframe. The editor removes this lead-in at export.
export async function makeFragment(format,start,length){
 const budget={requests:0}
 const input=await inputFor(format,budget)
 let sound,output
 try{
  sound=format.sound?await inputFor(format.sound,budget):input
  const video=await input.getPrimaryVideoTrack(),audio=await sound.getPrimaryAudioTrack()
  if(!video||!audio||await video.getCodec()!=='avc'||await audio.getCodec()!=='aac')throw Error('tracks')
  const vs=new mb.EncodedPacketSink(video),as=new mb.EncodedPacketSink(audio)
  const origin=Math.min(await video.getFirstTimestamp(),await audio.getFirstTimestamp())
  const targetTime=origin+start,until=targetTime+length+.4
  const key=await vs.getKeyPacket(targetTime)||await vs.getFirstKeyPacket()
  if(!key||targetTime-key.timestamp>15||key.timestamp-targetTime>.5)throw Error('keyframe')
  const first=await as.getPacket(key.timestamp)||await as.getFirstPacket()
  if(!first||Math.abs(first.timestamp-key.timestamp)>.6)throw Error('audio')
  const base=Math.min(first.timestamp,key.timestamp)
  const target=new mb.BufferTarget()
  output=new mb.Output({target,format:new mb.Mp4OutputFormat({fastStart:false})})
  const v=new mb.EncodedVideoPacketSource('avc'),a=new mb.EncodedAudioPacketSource('aac')
  output.addVideoTrack(v);output.addAudioTrack(a)
  await output.start()
  let bytes=0
  async function copy(sink,from,to,track){
   let config={decoderConfig:await track.getDecoderConfig()},last=-Infinity
   for await(const packet of sink.packets(from)){
    if(packet.timestamp>=until)break
    bytes+=packet.data.byteLength
    if(bytes>22*1024*1024)throw Error('size')
    await to.add(packet.clone({timestamp:packet.timestamp-base}),config)
    config=undefined
    last=Math.max(last,packet.timestamp+packet.duration)
   }
   if(last<=targetTime+.1)throw Error('empty')
   to.close()
   return last
  }
  const ends=await Promise.all([copy(vs,key,v,video),copy(as,first,a,audio)])
  if(Math.abs(ends[0]-ends[1])>.55)throw Error('incomplete')
  await output.finalize()
  return {data:target.buffer,offset:Math.max(0,targetTime-base)}
 }finally{
  if(output?.state==='started')await output.cancel().catch(()=>{})
  input.dispose();if(sound&&sound!==input)sound.dispose()
 }
}

// Twitch TS packets already contain AVC/AAC. Move them to a seekable
// container with a common timeline without decoding either track.
export async function packTwitch(bytes){
 const input=new mb.Input({formats:[mb.MPEG_TS],source:new mb.BufferSource(bytes)})
 const target=new mb.BufferTarget()
 const output=new mb.Output({format:new mb.Mp4OutputFormat({fastStart:false}),target})
 try{
  const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
  if(!video)throw Error('missing video')
  const task=await mb.Conversion.init({input,output,tracks:'primary',copy:{mode:'forced',shiftTolerance:Infinity}})
  if(!task.isValid||!task.utilizedTracks.includes(video)||audio&&!task.utilizedTracks.includes(audio))throw Error('unsupported')
  await task.execute()
  if(!target.buffer?.byteLength)throw Error('empty')
  return target.buffer
 }finally{input.dispose()}
}
