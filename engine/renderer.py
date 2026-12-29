import shutil
from pathlib import Path
import math, random, json, subprocess as sp, sys, tempfile, wave, colorsys
from urllib.parse import urlparse
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

FPS, SR, W, H = 30,48000,1080,960
S = SR//FPS
FF = ['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-filter_threads','1','-threads','1','-protocol_whitelist','file,pipe,fd']
def probe(path):
    data=json.loads(sp.check_output(['ffprobe','-v','error','-protocol_whitelist','file,pipe,fd','-show_streams','-show_format','-of','json',str(path)]))
    if not any(s['codec_type']=='video' for s in data['streams']):
        raise ValueError('Нужен видеофайл или картинка.')
    return float(data['format'].get('duration',0)),any(s['codec_type']=='audio' for s in data['streams'])
def audio(path,start,n,sound):
    a=np.zeros(n*S,np.float32)
    if sound:
        buf=sp.check_output(FF+['-ss',str(start),'-i',str(path),'-t',str(n/FPS),'-vn','-ac','1','-ar',str(SR),'-f','f32le','-'])
        v=np.frombuffer(buf,'<f4')[:len(a)]
        a[:len(v)]=v
    return a
def effect(a,k,crack):
    b=a[k*S:k*S+int(SR*(.25 if crack else .09))]
    t=np.arange(len(b))/SR
    if crack:
        y=(np.sin(6.283*(830*t+880*t*t))+.48*np.sin(6.283*1680*t))*np.exp(-18*t)
    else: y=np.sin(6.283*(490*t-1050*t*t))*np.exp(-54*t)
    b+=.115*y
def rgb(h,s=0.82,b=1):
    return tuple(int(255*x) for x in colorsys.hsv_to_rgb(h%1,s,b))
def rings(n,a,seed):
    rng=random.Random(seed)
    y,x=np.ogrid[-480:480,-540:540]
    r=np.hypot(x,y)
    back=Image.fromarray(np.uint8(np.array([6,8,21])+np.exp(-(r/340)**2)[:,:,None]*[24,18,53]))
    d=ImageDraw.Draw(back)
    for _ in range(190):
        u,v=rng.randrange(W),rng.randrange(H)
        d.ellipse((u,v,u+2,v+2),(40,47,83))
    trail=[]; debris=[]; level=9
    for frame in range(n):
        if level==9:
            level=0; px=py=0.; vx=rng.choice((-1,1))*390; vy=-310
            hue=rng.random(); angles=[rng.uniform(-math.pi,math.pi) for i in range(9)]
            velocities=[(-1)**i*rng.uniform(.9,1.95) for i in range(9)]
            born=frame; trail=[]
        for j in range(5):
            dt=1/(FPS*5)
            for i in range(level,9): angles[i]+=velocities[i]*dt
            vy+=620*dt
            px+=vx*dt; py+=vy*dt
            radius=133+level*37
            dist=math.hypot(px,py)
            if frame-born>26:
                target=math.atan2(py,px)
                delta=(target-angles[level]+math.pi)%(2*math.pi)-math.pi
                angles[level]+=max(-.049,min(.049,delta))
            if dist>=radius-19:
                theta=math.atan2(py,px)
                gap=abs((theta-angles[level]+math.pi)%(2*math.pi)-math.pi)
                if gap<min(.88,.49+max(0,frame-born-50)*.009):
                    if dist>=radius:
                        effect(a,frame,True)
                        for q in range(70):
                            angle=angles[level]+.52+q*5.22/70
                            dx,dy=math.cos(angle),math.sin(angle)
                            speed=rng.uniform(1,7)
                            debris.append([radius*dx,radius*dy,speed*dx,speed*dy,rng.randint(9,20),hue+.047*level])
                        level+=1; born=frame
                        if level==9: break
                else:
                    nx,ny=px/dist,py/dist
                    dot=vx*nx+vy*ny
                    if dot>0:
                        vx-=2*dot*nx; vy-=2*dot*ny
                        speed=math.hypot(vx,vy)
                        scale=max(480,min(770,speed*1.03))/speed
                        vx*=scale;vy*=scale
                        effect(a,frame,False)
                    px,py=nx*(radius-19.1),ny*(radius-19.1)
        im=back.copy(); d=ImageDraw.Draw(im)
        for i in range(level,9):
            R=133+i*37; c=math.degrees(angles[i])
            gap=math.degrees(min(.88,.49+max(0,frame-born-50)*.009)) if i==level else 28
            for w,b in ((17,.23),(11,.56),(7,1)):
                rr=R+w/2
                d.arc((540-rr,480-rr,540+rr,480+rr),c+gap,c+360-gap,rgb(hue+.047*i,.77,b),width=w)
        for part in debris:
            part[0]+=part[2]; part[1]+=part[3]; part[3]+=.14; part[4]-=1
            X,Y=540+part[0],480+part[1]
            d.line((X,Y,X+part[2],Y+part[3]),rgb(part[5],.65,min(1,part[4]/13)),4)
        debris=[p for p in debris if p[4]>0]
        trail=(trail+[(px,py)])[-10:]
        for j,(u,v) in enumerate(trail):
            R=4+j
            d.ellipse((540+u-R,480+v-R,540+u+R,480+v+R),rgb(hue,.65,.23+j*.067))
        d.ellipse((524+px,464+py,556+px,496+py),'white')
        yield im
