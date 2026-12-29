# An original soundtrack, made of sine waves and noise. usage: music.py KIND OUT.wav
import sys, wave, numpy as np
R=48000; B=60/128; BAR=4*B; rng=np.random.default_rng(7); kind=sys.argv[1]
def n(s): return int(round(s*R))
def T(s): return np.arange(n(s))/R
def lp(x,f,o=2):
    X=np.fft.rfft(x); q=np.fft.rfftfreq(len(x),1/R); return np.fft.irfft(X/(1+(q/f)**(2*o))**.5,len(x))
def hp(x,f): return x-lp(x,f)
class Mix:
    def __init__(s,l): s.l=np.zeros(n(l)+R*4); s.r=np.zeros(n(l)+R*4)
    def add(s,at,x,g=1,pan=0):
        i=n(at)
        if i>=len(s.l): return
        x=x[:len(s.l)-i]; s.l[i:i+len(x)]+=x*g*min(1,1-pan); s.r[i:i+len(x)]+=x*g*min(1,1+pan)
def kick():
    t=T(.42); f=46+150*np.exp(-t*38); return np.tanh(2.2*np.sin(2*np.pi*np.cumsum(f)/R)*np.exp(-t*7.5))+.25*rng.normal(size=len(t))*np.exp(-t*400)
def clap():
    t=T(.3); x=rng.normal(size=len(t)); e=sum(np.exp(-np.maximum(t-d,0)*(90 if d<.02 else 16))*(t>=d) for d in(0,.011,.022)); return hp(lp(x,7000),900)*e*.45
def hat(d): t=T(.12); return hp(rng.normal(size=len(t)),7500)*np.exp(-t*d)*.5
def saw(f,t,det=0): return 2*((f*(1+det)*t+rng.random())%1)-1
def bass(f,d,cut):
    t=T(d); x=sum(saw(f,t,e) for e in(-.006,0,.007))/3+.8*np.sin(2*np.pi*f*t); y=lp(x,cut,2); a=np.minimum(1,t*300)*np.minimum(1,(d-t)*80); return np.tanh(1.8*y)*a
def pluck(f,d=.3,b=2600):
    t=T(d); return lp(saw(f,t)+saw(f,t,.008),b)*np.exp(-t*13)*np.minimum(1,t*500)*.5
def pad(fs,d,cut=900):
    t=T(d); x=sum(saw(f,t,e) for f in fs for e in(-.005,.004)); return lp(x,cut)*np.minimum(1,t*2)*np.minimum(1,(d-t)*3)/len(fs)*.5
def boom():
    t=T(2.6); f=30+70*np.exp(-t*6); return np.tanh(1.6*np.sin(2*np.pi*np.cumsum(f)/R))*np.exp(-t*1.7)+lp(rng.normal(size=len(t)),2500)*np.exp(-t*5)*.7
def riser(d):
    t=T(d); x=rng.normal(size=len(t)); a=lp(x,1200); b=hp(x,3000); u=t/d; s=np.sin(2*np.pi*np.cumsum(110*2**(u*3))/R); return ((1-u)*a+u*b*.8+.25*s)*u**2.2
def tick(f=1800): t=T(.05); return np.sin(2*np.pi*f*t)*np.exp(-t*110)
N=lambda m:440*2**((m-69)/12)
roots=[38,38,34,36]  # D D Bb C
def groove(m,a,b,level=1,arp=True):
    """bars a to b"""
    kicks=[]
    for bar in np.arange(a,b,.5):
        for q in range(2):
            at=bar*BAR+q*B; kicks.append(at); m.add(at,K,.95)
            if q==1: m.add(at,C,.62*level)
            m.add(at+B/2,hat(30),.34,.2)
            for e in(.25,.75): m.add(at+B*e,hat(75),.16,-.3)
    g=Mix(L)
    for bar in np.arange(a,b,.5):
        r=roots[int(bar-a)%4]
        for i in range(8):
            at=bar*BAR+i*B/4; o=[0,0,12,0,0,7,0,10][i]
            g.add(at,bass(N(r+o-12 if o else r-12)*2 if r<30 else N(r+o-0)/1,B/4*.92,380+420*level*((i%3)==2)),.42)
            if arp:
                p=[62,65,69,72,74,69,77,65][(i+int(bar*2)*3)%8]; m2=pluck(N(p),.32,1800+1500*level); g.add(at,m2,.17*level,.45*(-1)**i); g.add(at+B*.75,m2,.07*level,-.5*(-1)**i)
    for bar in range(int(np.floor(a)),int(np.ceil(b))):
        r=roots[int(bar-a)%4]; g.add(bar*BAR,pad([N(r+24),N(r+31),N(r+36),N(r+39 if r==38 else r+40)],BAR,700+500*level),.26)
    duck=np.ones(len(g.l)); 
    for at in kicks:
        i=n(at); d=n(B*.8); e=1-.78*(1-np.arange(d)/d)**1.6; j=min(len(duck),i+d); duck[i:j]=np.minimum(duck[i:j],e[:j-i])
    lo,hi=n(a*BAR),n(b*BAR)+n(.02); duck[hi:]*=0; duck[:lo]*=0
    m.l+=g.l*duck; m.r+=g.r*duck
