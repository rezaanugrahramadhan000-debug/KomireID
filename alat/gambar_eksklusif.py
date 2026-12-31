# Border eksklusif: digambar frame per frame (tinta hitam putih), hasilnya webp animasi.
import math, random
from PIL import Image, ImageDraw, ImageFilter
S, N, C, R = 640, 24, 320, 198  # R = jari-jari lubang (0.62)
K, W, G, T = (8,8,10,255), (250,250,250,255), (150,150,156,255), (0,0,0,0)
TAU = math.tau
def pol(a, r, o=(C,C)): return (o[0]+math.cos(a)*r, o[1]+math.sin(a)*r)
def garis(d, pts, w0, w1, warna):
    # goresan kuas meruncing
    n = 40
    for i in range(n+1):
        t = i/n; p = list(pts)
        while len(p) > 1: p = [((1-t)*a[0]+t*b[0], (1-t)*a[1]+t*b[1]) for a,b in zip(p,p[1:])]
        r = max(.5, (w0+(w1-w0)*t)/2); x,y = p[0]
        d.ellipse((x-r,y-r,x+r,y+r), fill=warna)
def bulat(d, p, r, f, o=None, w=4): d.ellipse((p[0]-r,p[1]-r,p[0]+r,p[1]+r), fill=f, outline=o, width=w)
def bentuk(d, pts, f, o=K, w=5):
    d.polygon(pts, fill=f); d.line(list(pts)+[pts[0],pts[1]], fill=o, width=w, joint='curve')

def mata(d, f, p):
    random.seed(3)
    for i in range(34):
        a = i/34*TAU; g = math.sin(p*TAU+i*1.7)
        garis(d, [pol(a,228), pol(a+.25,265), pol(a+.1+.15*g,292+14*g), pol(a+.35+.2*g,300+12*g)], 46, 3, K)
    d.ellipse((C-240,C-240,C+240,C+240), outline=K, width=62)
    for i,(a,r) in enumerate([(-1.6,36),(-.7,26),(.15,33),(.95,24),(1.75,35),(2.6,27),(3.45,34),(4.2,23)]):
        c = pol(a,248); buka = max(.08, min(1, abs(math.sin((p+i/8)*math.pi))*2.2))
        h = r*.7*buka
        atas = [(c[0]-r+2*r*j/16, c[1]-h*math.sin(math.pi*j/16)) for j in range(17)]
        bawah = [(x, 2*c[1]-y) for x,y in atas[::-1]]
        bentuk(d, atas+bawah, W, K, 4)
        if buka > .35:
            x = c[0]+5*math.sin(p*TAU)
            bulat(d,(x,c[1]),min(h,r*.45),K); bulat(d,(x-4,c[1]-4),4,W)

def venom(d, f, p):
    random.seed(7)
    for lapis,(n,pj,warna) in enumerate([(46,112,K),(30,76,W),(52,56,K)]):
        for i in range(n):
            a = i/n*TAU+random.random()*.1+lapis*.07
            L = pj*(.45+random.random()*.55)*(1+.25*math.sin(p*TAU*2+i*2.3))
            dalam = 204+lapis*3
            garis(d, [pol(a,dalam), pol(a+.05,dalam+L*.6), pol(a+.16*math.sin(p*TAU+i),min(316,dalam+L))], 36-lapis*8, 1, warna)
    d.ellipse((C-216,C-216,C+216,C+216), outline=K, width=20)
    for i in range(14):
        q = (p+i/14)%1; a = i*2.4
        bulat(d, pol(a,220+92*q), 10*(1-q)+2, K, W, 2)

