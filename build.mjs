import fs from 'node:fs'
import {Buffer} from 'node:buffer'
const read=f=>fs.readFileSync('src/'+f,'utf8')
const logo='data:image/svg+xml;base64,'+Buffer.from(read('logo.svg')).toString('base64')
const page=read('index.html').replaceAll('logo.svg',logo).replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
const assets=Object.fromEntries([...page.matchAll(/<script src="([^"]+)"/g)].map(([,s])=>['/'+s,read(s)]))
for(const name of ['speech.js','vendor/ort-wasm-simd-threaded.jsep.mjs','vendor/mediabunny.mjs','vendor/transformers.mjs','vendor/mediabunny.LICENSE','vendor/transformers.LICENSE'])assets['/'+name.split('/').pop()]=read(name)
assets['/fragment.mjs']=read('fragment.mjs').replace('./vendor/mediabunny.mjs','./mediabunny.mjs')
// The host takes one ES module. Keep the vendor scope isolated and only
// initialise the demuxer on a fragment request.
const vendor=read('vendor/mediabunny.mjs')
const split=vendor.lastIndexOf('export{')
if(split<0)throw Error('Missing media exports')
const names=vendor.slice(split+7,vendor.lastIndexOf('}')).split(',').map(pair=>{
 const [local,name]=pair.trim().split(' as ')
 return JSON.stringify(name||local)+':'+local
})
const library='function serverMedia(){'+vendor.slice(0,split)+';return {'+names.join(',')+'}}\n'
const fragment=read('fragment.mjs').replace(/^import .*$/m,'let mb').replace('export async function makeFragment(format,start,length){','async function makeFragment(format,start,length){mb??=serverMedia();')
const access='const GATE_HTML='+JSON.stringify(read('gate.html').replaceAll('logo.svg',logo))+'\n'+read('access.mjs')+'\n'
const api=access+library+fragment.replace('export async function packTwitch(bytes){','async function packTwitch(bytes){mb??=serverMedia();')+read('api.mjs').replace(/^import .*$/m,'').replace("if(path.startsWith('/api/'))", `if(Object.hasOwn(assets,path))return new Response(assets[path],{headers:{...headers,'Content-Type':path.endsWith('.LICENSE')?'text/plain':'text/javascript; charset=utf-8'}})
 if(path.startsWith('/api/'))`)
fs.mkdirSync('dist/server',{recursive:true})
fs.writeFileSync('dist/server/index.js','const REPLAY_DATA='+JSON.stringify(JSON.parse(read('replays.json')))+'\nconst HTML='+JSON.stringify(page)+'\nconst assets='+JSON.stringify(assets)+'\n'+api)
