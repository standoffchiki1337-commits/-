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
let active=0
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
  if(active>=2||!await store.allow(digest(env.client||'local')))return denied('Слишком много попыток. Попробуй позже.',429)
  active++
  try{
   const state=await store.read()
   const role=code===owner.code?'owner':'guest',record=role==='owner'?owner:state.guest
   const hash=await loginKey(code,password,record?.salt||owner.salt)
   if(!record||!same(hash,record.hash))return denied()
   const session=random(48),cookies=[cookie(cookieName,session,86400)]
   if(role==='guest'){
    if(record.device&&!same(record.device,digest(device)))return denied('Код уже привязан к другому браузеру. Попроси владельца выдать новый.',403)
    const binding=record.device?device:random(48)
    record.device=digest(binding)
    cookies.push(cookie(deviceName,binding,31536000))
   }
   state[role+'Login']={token:digest(session),until:Date.now()+86400000,account:record.hash}
   if(!await store.save(state))return denied('Доступ изменился. Войди ещё раз.',409)
   return result({ok:true},200,cookies)
  }finally{active--}
 }
 let state,role
 if(/^[A-Z2-9]{48}$/.test(ticket)){
  state=await store.read()
  for(const name of ['owner','guest']){
   const login=state[name+'Login'],record=name==='owner'?owner:state.guest
   if(record&&login?.until>Date.now()&&same(login.account,record.hash)&&same(login.token,digest(ticket))&&(name==='owner'||same(record.device,digest(device))))role=name
  }
 }
 if(!role){
  if(page)return new Response(gateHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"}})
  return denied('Требуется вход.')
 }
 if(!action)return studio(req)
 if(path==='/access/status'&&req.method==='GET'){
  return result({role,code:role==='owner'?owner.code:state.guest.code,guest:role==='owner'&&state.guest?(state.guest.device?'used':'ready'):null})
 }
 if(req.method!=='POST')return denied('Запрос отклонён.',405)
 const changed=()=>denied('Доступ изменился. Открой раздел заново.',409)
 if(path==='/access/logout'){
  delete state[role+'Login']
  if(!await store.save(state))return changed()
  return result({ok:true},200,[cookie(cookieName,'',0)])
 }
 if(role!=='owner')return denied('Только для владельца.',403)
 if(path==='/access/revoke'){
  delete state.guest;delete state.guestLogin
  return await store.save(state)?result({ok:true}):changed()
 }
 if(path==='/access/issue'){
  if(state.guest)return denied('Сначала отзови старый код.',409)
  const {code,password,record}=await makeAccount()
  state.guest=record
  return await store.save(state)?result({code,password}):changed()
 }
 return denied('Нет такой страницы.',404)
}