def rahang(d, f, p):
    gigit = .5-.5*math.cos(p*TAU)
    d.ellipse((C-258,C-258,C+258,C+258), outline=K, width=104)
    for i in range(72):
        a = i/72*TAU
        d.line([pol(a,262),pol(a+.07,300)], fill=G, width=3)
    d.ellipse((C-305,C-305,C+305,C+305), outline=W, width=7)
    for r0,arah,n,off,L in [(264,-1,26,0,52),(204,1,22,.5,34)]:
        for i in range(n):
            a = (i+off)/n*TAU; l = L*(1+(.3 if i%3==0 else 0))+14*gigit
            bentuk(d,[pol(a-.085,r0),pol(a+.01*arah,r0+arah*l),pol(a+.085,r0)], W, K, 5)
            d.line([pol(a+.03,r0+arah*3),pol(a+.012,r0+arah*l*.6)], fill=G, width=4)
    for i in range(3):
        q=(p+i/3)%1; x=C-90+i*90
        garis(d,[(x,C+214),(x,C+230+70*q)],6,16,W)

def mawar(d, f, p):
    for i in range(3):
        a0 = i*TAU/3+.3
        pts=[pol(a0+j*.09, 236+24*math.sin(j*.7+i*2)) for j in range(30)]
        d.line(pts, fill=W, width=26, joint='curve'); d.line(pts, fill=K, width=17, joint='curve')
        for j in range(2,30,3):
            a=a0+j*.09; r=236+24*math.sin(j*.7+i*2)
            bentuk(d,[pol(a-.04,r),pol(a+.07,r+(34 if j%2 else -30)),pol(a+.05,r)],K,W,3)
    for k,(a,u) in enumerate([(2.35,66),(2.95,44),(1.75,42),(-.8,62),(-.2,40),(-1.4,38)]):
        c=pol(a,240); u*=1+.05*math.sin(p*TAU+k)
        for s in (-1,1):
            ujung=pol(a+s*.34,268)
            bentuk(d,[c,pol(a+s*.14,294),ujung,pol(a+s*.24,232)],G,K,4); d.line([c,ujung],fill=K,width=3)
        bulat(d,c,u,W,K,6)
        for j in range(9):
            rr=u*(.88-j*.09); st=j*137+k*50
            d.arc((c[0]-rr,c[1]-rr,c[0]+rr,c[1]+rr), st, st+225, fill=K, width=6)
        bulat(d,c,u*.12,K)
    for i in range(12):
        q=(p+i*.37)%1; x=60+(i*149)%520+30*math.sin(q*TAU+i); y=20+600*q
        if math.dist((x,y),(C,C))>R+8: bentuk(d,[(x,y-13),(x+9,y),(x,y+11),(x-9,y)],W,K,3)

def sayap(d, f, p):
    k = math.sin(p*TAU)*.13
    for s in (-1,1):
        def m(a,r): return (C+s*math.cos(a)*r, C+math.sin(a)*r)
        for lapis,(n,pj,warna,tepi) in enumerate([(11,118,K,W),(9,86,G,K),(8,54,W,K)]):
            for i in range(n):
                t=i/(n-1); a=.95-2.05*t; L=pj*(.55+.45*t); b=a-.22-k*(.4+t)
                pangkal=m(a+.12,206); ujung=m(b-.12,min(214+L+lapis*4,318))
                bentuk(d,[pangkal,m(a-.02,212+L*.6),ujung,m(b-.2,212+L*.55),m(a-.18,206)],warna,tepi,4)
                d.line([pangkal,ujung],fill=tepi,width=3)
    for i in range(-3,4):
        a=-math.pi/2+i*.17; t=74 if i==0 else 54-abs(i)*7
        bentuk(d,[pol(a-.07,206),pol(a,210+t),pol(a+.07,206)],K,W,5)
    c=(C,C+232); bentuk(d,[(c[0],c[1]-44),(c[0]+34,c[1]),(c[0],c[1]+56),(c[0]-34,c[1])],W,K,7)
    bulat(d,c,12+4*math.sin(p*TAU*2),K)

