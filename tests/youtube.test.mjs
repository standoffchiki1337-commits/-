import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {route} from '../src/api.mjs'
const src=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const {parseLink,highlights,timedWords,groupWords,hookText,srtText,maskText}=new Function(src('captions')+'\n;'+src('youtube')+'\nreturn {parseLink,highlights,timedWords,groupWords,hookText,srtText,maskText}')()
const id='abcdefghij0'
test('YouTube, Shorts, live, mobile and Twitch URLs',()=>{
 for(const prefix of ['https://youtu.be/','www.youtube.com/watch?v=','youtube.com/shorts/','https://m.youtube.com/live/','youtube.com/embed/'])assert.equal(parseLink(prefix+id+(prefix.endsWith('/')?'?si=123':'&list=1')),'yt:'+id)
 assert.equal(parseLink('https://www.twitch.tv/videos/1234567890'),'1234567890')
 for(const link of ['youtube.com.fake.invalid/watch?v='+id,'https://youtu.be@evil.test/'+id,'https://youtu.be/xxx','https://youtube.com/watch?v='])assert.equal(parseLink(link),null)
})
test('Twitch share links with a channel and /v/ resolve to the standard VOD id',()=>{
 const vod='1234567890'
 for(const path of ['videos/','buster/videos/','buster/v/','v/','Channel_1/v/']){
  for(const host of ['https://www.twitch.tv/','https://m.twitch.tv/','twitch.tv/']){
   assert.equal(parseLink(host+path+vod+'/?t=12m34s&sr=a#share'),vod)
  }
 }
 for(const link of ['twitch.tv/buster/v/','twitch.tv/buster/v/123abc','twitch.tv/buster/v/123/extra','twitch.tv/buster/v/1234567890123456','twitch.tv/buster/clip/123','twitch.tv.fake.invalid/buster/v/123','https://other@twitch.tv/buster/v/123']){
  assert.equal(parseLink(link),null)
 }
})
test('Keep lead-in, reject overlapping windows, clip to duration',()=>{
 const heat=[0,.1,1,.1,.97,.05,.6,.1,.1,.95].map((v,i)=>({t:i*10,d:10,v}))
 const rows=highlights({duration:100,heat},30,3)
 assert.deepEqual(rows.map(x=>x.start),[13,70])
 assert.equal(rows.at(-1).end,100)
 assert.deepEqual(highlights({duration:19},60,3).map(x=>x.end),[19])
 assert.equal(highlights({duration:300,chapters:[{t:0,title:'Вступление'},{t:80,title:'Рекорд'}]},35,1)[0].start,80)
})
test('Profanity in captions, headings and exported SRT is automatically replaced',()=>{
 const groups=groupWords(timedWords([{text:'Ну, бля! Какого хуя?',timestamp:[0,2]}],2),2)
 assert.equal(groups.map(g=>g.text).join(' '),'Ну, *! Какого *?')
 assert.equal(groups[0].words[1].from,.5)
 assert.match(srtText(groups,[1],2),/Какого \*\?/)
 assert.equal(hookText({clipTitle:'Какого хуя?!'}),'Какого *?!')
 assert.equal(maskText('ОХУЕТЬ, пиздец! Ебать, долбоёб, блЯдь! Пошёл на хуй.'),'*, *! *, *, *! Пошёл на *.')
 const plain='Корабля, рубля, себя, учеба, хулиган, страхуй, скучно, команда, блог, смех.'
 assert.equal(maskText(plain),plain)
 assert.doesNotMatch(src('captions')+src('studio'),/approveText|\$\('proof'\)/)
})
const call=(action,id)=>route(new Request('https://example.test/api/'+action,{method:'POST',headers:{'X-ClipRing':'1'},body:JSON.stringify({id})}))
test('Public markers remain visible when access to the actual video requires a login',async t=>{
 const page='var ytInitialPlayerResponse = '+JSON.stringify({playabilityStatus:{status:'LOGIN_REQUIRED'},videoDetails:{title:'Title',videoId:id,lengthSeconds:121}})+';'+JSON.stringify({markersList:{markerType:'MARKER_TYPE_HEATMAP',markers:[{startMillis:1250,durationMillis:2500,intensityScoreNormalized:.8}]},chapterRenderer:{title:{simpleText:'Test "chapter" }'},timeRangeStartMillis:10000}})
 t.mock.method(globalThis,'fetch',async()=>new Response(page))
 const data=await (await call('youtube',id)).json()
 assert.equal(data.duration,121);assert.equal(data.heat[0].t,1.25);assert.equal(data.chapters[0].t,10);assert.equal(data.direct,false)
 assert.equal((await call('youtube-media',id)).status,422)
 assert.equal((await call('youtube','../bad')).status,400)
})
test('Only public muxed MP4 URLs on the media host can enter the video path',async t=>{
 let url='https://invalid.test/videoplayback'
 t.mock.method(globalThis,'fetch',async target=>{
  if(String(target).startsWith('https://www.youtube.com/watch?'))return new Response('var ytInitialPlayerResponse = '+JSON.stringify({playabilityStatus:{status:'OK'},videoDetails:{videoId:id,title:'Sample'},streamingData:{formats:[{url,mimeType:'video/mp4; codecs="avc1, mp4a"'}]}}))
  assert.equal(target,'https://x.googlevideo.com/videoplayback')
  return new Response('sample',{headers:{'content-type':'video/mp4'}})
 })
 assert.equal((await call('youtube-media',id)).status,422)
 url='https://x.googlevideo.com/videoplayback'
 assert.equal(await (await call('youtube-media',id)).text(),'sample')
})
test('A link with replay peaks still gives the selected clips without fresh data',()=>{
 const key='yt:'+id
 const read=new Function('location',src('youtube')+'\nreturn savedMoments')({hash:'#yt='+id+'&duration=3004&peaks=2598,1487,406'})
 assert.equal(read('yt:00000000000'),null)
 assert.deepEqual(highlights(read(key),60,3).map(p=>p.start),[2574,1463,382])
})
test('A sign-in redirect does not forward the request or disable oEmbed metadata',async t=>{
 const seen=[]
 t.mock.method(globalThis,'fetch',async target=>{
  seen.push(new URL(target).pathname)
  if(seen.length===1)return Response.redirect('https://accounts.google.com/',302)
  return Response.json({title:'Video',author_name:'Channel'})
 })
 const data=await (await call('youtube',id)).json()
 assert.deepEqual(seen,['/watch','/oembed'])
 assert.equal(data.title,'Video')
 assert.equal(data.direct,false)
})
test('Mobile scene analysis catches big visual changes and closes all samples',async()=>{
 let closed=0,frameValue=0
 const media={VideoSampleSink:class{
  async *samplesAtTimestamps(times){
   for(const time of times)yield {draw(){frameValue=255-frameValue},close(){closed++}}
  }
 }}
 const document={createElement:()=>({getContext:()=>({getImageData:()=>({data:new Uint8ClampedArray(32*18*4).fill(frameValue)})})})}
 const scan=new Function('document','mediaTools','lightMode','status','interrupted',src('youtube')+'\nreturn scenePicks')(document,async()=>media,()=>true,()=>{},()=>{})
 const hits=[]
 await scan({video:{canDecode:async()=>true},first:0,origin:0},120,10,hits)
 assert.equal(hits.length,14)
 assert.equal(hits[0].reason,'Смена кадра')
 assert.equal(closed,28)
})
