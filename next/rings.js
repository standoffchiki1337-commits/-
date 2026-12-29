'use strict';
const tau=2*Math.PI;
function fill(g,c){g.fillStyle=c;g.fill()}
function box(g,x,y,w,h,r,c){g.beginPath();g.roundRect(x,y,w,h,r);fill(g,c)}
function oval(g,x,y,w,h,c){g.beginPath();g.ellipse(x,y,w,h,0,0,tau);fill(g,c)}
function line(g,points,width,c){
 g.beginPath();points.forEach(([x,y])=>g.lineTo(x,y));g.strokeStyle=c;g.lineWidth=width;g.stroke()
}
function grad(g,colors,...coords){let f=coords.length===4?g.createLinearGradient(...coords):g.createRadialGradient(...coords);colors.forEach((v,i)=>f.addColorStop(i/(colors.length-1),v));return f}
function avatar(g,t){
 g.save();g.lineCap='round';g.lineJoin='round';
 box(g,0,0,540,480,0,grad(g,['#261c58','#131334','#101229'],0,0,540,390))
 for(let i=0;i<16;i++)box(g,i*36,0,26,480,4,'#35266766')
 for(let i=0;i<2;i++){
  const c=i?'#45cfff':'#f55de6',x=i?457:70;
  g.shadowColor=c;g.shadowBlur=14;
  line(g,[[x-52,166],[x+43,71],[x+22,71],[x+48,44]],6,c)
  line(g,[[x-54,208],[x+26,128]],5,c);g.shadowBlur=0;
  box(g,x-59,237,118,184,15,'#0e0c23');oval(g,x,300,42,42,'#49377e');oval(g,x,300,36,36,'#161333');oval(g,x,300,25,25,'#281f55');oval(g,x,300,14,14,'#41318a');
 }
 box(g,0,403,540,77,0,'#1f1641');line(g,[[0,403],[540,403]],6,'#825bef')
 box(g,89,101,365,420,100,'#08071a');box(g,98,110,347,410,96,'#57469a')
 box(g,104,116,335,400,91,'#191234')
 const ink='#0f0b27';
 oval(g,263,497,185,158,ink);oval(g,263,497,175,149,grad(g,['#966bff','#6044e4','#4525ae'],125,355,361,510))
 oval(g,266,377,138,68,ink);oval(g,266,372,128,62,'#a480ff');oval(g,266,363,112,54,'#5436b6')
 for(const x of [214,313]){line(g,[[x,433],[x-3,477]],7,'#e1ddff');oval(g,x,431,6,6,'#eee9ff')}
 g.save();g.translate(259+5*Math.sin(t*1.9),217+4*Math.sin(t*3));g.rotate(-.05+.03*Math.sin(t*2.7));
 oval(g,0,0,164,179,ink);oval(g,0,0,155,170,'#8a6eed');oval(g,0,0,150,166,'#252141')
 oval(g,0,11,143,156,ink);oval(g,0,11,135,148,'#ddc9ec');oval(g,4,0,131,144,'#fff5df')
 for(let j of [-1,1]){
  let x=53*j,e=Math.max(.08,Math.min(1,Math.abs((t+0.6)%3.2-1.6)*11))
  oval(g,x*1.37,52,22,9,'#ffb1b1');oval(g,x+5*Math.sin(t*1.5),12,13,25*e,ink)
  if(e>.75)oval(g,x+5*Math.sin(t*1.5)+3,3,4,5,'white')
  line(g,[[x-17*j,-38+4*Math.sin(t*2)],[x+13*j,-31]],7,ink)
  box(g,149*j-25,-35,50,109,23,ink);box(g,149*j-17,-27,34,93,17,'#483f83');
  box(g,149*j-7,-11,14,57,7,j===1?'#e495ff':'#54edff')
 }
 let h=8+6*Math.cos(9*t)+4*Math.sin(5*t);
 g.beginPath();g.moveTo(-26,65);g.quadraticCurveTo(0,74,26,65);g.bezierCurveTo(18,84+h,0,91+h,-14,81+h);g.closePath();fill(g,ink)
 oval(g,1,80+h,10,3,'#ec879f');g.restore();
 line(g,[[546,461],[475,411],[416,376]],23,ink);line(g,[[543,455],[475,404],[416,369]],6,'#58477d')
 box(g,370,285,91,163,43,ink);box(g,378,293,75,142,38,'#241f44')
 for(let j=0;j<6;j++)box(g,389,314+j*13,53,6,3,'#61578d')
 oval(g,416,410,6,6,'#51ffdf');g.restore()
}
const field=document.createElement('canvas');field.width=1080;field.height=960;
{
 const g=field.getContext('2d');g.scale(2,2);
 box(g,0,0,540,480,0,grad(g,['#221347','#0c0b22','#060615'],270,240,10,270,240,312))
 for(let j=0;j<240;j++)oval(g,(j*187.27)%540,(j*j*9.137)%480,.45+(j%4)/6,.55+(j%4)/7,'#8879bd68')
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
  const color=i=>'hsl('+(185+i*21)+' 100% 65%)'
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
  this.trail.forEach(([x,y],i)=>{g.globalAlpha=i/50;oval(g,x,y,2+i/5,2+i/5,'#58d8ff')})
  g.globalAlpha=1;g.shadowColor='#65d9ff';g.shadowBlur=15;oval(g,this.x,this.y,8.5,8.5,'white');g.restore()
 }
}
