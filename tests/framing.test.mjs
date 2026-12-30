import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=f=>readFileSync(new URL('../src/'+f,import.meta.url),'utf8')
const studio=source('studio.js'),captions=source('captions.js')
const factory=new Function('document',studio.slice(studio.indexOf('function frameRect'),studio.indexOf('function draw(t,offset'))+captions.slice(captions.indexOf('function textCenter'),captions.indexOf('function drawTextLayer'))+';return {frameRect,textCenter,fit}')
const {frameRect,textCenter}=factory()
test('Whole frame is the visible default, with crop still available',()=>{
 const html=source('index.html')
 assert.match(html,/<input[^>]*id="fit"[^>]* checked/)
 assert.ok(html.indexOf('id="fit"')<html.indexOf('<details class="line">'))
 assert.ok(frameRect(1920,1080,0,480,false).x<0)
})
for(const h of [480,960])for(const [w,v] of [[1920,1080],[1440,1080],[2560,1080],[1080,1920],[1080,1080]]){
 test('All four corners remain visible at '+w+'×'+v+' in '+h+'px panel',()=>{
  const r=frameRect(w,v,0,h,true)
  assert.ok(r.x>=-1e-6&&r.y>=-1e-6)
  assert.ok(r.x+r.width<=540.000001&&r.y+r.height<=h+.000001)
  assert.ok(Math.abs(r.width/r.height-w/v)<1e-6)
  assert.ok(Math.abs(r.width-540)<1e-6||Math.abs(r.height-h)<1e-6)
  if(w>v){
   const y=textCenter(h===480,r,true)
   assert.ok(y-48>r.y+r.height)
   assert.ok(y+84+32<=960)
  }
 })
}
test('Sample export and video preview draw matching rectangles. Backdrop is reused.',()=>{
 let buffers=0
 const calls=[],ctx={save(){},restore(){},beginPath(){},clip(){},rect(){},fillRect(){},drawImage(src,...args){if(src.videoWidth)calls.push(args)}}
 const bg={setTransform(){},drawImage(){}}
 const {fit}=factory({createElement(){buffers++;return bg.canvas={getContext:()=>bg}}})
 const sample={displayWidth:1280,displayHeight:720,draw(g,...args){if(g===ctx)calls.push(args)}}
 const video={videoWidth:1280,videoHeight:720}
 for(const h of [480,960]){
  fit(ctx,video,0,h,true,true)
  fit(ctx,sample,0,h,true,true)
  assert.deepEqual(calls.at(-1),calls.at(-2))
  assert.deepEqual(calls.at(-1),[0,(h-303.75)/2,540,303.75])
 }
 assert.equal(buffers,1)
 const banner=fit(ctx,video,264,432,true)
 assert.equal(banner.y+banner.height/2,480)
})
test('Studio, login and exported files carry the new name',()=>{
 for(const page of ['gate.html','index.html'])assert.match(source(page),/<title>[^<]*Clip by Artik/)
 for(const file of ['studio.js','render.js','captions.js'])assert.ok(source(file).includes('Clip_by_Artik_'))
 assert.match(source('account.js'),/writeText\('Clip by Artik/)
})
