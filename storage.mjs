import {randomUUID} from 'node:crypto'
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
  async health(){return await client.ping()==='PONG'}
 }
}
export function localStore(){
 let current={},count=0,start=0
 return {
  async read(){return structuredClone(current)},
  async save(state){if(state.version!==current.version)return false;current=structuredClone({...state,version:randomUUID()});return true},
  async allow(){if(Date.now()-start>600000){count=0;start=Date.now()}return ++count<=12},
  async health(){return true}
 }
}
