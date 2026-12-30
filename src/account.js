;(()=>{
 const el=id=>document.getElementById(id),panel=el('accessPanel'),error=el('accessError')
 const ended=el('sessionEnded')
 ended.oncancel=e=>e.preventDefault()
 el('returnToLogin').onclick=()=>location.reload()
 async function call(action,body){
  const res=await fetch('/access/'+action,body?{method:'POST',headers:{'Content-Type':'application/json','X-ClipRing':'1'},body:JSON.stringify(body)}:{cache:'no-store'})
  if(res.status===401||res.redirected){
   if(!ended.open)ended.showModal()
   throw Error('Войди повторно.')
  }
  const data=await res.json()
  if(!res.ok)throw Error(data.detail||'Действие недоступно.')
  return data
 }
 function act(fn){
  return async event=>{
   event.preventDefault()
   const button=event.submitter||event.currentTarget
   if(button.disabled)return
   button.disabled=true;error.textContent=''
   try{await fn()}catch(err){error.textContent=err.message||'Попробуй ещё раз.'}
   finally{button.disabled=false}
  }
 }
 let guests=[],limit=0,issuing=false,onlineOnly=false,revision=0
 function countOnline(){
  el('onlineCount').textContent=String(guests.filter(g=>g.online).length)
 }
 el('onlyOnline').onclick=()=>{
  onlineOnly=!onlineOnly
  el('onlyOnline').setAttribute('aria-pressed',String(onlineOnly))
  renderList()
 }
 function renderList(){
  const q=el('guestSearch').value.toLowerCase().trim()
  const matching=guests.filter(g=>(!onlineOnly||g.online)&&[g.code,g.name].some(v=>v?.toLowerCase().includes(q)))
  countOnline()
  el('guestList').replaceChildren()
  el('guestEmpty').textContent=onlineOnly&&!q?'Сейчас никого нет в сети.':'Совпадений нет.'
  el('guestEmpty').hidden=matching.length>0
  for(const entry of matching){
   const li=document.createElement('li'),info=document.createElement('div')
   const title=document.createElement('strong'),meta=document.createElement('span')
   title.textContent=entry.name||entry.code
   meta.textContent=(entry.name?entry.code+' · ':'')+(entry.online?'Онлайн':entry.used?'Не в сети':'Ещё не входил')
   meta.className=entry.online?'here':''
   info.append(title,meta)
   const button=document.createElement('button')
   button.textContent='Отозвать'
   button.setAttribute('aria-label','Отозвать доступ '+(entry.name||entry.code))
   button.onclick=act(async()=>{
    if(!confirm('Отозвать доступ '+(entry.name?entry.name+' ('+entry.code+')':entry.code)+'? Гость не сможет войти с этим кодом.'))return
    const data=await call('revoke',{code:entry.code})
    if(el('guestCode').textContent===entry.code)clearSecret()
    updateGuests(data)
   })
   li.append(info,button)
   el('guestList').append(li)
  }
 }
 function updateGuests(data){
  if(data){
   revision++
   guests=data.guests.map(g=>({...g,online:g.online??guests.find(old=>old.code===g.code)?.online??false}))
   limit=data.limit
  }
  const showing=!el('guestDetails').hidden,full=guests.length>=limit
  el('guestState').textContent=guests.length+' из '+limit
  el('issueForm').hidden=showing||full
  el('fullList').hidden=showing||!full
  el('roster').hidden=showing||!guests.length
  renderList()
 }
 function clearSecret(){
  el('guestDetails').hidden=true
  el('createdFor').textContent=el('guestCode').textContent=el('guestPassword').textContent=''
  el('copyGuest').textContent='Скопировать ссылку и данные'
 }
 el('guestSearch').oninput=renderList
 el('openAccess').onclick=act(async()=>{
  el('presenceNote').hidden=true;el('ownerTools').hidden=true;el('userCode').textContent='Проверяем доступ…'
  panel.showModal()
  panel.scrollTop=0
  const data=await call('status')
  el('userCode').textContent=(data.role==='owner'?'Администратор':'Гость')+' · '+data.code
  el('presenceNote').hidden=data.role==='owner'
  if(data.role==='owner'){
   const roster=await call('guests')
   if(!panel.open)return
   updateGuests(roster);el('ownerTools').hidden=false
  }
 })
 function canClose(){
  return !issuing&&(el('guestDetails').hidden||el('copyGuest').dataset.done||confirm('Закрыть окно? Этот пароль больше не будет показан.'))
 }
 el('closeAccess').onclick=()=>{if(canClose())panel.close()}
 panel.oncancel=e=>{if(!canClose())e.preventDefault()}
 panel.onclose=()=>{
  clearSecret()
  el('guestSearch').value=el('guestName').value=''
  el('guestList').replaceChildren()
  guests=[];revision++;onlineOnly=false
  el('onlyOnline').setAttribute('aria-pressed','false')
 }
 el('savedGuest').onclick=()=>{
  if(!el('copyGuest').dataset.done&&!confirm('Ты сохранил пароль? После нажатия «ОК» он исчезнет.'))return
  clearSecret();updateGuests();el('guestName').focus()
 }
 el('issueForm').onsubmit=act(async()=>{
  if(issuing||!el('guestDetails').hidden)return
  issuing=true
  const name=el('guestName').value.trim()
  try{
   const data=await call('issue',{name})
   el('guestSearch').value=el('guestName').value=''
   onlineOnly=false;el('onlyOnline').setAttribute('aria-pressed','false')
   el('createdFor').textContent=name?'Доступ для '+name:'Новый гостевой доступ'
   el('guestCode').textContent=data.code
   el('guestPassword').textContent=data.password
   delete el('copyGuest').dataset.done
   el('guestDetails').hidden=false
   updateGuests(data);el('copyGuest').focus()
  }finally{issuing=false}
 })
 el('copyGuest').onclick=act(async()=>{
  try{
   await navigator.clipboard.writeText('Clip by Artik\n'+location.origin+'/\nКод '+el('guestCode').textContent+'\nПароль '+el('guestPassword').textContent)
   el('copyGuest').textContent='Скопировано';el('copyGuest').dataset.done='1'
  }catch{error.textContent='Выдели и скопируй данные вручную.'}
 })
 el('logoutAccess').onclick=act(async()=>{
  if(!canClose())return
  if(!confirm('Выйти из Clip by Artik? Несохранённые нарезки будут потеряны.'))return
  await call('logout',{});location.reload()
 })
 let refreshing=false,pinging=false
 async function refresh(){
  if(ended.open||!panel.open||el('ownerTools').hidden||document.hidden||refreshing||issuing)return
  const previous=revision
  refreshing=true
  try{
   const data=await call('guests')
   if(previous!==revision||!panel.open||issuing)return
   el('presenceTime').textContent='Обновление каждые 15 с'
   if(JSON.stringify(data.guests)!==JSON.stringify(guests))updateGuests(data)
  }catch{el('presenceTime').textContent='Статусы устарели'}
  finally{refreshing=false}
 }
 async function verify(){
  if(ended.open||document.hidden||pinging)return
  pinging=true
  try{await call('active',{})}catch{}finally{pinging=false}
 }
 window.addEventListener('pageshow',()=>{verify();refresh()})
 document.addEventListener('visibilitychange',()=>{verify();refresh()})
 setInterval(verify,25000)
 setInterval(refresh,15000)
})()
