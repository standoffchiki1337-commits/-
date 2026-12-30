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
 function showGuest(state){
  el('guestState').textContent=state==='used'?'Код привязан к браузеру гостя.':state==='ready'?'Код выдан. Гость ещё не входил.':'Можно добавить одного человека.'
  el('issueForm').hidden=!!state;el('revokeAccess').hidden=!state
 }
 function clearSecret(){
  el('guestDetails').hidden=true
  el('guestCode').textContent=el('guestPassword').textContent=''
  el('copyGuest').textContent='Скопировать код и пароль'

 }
 el('openAccess').onclick=act(async()=>{
  el('ownerTools').hidden=true;el('userCode').textContent='Проверяем доступ…'
  panel.showModal()
  const data=await call('status')
  el('userCode').textContent=(data.role==='owner'?'Владелец':'Гость')+' · '+data.code
  if(data.role==='owner'){el('ownerTools').hidden=false;showGuest(data.guest)}
 })
 el('closeAccess').onclick=()=>panel.close()
 panel.onclose=clearSecret
 el('issueForm').onsubmit=act(async()=>{
  const data=await call('issue',{})
  if(!panel.open)return
  showGuest('ready')
  el('guestCode').textContent=data.code
  el('guestPassword').textContent=data.password
  el('guestDetails').hidden=false
 })
 el('copyGuest').onclick=act(async()=>{
  try{
   await navigator.clipboard.writeText('Clip by Artik\n'+location.origin+'/\nКод '+el('guestCode').textContent+'\nПароль '+el('guestPassword').textContent)
   el('copyGuest').textContent='Скопировано'
  }catch{error.textContent='Выдели и скопируй данные вручную.'}
 })
 el('revokeAccess').onclick=act(async()=>{
  if(!confirm('Отключить гостя? Его код и пароль перестанут работать.'))return
  await call('revoke',{});clearSecret();showGuest(null)
 })
 el('logoutAccess').onclick=act(async()=>{
  if(!confirm('Выйти из Clip by Artik? Несохранённые нарезки будут потеряны.'))return
  await call('logout',{});location.reload()
 })
 const verify=()=>{if(!document.hidden)call('status').catch(()=>{})}
 window.addEventListener('pageshow',e=>{if(e.persisted)verify()})
 document.addEventListener('visibilitychange',verify)
 setInterval(verify,60000)
})()
