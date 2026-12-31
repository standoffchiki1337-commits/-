'use strict';
// All games share the source timeline. Repeated timestamps hold the scene
// during an ad. Seeking rebuilds the deterministic simulation without audio.
class GameScene{
 constructor(snd){this.snd=snd;this.restart()}
 restart(){this.seed=75931;this.frame=0;this.nextSound=0;this.init()}
 rnd(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296}
 hit(strong=false){
  if(this.frame<this.nextSound||this.seeking)return
  this.nextSound=this.frame+(strong?14:10);this.snd(strong)
 }
 draw(g,t){
  const target=Math.round(t*120)
  if(target<this.frame)this.restart()
  this.seeking=target-this.frame>36
  while(this.frame<target){this.frame++;this.step(1/120)}
  g.save();g.translate(0,480);g.beginPath();g.rect(0,0,540,480);g.clip()
  this.paint(g,target/120)
  g.restore()
 }
 sky(g,top,bottom){
  g.fillStyle=grad(g,[top,bottom],0,0,100,480);g.fillRect(0,0,540,480)
 }
 marble(g,x,y,r,color){
  oval(g,x,y,r,r,grad(g,['white',color,'#191232'],x-r*.35,y-r*.4,0,x,y,1.3*r))
  oval(g,x-r*.28,y-r*.4,r*.20,r*.13,'#ffffffaa')
 }
}
class NeonSnake extends GameScene{
 init(){
  this.path=[...Array.from({length:8},(_,i)=>[14-i,9]),...Array.from({length:6},(_,i)=>[7,10+i]),...Array.from({length:5},(_,i)=>[6-i,15])]
  this.food=[19,5];this.size=this.path.length;this.flash=0;this.move()
 }
 move(){
  const p=this.path,[x,y]=p[0],id=(a,b)=>a+24*b
  const blocked=new Set(p.slice(0,this.size-1).map(([a,b])=>id(a,b)))
  const queue=[[x,y,null]],candidates=[]
  let next
  for(let i=0;i<queue.length&&!next;i++){
   const [a,b,first]=queue[i]
   for(const [u,v] of [[a+1,b],[a,b+1],[a-1,b],[a,b-1]]){
    if(u<0||v<0||u>=24||v>=20||blocked.has(id(u,v)))continue
    blocked.add(id(u,v))
    const entry=first||[u,v]
    if(!first)candidates.push(entry)
    if(u===this.food[0]&&v===this.food[1]){next=entry;break}
    queue.push([u,v,entry])
   }
  }
  next=next||candidates[0]
  if(!next){this.init();return}
  p.unshift(next)
  p.length=Math.min(p.length,this.size+1)
 }
 step(dt){
  this.flash=Math.max(0,this.flash-dt)
  if(this.frame%12)return
  const [a,b]=this.path[0]
  if(a===this.food[0]&&b===this.food[1]){
   this.hit(true);this.flash=.35;this.last=this.food;this.size=Math.min(41,this.size+2)
   do{this.food=[1+Math.floor(this.rnd()*22),1+Math.floor(this.rnd()*18)]}
   while(this.path.some(([x,y])=>x===this.food[0]&&y===this.food[1])||Math.abs(this.food[0]-a)+Math.abs(this.food[1]-b)<8)
  }
  this.move()
 }
 paint(g,t){
  this.sky(g,'#0c2933','#06141c')
  box(g,20,30,500,420,21,'#2c726c');box(g,23,33,494,414,18,'#0e242e')
  for(let j=0;j<20;j++)for(let i=j%2;i<24;i+=2)g.fillStyle='#15313c',g.fillRect(30+i*20,40+j*20,20,20)
  const [fx,fy]=this.food.map((v,i)=>v*20+40+i*10)
  g.save();g.shadowColor='#ff3774';g.shadowBlur=18
  oval(g,fx,fy,10+Math.sin(t*7),10,'#ff4972');g.restore()
  oval(g,fx-3,fy-3,2,2,'#fff');oval(g,fx+4,fy-11,4,2,'#bbff81')
  if(this.flash){
   g.save();g.globalAlpha=this.flash/.35
   const r=34-this.flash*58
   for(let i=0;i<8;i++)oval(g,40+20*this.last[0]+Math.cos(i*tau/8)*r,50+20*this.last[1]+Math.sin(i*tau/8)*r,3,3,'#ff7793')
   g.restore()
  }
  const f=(this.frame%12)/12
  for(let i=this.path.length-2;i>=0;i--){
   const [a,b]=this.path[i+1],[u,v]=this.path[i]
   const x=40+20*(a+(u-a)*f),y=50+20*(b+(v-b)*f)
   const r=i===0?13:Math.min(11.5,5+(this.path.length-1-i)*1.25)
   box(g,x-r,y-r,2*r,2*r,Math.min(r,8),i?'hsl('+(92+i*3.5)+' 84% '+(64-i*.68)+'%)':'#e2ff83')
   if(!i){
    g.save();g.translate(x,y);g.rotate(Math.atan2(v-b,u-a))
    for(const dir of [-1,1]){oval(g,4,dir*6,4.3,4.3,'#fff');oval(g,5,dir*6,2.7,2.7,'#10252b')}
    g.restore()
   }
  }
 }
}
class DropBoard extends GameScene{
 init(){
  this.pins=[];this.balls=[];this.bins=Array(10).fill(0)
  for(let j=0;j<10;j++)for(let i=0;i<9+j%2;i++)this.pins.push({x:70+50*i-25*(j%2),y:80+35*j,glow:0})
  for(let i=0;i<5;i++)this.spawn(92+i*75,45+95*i)
 }
 spawn(y,x=270+(this.rnd()-.5)*270){
  this.balls.push({x,y,vx:(this.rnd()-.5)*160,vy:16,hue:this.rnd()*320,trail:[]})
 }
 step(dt){
  if(this.frame%52===0)this.spawn(8)
  for(const p of this.pins)p.glow=Math.max(0,p.glow-dt*4)
  for(let i=0;i<10;i++)this.bins[i]=Math.max(0,this.bins[i]-dt*2.7)
  for(const b of this.balls){
   b.vy+=845*dt;b.x+=b.vx*dt;b.y+=b.vy*dt
   if(b.x<30||b.x>510){b.vx*=-.84;b.x=Math.max(30,Math.min(510,b.x))}
   for(const p of this.pins){
    const dx=b.x-p.x,dy=b.y-p.y,d2=dx*dx+dy*dy
    if(d2>=225)continue
    const d=Math.sqrt(d2)||1,nx=dx/d,ny=dy/d,dot=b.vx*nx+b.vy*ny
    b.x=p.x+nx*15;b.y=p.y+ny*15
    if(dot<0){
     b.vx=b.vx-1.6*dot*nx+(this.rnd()-.5)*18;b.vy-=1.6*dot*ny
     if(Math.abs(b.vx)<13)b.vx+=(this.rnd()>.5?1:-1)*36
     p.glow=1;if(dot<-130)this.hit()
    }
   }
   if(this.frame%2===0){b.trail.push([b.x,b.y]);if(b.trail.length>8)b.trail.shift()}
   if(b.y>=425){this.bins[Math.floor((b.x-20)/50)]=1;this.hit(true)}
  }
  this.balls=this.balls.filter(b=>b.y<425)
 }
 paint(g){
  this.sky(g,'#261443','#100e27')
  for(const p of this.pins){
   if(p.glow)oval(g,p.x,p.y,5+p.glow*10,5+p.glow*10,'rgba(249,183,255,'+.4*p.glow+')')
   oval(g,p.x,p.y,4.7,4.7,p.glow?'#fff':'#b89ce9')
  }
  this.bins.forEach((v,i)=>{
   const x=22+50*i,h=39+10*v
   const color='hsl('+(325+Math.min(i,9-i)*22)+' 96% 65%)'
   box(g,x,459-h,46,h,8,v?'#fff':color)
   box(g,x+5,464-h,36,5,2,'#ffffff55')
  })
  for(const b of this.balls){
   const color='hsl('+b.hue+' 100% 64%)'
   g.save();b.trail.forEach(([x,y],i)=>{g.globalAlpha=(i+1)/22;oval(g,x,y,2+i*.9,2+i*.9,color)});g.restore()
   this.marble(g,b.x,b.y,10,color)
  }
 }
}
class BlockBreak extends GameScene{
 init(){
  this.x=180;this.y=352;this.vx=242;this.vy=-372;this.pad=224;this.trail=[];this.dust=[]
  this.refill()
 }
 refill(){
  this.blocks=[]
  for(let j=0;j<6;j++)for(let i=0;i<9;i++){
   this.blocks.push({x:29+54*i,y:38+j*27,hue:335-32*j+2*i})
  }
 }
 step(dt){
  const px=this.x,py=this.y
  this.x+=this.vx*dt;this.y+=this.vy*dt
  const delta=this.x+this.vx*.085-this.pad
  this.pad=Math.max(79,Math.min(461,this.pad+Math.max(-560*dt,Math.min(560*dt,delta))))
  if(this.x<30||this.x>510){this.x=Math.max(30,Math.min(510,this.x));this.vx*=-1;this.hit()}
  if(this.y<28){this.vy=Math.abs(this.vy);this.y=28;this.hit()}
  if(this.y>=415&&this.vy>0){
   this.y=415;this.hit()
   this.vx=Math.sign(this.vx)*(158+this.rnd()*165)
   this.vy=-Math.sqrt(470**2-this.vx**2)
   if(this.blocks.length<=4)this.refill()
  }
  for(const [i,b] of this.blocks.entries()){
   if(this.x<=b.x-9||this.x>=b.x+57||this.y<=b.y-9||this.y>=b.y+30)continue
   if(px<=b.x-9||px>=b.x+57){this.vx*=-1;this.x=px}
   else{this.vy*=-1;this.y=py}
   this.blocks.splice(i,1);this.hit(true)
   for(let j=0;j<12;j++)this.dust.push({x:b.x+this.rnd()*48,y:b.y+10,vx:260*this.rnd()-130,vy:-180*this.rnd(),age:0,hue:b.hue})
   break
  }
  for(const p of this.dust){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=850*dt;p.age+=dt}
  this.dust=this.dust.filter(p=>p.age<.5)
  this.trail.push([this.x,this.y]);if(this.trail.length>21)this.trail.shift()
 }
 paint(g){
  this.sky(g,'#29123b','#101730')
  box(g,17,15,506,447,17,'#61407a');box(g,20,18,500,441,14,'#140f29')
  for(const b of this.blocks){
   box(g,b.x,b.y,48,21,5,'hsl('+b.hue+' 92% 63%)')
   box(g,b.x+3,b.y+2,42,4,2,'#ffffff50')
  }
  g.save()
  for(const p of this.dust){g.globalAlpha=1-2*p.age;box(g,p.x,p.y,5,5,1,'hsl('+p.hue+' 96% 72%)')}
  this.trail.forEach(([x,y],i)=>{g.globalAlpha=i/43;oval(g,x,y,2+i*.33,2+i*.33,'#79efff')});g.restore()
  box(g,this.pad-58,424,116,16,8,'#5da6ff')
  box(g,this.pad-56,424,112,9,5,'#a8fbff')
  this.marble(g,this.x,this.y,10,'#72ffff')
 }
}
class ZigTrack extends GameScene{
 init(){
  this.tiles=[];this.direction=1;this.toTurn=3;this.gem=-20
  for(let i=0;i<24;i++)this.extend()
 }
 extend(){
  const last=this.tiles.at(-1),x=(last?.x||0)+this.direction
  if(--this.toTurn<=0||Math.abs(x)>=4){this.direction*=-1;this.toTurn=2+Math.floor(this.rnd()*4)}
  const i=last?last.i+1:0
  this.tiles.push({x,i,gem:i%4===0})
 }
 step(){
  if(this.frame%17)return
  this.tiles.shift();this.extend()
  const tile=this.tiles[8]
  if(tile.gem){this.gem=tile.i;this.hit(true)}
 }
 paint(g,t){
  this.sky(g,'#312660','#151539')
  const f=(this.frame%17)/17,a=this.tiles[8],b=this.tiles[9],now=a.i+f
  const center=a.x+(b.x-a.x)*f
  for(let i=0;i<66;i++)oval(g,(i*101+117)%540,(i*83+t*20)%480,1+i%3*.45,1+i%3*.45,'#f5deff61')
  function poly(c,...points){g.beginPath();for(const [x,y] of points)g.lineTo(x,y);g.closePath();fill(g,c)}
  for(let k=this.tiles.length-1;k>=0;k--){
   const tile=this.tiles[k],d=tile.i-now
   const x=270+(tile.x-center*.52)*49,y=301-d*26+Math.max(0,-d-2)**2*15
   if(y<-60||y>537)continue
   const h=174+38*Math.sin(tile.i*.18)
   const left=[x-49,y],right=[x+49,y],front=[x,y+26]
   poly('hsl('+h+' 74% 27%)',left,front,[x,y+55],[x-49,y+29])
   poly('hsl('+h+' 72% 37%)',front,right,[x+49,y+29],[x,y+55])
   poly('hsl('+h+' 82% 66%)',left,[x,y-26],right,front)
   line(g,[left,front,right],2,'#fff9')
   if(tile.gem&&d>0){
    const cy=y-19+Math.sin(5*t+tile.i)*3
    oval(g,x,y,11,4,'#29124666')
    poly('#ff4987',[x,cy-16],[x+12,cy],[x,cy+16],[x-12,cy])
    poly('#ffb6cf',[x,cy-16],[x,cy+3],[x-12,cy])
   }
  }
  const x=270+center*.48*49
  oval(g,x,301,20,7,'#151539aa')
  this.marble(g,x,282,20,'#ffb22e')
  const age=now-this.gem
  if(age<1.6){
   g.save();g.globalAlpha=1-age/1.6
   for(let i=0;i<9;i++)oval(g,x+Math.cos(i*tau/9)*(19+age*38),282-age*19+Math.sin(i*tau/9)*(20+age*28),4,4,'#ffcb6b')
   g.restore()
  }
 }
}
// Keep a constant playfield size throughout the clip, including gaps
// between cues. Reserve the text strip below the sharp source image.
function gameInset(rect){
 const title=$('hook').checked,subs=$('subs').checked
 if(!title&&!subs)return 0
 const stacked=title&&subs
 const edge=textCenter(true,rect,stacked)+(stacked?122:title?52:36)
 return Math.max(0,edge-480)
}
function makeGame(id,snd){
 const C=({snake:NeonSnake,plinko:DropBoard,blocks:BlockBreak,zigzag:ZigTrack})[id]

 let last=0,mute=false
 const Scene=typeof C==='function'?C:Rings
 const scene=new Scene(strong=>{if(!mute)snd(strong)})
 return {draw(g,t,inset=0){
  mute=t<last||t-last>.3;last=t
  g.save();g.beginPath();g.rect(0,480,540,480);g.clip()
  if(inset){
   const scale=(480-inset)/480
   g.fillStyle=id==='rings'?'#0b0c0e':'#100e21';g.fillRect(0,480,540,480)
   g.translate(270*(1-scale),960*(1-scale));g.scale(scale,scale)
  }
  scene.draw(g,t);g.restore()
 }}
}

