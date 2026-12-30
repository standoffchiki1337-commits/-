;(()=>{
 const el=id=>document.getElementById(id),panel=el('accessPanel'),error=el('accessError')
 async function call(action,body){
  const res=await fetch('/access/'+action,body?{method:'POST',headers:{'Content-Type':'application/json','X-ClipRing':'1'},body:JSON.stringify(body)}:{cache:'no-store'})
  if(res.status===401||res.redirected){location.reload();throw Error('Войди повторно.')}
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
 let guests=[],limit=0,issuing=false
 function renderList(){
  const q=el('guestSearch').value.toLowerCase().trim()
  const matching=guests.filter(g=>[g.code,g.name].some(v=>v?.toLowerCase().includes(q)))
  el('guestList').replaceChildren()
  el('guestEmpty').hidden=matching.length>0
  for(const entry of matching){
   const li=document.createElement('li'),info=document.createElement('div')
   const title=document.createElement('strong'),meta=document.createElement('span')
   title.textContent=entry.name||entry.code
   meta.textContent=(entry.name?entry.code+' · ':'')+(entry.used?'Вход выполнен':'Ждёт входа')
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
  if(data){guests=data.guests;limit=data.limit}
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
  el('ownerTools').hidden=true;el('userCode').textContent='Проверяем доступ…'
  panel.showModal()
  panel.scrollTop=0
  const data=await call('status')
  el('userCode').textContent=(data.role==='owner'?'Администратор':'Гость')+' · '+data.code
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
  guests=[]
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
 const verify=()=>{if(!document.hidden)call('status').catch(()=>{})}
 window.addEventListener('pageshow',e=>{if(e.persisted)verify()})
 document.addEventListener('visibilitychange',verify)
 setInterval(verify,60000)
})()
