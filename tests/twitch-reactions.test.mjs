import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const api=readFileSync(new URL('../src/api.mjs',import.meta.url),'utf8')
function sandbox(fetch){
 const scope=vm.createContext({fetch,Request,Response,URL,AbortController,setTimeout,clearTimeout})
 vm.runInContext(api.slice(api.indexOf('const headers='),api.indexOf('function trusted(')),scope)
 return scope
}
const s=sandbox()
const cfg={duration:9158,length:60,count:1,focus:'all'}
const clip=(start,end,views=120,title='')=>({start,end,title,views})
const wave=(t,size,which=1)=>Array.from({length:size},(_,i)=>({t:t+Math.floor(i/4),text:String(i),who:t+'-'+i,hits:[0,1,2].map(j=>+(j===which))}))
// Anonymized per-second counts approximating a viewer reaction. No VOD
// identifier, viewer text or user IDs are needed for the regression.
const observed=[[17,1,0],[18,3,0],[25,1,0],[29,1,0],[31,1,0],[33,1,0],[34,2,0],[35,2,2],[36,1,1],[38,1,0],[40,1,0],[41,2,2],[47,1,0],[52,1,1],[53,2,1],[54,2,2],[55,1,1],[56,1,1],[57,1,0],[58,3,2],[59,1,1],[60,1,1],[62,5,5],[63,3,3],[64,3,1],[65,6,5],[66,2,1],[67,2,1]]
const msgs=observed.flatMap(([t,n,h])=>wave(3660+t,n).map((x,i)=>({...x,t:3660+t,hits:[0,+(i<h),0]})))
test('late viewer clip: keep the setup and the payoff',()=>{
 const scan=s.rankTwitch([clip(3723,3765)],msgs,cfg)
 const p=scan.chosen[0]
 console.log('reconstructed wave',JSON.stringify(p))
 assert.equal(p.reason,'Юмор')
 assert.ok(p.peak>=3720&&p.peak<=3727)
 assert.ok(p.start<=3679&&p.start+60>=3729)
 assert.ok(p.start<3717-35)
})
test('unrelated chatter, repeated spam and one viral title lose to a crowd',()=>{
 const flood=wave(500,120).map(x=>({...x,who:'one'}))
 const ambient=wave(950,300,-1)
 const p=s.rankTwitch([clip(150,198,100000,'СМЕХ')],[...flood,...ambient,...msgs],cfg).chosen[0]
 assert.ok(p.peak>=3720&&p.peak<=3727)
})
test('chosen topic changes the winner',()=>{
 const both=[...wave(100,16,0),...wave(800,16,1)]
 assert.equal(s.rankTwitch([],both,{...cfg,focus:'fight'}).chosen[0].reason,'Спор')
 assert.equal(s.rankTwitch([],both,{...cfg,focus:'fun'}).chosen[0].reason,'Юмор')
})
test('one episode per wave, chronological boundaries and no overlapping clips',()=>{
 for(const length of [10,15,30,60,90]){
  const moments=[1,200,215,585,610,901,995].flatMap(t=>wave(t,14))
  const picks=s.rankTwitch([],moments,{...cfg,length,count:5,duration:1000}).chosen
  assert.ok(picks.length>=4&&picks.length<=5)
  for(const [i,p] of picks.entries()){
   assert.ok(p.start>=0&&p.start+length<=1000)
   assert.ok(p.peak>=p.start&&p.peak<p.start+length)
   for(const q of picks.slice(0,i))assert.ok(Math.abs(p.start-q.start)>=length)
  }
 }
})
test('empty scans are not relabeled as highlights, viewer clips work without chat',()=>{
 assert.equal(s.rankTwitch([],[],cfg).chosen.length,0)
 const c=s.rankTwitch([clip(50,87),clip(54,89),clip(330,370)],[],{...cfg,count:5}).chosen
 assert.equal(c.length,2);assert.equal(c[0].clips,2);assert.ok(c[0].start<=50)
})
test('clips and chat together, deduplication, delayed reactions and failed pagination',async()=>{
 const rows=msgs.map((x,i)=>({node:{id:'m'+i,contentOffsetSeconds:x.t,commenter:{id:x.who},message:{fragments:[{text:x.hits[1]?'😂':'ok'}]}}}))
 const mock=async(_,opts)=>{
  const {query}=JSON.parse(opts.body)
  if(query.includes('after:'))throw Error('interrupted second page')
  if(query.includes('clips('))return Response.json({data:{video:{clips:{pageInfo:{hasNextPage:true},edges:[{cursor:'second',node:{videoOffsetSeconds:3723,durationSeconds:42,viewCount:140}}]}}}})
  const video={}
  for(const [,key,start] of query.matchAll(/(p\d+):comments\(contentOffsetSeconds:(\d+)\)/g))video[key]={edges:rows.filter(x=>x.node.contentOffsetSeconds>=+start).slice(0,40)}
  return Response.json({data:{video}})
 }
 const scan=await sandbox(mock).picks('42',cfg)
 assert.equal(scan.analyzed,1)
 assert.ok(scan.samples>10&&scan.samples<=msgs.length)
 const p=scan.chosen[0]
 assert.ok(p.start<=3679&&p.start+60>=3729)
 assert.equal(p.reason,'Юмор')
})
test('a chat outage does not override the requested number of clips',async()=>{
 const mock=async(_,opts)=>{
  if(!JSON.parse(opts.body).query.includes('clips('))throw Error('offline')
  const edges=[10,200,500].map((t,i)=>({cursor:'x'+i,node:{videoOffsetSeconds:t,durationSeconds:30,viewCount:12}}))
  return Response.json({data:{video:{clips:{edges}}}})
 }
 const scan=await sandbox(mock).picks('42',cfg)
 assert.equal(scan.chosen.length,1)
 assert.equal(scan.samples,0)
})
test('minute before a delayed chat peak stays inside the video',()=>{
 for(const t of [0,1,7,30,62,140,498,997]){
  for(let length=10;length<=90;length+=5){
   const [p]=s.rankTwitch([],wave(t,12),{...cfg,duration:1000,length}).chosen
   assert.ok(p.start>=0&&p.start+length<=1000)
   assert.ok(p.start<=p.peak&&p.peak<p.start+length)
  }
 }
})
