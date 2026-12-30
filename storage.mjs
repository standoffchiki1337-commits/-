import {randomUUID} from 'node:crypto'
const onlineKey=token=>'clipring:online:'+token
const presenceSeconds=65
const key='clipring:state:1'
export function redisStore(client){
 return {
  async read(){return JSON.parse(await client.get(key)||'{}')},
  async save(state){
   const version=state.version||''
   state.version=randomUUID()
   const script=`local raw=redis.call('get',KEYS[1])
    local current=''
    if raw then current=cjson.decode(raw).version end
    if current~=ARGV[1] then return 0 end
    redis.call('set',KEYS[1],ARGV[2])
    return 1`
   return await client.eval(script,{keys:[key],arguments:[version,JSON.stringify(state)]})===1
  },
  async allow(ip){
   return await client.eval("local n=redis.call('incr',KEYS[1]); if n==1 then redis.call('expire',KEYS[1],600) end; return n",{keys:['clipring:attempt:'+ip],arguments:[]})<=12
  },
  async touch(token){await client.setEx(onlineKey(token),presenceSeconds,'1')},
  async present(tokens){
   if(!tokens.length)return new Set()
   const values=await client.mGet(tokens.map(onlineKey))
   return new Set(tokens.filter((_,i)=>values[i]==='1'))
  },
  async health(){return await client.ping()==='PONG'}
 }
}
export function localStore(){
 let current={}
 const attempts=new Map(),presence=new Map()
 return {
  async read(){return structuredClone(current)},
  async save(state){if(state.version!==current.version)return false;current=structuredClone({...state,version:randomUUID()});return true},
  async allow(bucket){
   let a=attempts.get(bucket)
   if(!a||Date.now()-a.start>600000){a={start:Date.now(),count:0};attempts.set(bucket,a)}
   return ++a.count<=12
  },
  async touch(token){presence.set(token,Date.now()+presenceSeconds*1000)},
  async present(tokens){return new Set(tokens.filter(t=>presence.get(t)>Date.now()))},
  async health(){return true}
 }
}