let gameWrite=Promise.resolve()
function selectGame(option,save=true){
 const picker=$('gamePicker'),notice=$('gameNotice'),game=option.value
 picker.dataset.choice=game
 $('currentGame').textContent=option.getAttribute('aria-label')
 notice.hidden=true
 if(!save)return
 gameWrite=gameWrite.then(async()=>{
  if(picker.dataset.choice!==game)return
  const response=await fetch('/access/game',{method:'POST',headers:{'Content-Type':'application/json','X-ClipRing':'1'},body:JSON.stringify({game}),keepalive:true})
  if(!response.ok)throw Error()
 }).catch(()=>{
  if(picker.dataset.choice!==game)return
  notice.textContent='Не удалось сохранить выбор в профиле. В этом клипе игра останется.'
  notice.hidden=false
 })
}
function setupGames(){
 const picker=$('gamePicker')
 for(const option of picker.querySelectorAll('input')){
  option.checked=option.value===picker.dataset.choice
  if(option.checked)selectGame(option,false)
  const g=option.nextElementSibling.querySelector('canvas').getContext('2d')
  if(!g)continue
  g.setTransform(.3,0,0,.3,0,-144)
  makeGame(option.value,()=>{}).draw(g,option.value==='snake' ? .24 : .73)
 }
}
