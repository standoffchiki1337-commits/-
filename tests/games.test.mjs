import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const src=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8')
const ids=['rings','snake','plinko','blocks','zigzag']
function createScene(){
 const commands=[]
 const g=new Proxy({},{get:(_,key)=>(...args)=>{
  if(key==='createLinearGradient'||key==='createRadialGradient')return {addColorStop(){}}
  commands.push([key,...args])
 }})
 const doc={createElement:()=>({getContext:()=>g})}
 const factory=new Function('document',src('rings.js')+'\n'+src('games.js')+';return makeGame')(doc)
 return {g,factory,commands}
}
test('All five choices have a thumbnail and a name',()=>{
 const html=src('index.html')
 assert.deepEqual([...html.matchAll(/name="game" value="(\w+)" aria-label="[^"]+"><span><canvas/g)].map(m=>m[1]),ids)
})
for(const id of ids)test(id+' moves, pauses for banners, seeks silently and replays the same frames',()=>{
 const {g,factory,commands}=createScene()
 let hits=0
 const scene=factory(id,()=>hits++)
 const frame=t=>{
  commands.length=0;scene.draw(g,t,90)
  assert.equal(commands.filter(c=>c[0]==='save').length,commands.filter(c=>c[0]==='restore').length)
  return JSON.stringify(commands)
 }
 const start=frame(0)
 for(let i=1;i<=35;i++)frame(i/5)
 assert.ok(hits>0)
 const frozen=frame(7),before=hits
 assert.notEqual(frozen,start)
 assert.equal(frame(7),frozen)
 const end=frame(90)
 assert.equal(frame(0),start)
 assert.equal(frame(7),frozen)
 assert.equal(frame(90),end)
 assert.equal(hits,before)
})
