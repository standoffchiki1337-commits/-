import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {route} from '../dist/server/index.js'
import * as m from '../src/vendor/mediabunny.mjs'
const id='abcdefghij0'
function call(action,params={}){
 return route(new Request('https://example.test/api/youtube'+action,{method:'POST',headers:{'X-ClipRing':'1'},body:JSON.stringify({id,...params})}))
}
const url='https://test.googlevideo.com/videoplayback?track='
const page=(streamingData,other={})=>'var ytInitialPlayerResponse = '+JSON.stringify({
 playabilityStatus:{status:'OK'},videoDetails:{title:'Title',videoId:id,lengthSeconds:45,shortDescription:'00:00 Начало\n00:24 Финал'},streamingData,...other
})
const video={url:url+'v',mimeType:'video/mp4; codecs="avc1.42"',height:270}
const audio={url:url+'a',mimeType:'audio/mp4; codecs="mp4a.40.2"'}
test('Worker trims separate AVC and AAC using byte ranges with aligned timestamps',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'clipring-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const run=(...args)=>execFileSync('ffmpeg',['-v','error',...args],{cwd:dir})
 run('-f','lavfi','-i','testsrc2=size=480x270:rate=25','-t','45','-c:v','libx264','-preset','ultrafast','-g','50','-bf','2','-movflags','faststart','v.mp4')
 run('-f','lavfi','-i','sine=frequency=440','-t','45','-c:a','aac','a.m4a')
 const data={[url+'v']:readFileSync(join(dir,'v.mp4')),[url+'a']:readFileSync(join(dir,'a.m4a'))}
 let bytes=0
 t.mock.method(globalThis,'fetch',async (u,opts)=>{
  if(u.includes('/watch?'))return new Response(page({adaptiveFormats:[video,audio]}))
  const file=data[u]
  assert.equal(opts.redirect,'error')
  const [,a,b]=opts.headers.Range.match(/^bytes=(\d+)-(\d+)$/)
  const part=file.subarray(+a,+b+1)
  bytes+=part.length
  return new Response(part,{status:206,headers:{'Content-Type':u===video.url?'video/mp4':'audio/mp4','Content-Range':'bytes '+a+'-'+(+a+part.length-1)+'/'+file.length}})
 })
 const meta=await (await call('')).json()
 assert.equal(meta.direct,true)
 assert.equal(meta.chapters[1].t,24)
 const result=await call('-fragment',{start:27.45,length:10})
 assert.equal(result.status,200)
 assert.ok(bytes<data[video.url].length)
 const offset=+result.headers.get('x-offset')
 assert.ok(Math.abs(offset-1.45)<.05)
 const media=new m.Input({formats:[m.MP4],source:new m.BufferSource(await result.arrayBuffer())})
 const v=await media.getPrimaryVideoTrack(),a=await media.getPrimaryAudioTrack()
 assert.ok(Math.abs(await v.getFirstTimestamp()-await a.getFirstTimestamp())<.05)
 assert.ok(Math.abs(await v.computeDuration()-await a.computeDuration())<.1)
 assert.ok(await media.computeDuration()>offset+10)
 media.dispose()
})
test('Reject protected, missing and off-site streams and invalid windows',async t=>{
 let track=video
 t.mock.method(globalThis,'fetch',async u=>{
  assert.ok(u.includes('/watch?'))
  return new Response(page({adaptiveFormats:[track,audio]}))
 })
 for(const props of [{url:''},{cipher:'protected'},{signatureCipher:'protected'},{drmFamilies:['restricted']},{url:'https://example.net/videoplayback'}]){
  track={...video,...props}
  assert.equal((await (await call('')).json()).direct,false)
  assert.equal((await call('-fragment',{start:1,length:15})).status,422)
 }
 assert.equal((await call('-fragment',{start:0,length:3600})).status,400)
})
test('Preview choices stay within the recording and embed links carry both bounds',()=>{
 const {spacedPicks,segmentLink,sceneScores}=new Function(readFileSync('src/youtube.js','utf8')+';return {spacedPicks,segmentLink,sceneScores}')()
 const rows=spacedPicks(4081,45,3)
 assert.equal(rows.length,3)
 assert.equal(rows[1].end-rows[1].start,45)
 const link=new URL(segmentLink('yt:'+id,rows[1]))
 assert.equal(+link.searchParams.get('end')-link.searchParams.get('start'),45)
 const grid=new Uint8Array(16*9*8*4);grid.fill(200,grid.length/2)
 assert.equal(sceneScores(grid,1,8,80,10)[0].peak,35)
})
test('Client runs a 45s YouTube selection through the fragment API and editor without opening a file picker',async()=>{
 const rows=[],calls=[],key='yt:'+id
 const elements={ytDirect:{value:''},auto:{checked:true},demo:{},results:{append:()=>{}},ytEmbed:{replaceChildren(){}}}
 const context={
  $:k=>elements[k],lastMeta:{id:key,title:'Title',direct:true,duration:4081,heat:[],chapters:[]},checking:0,waiting:0,
  controller:new AbortController(),interrupted(){},status(){},showTitle(){},longTime:String,n:()=>45,count:3,
  remoteClip:false,sizeForExport(){},lightMode:()=>true,selectedTarget:null,record:null,
  v:{load(){},removeAttribute(){},videoWidth:540,duration:48},wait:async()=>{},
  document:{createElement:()=>({})},
  callApi:async(action,body)=>{calls.push({action,body});return new Response('cut',{headers:{'content-type':'video/mp4','x-offset':'1.4'}})},
  exportOne:async(offset,i,blob,pick)=>rows.push([offset,i,blob.size,pick.start])
 }
 const code=readFileSync('src/youtube.js','utf8')
 const start=new Function(...Object.keys(context),code+'\nrenderYoutube=()=>{};ytKey=lastMeta.id;return youtubeClips')(...Object.values(context))
 await start(key)
 assert.equal(calls.length,3)
 assert.deepEqual(calls.map(x=>x.action),Array(3).fill('youtube-fragment'))
 assert.equal(calls[0].body.length,45)
 assert.equal(calls[0].body.id,id)
 assert.deepEqual(rows[1],[1.4,1,3,2018])
})
test('Direct MP4 field accepts only HTTPS file links and rejects credentials',()=>{
 const parse=new Function(readFileSync('src/youtube.js','utf8')+';return mp4Link')()
 assert.equal(parse('https://files.example.test/v.mp4'),'https://files.example.test/v.mp4')
 for(const v of ['https://user:pass@files.example.test/v.mp4','http://example.test/v.mp4','https://127.0.0.1/v.mp4','file:///abc'])assert.equal(parse(v),null)
})
test('Direct MP4 works across origins with hidden Content-Range and no login',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'clipring-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=480x270:rate=25','-f','lavfi','-i','sine=frequency=440','-t','21','-c:v','libx264','-preset','ultrafast','-g','50','-c:a','aac','sample.mp4'],{cwd:dir})
 const file=readFileSync(join(dir,'sample.mp4'))
 const {makeFragment}=await import('../src/fragment.mjs')
 t.mock.method(globalThis,'fetch',async(u,opts)=>{
  assert.equal(opts.credentials,'omit')
  if(opts.method==='HEAD')return new Response(null,{headers:{'Content-Length':file.length}})
  const [,a,b]=opts.headers.Range.match(/^bytes=(\d+)-(\d+)$/)
  const part=file.subarray(+a,+b+1)
  return new Response(part,{status:206,headers:{'Content-Type':'video/mp4','Content-Length':part.length}})
 })
 const {data,offset}=await makeFragment({url:'https://files.example.test/v.mp4',signal:new AbortController().signal},7.5,10)
 assert.ok(offset>1.4&&offset<1.6)
 const clip=new m.Input({formats:[m.MP4],source:new m.BufferSource(data)})
 assert.ok(await clip.computeDuration()>=10+offset)
 assert.ok(await clip.getPrimaryAudioTrack())
 clip.dispose()
})