K=kick(); C=clap()
if kind=='product':
    L=23*BAR; m=Mix(L)
    m.add(0,pad([N(38),N(45),N(50)],3*BAR-B,420),.5)
    for i in range(10): m.add(.1+i*.07,tick(900+rng.random()*300),.16,.2)
    t=.95
    while t<4.5: m.add(t,tick(1500),.3,.3*(-1)**int(t*9)); t+=max(.045,.45*(1-(t-.95)/3.55))
    m.add(3*BAR-B-3.2,riser(3.2),.5); m.add(3*BAR,boom(),.95)
    groove(m,3,5,.7,False); m.add(5*BAR-BAR,riser(BAR),.28); m.add(4*BAR,boom(),.5)
    m.add(5*BAR,boom(),.9); groove(m,5,13.5,1)
    for c in(7,9.5,11.5): m.add(c*BAR-B*2,riser(B*2),.22); m.add(c*BAR,boom(),.5)
    # the editor: the beat stops, one tick for the key, then only the pulse of the wait
    e=13.5*BAR; m.add(e,boom(),.55); m.add(e,pad([N(34),N(41),N(46)],2.5*BAR,500),.5); m.add(e+.75,tick(2400),.8); m.add(e+.787,pluck(N(86),.5,5000),.9)
    for i in range(1,7): m.add(e+.75+i*B,tick(700),.35)
    m.add(e+.75+2.96,pluck(N(62),.5,1500),.8); m.add(16*BAR-BAR,riser(BAR),.45)
    m.add(16*BAR,boom(),.9); groove(m,16,21.5,1); m.add(18.5*BAR,boom(),.9); m.add(18.5*BAR-B*2,riser(B*2),.3); m.add(20*BAR,boom(),.4)
    m.add(21.5*BAR,boom(),1); m.add(21.5*BAR,pad([N(38),N(45),N(50),N(57)],1.5*BAR,900),.6)
else:
    go,win,a1,a2=1.4,5.0,6.0,13.5; end=a2+BAR/2; L=end+4.5*BAR; m=Mix(L)
    m.add(0,pad([N(38),N(45)],6,380),.45)
    for i in range(11): m.add(.2+i*.07,tick(900+rng.random()*300),.2)
    m.add(go,boom(),.5)
    for i in range(int(4.6/B)+1): m.add(go+i*B,tick(1300 if i%4 else 1900),.35); 
    for i in range(int(3.6/B)): m.add(go+i*B,K,.45)
    m.add(win,boom(),.8); m.add(win,pluck(N(74),.6,5000),.8); m.add(win+.1,pluck(N(81),.7,5000),.7)
    t=a1; 
    while t<a2: m.add(t,tick(1300),.32,.3*(-1)**int(t*16)); t+=B/4
    for i in range(8): m.add(a1+i*2*B,K,.6); m.add(a1+i*2*B,bass(N(26),B*1.8,260),.4)
    m.add(a1,riser(a2-a1),.6); m.add(a2,pluck(N(50),.6,1200),1)
    m.add(end,boom(),1); g0=end/BAR; groove(m,g0,g0+3.5,1); m.add((g0+3.5)*BAR,boom(),.9); m.add((g0+3.5)*BAR,pad([N(38),N(45),N(50)],BAR,900),.6)
x=np.stack([m.l,m.r],1)[:n(L)]
# a room: short echoes, wide
for d,g in((.031,.16),(.047,.13),(.073,.1),(.113,.07)): 
    k=n(d); y=np.zeros_like(x); y[k:]=x[:-k][:,::-1]; x=x+y*g*.7
x=np.tanh(x*1.15/np.percentile(np.abs(x),99.7)*.95); x*=.89/np.abs(x).max(); f=n(.8); x[-f:]*=np.linspace(1,0,f)[:,None]
w=wave.open(sys.argv[2],'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((x*32767).astype('<i2').tobytes()); print(kind,len(x)/R)