def api(d, f, p):
    for warna,tinggi,lebar,geser in [(K,108,66,0),(W,82,48,.33),(G,50,34,.66),(K,26,22,.1)]:
        for i in range(24):
            a=i/24*TAU+geser*.2; g=math.sin((p+geser)*TAU+i*2.1)
            naik = 1+.35*max(0,-math.sin(a))
            puncak=pol(a-.2*math.cos(a)+.06*g, min(318,205+tinggi*naik*(.8+.25*g)))
            garis(d,[pol(a,208),pol(a+.2+.08*g,232+tinggi*.25),pol(a-.1,238+tinggi*.4),puncak],lebar,1,warna)
    d.ellipse((C-214,C-214,C+214,C+214), outline=K, width=18)
    for i,a in enumerate([2.5,.64,-1.57]):
        c=pol(a,252+8*math.sin(p*TAU+i*2))
        bulat(d,c,36,W,K,7); bentuk(d,[(c[0]-22,c[1]+22),(c[0]+22,c[1]+22),(c[0]+17,c[1]+48),(c[0]-17,c[1]+48)],W,K,6)
        for s in (-1,1):
            bulat(d,(c[0]+s*15,c[1]+2),11,K); bulat(d,(c[0]+s*15,c[1]+2),3+2*math.sin(p*TAU*2),W)
            d.line([(c[0]+s*7,c[1]+30),(c[0]+s*7,c[1]+46)],fill=K,width=4)
        bentuk(d,[(c[0],c[1]+14),(c[0]+6,c[1]+25),(c[0]-6,c[1]+25)],K,K,2)

def naga(d, f, p):
    a0 = p*TAU
    def titik(t): return pol(a0+t*TAU*.88, 244+17*math.sin(t*22-p*TAU*2))
    for i in range(120,-1,-1):
        t=i/120; u=1-t; r=8+36*u; c=titik(t); a=a0+t*TAU*.88
        if i%6==0: bentuk(d,[pol(a-.08,r*.8,c),pol(a-.16,r+28*u+8,c),pol(a+.08,r*.8,c)],K,W,3)
        bulat(d,c,r,W if i%4 else K,K,4)
        if i%4==2: d.arc((c[0]-r*.7,c[1]-r*.7,c[0]+r*.7,c[1]+r*.7), 0, 180, fill=K, width=3)
    h=titik(0); a=a0; maju=a-math.pi/2
    def q(x,y): return (h[0]+math.cos(maju)*x+math.cos(a)*y, h[1]+math.sin(maju)*x+math.sin(a)*y)
    for s in (-1,1):
        garis(d,[q(-5,s*28),q(-45,s*62),q(-90,s*48)],22,2,K)
        garis(d,[q(48,s*14),q(75,s*55),q(20,s*70+10*math.sin(p*TAU*2))],9,2,W)
    bentuk(d,[q(-28,-42),q(18,-46),q(68,-20),q(78,0),q(68,20),q(18,46),q(-28,42)],W,K,8)
    for s in (-1,1):
        bentuk(d,[q(8,s*12),q(30,s*36),q(36,s*14)],K,K,3); bulat(d,q(24,s*20),5,W); bulat(d,q(64,s*8),4,K)
    for i in range(10):
        bulat(d, pol(i*2.1-p*TAU, 222+(i*31)%80), 4+3*math.sin(p*TAU*2+i), W, K, 2)

