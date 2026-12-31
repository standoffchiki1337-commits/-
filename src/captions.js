'use strict';
// All times in this module are relative to the selected source clip, excluding ad breaks.
// One asterisk per matched token. Keep punctuation and the original word times.
const rudeRoots=[
 /^(?:за|на|до|про|от|по|при|вы|у|под|раз|об|с|в|пере|ни|не|недо|долб[оа]|зло|насто|мозго|одно|рас|ебано)?[ъь]?(?:еб(?:$|[ауиелнт]|ок|ыр|ыв|ск|ом|ош)|епт|епан|ипат|ибан)/u,
 /^(?:на|за|до|по|от|при|о|а|ни|не|про|вы|под|рас|раз|с|пере|в|об|без|много|один|все|моно)?ху(?:[йяеию]|л[еи]$)/u,
 /^(?:за|на|от|про|по|до|раз|рас|при|с|в|вы|у|под|пере|об|бес|ни|не|о|а|беспро)?п[ие]зд/u,
 /^(?:бля+(?:[дт].*)?|бл[еи]ть|сука|суки|суку|суке|сукой|сукам|суками|суч(?:ка|ек|ар\p{L}*|ий|ья|ье|ку|ки)|мудак|мудач\p{L}*|мудил\p{L}*|г[ао]ндон\p{L}*|говно|говна|говнюк\p{L}*|дерьм[оа]|шлюх[аиуе]|жоп[аыеу]|залуп\p{L}*|пид(?:ор|ар|р|ерас)\p{L}*|нахер|похер|охренеть)$/u,
 /^(?:mother)?fuck(?:s|er|ers|ing|ed|in)?$|^(?:shit|bullshit|bitch|asshole|cunt|dickhead)(?:es|s|ty)?$/i
]
const similarLetters={a:'а',b:'в',c:'с',e:'е',h:'н',k:'к',o:'о',p:'р',t:'т',y:'у',x:'х',0:'о',3:'з'}
function maskText(text){
 return String(text??'').replace(/[\p{L}\p{M}0-9]+/gu,token=>{
  const word=token.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/\p{M}/gu,'')
  if(/^(?:ебенов|хулиган|бляха|сучок)/u.test(word))return token
  const key=word.replace(/[abcehkoptyx03]/g,c=>similarLetters[c]).replace(/(.)\1+/gu,'$1')
  return rudeRoots.some(re=>re.test(word)||re.test(key))?'*':token
 })
}

