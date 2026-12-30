import {randomBytes, scrypt, timingSafeEqual, createHash} from 'node:crypto'
import {promisify} from 'node:util'
const derive=promisify(scrypt)
const digest=s=>createHash('sha256').update(s).digest('hex')
const random=n=>Array.from(randomBytes(n),i=>'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[i&31]).join('')
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a,'ascii'),Buffer.from(b,'ascii'))
const cookieName='__Host-clipring',deviceName='__Host-crdevice'
const cookie=(key,value,age)=>key+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax'
const parse=(req,key)=>req.headers.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(key+'='))?.slice(key.length+1)||''
const loginKey=async(code,password,salt)=>(await derive(code+'\0'+password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024})).toString('hex')
export async function makeAccount(){
 const code='CR-'+random(8),password=random(24),salt=random(32)
 const hash=await loginKey(code,password,salt)
 return {code,password,record:{salt,hash,code}}
}
export function parseOwner(record){
 const owner=JSON.parse(record)
 if(!/^CR-[A-Z2-9]{8}$/.test(owner.code)||!/^[a-f0-9]{64}$/.test(owner.hash)||!/^[A-Z2-9]{32}$/.test(owner.salt))throw Error('Missing owner verifier')
 return {hash:owner.hash,code:owner.code,salt:owner.salt}
}
const guestLimit=50
const gameChoices=new Set(['rings','snake','plinko','blocks','zigzag'])
// Old installations kept a single guest plus a separate login. Convert
// on read and persist the array on the next successful mutation.
async function loadState(store){
 const state=await store.read()
 if(!Array.isArray(state.guests)){
  state.guests=state.guest?[{...state.guest,name:'Первый гость',login:state.guestLogin}]:[]
  delete state.guest;delete state.guestLogin
 }
 return state
}
function roster(state){
 return {limit:guestLimit,guests:state.guests.map(({code,name,device})=>({code,name,used:!!device}))}
}
async function onlineRoster(state,store){
 const live=await store.present(state.guests.filter(g=>g.login?.until>Date.now()).map(g=>g.login.token))
 const data=roster(state)
 for(const [i,g] of state.guests.entries())data.guests[i].online=!!(g.login?.until>Date.now()&&live.has(g.login.token))
 return data
}
function authenticated(state,owner,ticket,device){
 const token=digest(ticket)
 const matches=(a,login)=>login?.until>Date.now()&&same(login.account,a.hash)&&same(token,login.token)
 if(matches(owner,state.ownerLogin))return owner
 const guest=state.guests.find(g=>matches(g,g.login))
 return guest&&same(guest.device,digest(device))?guest:null
}
// Bound concurrent password checks on a small server. Writes use the
// current revision so simultaneous logins cannot resurrect a revoked guest.
const waiting=[]
let active=0
async function boundedCheck(fn){
 if(active>=2)await new Promise(resolve=>waiting.push(resolve))
 else active++
 try{return await fn()}
 finally{if(waiting.length)waiting.shift()();else active--}
}
let tail=Promise.resolve()
function change(store,edit){
 const next=tail.then(async()=>{
  for(let n=0;n<4;n++){
   const state=await loadState(store)
   const response=edit(state)
   if(!response.ok||await store.save(state))return response
  }
  return Response.json({detail:'Список изменился. Обнови его и повтори попытку.'},{status:409,headers:{'Cache-Control':'no-store'}})
 })
 tail=next.catch(()=>{})
 return next
}
export async function accessGate(req,env,studio,gateHTML){
 const {store,owner}=env
 const url=new URL(req.url),path=url.pathname
 const page=(path==='/'||path==='/index.html')&&req.method==='GET'
 const ticket=parse(req,cookieName),device=parse(req,deviceName)
 const result=(data,status=200,extra=[])=>{
  const h=new Headers({'Content-Type':'application/json','Cache-Control':'no-store'})
  for(const c of extra)h.append('Set-Cookie',c)
  return new Response(JSON.stringify(data),{status,headers:h})
 }
 const denied=(detail='Неверный код или пароль.',status=401)=>result({detail},status)
 const action=path.startsWith('/access/')
 if(req.method!=='GET'&&(req.method!=='POST'||req.headers.get('X-ClipRing')!=='1'||req.headers.get('Origin')!==url.origin))return denied('Запрос отклонён.',403)
 if(action&&req.method==='POST'&&req.headers.get('Content-Type')!=='application/json')return denied('Проверь данные.',400)
 if(path==='/access/login'&&req.method==='POST'){
  let data
  try{data=await req.json()}catch{}
  const code=typeof data?.code==='string'?data.code.trim().toUpperCase():'',password=data?.password
  if(!/^CR-[A-Z2-9]{8}$/.test(code)||typeof password!=='string'||password.length>128)return denied()
  const initial=await loadState(store)
  const record=code===owner.code?owner:initial.guests.find(g=>g.code===code)
  const bucket=digest((env.client||'local')+'|'+(record?code:'unknown'))
  if(waiting.length>=guestLimit||!await store.allow(bucket))return denied('Слишком много попыток. Попробуй позже.',429)
  const hash=await boundedCheck(()=>loginKey(code,password,record?.salt||owner.salt))
  if(!record||!same(hash,record.hash))return denied()
  return change(store,state=>{
   const user=code===owner.code?owner:state.guests.find(g=>g.code===code)
   if(!user||!same(hash,user.hash))return denied()
   const session=random(48),cookies=[cookie(cookieName,session,86400)]
   const login={token:digest(session),until:Date.now()+86400000,account:user.hash}
   if(user===owner)state.ownerLogin=login
   else{
    if(user.device&&!same(user.device,digest(device)))return denied('Код уже привязан к другому браузеру. Попроси владельца выдать новый.',403)
    const binding=user.device?device:random(48)
    user.device=digest(binding)
    user.login=login
    cookies.push(cookie(deviceName,binding,31536000))
   }
   return result({ok:true},200,cookies)
  })
 }
 let state,user
 if(/^[A-Z2-9]{48}$/.test(ticket)){
  state=await loadState(store)
  user=authenticated(state,owner,ticket,device)
 }
 if(!user){
  if(page)return new Response(gateHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"}})
  return denied('Требуется вход.')
 }
 if(!action){
  const game=user===owner?state.ownerGame:user.game
  return studio(req,gameChoices.has(game)?game:'rings')
 }
 if(path==='/access/status'&&req.method==='GET'){
  return result({role:user===owner?'owner':'guest',code:user.code})
 }
 if(req.method==='GET'&&path==='/access/guests')return user===owner?result(await onlineRoster(state,store)):denied('Только для владельца.',403)
 if(req.method!=='POST')return denied('Запрос отклонён.',405)
 if(path==='/access/active'){
  if(user!==owner)await store.touch(user.login.token)
  return result({ok:true})
 }
 if(path==='/access/game'){
  const game=(await req.json().catch(()=>null))?.game
  if(!gameChoices.has(game))return denied('Выбери игру из списка.',400)
  return change(store,current=>{
   const account=authenticated(current,owner,ticket,device)
   if(!account)return denied()
   if(account===owner)current.ownerGame=game
   else account.game=game
   return result({ok:true})
  })
 }
 if(path==='/access/logout'){
  return change(store,current=>{
   const account=authenticated(current,owner,ticket,device)
   if(!account)return denied()
   if(account===owner)delete current.ownerLogin
   else delete account.login
   return result({ok:true},200,[cookie(cookieName,'',0)])
  })
 }
 if(user!==owner)return denied('Только для владельца.',403)
 let body
 try{body=await req.json()}catch{}
 if(!body||typeof body!=='object')return denied('Неверные данные.',400)
 const update=edit=>change(store,current=>authenticated(current,owner,ticket,device)===owner?edit(current):denied())
 if(path==='/access/revoke'){
  if(typeof body.code!=='string')return denied('Укажи гостевой код. Обнови страницу.',400)
  return update(current=>{
   const i=current.guests.findIndex(g=>g.code===body.code)
   if(i<0)return denied('Этого кода уже нет. Обнови список.',404)
   current.guests.splice(i,1)
   return result(roster(current))
  })
 }
 if(path==='/access/issue'){
  const name=typeof body.name==='string'?body.name.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,40):''
  const full=()=>denied('Достигнут лимит гостей. Отзови один из кодов.',409)
  if(state.guests.length>=guestLimit)return full()
  const {code,password,record}=await boundedCheck(makeAccount)
  return update(current=>{
   if(current.guests.length>=guestLimit)return full()
   if(owner.code===code||current.guests.some(g=>g.code===code))return denied('Повтори создание кода.',409)
   current.guests.unshift({...record,name})
   return result({...roster(current),code,password})
  })
 }
 return denied('Нет такой страницы.',404)
}
