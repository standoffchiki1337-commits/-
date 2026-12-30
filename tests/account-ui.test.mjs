import test from 'node:test'
import assert from 'node:assert/strict'
import worker,{makeAccount,parseOwner} from '../dist/server/index.js'
import {localStore} from '../storage.mjs'

test('Owner panel issues, copies, filters and revokes an individual code. Guest panel hides the list.',async()=>{
 const origin='https://studio.example.test',a=await makeAccount()
 const env={owner:parseOwner(JSON.stringify(a.record)),store:localStore()}
 let cookie='',clipboard=''
 const request=(path,init={})=>worker.fetch(new Request(origin+path,{...init,headers:{cookie,origin,...init.headers}}),env)
 async function login(code,password){
  const res=await request('/access/login',{method:'POST',headers:{'Content-Type':'application/json','X-ClipRing':'1'},body:JSON.stringify({code,password})})
  assert.equal(res.status,200)
  cookie=res.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')
 }
 await login(a.code,a.password)
 const first=cookie
 const html=await (await request('/')).text()
 const element=()=>({value:'',children:[],dataset:{},setAttribute(){},focus(){},showModal(){this.open=true},close(){this.open=false;this.onclose()},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]}})
 const ids=Object.fromEntries([...html.matchAll(/<[^>]*\sid="([A-Za-z0-9]+)"[^>]*>/g)].map(m=>[m[1],{...element(),hidden:/\shidden/.test(m[0])}]))
 const doc={getElementById:id=>ids[id],createElement:element,addEventListener(){}}
 const timers={}
 const script=await (await request('/account.js')).text()
 new Function('document','window','fetch','confirm','navigator','location','setInterval',script)(doc,{addEventListener(){}},request,()=>true,{clipboard:{writeText:s=>{clipboard=s}}},{origin},(fn,ms)=>{timers[ms]=fn})
 const click=(button,method='onclick')=>button[method]({preventDefault(){},currentTarget:button})
 await click(ids.openAccess)
 assert.equal(ids.guestState.textContent,'0 из 50')
 assert.equal(ids.ownerTools.hidden,false)
 const pairs=[]
 for(const name of ['Антон','Влад']){
  ids.guestName.value=name
  await click(ids.issueForm,'onsubmit')
  assert.equal(ids.guestDetails.hidden,false)
  const {guestCode,guestPassword}=ids
  pairs.push([guestCode.textContent,guestPassword.textContent])
  await click(ids.copyGuest)
  assert.ok(clipboard.includes(origin)&&clipboard.includes(guestCode.textContent)&&clipboard.includes(guestPassword.textContent))
  assert.ok(!clipboard.includes(a.code)&&!clipboard.includes(a.password))
  await click(ids.savedGuest)
  assert.equal(guestPassword.textContent,'')
 }
 assert.equal(ids.guestState.textContent,'2 из 50')
 ids.guestSearch.value='АНТ';ids.guestSearch.oninput()
 assert.equal(ids.guestList.children.length,1)
 await click(ids.guestList.children[0].children[1])
 assert.equal(ids.guestState.textContent,'1 из 50')
 await click(ids.closeAccess)
 await login(...pairs[1])
 await click(ids.openAccess)
 assert.equal(ids.ownerTools.hidden,true)
 assert.equal(ids.guestList.children.length,0)
 assert.equal((await request('/access/guests')).status,403)
 await timers[25000]()
 await click(ids.closeAccess)
 cookie=first
 await click(ids.openAccess)
 assert.equal(ids.onlineCount.textContent,'1')
 await click(ids.onlyOnline)
 assert.equal(ids.guestList.children.length,1)
 assert.match(ids.guestList.children[0].children[0].children[1].textContent,/Онлайн/)
 const state=await env.store.read()
 delete state.guests[0].login
 await env.store.save(state)
 await timers[15000]()
 assert.equal(ids.onlineCount.textContent,'0')
 assert.equal(ids.guestList.children.length,0)
 await click(ids.onlyOnline)
 assert.match(ids.guestList.children[0].children[0].children[1].textContent,/Не в сети/)
 await click(ids.closeAccess)
 await login(...pairs[1])
 const previous=cookie
 await login(...pairs[1])
 cookie=previous
 await timers[25000]()
 assert.equal(ids.sessionEnded.open,true)
})
