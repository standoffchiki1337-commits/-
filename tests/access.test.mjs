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
 const call=(path,cookie='',body,from=origin)=>worker.fetch(new Request(origin+path,{
  method:body?'POST':'GET',headers:{Origin:from,'Content-Type':'application/json','X-ClipRing':'1',Cookie:cookie},
  body:body?JSON.stringify(body):undefined
 }),{store,owner})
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
 assert.equal((await call('/access/issue',session,{})).status,409)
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
 assert.equal((await call('/access/revoke',session,{})).status,200)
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
 for(let i=0;i<10;i++)await store.allow()
 assert.equal((await call('/access/login','',creds)).status,429)
})
