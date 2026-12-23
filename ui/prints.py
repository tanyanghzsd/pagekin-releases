"""Local woodblock prints for the desktop, generated at 2x. No external assets."""
from pathlib import Path
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT=Path(__file__).parent

def rgb(s):
    return tuple(bytes.fromhex(s)) if isinstance(s,str) else s

def mix(a,b,t):
    return tuple(round(x+(y-x)*t) for x,y in zip(rgb(a),rgb(b)))

def print_landscape(name,palette,seed,sun,kind='river',wide=False):
    w,h=(2800,800) if wide else (680,960)
    sky,cloud,disk,haze,far,mid,near,ink,foil=palette.split()
    r=random.Random(seed)
    ng=np.random.default_rng(seed)
    def noise(x,y):
        sample=Image.fromarray(ng.standard_normal((y,x),dtype=np.float32))
        return np.asarray(sample.resize((w,h),Image.Resampling.BICUBIC))
    ground=round(h*(.69 if wide else .78))
    y=np.arange(h)
    c=np.array([np.interp(y,[0,ground*.65,ground,h],[a,b,c,d]) for a,b,c,d in zip(*map(rgb,[sky,cloud,haze,mid]))]).T
    paper=c[:,None,:]+(noise(w//110,22)*3+noise(w//300,80)*2)[:,:,None]
    im=Image.fromarray(paper.clip(0,255).astype(np.uint8))
    d=ImageDraw.Draw(im,'RGBA')
    def poly(p,c,a=255):
        d.polygon(p,rgb(c)+(a,))
    def line(p,c,width=1,a=255):
        d.line(p,rgb(c)+(a,),width=max(1,int(width)),joint='curve')
    def oval(x,y,rx,ry,c,a=255):
        d.ellipse((x-rx,y-ry,x+rx,y+ry),rgb(c)+(a,))
    sx,sy,radius=sun
    if kind in ['stars','night']:
        for _ in range(320):
            x,b=r.randrange(w),r.randrange(ground)
            size=r.choice([1,1,1,2])
            oval(x,b,size,size,foil,r.randint(30,190))
    oval(sx,sy,radius,radius,disk)
    if kind=='stars':
        oval(sx-45,sy-30,radius*.93,radius*.93,mix(sky,cloud,.46))
    for _ in range(64 if wide else 26):
        a,b=r.randrange(w),r.randrange(ground)
        l=r.uniform(40,420)
        line([(a-l,b),(a+l*.2,b)],foil,r.choice([1,1,2,3]),r.randrange(12,63))
        if r.random()<.26:
            for j in range(7):
                a-=r.randint(10,40)
                x=r.randint(36,110)
                oval(a,b,x,r.uniform(4,20),haze,45)
    for _ in range(1450 if wide else 390):
        a,b=r.randrange(w),r.randrange(ground,h)
        line([(a,b),(a+r.uniform(6,130),b)],r.choice([foil,mid,haze]),r.uniform(1,3),r.randint(10,118))
    for _ in range(160):
        b=r.randrange(ground,h)
        x=sx+r.gauss(0,radius*.61)
        line([(x,b),(x+r.uniform(6,64),b)],foil,r.uniform(1,4),r.randint(35,195))

    def pine(x,b,t,c):
        dx=r.uniform(-.14,.14)*t
        line([(x,b+1),(x+dx,b-t)],c,t/22)
        for i in range(9):
            m=i/10
            u=x+dx*(1-m)
            v=b-t+t*m
            for s in [-1,1]:
                z=t*r.uniform(.092,.29)*(m+.31)*s
                poly([(u,v),(u+z*.7,v+t*.09),(u+z,v+t*.11),(u+z*.65,v+t*.106),(u+z*1.15,v+t*.17),(u,v+t*.135)],c)
    def hill(points,base,c,index,trees=False):
        xs=np.arange(w)
        ys=np.interp(xs,*zip(*points))
        for amp,step in [(18,95),(10,50),(6,19),(3,7),(2,2)]:
            ys+=np.interp(xs,np.arange(0,w+step,step),ng.uniform(-amp,amp,len(np.arange(0,w+step,step))))
        ys=np.minimum(ys,base)
        poly(list(zip(xs.tolist(),ys.tolist()))+[(w,base),(0,base)],c)
        # Chisel marks along rock folds
        for _ in range(w//7):
            x=r.randrange(w)
            left=max(x-33,0)
            m=(ys[min(x+33,w-1)]-ys[left])/66
            f=r.uniform(8,50)
            b=ys[x]+r.uniform(5,16)
            if b>=base-8:continue
            q=min(base-b,r.uniform(26,135))
            tilt=m*.76+r.uniform(-.18,.18)
            for j in range(r.randint(1,5)):
                xx=x+j*3
                end=xx+q*tilt
                poly([(xx,b),(xx+r.uniform(1,5),b+7),(end-3,b+q*.95),(xx+tilt*q*.35,b+q*.46)],foil if m<0 else ink,r.randint(7,36))
        if trees:
            for x in range(6,w-1,5):
                if ys[x]<base-6 and r.random()>.48:
                    pine(x,ys[x]+6,r.uniform(10,50)*(index/4),c)
        if base<ground+95:
            for j in range(32):
                x=r.randrange(w)
                b=base-r.randrange(1,36)
                if ys[x]<b:
                    line([(x,b),(x+r.uniform(10,220),b)],haze,1,55)
    def pavilion(x,b,t,c):
        levels=5
        line([(x,b),(x,b-t)],c,t*.018)
        for i in range(levels):
            z=(levels-i)*t*.135
            v=b-z
            u=(.056+i*.013)*t
            poly([(x-u,v),(x+u,v),(x+u,v+t*.16),(x-u,v+t*.16)],c)
            for j in range(-2,3):
                line([(x+u*.33*j,v+t*.03),(x+u*.33*j,v+t*.1)],foil,t*.013,200)
            poly([(x-u*2.2,v-.045*t),(x-u,v-.067*t),(x,v-t*(.24 if i==0 else .14)),(x+u,v-.067*t),(x+2.2*u,v-.045*t),(x+2.55*u,v-.065*t),(x+u*2,v),(x,v+t*.023),(x-u*2,v),(x-u*2.55,v-.065*t)],c)
            line([(x-u*2,v-3),(x,v+.018*t-3),(x+u*2,v-3)],foil,1,158)
    def sail(x,b,t,light=True):
        col=foil if light else ink
        line([(x,b),(x,b-t)],ink,t*.017)
        line([(x-t*.2,b),(x-t*.2,b-t*.69)],ink,t*.015)
        for j,k in enumerate([1,.68]):
            a=x-j*t*.2
            z=t*k
            fun=lambda f:a+.04*z+z*(.22*math.sin(f*2.6)+f*.11)
            def loc(f):return b-z*(.95-.8*f)
            poly([(a-z*.08,b-z*.84),(a+z*.04,b-z*.95)]+[(fun(i/16),loc(i/16)) for i in range(17)]+[(a-z*.11,b-z*.11)],col)
            for i in range(9):
                f=i/8
                line([(a-z*.08,loc(f)+z*(.11-.07*f)),(fun(f),loc(f))],ink,1.3,122)
        poly([(x-t*.51,b-t*.1),(x+t*.54,b-t*.09),(x+t*.39,b+.01*t),(x-t*.34,b+.01*t)],ink)
        line([(x-t*.41,b-t*.087),(x+t*.45,b-t*.075)],foil,2,220)
        for i in range(34):
            a=x+r.gauss(0,t*.17)
            v=b+r.random()*t*.25
            line([(a,v),(a+t*r.uniform(.08,.34),v)],r.choice([ink,foil]),1,125)
    def birds(x,b,t,n):
        for i in range(n):
            a=x+i*52+r.randint(-15,12)
            v=b+math.sin(i*.94)*27+r.randrange(-15,15)
            s=r.uniform(t*.48,t*1.3)
            flip=r.choice([1.,.5,-.4])
            poly([(a-s,v-s*flip*.36),(a-s*.36,v-s*flip*.32),(a,v),(a+s*.34,v-s*.55*flip),(a+s,v-s*.74*flip),(a+s*.33,v-s*.38*flip),(a,v+s*.22),(a-s*.4,v-s*.18*flip)],ink)
    if wide:
        hill([(0,710),(760,641),(1180,460),(1280,484),(1460,370),(1560,402),(1680,354),(1920,490),(2050,460),(2180,380),(2340,436),(2630,180),(2800,290)],ground,mix(haze,far,.66),1)
        hill([(0,700),(780,662),(950,437),(1110,510),(1160,470),(1440,516),(1530,477),(1710,545),(1810,615),(2040,545),(2210,449),(2500,300),(2670,380),(2800,220)],ground+13,far,2,True)
        hill([(0,850),(970,645),(1120,513),(1280,580),(1400,542),(1570,588),(1760,643),(1990,630),(2190,535),(2300,472),(2460,443),(2630,354),(2800,276)],ground+49,mid,3,True)
        birds(1468,274,22,6)
        birds(2180,209,11,4)
        pavilion(2348,489,180,near)
        hill([(0,910),(1450,830),(1750,730),(2070,605),(2200,593),(2335,470),(2385,492),(2470,431),(2650,488),(2800,386)],ground+99,near,4,True)
        hill([(0,944),(1210,828),(1530,767),(1700,878),(1970,893),(2190,741),(2360,706),(2470,642),(2560,585),(2630,592),(2780,480),(2800,457)],h,ink,5,True)
        sail(1795,684,124)
        sail(1600,640,56)
    else:
        if kind!='sea':
            for j,col in enumerate([far,mid,near,ink]):
                base=ground+[0,19,41,220][j]
                left=(j%2==1)==(seed%2==0)
                pts=[(i*85,round(ground-275+75*j+r.uniform(-80,80)+(i if left else 8-i)*38)) for i in range(9)]
                if j==3 and kind in ('night','river'):
                    pts=[(0,730),(99,800),(178,930),(350,1040),(540,955),(690,845)]
                if kind=='tower' and j==2:
                    pts=[(0,775),(200,726),(367,703),(449,695),(521,693),(680,611)]
                    pavilion(480,715,265,col)
                hill(pts,base,col,j+1,j>=1)
        if kind in ['sea','stars']:
            for j,col in enumerate([far,mid,near,ink]):
                for k in range(4):
                    poly([(i,ground+32*j-22+21*k+math.sin(i/42+1.75*j)*10+math.sin(i/80)*12) for i in range(0,690,3)]+[(690,h),(0,h)],mix(col,ink,k*.08))
                    line([(i,ground+32*j-21+21*k+math.sin(i/42+1.75*j)*10+math.sin(i/80)*12) for i in range(0,690,3)],foil,2,144)
        if kind in ('river','night','sea'):sail(362,826 if kind!='sea' else 765,174)
        if kind=='pine':
            for i in range(7):
                pine(50*i,976,r.uniform(260,474)-i*23,ink)
        if kind!='stars':birds(105,448,24,5)
    grain=ng.standard_normal((h,w),dtype=np.float32)*6.6+noise(w//3,h//3)*2.5+noise(w//6,h//2)*2
    grain+=np.where(ng.random((h,w))<.007,28,0)
    art=Image.fromarray(np.clip(np.asarray(im)+grain[:,:,None],0,255).astype('uint8'))
    art.save(OUT/(name+'.webp'),quality=86,method=4)

if __name__=='__main__':
    for night,colors in enumerate([
        'f3e6cc f7e8c6 f05938 f4d6a0 aac5c6 5a8b9e 254b72 11284b fff3cc',
        '111c38 385689 ffe2af 92a4be 4e7093 2b4870 132e52 0c1932 fde6b3']):
        print_landscape(['estuary','lunar'][night],colors,13,(1950,294,168),'night' if night else 'river',True)
    for i,(colors,position,kind) in enumerate([
        ('163451 346984 fce49b 7db1b0 39658c 325070 132c53 0b1633 ffefb9',(412,585,148),'night'),
        ('ac342b e47248 ffd190 f9bf7d cf5c35 93322c 621d2d 35172d ffe599',(256,563,177),'tower'),
        ('263857 434689 fff2bd edb2a1 63569c 332d68 2b204e 150f35 ffe1a4',(365,538,165),'stars'),
        ('16493d 3c7867 fdd899 f8ce87 729277 346156 0a3b39 08292f f9e1a4',(392,539,128),'pine'),
        ('cba365 ffde93 e44126 fde5ad af8053 996039 5c3542 2b1d36 ffe6b5',(417,518,162),'river'),
        ('132548 374e7d ee6542 f9c687 48658d 2e4b79 203151 101834 f5d1ac',(317,610,183),'sea'),
        ('53304a ab4658 ffe699 e18d6e b55058 843752 502644 201737 fbe69f',(366,524,134),'night'),
        ('4d6985 a6b1bd e34022 f9dbac 77999f 476483 284265 1a2a48 f8e6be',(212,532,124),'tower')]):
        print_landscape('print'+str(i),colors,75+i*7,position,kind)

