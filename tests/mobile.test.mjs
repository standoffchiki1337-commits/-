import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as media from '../src/vendor/mediabunny.mjs'
const src=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const studio=src('studio')
const timeline=studio.slice(studio.indexOf('function at(p)'),studio.indexOf('function updateBar()'))
const methods=new Function('plan','AudioBuffer','clamp',timeline+src('render')+'\nreturn {frameSchedule,mixSlice}')
class Audio{
 constructor({length}){this.planes=[new Float32Array(length),new Float32Array(length)]}
 getChannelData(i){return this.planes[i]}
}
test('A 9 s banner only requests one frozen stream frame',()=>{
 const {frameSchedule}=methods({cuts:[30],hold:9,len:60},Audio,(t,l,h)=>Math.max(l,Math.min(h,t)))
 const {unique,stamps}=frameSchedule(69*30)
 assert.equal(stamps.length,2070)
 assert.equal(unique.length,1800)
 assert.equal(unique.filter(x=>x===30).length,1)
 assert.equal(stamps[900].a,0)
 assert.equal(stamps[1170].a,-1)
 assert.equal(stamps[1170].t,30)
})
test('Stereo samples remain aligned across two ad boundaries inside a single block',()=>{
 const {mixSlice}=methods({cuts:[.1,.12],hold:.01,len:.2},Audio,(t,l,h)=>Math.max(l,Math.min(h,t)))
 const main=new Audio({length:9600}),ad=new Audio({length:480})
 main.planes.forEach((plane,c)=>plane.forEach((_,i)=>plane[i]=i+c))
 ad.planes.forEach(p=>p.fill(-1))
 const result=mixSlice(main,ad,[],4700,2100)
 for(let channel=0;channel<2;channel++)for(let i=0;i<2100;i++){
  const t=4700+i
  const expected=t<4800?t:t<5280?-1:t<6240?t-480:t<6720?-1:t-960
  assert.equal(result.planes[channel][i],expected<0?-1:expected+channel)
 }
})
test('Chunked output supports MP4 header rewrites, including crossing a page boundary',async()=>{
 const {target,finish}=new Function('media',src('mp4')+'\nreturn clipTarget(media)')({StreamTarget:class{constructor(stream){this.writer=stream.getWriter()}}})
 const expected=new Uint8Array(2*1024*1024+15)
 for(const [position,n,value] of [[0,expected.length,8],[32,128,20],[524288-4,10,7]]){
  const data=new Uint8Array(n).fill(value)
  expected.set(data,position)
  await target.writer.write({position,data})
 }
 await target.writer.close()
 const out=finish('video/mp4')
 assert.deepEqual(new Uint8Array(await out.arrayBuffer()),expected)
})
test('Stalled media step rejects, cancellation interrupts immediately and the next step works',async()=>{
 const controller=new AbortController()
 const bounded=new Function('controller',src('mobile')+';return bounded')(controller)
 const pending=new Promise(()=>{})
 await assert.rejects(bounded(pending,10,'stalled'),/stalled/)
 const next=bounded(pending,5000)
 controller.abort()
 await assert.rejects(next,/Отменено/)
 assert.equal(await bounded(Promise.resolve(42),10,'',null),42)
})
for(const mode of ['skip','timeout','cancel','ok'])test('Speech worker cleanup on '+mode,async()=>{
 const ctrl=new AbortController(),button={},nodes=[],stages=[]
 let worker,timer,terminated=0
 const ui={skipSpeech:button,subs:{checked:true},hook:{checked:false},results:{append:n=>nodes.push(n)}}
 const env={controller:ctrl,cancel:false,status(){},lightMode:()=>true,jobStage:v=>stages.push(v),
  interrupted:()=>ctrl.signal.throwIfAborted(),n:()=>3,$:k=>ui[k],plan:{len:45},document:{createElement:()=>({})},
  Worker:class{constructor(){worker=this}postMessage(data){assert.equal(data.small,true)}terminate(){terminated++}},
  setTimeout:f=>{timer=f;return 1},clearTimeout(){},setInterval:()=>1,clearInterval(){}}
 const run=new Function(...Object.keys(env),src('captions')+';return prepareText')(...Object.values(env))
 const job=run({},0,async()=>new Float32Array([.6]))
 await Promise.resolve()
 assert.equal(button.hidden,false)
 if(mode==='skip')button.onclick()
 if(mode==='timeout')timer()
 if(mode==='ok')worker.onmessage({data:{chunks:[{timestamp:[0,1],text:'Привет'}]}})
 if(mode==='cancel'){ctrl.abort();await assert.rejects(job)}else await job
 assert.equal(button.hidden,true)
 assert.equal(terminated,1)
 assert.deepEqual(stages,['speech','export'])
 if(['skip','timeout'].includes(mode))assert.match(nodes[0].textContent,/без субтитров/)
})
test('Mobile Twitch retries a stalled server assembly with a lower quality stream',async()=>{
 let calls=[]
 const env={controller:new AbortController(),cancel:false,lightMode:()=>true,status(){},
  bounded:task=>task,fetch:async(url,params)=>{
   const action=url.split('/').pop(),opts=JSON.parse(params.body)
   calls.push([action,opts.quality,opts.pack])
   if(opts.pack)throw Error('timeout')
   return new Response('media',{headers:{'X-format':'mp4','X-offset':'2.5'}})
  }}
 const fragment=new Function(...Object.keys(env),src('twitch')+';return getFragment')(...Object.values(env))
 const got=await fragment({start:400},0,1)
 assert.deepEqual(calls,[['media',480,true],['media',360,false]])
 assert.equal(got.offset,2.5)
 assert.equal(await got.blob.text(),'media')
})
for(const [mode,split,ads] of [['plain',false,false],['banner',false,true],['rings',true,false],['both',true,true]]){
 test('Layout '+mode+' applies to rendered frame, ad timing and settings',()=>{
  let rings=0
  const screen={setAttribute(){}},ad={},ui={ad:{},sfxrow:{},gamePicker:{dataset:{choice:'snake'}},layoutHint:{},screen,times:{value:'23, 50'},fit:{checked:false}}
  const srcVideo={duration:60},draws=[]
  const env={document:{querySelector:()=>({value:mode})},$:key=>ui[key],v:srcVideo,remoteClip:true,
   n:key=>({length:60,height:45,photo:3})[key],clamp:(t,a,b)=>Math.max(a,Math.min(t,b)),
   av:{},ad,gameInset:()=>0,ring:{draw:()=>rings++},drawTextLayer(){},canvas:{width:540},ctx:{setTransform(){}}}
  const code=studio.slice(studio.indexOf('function layoutOptions'),studio.indexOf('function updateBar'))
  const api=new Function(...Object.keys(env),'draws',code+';fit=(g,el,y,h)=>draws.push([el,h]);syncLayout();const plan=makePlan();return {plan,draw,at}')(...Object.values(env),draws)
  assert.equal(ui.gamePicker.hidden,!split)
  assert.equal(api.plan.game,'snake')
  assert.equal(ui.ad.hidden,!ads)
  assert.equal(ui.sfxrow.hidden,!split)
  assert.equal(api.plan.total,ads?66:60)
  assert.deepEqual(api.at(24),ads?[23,1]:[24,-1])
  api.draw(...api.at(24))
  assert.equal(rings,Number(split))
  assert.deepEqual(draws[0],[srcVideo,split?480:960])
  assert.equal(draws.length,ads?2:1)
  if(ads)assert.deepEqual(draws[1],[ad,432])
 })
}