function cleanLine(text){
 return maskText(String(text??'').replace(/https?:\/\/\S+|www\.\S+|[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/gi,' ').replace(/\s+/gu,' ').trim())
}
function timedWords(chunks,len){
 const words=[]
 for(const c of chunks){
  const text=cleanLine(c.text).slice(0,40)
  if(!text||!Array.isArray(c.timestamp)||c.timestamp[0]==null)continue
  const from=Math.max(0,c.timestamp[0],words.at(-1)?.from||0)
  const to=Math.min(len,Math.max(from+.06,c.timestamp[1]??from+.65))
  if(!(from<to))continue
  const parts=text.split(' '),step=(to-from)/parts.length
  parts.forEach((s,j)=>{
   const prev=words.at(-1)
   if(prev&&/^[.,?!:…]+$/.test(s)){prev.text+=s;return}
   const start=Math.max(from+step*j,prev?prev.from+.025:0)
   if(start>=len)return
   if(prev)prev.to=Math.min(prev.to,start)
   words.push({from:start,to:Math.min(len,start+step),text:s})
  })
 }
 return words.filter(w=>w.to>w.from)
}
function groupWords(words,len){
 const cues=[]
 for(const w of words){
  let g=cues.at(-1)
  if(!g||w.from-g.to>.45||g.words.length>=4||w.to-g.from>2.2||g.text.length+w.text.length>22||/[?!….]$/.test(g.text)){
   g={words:[],from:w.from,text:''};cues.push(g)
  }
  g.words.push(w);g.to=w.to;g.text=(g.text+' '+w.text).trim()
 }
 cues.forEach((g,i)=>g.to=Math.min(len,cues[i+1]?.from??len,Math.max(g.to+.12,g.from+.38)))
 return cues
}
function hookText(pick={},cues=[],index=0){
 const seed=Math.floor(pick.start||0)+index
 const choose=list=>list[seed%list.length]
 const labels={
  Спор:['КТО ИЗ НИХ ПРАВ?','ВОТ ЭТО ПОВОРОТ В СПОРЕ','КАК БЫ ТЫ ОТВЕТИЛ?'],
  Юмор:['ПОПРОБУЙ НЕ ЗАСМЕЯТЬСЯ','НА ЭТОМ МОМЕНТЕ Я СДАЛСЯ','СМОТРИ НА ЕГО ЛИЦО'],
  Реакция:['ТЫ ТОЖЕ ЭТО ЗАМЕТИЛ?','ПРОСТО СЛЕДИ ЗА РЕАКЦИЕЙ','А ТЫ БЫ КАК ОТРЕАГИРОВАЛ?']
 }
 const title=cleanLine(pick.clipTitle).replace(/^(?:клип|clip)\s*[:\-–]?\s+/i,'').replace(/\s*[|·]\s*.*$/,'')
 const moment=title+' '+cues.map(g=>g.text).join(' ')
 for(const [re,line] of [
  [/клатч|один против|1\s*(?:v|в|vs)\s*[2-5]/i,'КАК ТАКОЕ ВООБЩЕ ТАЩИТЬ?'],
  [/скример|испуг|напуг/i,'СЛЕДИ ЗА ЕГО ЛИЦОМ'],
  [/забан|пермабан|разбан/i,'А ТЫ БЫ ДАЛ БАН?'],
  [/микрофон|микро выключ/i,'ЧТО ТАМ С МИКРОФОНОМ?'],
  [/донат|задонат/i,'ЧТО ЕМУ ПРИСЛАЛИ?!'],
  [/пари\s+на|поспорил|спорим/i,'СТОИЛО ЛИ СПОРИТЬ?'],
  [/выигр|проигр|побед|финал раунда/i,'КТО ЗАБЕРЁТ ПОБЕДУ?']
 ])if(re.test(moment))return line
 if(title.length>=7&&title.length<=38&&/[а-яёa-z]{3}/i.test(title)&&!/^([ахпфы]+|lol+|клип|без названия|момент|twitch|clip)[ !?.\d]*$/i.test(title)&&title.split(' ').length>1){
  return /[!?…]$/.test(title)?title:title.replace(/[.,]+$/,'')+'?!'
 }
 const quote=cues.filter(g=>g.text.length>=8&&/[?!]$/.test(g.text)&&g.words.length>=2).sort((a,b)=>b.text.length-a.text.length)[0]
 if(quote)return '«'+quote.text+'»'
 if(labels[pick.reason])return choose(labels[pick.reason])
 if(pick.messages>=15)return choose(['НА ЧТО ТАК РЕАГИРУЕТ ЧАТ?','ПОЧЕМУ ЧАТ ВЗОРВАЛСЯ?'])
 return choose(['ТЫ ЭТО ТОЖЕ ВИДЕЛ?','СЕКУНДУ… ЧТО?!','СМОТРИ ВНИМАТЕЛЬНО','ЧТО БУДЕТ ДАЛЬШЕ?','ПЕРЕСМОТРИ ЭТОТ МОМЕНТ'])
}
function typography(g,text,max,size,rows){
 const width=s=>g.measureText(s).width
 for(;size>=13;size--){
  g.font='900 '+size+'px Arial, sans-serif'
  const lines=['']
  for(const token of text.split(' ')){
   if(width(token)>max&&size===13){
    for(const letter of token){
     if(width(lines.at(-1)+letter)>max)lines.push('')
     lines[lines.length-1]+=letter
    }
   }else if(width((lines.at(-1)+' '+token).trim())<=max)lines[lines.length-1]=(lines.at(-1)+' '+token).trim()
   else lines.push(token)
  }
  if((lines.length<=rows&&lines.every(l=>width(l)<=max))||size===13)return {lines,size,w:Math.min(max,Math.max(...lines.map(width)))}
 }
}
function drawType(g,text,heading,accent){
 const {lines,size,w}=typography(g,text.toUpperCase(),464,heading?34:38,heading?2:1)
 const step=size*1.1,h=step*lines.length+20
 g.save();g.textBaseline='middle';g.textAlign='center';g.lineJoin='round'
 g.shadowColor='#080515a0';g.shadowBlur=12
 box(g,270-w/2-16,480-h/2,w+32,h,12,'rgba(12,12,14,.96)')
 g.shadowBlur=0
 if(heading){
  box(g,270-w/2-16,480-h/2+8,5,h-16,2,'#ff662d')
  lines.forEach((line,i)=>{
   g.fillStyle='#fff'
   g.fillText(line,270,480+step*(i-(lines.length-1)/2)+size*.055,464)
  })
 }else{
  let i=0
  lines.forEach((line,j)=>{
   let x=270-g.measureText(line).width/2
   g.textAlign='left'
   for(const s of line.split(' ')){
    g.fillStyle=i++===accent?'#ffe45a':'white'
    g.fillText(s,x,480+step*(j-(lines.length-1)/2)+size*.055,464)
    x+=g.measureText(s+' ').width
   }
  })
 }
 g.restore()
}
const demoCues=groupWords(timedWords(['Да','как','он','выжил?!'].map((text,i)=>({text,timestamp:[i*.45,i*.45+.45]})),2),2)
let currentText=null
function textCenter(split,rect,stacked){
 const defaultY=split?(stacked?448:480):680
 if(!rect)return defaultY
 // Keep the text clear of the lower corners of landscape streams.
 const below=rect.y+rect.height+56
 if(split)return Math.max(defaultY,below)
 if(below<=(stacked?820:900))return Math.max(defaultY,below)
 return defaultY
}
function drawTextLayer(g,t,adTime,sourceRect){
 if(adTime>=0)return
 const demo=!plan.src
 const text=busy?currentText:{
  heading:$('hook').checked?(cleanLine($('headline').value)||(demo&&!lastMeta?.id?'ВЫШЕ ОБЛАКОВ':hookText({clipTitle:lastMeta?.id&&web?lastMeta.title:''}))):null,
  cues:demo&&$('subs').checked?demoCues:[],seconds:n('hookSeconds')
 }
 if(!text)return
 const show=text.heading&&t<text.seconds
 const time=demo&&!busy?t%2.1:t
 const cue=time>=0&&text.cues.find(c=>time>=c.from&&time<c.to)
 if(!show&&!cue)return
 const center=textCenter(plan.split,sourceRect,show&&cue)
 g.save();g.translate(0,center-480)
 if(show)drawType(g,text.heading,true)
 if(cue){
  const active=cue.words.findLastIndex(w=>w.from<=time)
  g.save();if(show)g.translate(0,84)
  drawType(g,cue.text,false,Math.max(0,active));g.restore()
 }
 g.restore()
}
function srtText(cues,cuts,hold){
 const stamp=t=>new Date(Math.round(t*1000)).toISOString().slice(11,23).replace('.',',')
 const lines=[]
 for(const g of cues){
  let s=g.from
  for(const e of [...cuts.filter(c=>c>s&&c<g.to),g.to]){
   const shift=cuts.filter(c=>c<=s).length*hold
   lines.push([lines.length+1,stamp(s+shift)+' --> '+stamp(e+shift),maskText(g.text)].join('\n'));s=e
  }
 }
 return lines.join('\n\n')+'\n'
}
let recognizer,skipSpeech=false
function releaseSpeech(){recognizer?.terminate();recognizer=null}
function recognize(samples,signal){
 let peak=0
 for(const x of samples)peak=Math.max(peak,Math.abs(x))
 if(peak<.002)return Promise.resolve([])
 if(peak<.25)for(let i=0;i<samples.length;i++)samples[i]*=.75/peak
 const skip=$('skipSpeech')
 status('Запускаю распознавание речи…')
 return new Promise((resolve,reject)=>{
  let closed=false,timer,elapsed,stage,started
  const finish=(ok,result)=>{
   if(closed)return
   closed=true;clearTimeout(timer);clearInterval(elapsed)
   skip.hidden=true;skip.onclick=null
   signal?.removeEventListener('abort',cancelJob)
   if(recognizer)recognizer.onmessage=recognizer.onerror=recognizer.onmessageerror=null
   if(ok)resolve(result);else{releaseSpeech();reject(Error(result))}
  }
  const cancelJob=()=>finish(false,'Отменено')
  const error=()=>finish(false,'Модель речи недоступна.')
  function watch(text,seconds){
   stage=text;started=Date.now();status(text)
   clearTimeout(timer)
   timer=setTimeout(()=>finish(false,'Распознавание не ответило вовремя.'),seconds*1000)
  }
  if(signal?.aborted)return cancelJob()
  signal?.addEventListener('abort',cancelJob,{once:true})
  skip.hidden=false;skip.onclick=()=>finish(false,'Распознавание пропущено.')
  watch('Загружаю модель речи…',30)
  elapsed=setInterval(()=>status(stage+' · '+Math.floor((Date.now()-started)/1000)+' с'),1000)
  try{
   recognizer??=new Worker('/speech.js',{type:'module'})
   recognizer.onerror=recognizer.onmessageerror=error
   recognizer.onmessage=({data})=>{
    if(data.failed)return error()
    if(data.chunks)return finish(true,data.chunks)
    if(data.transcribing)watch('Распознаю речь на устройстве',100)
    if(data.mb!=null)watch('Загружено '+data.mb+' МБ для субтитров',30)
   }
   recognizer.postMessage({samples,small:lightMode()},[samples.buffer])
  }catch{error()}
 })
}
async function prepareText(pick,i,extract){
 let cues=[]
 if($('subs').checked&&!skipSpeech){
  jobStage('speech')
  try{
   status('Извлекаю звук клипа…')
   const samples=await extract()
   if(cancel)throw Error('Отменено')
   const chunks=await recognize(samples,controller?.signal)
   if(lightMode()||(selectedTarget?.total??($('auto').checked?count:1))<=i+1)releaseSpeech()
   cues=groupWords(timedWords(chunks,plan.len),plan.len)
   if(!cues.length){
    const note=document.createElement('small');note.textContent='Клип '+(i+1)+' · речь не распознана, субтитров нет.';$('results').append(note)
   }
  }catch(e){
   interrupted()
   releaseSpeech();skipSpeech=true
   const note=document.createElement('small')
   note.textContent=e.message+' Продолжаю без субтитров до конца этой нарезки.'
   $('results').append(note)
  }finally{jobStage('export')}
 }
 const heading=$('hook').checked?(cleanLine($('headline').value)||hookText(pick,cues,i)):null
 currentText={cues,heading,seconds:n('hookSeconds')}
 if(heading){
  const h=document.createElement('strong');h.className='chosenTitle';h.textContent=heading;$('results').append(h)
 }
}
function offerCaptions(i){
 if(!currentText?.cues.length)return
 const url=URL.createObjectURL(new Blob([srtText(currentText.cues,plan.cuts,plan.hold)],{type:'text/plain;charset=utf-8'}))
 outputs.push(url);link('Скачать субтитры · SRT',url,'Clip_by_Artik_'+(i+1)+'.srt')
}
