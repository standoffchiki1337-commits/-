import assert from 'node:assert/strict'
import test from 'node:test'
import worker,{makeAccount,parseOwner} from '../dist/server/index.js'
import {localStore} from '../storage.mjs'
const cookies=r=>r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
const origin='https://studio.example'
async function context(){
 const {code,password,record}=await makeAccount()
 const owner=parseOwner(JSON.stringify(record))
 const store=localStore()
 const call=(path,cookie='',body,from=origin,client='local')=>worker.fetch(new Request(origin+path,{
  method:body?'POST':'GET',headers:{Origin:from,'Content-Type':'application/json','X-ClipRing':'1',Cookie:cookie},
  body:body?JSON.stringify(body):undefined
 }),{store,owner,client})
 const login=await call('/access/login','',{code,password})
 assert.equal(login.status,200)
 return {call,session:cookies(login),login,creds:{code,password},store}
}
test('Only login is public. Assets, media, & guest actions require a session.',async()=>{
 const {call,session,creds,login}=await context()
 const html=await (await call('/')).text()
 assert.match(html,/Вход в студию/)
 assert.doesNotMatch(html,/ChatGPT|id="workspace"|setup|oai-authenticated/i)
 for(const path of ['/studio.js','/api/info','/api/media','/access/status','/access/issue','/access/setup'])assert.equal((await call(path)).status,401)
 assert.match(login.headers.get('set-cookie'),/Secure; HttpOnly/)
 assert.equal((await call('/access/issue',session,{},'https://unknown.example')).status,403)
 assert.equal((await call('/access/login','',{...creds,password:'bad'})).status,401)
 assert.match(await (await call('/',session)).text(),/id="workspace"/)
 assert.equal((await call('/studio.js',session)).status,200)
 assert.equal((await call('/access/status',session)).status,200)
})
test('One guest pair with a browser binding. Revocation kills the old session.',async()=>{
 const {call,session}=await context()
 const guest=await (await call('/access/issue',session,{})).json()
 assert.equal(guest.password.length,24)
 assert.equal((await call('/access/revoke',session,{})).status,400)
 const res=await call('/access/login','',guest)
 assert.equal(res.headers.getSetCookie().length,2)
 const guestSession=cookies(res)
 assert.equal((await call('/studio.js',guestSession)).status,200)
 assert.equal((await call('/studio.js',guestSession.split(';')[0])).status,401)
 assert.equal((await call('/access/revoke',guestSession,{})).status,403)
 assert.equal((await call('/access/issue',guestSession,{})).status,403)
 assert.equal((await call('/access/login','',guest)).status,403)
 assert.equal((await call('/access/logout',guestSession,{})).status,200)
 assert.equal((await call('/studio.js',guestSession)).status,401)
 const again=await call('/access/login',guestSession,guest)
 assert.equal(again.status,200)
 assert.equal((await call('/access/revoke',session,{code:guest.code})).status,200)
 assert.equal((await call('/studio.js',cookies(again))).status,401)
 assert.equal((await call('/access/login',cookies(again),guest)).status,401)
})
test('Expiration, stale updates, single session and login limit',async()=>{
 const {call,session,creds,store}=await context()
 const state=await store.read()
 const next=cookies(await call('/access/login','',creds))
 assert.equal(await store.save(state),false)
 assert.equal((await call('/access/status',session)).status,401)
 assert.equal((await call('/access/status',next)).status,200)
 const current=await store.read()
 current.ownerLogin.until=0
 await store.save(current)
 assert.equal((await call('/access/status',next)).status,401)
 for(let i=0;i<10;i++)await call('/access/login','',{code:creds.code,password:'bad'})
 assert.equal((await call('/access/login','',creds)).status,429)
})
test('Fifty simultaneous guest sessions, separate admin, selective revocation and replacement',async()=>{
 const {call,session}=await context()
 const guests=[]
 for(let i=0;i<49;i++){
  const created=await call('/access/issue',session,{name:'Гость '+i})
  assert.equal(created.status,200)
  const {code,password}=await created.json()
  guests.push({code,password})
 }
 const last=await Promise.all([call('/access/issue',session,{name:'A'}),call('/access/issue',session,{name:'B'})])
 assert.deepEqual(last.map(r=>r.status).sort(),[200,409])
 const {code,password}=await last.find(r=>r.ok).json()
 guests.push({code,password})
 const list=await (await call('/access/guests',session)).json()
 assert.equal(list.guests.length,50)
 assert.equal(list.limit,50)
 assert.equal(new Set(list.guests.map(g=>g.code)).size,50)
 for(const g of list.guests)assert.deepEqual(Object.keys(g).sort(),['code','name','used'])
 const sessions=await Promise.all(guests.map(async guest=>{
  const r=await call('/access/login','',guest)
  assert.equal(r.status,200)
  return cookies(r)
 }))
 for(const [i,t] of sessions.entries()){
  const data=await (await call('/access/status',t)).json()
  assert.deepEqual(data,{role:'guest',code:guests[i].code})
  assert.equal((await call('/access/guests',t)).status,403)
 }
 const owner=await (await call('/access/status',session)).json()
 assert.equal(owner.role,'owner')
 assert.equal((await call('/access/revoke',session,{code:owner.code})).status,404)
 assert.equal((await call('/access/revoke',sessions[2],{code:guests[1].code})).status,403)
 assert.equal((await call('/access/revoke',session,{code:guests[1].code})).status,200)
 assert.equal((await call('/studio.js',sessions[1])).status,401)
 assert.equal((await call('/studio.js',sessions[2])).status,200)
 assert.equal((await call('/access/issue',session,{name:'Смена'})).status,200)
 assert.equal((await call('/access/issue',session,{})).status,409)
})
test('Legacy guest keeps login, browser and credentials after migration',async()=>{
 const {call,session,store}=await context()
 const {code,password}=await (await call('/access/issue',session,{})).json()
 const token=cookies(await call('/access/login','',{code,password}))
 const state=await store.read()
 state.guest=state.guests[0]
 state.guestLogin=state.guest.login
 delete state.guest.login;delete state.guests
 await store.save(state)
 assert.equal((await call('/studio.js',token)).status,200)
 assert.equal((await call('/access/issue',session,{name:'Second'})).status,200)
 assert.equal((await store.read()).guests.length,2)
 assert.equal((await call('/studio.js',token)).status,200)
 assert.equal((await call('/access/login','',{code,password})).status,403)
})
