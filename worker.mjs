export default {
 async fetch(request,env){
  const u=new URL(request.url),path=u.pathname
  const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
  if(!request.headers.get('oai-authenticated-user-id'))return new Response('Войдите в ChatGPT',{status:401,headers})
  const active=!!(env.CLIP_KEY && env.CLIP_ORIGIN)
  if(path==='/'||path==='/index.html'){
   headers['Content-Type']='text/html; charset=utf-8'
   return new Response(active?HTML.replace('const connected=false;', 'const connected=true;'):HTML,{headers})
  }
  if(!active||!/^\/api\/jobs(?:\/[a-f0-9]{32}(?:\/[0-4])?)?$/.test(path))return new Response(null,{status:404})
  if(request.headers.get('X-ClipRing')!=='1'||!['GET','DELETE','POST'].includes(request.method))return new Response(null,{status:403})
  let body
  if(request.method==='POST'){
   if(Number(request.headers.get('content-length'))>4096)return new Response(null,{status:413})
   body=await request.text()
   if(body.length>3000)return new Response(null,{status:413})
  }
  try{
   const url=new URL(path.slice(4),env.CLIP_ORIGIN)
   if(url.protocol!=='https:'||!url.hostname.endsWith('.onrender.com'))throw Error()
   const r=await fetch(url,{method:request.method,redirect:'manual',body,headers:{
    Authorization:'Bearer '+env.CLIP_KEY,'Content-Type':'application/json'
   }})
   headers['Content-Type']=r.headers.get('content-type')||'application/octet-stream'
   if(r.status>=300&&r.status<400)throw Error()
   return new Response(r.body,{status:r.status,headers})
  }catch{return Response.json({detail:'Сервер пока не отвечает. Повтори попытку или выбери Google Colab.'},{status:503,headers})}
 }
}
