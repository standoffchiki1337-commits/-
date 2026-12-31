'use strict';
// The same print appears on the sign-in screen and in the empty monitor.
// Draw the ridges once, at display resolution, and reuse them during playback.
function makePrint(size=1000){
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=size
 const p=canvas.getContext('2d',{alpha:false})
 p.scale(size/1000,size/1000)
 let seed=812
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function disk(x,y,r,c){p.fillStyle=c;p.beginPath();p.arc(x,y,r,0,Math.PI*2);p.fill()}
 function path(points,c){
  p.fillStyle=c;p.beginPath()
  for(const [x,y] of points)p.lineTo(x,y)
  p.closePath();p.fill()
 }
 const sky=p.createLinearGradient(0,0,0,660)
 sky.addColorStop(0,'#101114');sky.addColorStop(.52,'#313033');sky.addColorStop(1,'#e4b7a0')
 p.fillStyle=sky;p.fillRect(0,0,1000,1000)
 for(let i=0;i<790;i++)disk(random()*1000,random()*550,random()**4*1.6+.24,'#fff9e6aa')
 const sun=p.createLinearGradient(0,166,0,621)
 sun.addColorStop(0,'#ff4516');sun.addColorStop(.62,'#ff6a26');sun.addColorStop(1,'#ffc079')
 disk(541,458,284,sun)
 p.save();p.beginPath();p.arc(541,458,284,0,Math.PI*2);p.clip()
 for(let i=0;i<500;i++){
  const y=170+random()*580
  p.fillStyle=random()>.5?'#ffe9c508':'#5e18060b'
  p.fillRect(220+random()*600,y,random()*180,random()*3)
 }
 p.restore()
 function jag(a,b,noise,out){
  if(b[0]-a[0]<1.1){out.push(a);return}
  const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2+(random()-.5)*noise]
  jag(a,mid,noise*.63,out);jag(mid,b,noise*.63,out)
 }
 function ridge(knots,base,snow,depth){
  const pts=[]
  for(let i=1;i<knots.length;i++)jag(knots[i-1],knots[i],Math.min(75,(knots[i][0]-knots[i-1][0])*.42),pts)
  pts.push(knots.at(-1))
  path([...pts,[1000,1000],[0,1000]],base)
  p.save();p.clip()
  for(let i=1;i<pts.length;i++){
   const [x,y]=pts[i],near=pts[Math.max(0,i-18)]
   const side=x<528?1:-1
   const lit=Math.max(0,Math.min(1,.4+side*(y-near[1])/20))
   const length=(.1+random()*.9)*depth*lit
   const dx=length*side*(.45+random()*.55)
   p.globalAlpha=.16+random()*.56
   path([[x-1,y],[x+3,y-3],[x+dx*.5+3,y+length*.36],[x+dx,y+length],[x+dx*.45,y+length*.38]],snow)
  }
  p.restore()
 }
 ridge([[0,541],[180,421],[350,554],[440,483],[544,588],[724,408],[800,468],[1000,322]],'#ab6551','#ffe4c1',91)
 ridge([[0,436],[68,472],[181,358],[278,469],[305,459],[438,566],[552,640],[680,553],[761,563],[978,467],[1000,479]],'#6c4640','#fed0a3',148)
 ridge([[0,382],[118,506],[155,491],[393,633],[566,688],[659,602],[734,541],[872,361],[923,425],[1000,456]],'#3a3031','#f5b995',175)
 ridge([[0,470],[102,570],[208,603],[262,580],[428,700],[556,751],[771,633],[1000,487]],'#211f24','#96584a',115)
 ridge([[0,654],[240,746],[432,843],[664,753],[850,718],[1000,610]],'#15171b','#63504b',90)
 ridge([[0,753],[79,708],[220,711],[338,660],[396,636],[453,643],[487,661],[510,662],[542,691],[617,803],[815,884],[1000,789]],'#0b0c0e','#484347',80)
 const ink='#090a0d'
 p.fillStyle=ink
 p.save();p.translate(408,642)
 disk(3,-59,6,ink)
 path([[-7,-51],[3,-55],[9,-52],[12,-24],[7,-21],[10,0],[4,0],[0,-19],[-5,1],[-12,2],[-7,-27],[-9,-33],[-14,-32],[-12,-48]],ink)
 path([[7,-49],[12,-47],[16,-32],[22,-37],[24,-34],[15,-26],[8,-35]],ink)
 p.fillRect(22,-39,1.8,43)
 path([[0,-54],[-21,-53],[-36,-59],[-21,-51],[0,-49]],'#ff4a1f')
 p.restore()
 const image=p.getImageData(0,0,size,size),data=image.data
 for(let i=0;i<data.length;i+=4){
  const grain=(random()+random()-1)*(data[i]<27?17:40)
  for(let j=0;j<3;j++)data[i+j]+=grain
 }
 p.resetTransform();p.putImageData(image,0,0)
 return canvas
}
const tau=2*Math.PI;
function fill(g,c){g.fillStyle=c;g.fill()}
function box(g,x,y,w,h,r,c){g.beginPath();g.roundRect(x,y,w,h,r);fill(g,c)}
function oval(g,x,y,w,h,c){g.beginPath();g.ellipse(x,y,w,h,0,0,tau);fill(g,c)}
function line(g,points,width,c){
 g.beginPath();points.forEach(([x,y])=>g.lineTo(x,y));g.strokeStyle=c;g.lineWidth=width;g.stroke()
}
function grad(g,colors,...coords){let f=coords.length===4?g.createLinearGradient(...coords):g.createRadialGradient(...coords);colors.forEach((v,i)=>f.addColorStop(i/(colors.length-1),v));return f}
let printFrame
function avatar(g,t){
 printFrame??=makePrint(810)
 g.save();g.beginPath();g.rect(0,0,540,480);g.clip()
 const w=540+28*(1-Math.cos(t*.32))
 g.drawImage(printFrame,270-w/2,240-w/2,w,w)
 for(let i=0;i<3;i++){
  const k=(t*.35+i*.33)%1,x=451-k*280,y=18+k*128+i*10
  g.globalAlpha=Math.sin(k*Math.PI)**6
  line(g,[[x,y],[x+34,y-15]],1.2,'#ffebcc')
 }
 g.restore()
}
const field=document.createElement('canvas');field.width=1080;field.height=960;
{
 const g=field.getContext('2d');g.scale(2,2);
 box(g,0,0,540,480,0,grad(g,['#382020','#191315','#0b0c0e'],270,240,10,270,240,312))
 for(let j=0;j<240;j++)oval(g,(j*187.27)%540,(j*j*9.137)%480,.45+(j%4)/6,.55+(j%4)/7,'#ffd3b87a')
}
class Rings {
 constructor(snd){this.snd=snd;this.reset(0)}
 reset(t){
  this.t=t;this.birth=t;this.level=0;this.x=31;this.y=-44;this.vx=203;this.vy=-157;this.dust=[];this.trail=[];
  this.a=Array.from({length:9},(_,j)=>j*.86+Math.sin(j*39)*.55-.4+t)
 }
 step(){
  const dt=1/120;this.t+=dt;
  for(let i=this.level;i<9;i++)this.a[i]+=dt*(i%2?-1:1)*(.9+.15*(i%5))
  this.vy+=303*dt;this.x+=this.vx*dt;this.y+=this.vy*dt;
  let r=68+this.level*18,dist=Math.hypot(this.x,this.y),theta=Math.atan2(this.y,this.x)
  let diff=theta-this.a[this.level];diff=Math.atan2(Math.sin(diff),Math.cos(diff))
  if(this.t-this.birth>1.25)this.a[this.level]+=Math.min(.075,Math.max(-.075,diff))
  if(dist>=r-10){
   if(Math.abs(diff)<.45){
    if(dist>=r){
     this.snd(true);
     for(let j=0;j<66;j++){
      let a=this.a[this.level]+.45+j*(tau-.9)/66
      this.dust.push({a,r,v:45+j%9*13,h:this.level,age:0})
     }
     this.birth=this.t;if(++this.level===9)this.reset(this.t)
    }
   }else{
    let nx=this.x/dist,ny=this.y/dist,dot=this.vx*nx+this.vy*ny;
    if(dot>0){
     this.vx-=2*dot*nx;this.vy-=2*dot*ny;
     const v=Math.hypot(this.vx,this.vy),s=Math.max(254,Math.min(380,v*1.04))/v;
     this.vx*=s;this.vy*=s;this.snd(false)
    }
    this.x=nx*(r-10.1);this.y=ny*(r-10.1)
   }
  }
  for(const p of this.dust)p.age+=dt;
  this.dust=this.dust.filter(p=>p.age<.52)
  this.trail.push([this.x,this.y]);if(this.trail.length>29)this.trail.shift()
 }
 draw(g,t){
  if(t<this.t-.02)this.reset(0);
  while(this.t+1/120<=t)this.step()
  g.drawImage(field,0,480,540,480);g.save();g.translate(270,720);g.lineCap='round'
  const color=i=>['#ffecd3','#ffd6ab','#ffb278','#ff965c','#ff793e','#ff6329','#ff5127','#f64229','#e93728'][i]
  for(let j=this.level;j<9;j++){
   let c=color(j),a=this.a[j],r=68+j*18;
   g.beginPath();g.arc(0,0,r,a+.45,a+tau-.45);
   g.strokeStyle=c;g.globalAlpha=.13;g.lineWidth=10;g.stroke();g.globalAlpha=.32;g.lineWidth=6.5;g.stroke();
   g.globalAlpha=1;g.lineWidth=3.6;g.stroke()
  }
  for(let p of this.dust){
   let r=p.r+p.age*p.v;g.globalAlpha=1-p.age/.52
   oval(g,Math.cos(p.a)*r,Math.sin(p.a)*r+130*p.age*p.age,2,2,color(p.h))
  }
  this.trail.forEach(([x,y],i)=>{g.globalAlpha=i/50;oval(g,x,y,2+i/5,2+i/5,'#ffb385')})
  g.globalAlpha=1;g.shadowColor='#ffb780';g.shadowBlur=15;oval(g,this.x,this.y,8.5,8.5,'white');g.restore()
 }
}
