'use strict';
// The VOD's fragment timestamps refer to a long-running stream.
// Rebase both tracks to a shared origin without re-encoding the source.
function normalizeMP4(array){
 const view=new DataView(array),n=view.byteLength
 function boxes(a,b){
  const list=[]
  while(a+8<=b){
   let size=view.getUint32(a),header=8
   const name=String.fromCharCode(...new Uint8Array(array,a+4,4))
   if(size===1){size=Number(view.getBigUint64(a+8));header=16}
   if(size===0)size=b-a
   if(size<header||a+size>b)throw Error('Twitch прервал передачу фрагмента. Повтори попытку.')
   list.push({name,from:a,a:a+header,b:a+size});a+=size
  }
  return list
 }
 const inside=(p,t)=>boxes(p.a,p.b).filter(x=>x.name===t)
 const all=boxes(0,n),moov=all.find(x=>x.name==='moov')
 if(!moov)throw Error('Не удалось прочитать фрагмент Twitch.')
 const tracks=new Map()
 for(const trak of inside(moov,'trak')){
  const tk=inside(trak,'tkhd')[0],md=inside(inside(trak,'mdia')[0],'mdhd')[0]
  const read=p=>view.getUint32(p.a+(view.getUint8(p.a)===1?20:12))
  tracks.set(read(tk),{scale:read(md),prev:0,carry:0})
 }
 const times=[];let origin=Infinity,idx=0
 for(const frag of all.filter(x=>x.name==='moof')){
  const mf=inside(frag,'mfhd')[0]
  if(mf)view.setUint32(mf.a+4,++idx)
  for(const traf of inside(frag,'traf')){
   const tf=inside(traf,'tfhd')[0],dt=inside(traf,'tfdt')[0]
   if(!dt||!tf)continue
   const tr=tracks.get(view.getUint32(tf.a+4))
   if(!tr?.scale)throw Error('Неизвестный формат звука или видео.')
   const wide=view.getUint8(dt.a)===1,at=dt.a+4
   const raw=wide?Number(view.getBigUint64(at)):view.getUint32(at)
   if(!wide&&raw<tr.prev-0x80000000)tr.carry+=0x100000000
   tr.prev=raw
   const time=raw+tr.carry
   origin=Math.min(origin,time/tr.scale)
   times.push({at,wide,time,scale:tr.scale})
  }
 }
 if(!times.length)throw Error('В загруженной записи нет видеокадров.')
 for(const {at,wide,time,scale} of times){
  const t=Math.max(0,Math.round(time-origin*scale))
  if(wide)view.setBigUint64(at,BigInt(t));else view.setUint32(at,t)
 }
 // Discard event boxes and obsolete indices with timestamps from the full archive.
 const output=all.filter(x=>['ftyp','moov','moof','mdat'].includes(x.name))
 return new Blob(output.map(x=>new Uint8Array(array,x.from,x.b-x.from)),{type:'video/mp4'})
}