def rantai(d, f, p):
    for i in range(30):
        a=(i+p*2)/30*TAU; c=pol(a,232)
        t=(-math.sin(a),math.cos(a)); n=(math.cos(a),math.sin(a)); w=30 if i%2 else 9
        pts=[(c[0]+t[0]*33*math.cos(j/20*TAU)+n[0]*w*math.sin(j/20*TAU), c[1]+t[1]*33*math.cos(j/20*TAU)+n[1]*w*math.sin(j/20*TAU)) for j in range(21)]
        for wd,col in [(23,K),(13,W),(3,G)]: d.line(pts,fill=col,width=wd,joint='curve')
    def hati(c,u,warna,tepi):
        pts=[(c[0]+u*16*math.sin(t)**3/16, c[1]-u*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))/16) for t in [j/40*TAU for j in range(41)]]
        bentuk(d,pts,warna,tepi,6)
    denyut=1+.14*max(0,math.sin(p*TAU*2))
    hati((C,C+234),66*denyut,K,W); d.line([(C-8,C+196),(C+10,C+224),(C-9,C+246),(C+4,C+278)],fill=W,width=6)
    for s in (-1,1):
        bentuk(d,[(C+s*40,C-236),(C+s*120,C-304),(C+s*104,C-238),(C+s*92,C-206)],K,W,5)
    hati((C,C-240),50*denyut,W,K)
    for i in range(8):
        q=(p+i/8)%1; a=-2.9+i*.8
        hati(pol(a,250+55*q), 24*(1-q)+4, K, W)

def telinga_ekor(d, p, anjing):
    g = math.sin(p*TAU*2)
    d.ellipse((C-232,C-232,C+232,C+232), outline=K, width=40)
    for i in range(44):  # bulu tebal yang berkibar
        a = i/44*TAU
        bentuk(d,[pol(a-.09,224),pol(a+.07+.06*math.sin(p*TAU*2+i),262+12*math.sin(p*TAU+i*3)),pol(a+.09,224)],W if i%2 else K,K if i%2 else W,4)
    for s in (-1,1):
        def m(x,y): return (C+s*x, C+y)
        if anjing:  # telinga jatuh yang mengepak
            u = 26*g
            bentuk(d,[m(70,-236),m(150,-276),m(226,-226),m(286+u,-116-u),m(272+u,-30-u),m(226+u,-22-u),m(196,-104),m(158,-184)],K,W,8)
            garis(d,[m(132,-244),m(230,-206),m(248+u,-64-u)],20,3,G)
        else:
            u = 20*max(0,math.sin(p*TAU*2+(1 if s>0 else 0)))
            bentuk(d,[m(62,-214),m(196+u,-314+u),m(232,-108)],K,W,8)
            bentuk(d,[m(104,-214),m(184+u,-278+u),m(206,-146)],W,K,5)
    ekor=[(C+110,C+232),(C+300,C+260+50*g),(C+318-30*g,C+60),(C+246+40*g,C+10+36*g)]
    garis(d,ekor,66,34 if anjing else 40,W); garis(d,ekor,50,20 if anjing else 26,K)
    for s in (-1,1):  # dua cakar yang menepuk
        x, y = C+s*112, C+222-22*max(0,s*g)
        bulat(d,(x,y),46,W,K,8); bulat(d,(x,y+10),17,K)
        for dx,dy in [(-27,-14),(-9,-27),(11,-27),(28,-14)]: bulat(d,(x+dx,y+dy),9,K)
    y = C+252
    if anjing:  # kalung tulang berayun
        x = C+16*math.sin(p*TAU)
        for dx in (-36,36):
            for dy in (-11,11): bulat(d,(x+dx,y+dy),18,W,K,6)
        d.rectangle((x-36,y-12,x+36,y+12),fill=W); d.line([(x-28,y-12),(x+28,y-12)],fill=K,width=5); d.line([(x-28,y+12),(x+28,y+12)],fill=K,width=5)
    else:  # lonceng berayun
        x = C+20*math.sin(p*TAU*2)
        bulat(d,(x,y),38,W,K,8); d.line([(x-36,y-4),(x+36,y-4)],fill=K,width=7); bulat(d,(x,y+16),9,K); d.line([(x,y+16),(x,y+38)],fill=K,width=6)
    for i in range(6):  # jejak kaki melayang
        q=(p+i/6)%1; c=pol(-2.6+i*1.05,246+52*q); k=1-q*.6
        bulat(d,c,13*k,W,K,3)
        for dx,dy in [(-15,-12),(0,-19),(15,-12)]: bulat(d,(c[0]+dx*k,c[1]+dy*k),6*k,W,K,2)