def frames(path,start,n,height,fit):
    f=f'fps=30,scale={W}:{height}:force_original_aspect_ratio='
    f+=('decrease,pad=1080:'+str(height)+':(ow-iw)/2:(oh-ih)/2:color=0x08091a' if fit else 'increase,crop=1080:'+str(height))
    f+=',setsar=1,tpad=stop_mode=clone:stop_duration=2'
    with sp.Popen(FF+['-ss',str(start),'-i',str(path),'-an','-vf',f,'-frames:v',str(n),'-f','rawvideo','-pix_fmt','rgb24','-'],stdout=sp.PIPE) as p:
        try:
            for i in range(n):
                b=p.stdout.read(W*height*3)
                if len(b)!=W*height*3: raise ValueError('Не удалось прочитать все кадры. Проверь длину записи.')
                yield Image.frombytes('RGB',(W,height),b)
        finally:
            p.stdout.close()
            p.wait()
def render(src,out,start=0,length=60,banner=None,points=(23,50),adsec=3,percent=45,fit=False,seed=1,sfx=True):
    dur,sound=probe(src)
    if start<0 or dur-start<.25: raise ValueError('Начало за пределами записи.')
    n=int(min(dur-start,length)*FPS)
    bh=round(2*H*percent/200)*2
    cuts=sorted(set(round(t*FPS) for t in points if banner and 0<round(t*FPS)<n))
    a=audio(src,start,n,sound)
    adframes=0
    if cuts:
        try:
            with Image.open(banner) as pic:
                if pic.width*pic.height>9000000:raise RuntimeError('Баннер больше 9 мегапикселей.')
                pic=ImageOps.contain(ImageOps.exif_transpose(pic).convert('RGBA'),(W,bh))
            card=Image.new('RGB',(W,bh),'#08091a')
            card.paste(pic,((W-pic.width)//2,(bh-pic.height)//2),pic)
            adframes=round(adsec*FPS); adtrack=np.zeros(adframes*S,np.float32)
            def cards(): return (card for _ in range(adframes))
        except (OSError,ValueError):
            bl,bs=probe(banner)
            if not 0<bl<=60: raise ValueError('Для видеобаннера выбери ролик до 60 секунд.')
            adframes=max(1,round(bl*FPS)); adtrack=audio(banner,0,adframes,bs)
            def cards(): return frames(banner,0,adframes,bh,True)
    with tempfile.TemporaryDirectory() as tmp:
        movie=Path(tmp)/'video.mp4'; track=Path(tmp)/'audio.wav'
        cmd=FF+['-f','rawvideo','-pix_fmt','rgb24','-s','1080x1920','-r','30','-i','-','-vcodec','libx264','-threads','1','-preset','ultrafast','-tune','zerolatency','-crf','19','-maxrate','3600k','-bufsize','5400k','-pix_fmt','yuv420p',str(movie)]
        with sp.Popen(cmd,stdin=sp.PIPE) as enc:
            try:
                for k,(top,bottom) in enumerate(zip(frames(src,start,n,H,fit),rings(n,a if sfx else np.zeros_like(a),seed))):
                    if k in cuts:
                        still=Image.new('RGB',(W,2*H))
                        still.paste(last_top); still.paste(last_bottom,(0,H))
                        for ad in cards():
                            still.paste(ad,(0,H-bh//2))
                            enc.stdin.write(still.tobytes())
                    enc.stdin.write(top.tobytes());enc.stdin.write(bottom.tobytes())
                    last_top,last_bottom=top,bottom
            finally: enc.stdin.close()
            if enc.wait(): raise RuntimeError('Ошибка кодирования видео.')
        for k in reversed(cuts):
            cut=k*S
            fade=min(cut,len(a)-cut,240)
            if fade:
                a[cut-fade:cut]*=np.linspace(1,0,fade)
                a[cut:cut+fade]*=np.linspace(0,1,fade)
            a=np.concatenate([a[:cut],adtrack,a[cut:]])
        with wave.open(str(track),'wb') as w:
            w.setparams((1,2,SR,0,'NONE',''))
            w.writeframes((np.clip(a,-1,1)*32765).astype('<i2').tobytes())
        sp.run(FF+['-i',str(movie),'-i',str(track),'-c:v','copy','-c:a','aac','-b:a','144k','-movflags','+faststart',str(out)],check=True)

