import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {createGzip} from 'node:zlib'
import {redisStore,localStore} from './storage.mjs'
import worker,{parseOwner} from './dist/server/index.js'
const owner=parseOwner(process.env.OWNER_RECORD)
let store
if(process.env.REDIS_URL){
 const {createClient}=await import('redis')
 const db=createClient({url:process.env.REDIS_URL,disableOfflineQueue:true,socket:{connectTimeout:4500}})
 db.on('error',()=>console.error('Storage connection unavailable'))
 await db.connect()
 store=redisStore(db)
}else if(process.env.NODE_ENV==='test'&&!process.env.RENDER)store=localStore()
else throw Error('REDIS_URL is required')
const host=process.env.RENDER_EXTERNAL_HOSTNAME
if(process.env.RENDER&&!host)throw Error('Missing Render host')
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/healthz'&&req.method==='GET'){
   res.writeHead(await store.health()?200:503,{'Cache-Control':'no-store'})
   return res.end('Clip by Artik')
  }
  if(!['GET','POST','HEAD'].includes(req.method)||!/^\/(?![\/\\])/.test(req.url))return res.writeHead(400).end()
  const origin=host?'https://'+host:'http://'+req.headers.host
  const url=new URL(req.url,origin)
  if(url.origin!==origin)return res.writeHead(400).end()
  const headers=new Headers()
  for(const name of ['origin','cookie','content-type','x-clipring'])if(req.headers[name])headers.set(name,req.headers[name])
  let size=0
  const chunks=[]
  for await(const part of req){
   size+=part.length
   if(size>65536)return res.writeHead(413).end()
   chunks.push(part)
  }
  const client=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim()
  const request=new Request(url,{method:req.method==='HEAD'?'GET':req.method,headers,body:req.method==='POST'?Buffer.concat(chunks):undefined})
  const response=await worker.fetch(request,{owner,store,client})
  const h=Object.fromEntries(response.headers)
  if(h['set-cookie'])h['set-cookie']=response.headers.getSetCookie()
  h['x-content-type-options']='nosniff'
  h['x-frame-options']='DENY'
  h['referrer-policy']='strict-origin-when-cross-origin'
  h['x-robots-tag']='noindex, nofollow'
  const zip=/\bgzip\b/.test(req.headers['accept-encoding']||'')&&/^text\//.test(h['content-type']||'')
  if(zip){delete h['content-length'];h['content-encoding']='gzip';h.vary='Accept-Encoding'}
  res.writeHead(response.status,h)
  if(!response.body||req.method==='HEAD')return res.end()
  await pipeline(Readable.fromWeb(response.body),...(zip?[createGzip({level:4})]:[]),res)
 }catch{
  if(res.headersSent)return res.destroy()
  res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}).end('Clip by Artik временно недоступен. Повтори попытку.')
 }
})
server.listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Clip by Artik listening'))