def kucing(d, f, p): telinga_ekor(d, p, False)
def anjing(d, f, p): telinga_ekor(d, p, True)

def aura(d, p):
    # komet tebal berputar (3 lengan, jadi putaran 1/3 tersambung mulus)
    for i in range(3):
        a = (i+p)/3*TAU
        garis(d,[pol(a-1.5,222),pol(a-.9,314),pol(a-.3,308),pol(a,274)],4,60,K)
        garis(d,[pol(a-1.35,230),pol(a-.85,304),pol(a-.3,298),pol(a,274)],2,38,W)
        bulat(d,pol(a,274),29,W,K,9)
    for i in range(16):  # garis ledakan
        q=(p*2+i*.618)%1; a=i/16*TAU; r0=210+75*q
        garis(d,[pol(a,r0),pol(a,min(316,r0+46*(1-q)))],17*(1-q)+2,2,W if i%2 else K)

def bintang(d, p):
    for i in range(10):
        q=(p+i*.37)%1; u=30*math.sin(q*math.pi); c=pol(i*2.4+.4,232+(i*29)%66)
        if u>4:
            v=u*.24
            bentuk(d,[(c[0],c[1]-u),(c[0]+v,c[1]-v),(c[0]+u,c[1]),(c[0]+v,c[1]+v),(c[0],c[1]+u),(c[0]-v,c[1]+v),(c[0]-u,c[1]),(c[0]-v,c[1]-v)],W,K,3)

SEMUA = ['mata','venom','rahang','mawar','sayap','api','naga','rantai','kucing','anjing']

if __name__ == '__main__':
    for nama in SEMUA:
        fn=globals()[nama]
        fr=[]
        for f in range(N):
            p=f/N
            seni=Image.new('RGBA',(S,S),T); fn(ImageDraw.Draw(seni),f,p)
            # denyut dan goyang supaya gerakannya terasa
            z=int(S*(.97+.035*math.sin(p*TAU*2)))
            seni=seni.rotate(0 if nama in ('kucing','anjing') else 5*math.sin(p*TAU),Image.BICUBIC).resize((z,z),Image.BICUBIC)
            im=Image.new('RGBA',(S,S),T)
            lapis=Image.new('RGBA',(S,S),T); lapis.paste(seni,((S-z)//2,(S-z)//2)); im.alpha_composite(lapis)
            aura(ImageDraw.Draw(im),p)  # di depan supaya jelas kelihatan
            bintang(ImageDraw.Draw(im),p)
            a=im.getchannel('A')
            tepi=Image.new('RGBA',(S,S),(255,255,255,0)); tepi.putalpha(a.filter(ImageFilter.MaxFilter(9)))
            tepi.alpha_composite(im)
            lubang=Image.new('L',(S,S),255); ImageDraw.Draw(lubang).ellipse((C-R+8,C-R+8,C+R-8,C+R-8),fill=0)
            tepi.putalpha(Image.composite(tepi.getchannel('A'),Image.new('L',(S,S),0),lubang))
            fr.append(tepi.resize((320,320),Image.LANCZOS))
        fr[0].save(f'public/border/x-{nama}.webp',save_all=True,append_images=fr[1:],duration=60,loop=0,quality=82,method=4)
    lembar=Image.new('RGB',(1600,640),(45,45,48))
    for i,nama in enumerate(SEMUA):
        g=Image.open(f'public/border/x-{nama}.webp'); g.seek(5); g=g.convert('RGBA')
        o=(i%5*320,i//5*320); ImageDraw.Draw(lembar).ellipse((o[0]+62,o[1]+62,o[0]+258,o[1]+258),fill=(120,130,150))
        lembar.paste(g,o,g)
    lembar.save('/tmp/lembar.png')
