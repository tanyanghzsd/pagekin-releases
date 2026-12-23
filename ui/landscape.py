"""Draw the local landscape assets. Run with Python, numpy and Pillow."""
from pathlib import Path
from math import sin, cos, pi
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).parent
W, H = 2400, 800
def color(hexcode):
    return tuple(bytes.fromhex(hexcode))

def field(w, h, rng):
    data = rng.normal(size=(h,w)).astype('float32')
    return np.asarray(Image.fromarray(data).resize((W,H),Image.Resampling.BICUBIC))

def paint(night):
    rng = np.random.default_rng(816)
    r = random.Random(916)
    def palette(light, dark):
        return color(dark if night else light)
    x = np.arange(W,dtype=np.float32)[None,:]
    y = np.arange(H,dtype=np.float32)[:,None]
    def blend(a,b,f):
        return a + np.clip(f,0,1)[...,None]*(np.array(b,dtype='float32')-a)
    def stroke(points, fill, width=2):
        d.line(points,fill=fill,width=width,joint='curve')
    top = palette('9ccacb','102437')
    horizon = palette('fff1d3','557e94')
    canvas = blend(np.array(top), horizon, (y/460)**.79) + field(12,10,rng)[...,None]*3
    clouds = sum(field(9*i,32*i,rng)/(i**.8) for i in (1,2,4,8,16))
    canvas = blend(canvas, palette('fff8e8','54788c'), (clouds-.27)*.23)
    radius = np.hypot(x-1635,y-234)
    canvas = blend(canvas,palette('ffedd0','94bac9'),.63*np.exp(-radius/330))
    canvas = blend(canvas,palette('fff9e6','fff6d8'),np.maximum(np.exp(-radius/110)*.6,79-radius))
    if night:
        for i in range(150):
            a,b = r.randint(100,W-4),r.randint(1,235)
            canvas[b:b+2,a:a+2] += r.randrange(22,120)
    water = blend(np.array(horizon),palette('72acaf','112f40'),(y-453)/345)
    canvas = blend(canvas,water,y-452)
    canvas = blend(canvas,palette('ffe5b8','9fabb1'),np.exp(-((x-1635)/140)**2)*.34*(y>452))
    im=Image.fromarray(np.clip(canvas,0,255).astype('uint8'))
    d=ImageDraw.Draw(im,'RGBA')
    for i in range(2500):
        a,b=r.randrange(W),r.randrange(456,H)
        w=r.uniform(2,62)
        stroke([(a,b),(a+w,b)],(248,246,211,r.randrange(10,57)) if i%2 else (59,113,117,r.randrange(5,23)),r.choice([1,2]))
    for i in range(240):
        b=r.randrange(458,H)
        a=1635+r.gauss(0,(b-399)/4)
        stroke([(a,b),(a+r.uniform(2,34),b)],(255,245,211,r.randint(30,170)),2)
    def pine(a,b,h,c):
        lean=r.uniform(-.1,.1)
        t=a+lean*h
        stroke([(a,b+2),(t,b-h)],c,max(1,int(h/38)))
        for i in range(20):
            f=r.uniform(.1,.98)
            v=h*(1-f)*r.uniform(.10,.26)
            m=a+lean*f*h
            n=b-h*f
            for j in (-1,1):
                d.polygon([(m,n-h*.13),(m+v*j,n+h*r.uniform(.02,.14)),(m,n+h*.065)],fill=c)
    def ridge(points,base,hex1,hex2,rough=1,trees=0,mist=0):
        nonlocal im,d
        c=palette(hex1,hex2)
        t=np.arange(W)
        path=np.interp(t,*zip(*points))
        for n in (15,42,93,210,470,1200):
            path+=np.interp(t,np.linspace(0,W,n),rng.normal(0,165/(n**.72)*rough,n))
        path=np.minimum(path.astype(int),base)
        edges = np.flatnonzero(np.diff(np.r_[False,path<base,False]))
        for a,b in edges.reshape(-1,2):
            d.polygon(list(zip(t[a:b].tolist(),path[a:b].tolist()))+[(int(b),base),(int(a),base)],fill=c)
        if trees:
            for _ in range(3000):
                a=r.randint(0,W-1)
                b=path[a]+r.randrange(5)
                if b<base-12:
                    h=r.uniform(.15,1)*min(trees,(base-b)/3)
                    pine(a,b,h,c)
        if mist:
            vapor = (1-np.clip((base-y)/mist,0,1))**1.6
            vapor = np.where((y<base) & (y>=path[None,:]-trees),vapor,0)
            layer=blend(np.asarray(im).astype('float32'),palette('fff6dc','87adbb'),vapor*.74)
            im=Image.fromarray(layer.astype('uint8'))
            d=ImageDraw.Draw(im,'RGBA')
        if base<H:
            for i in range(1050):
                a=r.randrange(W)
                if path[a]<base-1:
                    b=base+int(r.expovariate(.048))
                    stroke([(a,b),(a+r.uniform(3,58),b)],(*c,r.randint(12,60)),r.choice([1,2,3]))
    ridge([(0,340),(970,300),(1310,348),(1470,236),(1570,321),(1710,265),(1770,285),(2010,134),(2140,220),(2400,130)],453,'c1c8b9','435f77',1.25,0,176)
    ridge([(0,220),(1100,180),(1280,268),(1400,334),(1450,316),(1590,390),(1750,466),(2040,487),(2400,510)],469,'9fb9b2','355670',.9,6,130)
    ridge([(0,550),(1170,516),(1540,473),(1740,386),(1820,397),(2000,264),(2100,312),(2280,170),(2400,158)],484,'79a29c','2a4c61',1.05,11,123)
    ridge([(0,285),(910,255),(1070,342),(1190,310),(1380,453),(1470,461),(1600,532),(2400,585)],519,'548687','1e3f55',.7,17,96)
    ridge([(0,655),(1660,556),(1870,511),(1950,480),(2030,409),(2190,357),(2320,271),(2400,262)],537,'356863','143445',.79,35,116)
    ridge([(0,455),(1120,516),(1240,575),(1400,618),(2400,880)],587,'31635d','102e40',.37,32)
    ridge([(0,900),(1720,745),(1900,654),(1980,628),(2180,541),(2300,425),(2400,386)],625,'194b48','0b2230',.55,58)
    ridge([(0,1040),(1700,850),(1910,790),(2110,686),(2260,596),(2400,570)],810,'123e3e','081e2b',.65,66)
    for a,b,h in [(2305,605,203),(2250,640,152),(2360,621,300),(2178,690,120),(2140,693,85),(2070,742,105),(1960,789,87)]:
        pine(a,b,h,palette('123e3e','081e2b'))
    # A solitary boat and its reflection.
    a,b=1625,625
    hull=palette('183f41','0c2230')
    for i in range(64):
        u,v=r.gauss(a,23),b+5+r.expovariate(.031)
        stroke([(u,v),(u+r.randrange(3,22),v)],(*hull,r.randrange(15,94)))
    d.polygon([(a-55,b-14),(a-19,b-7),(a+38,b-8),(a+59,b-15),(a+39,b),(a-39,b)],fill=hull)
    stroke([(a+5,b-8),(a+5,b-116)],hull,3)
    d.polygon([(a+2,b-112),(a-31,b-56),(a-38,b-19),(a+2,b-16)],fill=palette('fff5d8','f9dfaf'))
    d.polygon([(a+9,b-87),(a+33,b-39),(a+38,b-22),(a+9,b-17)],fill=palette('e59c58','eba959'))
    for a,b,size in [(1343,160,24),(1389,121,15),(1449,145,16),(1494,114,10),(1764,246,16),(1810,226,13)]:
        ink=palette('2c5556','142d41')
        stroke([(a-size,b-size*.6),(a-size*.4,b-size*.44),(a,b),(a+size*.27,b-size*.4),(a+size*.78,b-size*.55)],ink,3)
    canvas=np.asarray(im).astype('float32')
    fade=np.clip((x-772+y*.27)/730,0,1)
    canvas=blend(np.array(palette('f0f5ef','172a34')),canvas,fade**2*(3-2*fade))
    grain=rng.normal(size=(H,W,1))*3.3+field(620,275,rng)[...,None]*1.7
    im=Image.fromarray(np.clip(canvas+grain,0,255).astype('uint8'))
    im.save(OUT/('dusk.webp' if night else 'dawn.webp'),quality=91)
    return im
if __name__=='__main__':
    day=paint(False)
    dark=paint(True)
    for name,scene,crop in [('lake',day,1305),('pine',day,1770),('moon',dark,1290),('mist',day,944),('night',dark,1680)]:
        cover=scene.crop((crop,0,crop+600,800))
        cover.save(OUT/(name+'.webp'),quality=88)

