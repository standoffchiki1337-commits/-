import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {route} from '../src/api.mjs'
import * as media from '../src/vendor/mediabunny.mjs'

const remux=new Function('mediaTools',readFileSync(new URL('../src/mp4.js',import.meta.url),'utf8')+'\nreturn remuxTransportStream')(async()=>media)

for(const ts of [true,false]){
 test('Twitch selection and offset for '+(ts?'MPEG-TS':'fMP4'),async t=>{
  const ext=ts?'ts':'mp4'
  const requested=[]
  t.mock.method(globalThis,'fetch',async url=>{
   const {hostname,pathname}=new URL(url)
   if(hostname==='gql.twitch.tv')return Response.json({data:{videoPlaybackAccessToken:{value:'test',signature:'test'}}})
   if(hostname==='usher.ttvnw.net')return new Response('#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1280x720\nhttps://example.ttvnw.net/main.m3u8')
   if(pathname==='/main.m3u8')return new Response(['#EXTM3U',ts?'':'#EXT-X-MAP:URI="init.mp4"',...['0','1','2-muted','3'].map(n=>'#EXTINF:10.000,\n'+n+'.'+ext)].join('\n'))
   requested.push(pathname)
   return new Response('test')
  })
  const response=await route(new Request('https://test.invalid/api/media',{method:'POST',headers:{'X-ClipRing':'1'},body:JSON.stringify({id:'1',start:13.5,length:10,quality:720})}))
  assert.equal(response.status,200)
  await response.arrayBuffer()
  assert.equal(response.headers.get('x-offset'),'3.5')
  assert.equal(response.headers.get('x-format'),ts?'ts':'fmp4')
  assert.equal(response.headers.get('x-parts'),'2')
  assert.equal(response.headers.get('x-muted'),'true')
  assert.deepEqual(requested,[...ts?[]:['/init.mp4'],'/1.'+ext,'/2-muted.'+ext])
 })
}
test('copy TS with a nonzero clock to seekable MP4 without dropping AAC or changing sync',async()=>{
 const data=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:size=192x108:rate=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','2','-output_ts_offset','2050','-c:v','libx264','-c:a','aac','-f','mpegts','pipe:1'])
 const original=new Blob([data])
 const result=await remux(original,new AbortController().signal)
 const inputs=[original,result].map(blob=>new media.Input({formats:media.ALL_FORMATS,source:new media.BlobSource(blob)}))
 try{
  const [before,after]=await Promise.all(inputs.map(async input=>{
   const v=await input.getPrimaryVideoTrack(),a=await input.getPrimaryAudioTrack()
   assert.equal(await v.getCodec(),'avc')
   assert.equal(await a.getCodec(),'aac')
   return [await v.getFirstTimestamp(),await a.getFirstTimestamp()]
  }))
  assert.ok(Math.min(...before)>2000)
  assert.ok(Math.abs(Math.min(...after))<.001)
  assert.ok(Math.abs((after[0]-after[1])-(before[0]-before[1]))<.001)
  assert.ok(Math.abs(await inputs[1].computeDuration()-2)<.05)
 }finally{inputs.forEach(i=>i.dispose())}
})
test('Mobile Twitch request returns a ready MP4 and keeps both tracks in sync',async t=>{
 const data=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=30','-f','lavfi','-i','sine=frequency=550','-t','10','-output_ts_offset','5300','-c:v','libx264','-c:a','aac','-f','mpegts','pipe:1'],{maxBuffer:8000000})
 t.mock.method(globalThis,'fetch',async url=>{
  const {hostname,pathname}=new URL(url)
  if(hostname==='gql.twitch.tv')return Response.json({data:{videoPlaybackAccessToken:{value:'test',signature:'test'}}})
  if(hostname==='usher.ttvnw.net')return new Response('#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=640x360\nhttps://example.ttvnw.net/main.m3u8')
  if(pathname==='/main.m3u8')return new Response('#EXTM3U\n#EXTINF:10.000,\n0.ts')
  return new Response(data)
 })
 const built=await import('../dist/server/index.js')
 const res=await built.route(new Request('https://test.invalid/api/media',{method:'POST',headers:{'X-ClipRing':'1'},body:JSON.stringify({id:'1',start:0,length:10,quality:360,pack:true})}))
 assert.equal(res.headers.get('x-format'),'mp4')
 const clip=new media.Input({formats:[media.MP4],source:new media.BufferSource(await res.arrayBuffer())})
 const a=await clip.getPrimaryAudioTrack(),v=await clip.getPrimaryVideoTrack()
 assert.ok(Math.abs(await a.getFirstTimestamp()-await v.getFirstTimestamp())<.05)
 assert.ok(Math.abs(await clip.computeDuration()-10)<.1)
 clip.dispose()
})
