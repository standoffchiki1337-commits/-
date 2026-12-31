'use strict';
for(const tab of $('panes').children)tab.onclick=()=>{
 $('settings').dataset.pane=tab.dataset.pane
 for(const item of $('panes').children)item.setAttribute('aria-pressed',item===tab)
}
;(()=>{
const narrow=matchMedia('(max-width:940px)')
const drawer=$('drawer'),styles=$('styles'),saveBox=$('nameStyle')
$('brandCopy').append(document.querySelector('nav .brand').cloneNode(true))
const art=$('peaks')
art.width=art.height=800
art.getContext('2d').drawImage(printFrame||makePrint(810),0,0,800,800)
const storageKey='artik.studio.styles.1'
let saved=[],hideToast
const games=Object.fromEntries([...document.querySelectorAll('input[name=game]')].map(e=>[e.value,e.getAttribute('aria-label')]))
const modes=['rings','plain','both','banner']
try{saved=JSON.parse(localStorage.getItem(storageKey)||'[]').filter(x=>x&&typeof x.name==='string'&&Object.hasOwn(games,x.game)&&modes.includes(x.mode)&&[540,720,1080].includes(x.width)&&[1,2,3,4,5].includes(x.count))}catch{}
const defaultStyle={mode:'rings',game:'rings',length:60,count:1,auto:true,fit:true,hook:true,hookSeconds:3,subs:false,sfx:true,focus:'all'}
const presetList=[
 {...defaultStyle,name:'Момент со стрима',desc:'Кольца и заголовок',focus:'wow'},
 {...defaultStyle,name:'Быстрый клип',desc:'Зигзаг и субтитры',length:15,game:'zigzag',subs:true,hook:false,focus:'fun'},
 {...defaultStyle,name:'На весь экран',desc:'Только видео',length:30,mode:'plain',fit:false,hook:false,sfx:false}
]
function present(d){if(!d.open&&!busy){stop();d.showModal()}}
function notice(s){clearTimeout(hideToast);$('toast').hidden=false;$('toast').textContent=s;hideToast=setTimeout(()=>$('toast').hidden=true,2400)}
function summary(){
 const total=$('auto').checked?count:1
 const quality=exportWidth()+'p'
 const time=n('length')+' сек'
 const label=total>1?total+' × '+time:time
 $('spec').textContent='9:16  ·  '+quality
 $('summary').textContent=narrow.matches?label+'\n'+quality+' · 9:16':label+'   ·   '+quality+'   ·   9:16'
 $('summary').setAttribute('aria-label','Изменить параметры монтажа, '+label+', '+quality)
 $('url').placeholder=innerWidth<390?'Twitch или YouTube':'Ссылка на Twitch или YouTube'
}
function tab(id){document.querySelector('#panes [data-pane="'+id+'"]').click()}
function reveal(id){$(id).scrollIntoView({block:'nearest'})}
function updateCount(){$('savedCount').textContent=saved.length}
function storeStyles(list){try{localStorage.setItem(storageKey,JSON.stringify(list));saved=list;updateCount();return true}catch{return false}}
function snapshot(name){
 return {name,game:$('gamePicker').dataset.choice,mode:selectedLayout(),length:n('length'),count,width:exportWidth(),focus,auto:$('auto').checked,fit:$('fit').checked,hook:$('hook').checked,hookSeconds:n('hookSeconds'),subs:$('subs').checked,sfx:$('sfx').checked,times:$('times').value,photo:n('photo'),height:n('height')}
}
function apply(p){
 if(busy||loading)return
 styles.close()
 for(const key of ['fit','auto','hook','subs','sfx'])$(key).checked=!!p[key]
 for(const key of ['length','hookSeconds','times','height','photo'])if(p[key]!=null)$(key).value=p[key]
 customTimes=p.times!=null
 document.querySelector('input[name=clipMode][value="'+p.mode+'"]').checked=true
 const game=document.querySelector('input[name=game][value="'+p.game+'"]')
 game.checked=true;selectGame(game)
 if(p.width)chooseSize(p.width)
 $('manual').hidden=p.auto;$('quantity').hidden=!p.auto
 syncLayout();typeControls()
 $('count').children[p.count-1].click()
 const filter=[...$('focus').children].find(b=>b.dataset.mode===p.focus)
 if(filter)filter.click()
 sourceLabels();summary();tab('visual')
 reveal('preview');notice('Применён стиль «'+p.name+'»')
}
function thumb(p){
 const c=document.createElement('canvas');c.width=135;c.height=240
 const g=c.getContext('2d');g.scale(.25,.25)
 const opt=layoutOptions(p.mode)
 if(opt.split){avatar(g,0);makeGame(p.game,()=>{}).draw(g,.6)}
 else {g.save();g.translate(-270,0);g.scale(2,2);avatar(g,0);g.restore()}
 if(p.hook||p.subs)drawType(g,'ВЫШЕ ОБЛАКОВ',p.hook,0)
 if(opt.ads)box(g,0,416,540,128,0,'#ff713d')
 c.setAttribute('aria-hidden','true')
 return c
}
function list(mine){
 $('personal').setAttribute('aria-pressed',mine);$('builtIn').setAttribute('aria-pressed',!mine)
 const container=$('collection')
 container.replaceChildren()
 if(mine&&!saved.length){
  const p=document.createElement('p');p.textContent='Здесь появятся твои стили. Настрой кадр, длительность и текст, затем сохрани их для следующего ролика.';container.append(p)
 }
 for(const [index,p] of (mine?saved:presetList).entries()){
  const row=document.createElement('div'),select=document.createElement('button'),label=document.createElement('span'),title=document.createElement('b'),info=document.createElement('small')
  row.className='choiceRow';select.className='choice'
  title.textContent=p.name
  info.textContent=(p.desc||(layoutOptions(p.mode).split?games[p.game]:'Весь экран')+(layoutOptions(p.mode).ads?' и баннер':''))+' · '+(p.auto&&p.count>1?p.count+' × ':'')+p.length+' сек'+(p.width?' · '+p.width+'p':'')
  label.append(title,info);select.append(thumb(p),label);select.onclick=()=>apply(p);row.append(select)
  if(mine){
   const remove=document.createElement('button')
   remove.className='remove';remove.innerHTML=icon('trash');remove.setAttribute('aria-label','Удалить стиль '+p.name)
   remove.onclick=()=>{
    if(!remove.classList.contains('confirm')){
     remove.classList.add('confirm');remove.textContent='Удалить?'
     setTimeout(()=>{remove.classList.remove('confirm');remove.innerHTML=icon('trash')},3000);return
    }
    if(storeStyles(saved.filter((_,i)=>i!==index)))list(true)
    else remove.textContent='Ошибка'
   }
   row.append(remove)
  }
  container.append(row)
 }
}
$('saveForm').onsubmit=e=>{
 e.preventDefault();const name=$('styleName').value.trim()
 if(!name){$('saveError').textContent='Введи название стиля.';return}
 if(saved.some(p=>p.name.toLowerCase()===name.toLowerCase())){$('saveError').textContent='Такое название уже есть. Введи другое.';return}
 if(!storeStyles([snapshot(name),...saved])){$('saveError').textContent='Браузер заблокировал сохранение. Открой макет в обычной вкладке.';return}
 saveBox.close();notice('Стиль сохранён в «Мои стили»')
}
$('burger').onclick=()=>{updateCount();present(drawer);$('burger').setAttribute('aria-expanded','true')}
drawer.onclose=()=>$('burger').setAttribute('aria-expanded','false')
$('leave').onclick=()=>drawer.close()
for(const b of document.querySelectorAll('.dismiss'))b.onclick=()=>b.closest('dialog').close()
for(const d of [styles,saveBox,drawer,$('guide')])d.addEventListener('click',e=>{
 const r=d.getBoundingClientRect()
 if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close()
})
$('personal').onclick=()=>list(true)
$('builtIn').onclick=()=>list(false)
for(const b of document.querySelectorAll('[data-go]'))b.onclick=()=>{
 const link=b.dataset.go
 if(drawer.open)drawer.close()
 if(styles.open)styles.close()
 if(link==='edit')scrollTo(0,0)
 if(link==='info')$('help').click()
 if(link==='gate')$('openAccess').click()
 if(link==='presets'||link==='mine'){list(link==='mine');present(styles);styles.scrollTop=0}
 if(link==='games'){
  tab('visual')
  if(!layoutOptions(selectedLayout()).split)document.querySelector('input[name=clipMode][value="'+(selectedLayout()==='banner'?'both':'rings')+'"]').click()
  reveal('gamePicker')
 }
 if(link==='words'){tab('words');reveal('words')}
 if(link==='save'){$('styleName').value='';$('saveError').textContent='';present(saveBox);$('styleName').focus()}
}
$('summary').onclick=()=>{tab('cut');reveal('cut')}
$('settings').addEventListener('input',summary)
$('settings').addEventListener('click',summary)

$('screen').onclick=()=>{if(!busy)$('play').click()}
document.addEventListener('keydown',e=>{
 if(!busy&&e.key===' '&&!e.repeat&&!document.querySelector('dialog[open]')&&e.target===document.body){e.preventDefault();$('play').click()}
})
for(const [id,key] of [['external','link'],['local','file']])$(id).insertAdjacentHTML('afterbegin','<i>'+icon(key)+'</i>')
window.addEventListener('resize',summary)
summary();updateCount()
})()
