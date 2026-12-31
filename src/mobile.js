'use strict';
function exportWidth(){
 return Number(document.querySelector('#resolution [aria-pressed=true]').dataset.width)
}
function lightMode(){return exportWidth()<=720}
function videoRate(){return {540:1700000,720:2850000,1080:5600000}[exportWidth()]}
function sizeForExport(){
 canvas.width=exportWidth();canvas.height=canvas.width*16/9
}
function chooseSize(width){
 const hint={
  540:'Совместимый режим · 540 × 960. Оставь страницу на экране до конца записи.',
  720:'Для телефона · 720 × 1280. Снижает нагрузку при монтаже.',
  1080:'Full HD · 1080 × 1920. Требуется больше памяти.'
 }
 for(const b of $('resolution').children)b.setAttribute('aria-pressed',+b.dataset.width===width)
 $('resolutionHint').textContent=hint[width]
}
function setupSize(){
 const mobile=/iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 chooseSize(ios&&window.MediaRecorder&&canvas.captureStream?540:mobile?720:1080)
 $('resolution').onclick=e=>{if(e.target.dataset.width&&!busy)chooseSize(+e.target.dataset.width)}
}

// Keep only the interrupted form, never the selected media. A normal stop or
// completed export clears it. Don't overwrite a different tab's pending job.
const interruptedKey='clipring:interrupted:1'
const draftFields=['length','hook','headline','hookSeconds','subs','times','height','photo','auto','start','fit','sfx']
let pendingJob
function storeJob(){
 try{
  const values={}
  for(const key of draftFields){
   const el=$(key)
   values[key]=el.type==='checkbox'?el.checked:el.value
  }
  pendingJob={framingVersion:1,customTimes,layout:selectedLayout(),created:Date.now(),id:web?vod():null,width:exportWidth(),count,focus,values}
  localStorage.setItem(interruptedKey,JSON.stringify(pendingJob))
 }catch{}
}
function jobStage(stage){
 if(!pendingJob||pendingJob.stage===stage)return
 pendingJob.stage=stage
 try{
  if(JSON.parse(localStorage.getItem(interruptedKey))?.created===pendingJob.created)localStorage.setItem(interruptedKey,JSON.stringify(pendingJob))
 }catch{}
}
function forgetJob(){
 try{
  if(pendingJob&&JSON.parse(localStorage.getItem(interruptedKey))?.created===pendingJob.created)localStorage.removeItem(interruptedKey)
 }catch{}
 pendingJob=null
 $('recovered').hidden=true
}
function recoverJob(){
 // An explicit shared time takes priority over an interrupted export.
 const requested=new URLSearchParams(location.hash.slice(1))
 if(/^\d{1,15}$/.test(requested.get('vod'))&&/^\d{1,6}$/.test(requested.get('start')))return
 let saved
 try{
  saved=JSON.parse(localStorage.getItem(interruptedKey))
  if(!saved)return
  if(!saved.created||Date.now()-saved.created>7200000){localStorage.removeItem(interruptedKey);return}
 }catch{return}
 const hash=location.hash.match(/^#(?:vod=)?(\d{1,15})$/)
 const ytHash=new URLSearchParams(location.hash.slice(1)).get('yt')
 if(hash&&hash[1]!==saved.id||ytHash&&'yt:'+ytHash!==saved.id)return
 if(saved.id!==null&&!/^(?:\d{1,15}|yt:[\w-]{11})$/.test(saved.id))return
 if(!saved.values||![540,720,1080].includes(saved.width))return
 pendingJob=saved
 for(const key of draftFields){
  const el=$(key),value=saved.values[key]
  if(key==='fit'&&saved.framingVersion!==1)el.checked=true
  else if(el.type==='checkbox')el.checked=value===true
  else if(typeof value==='string')el.value=value
 }
 if(Number.isInteger(saved.count)&&saved.count>=1&&saved.count<=5)count=saved.count
 if(['all','fun','fight','wow'].includes(saved.focus))focus=saved.focus
 for(const b of $('count').children)b.setAttribute('aria-pressed',+b.textContent===count)
 for(const b of $('focus').children)b.setAttribute('aria-pressed',b.dataset.mode===focus)
 if(saved.id)$('url').value=saved.id.startsWith('yt:')?ytURL(saved.id):'https://www.twitch.tv/videos/'+saved.id
 customTimes=saved.customTimes??(saved.values.times!=='23, 50')
 const layout=saved.layout??(saved.values.banner?'both':'rings')
 for(const option of document.querySelectorAll('input[name="clipMode"]')){
  if(option.value===layout)option.checked=true
 }
 syncLayout()
 $('manual').hidden=$('auto').checked
 $('quantity').hidden=!$('auto').checked
 const speechInterrupted=saved.stage==='speech'
 if(speechInterrupted)$('subs').checked=false
 chooseSize(saved.width===1080?720:540)
 typeControls();mode(!!saved.id)
 if(saved.id)inspectURL()
 const need=[(!saved.id||saved.id.startsWith('yt:'))&&'видео',layoutOptions(selectedLayout()).ads&&'баннер'].filter(Boolean)
 $('recovered').hidden=false
 $('recoveredNote').textContent='Монтаж прервался. Восстановили настройки и выбрали '+exportWidth()+'p. '+(speechInterrupted?'Сбой произошёл при подготовке субтитров. Они отключены на эту попытку. ':'')+(need.length?'Выбери '+need.join(' и ')+' заново. ':'')+'Нажми «Создать нарезку», чтобы начать сначала.'
 $('dismissDraft').onclick=forgetJob
}

// A stalled player/codec may never settle its promise. Limit individual
// waits, never the total duration of a working export.
function bounded(task,ms=16000,message='Браузер не ответил вовремя.',signal=controller?.signal){
 let release
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(Error('Отменено'))
  const timer=setTimeout(()=>reject(Error(message)),ms)
  const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
  if(signal?.aborted)abort()
  else signal?.addEventListener('abort',abort,{once:true})
  Promise.resolve(task).then(resolve,reject)
  release=cleanup
 }).finally(()=>release?.())
}
