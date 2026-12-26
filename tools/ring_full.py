"""Nürburgring: the 24-hour lap (Grand Prix circuit without the Mercedes-Arena loop + Nordschleife), spliced from the two layouts already built.
usage: ring_full.py <cache dir>     run after build_ring.py; adds layout `full` to nurburgring.json and nurburgring-info.json, relief is not touched."""
import json,os,sys
import numpy as np
from rasterio.warp import transform as warp
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
CACHE=sys.argv[1]; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../public/tracks'); E0,N0=355104,5579808
D=json.load(open(OUT+'/nurburgring.json')); I=json.load(open(OUT+'/nurburgring-info.json')); D['layouts']=[l for l in D['layouts'] if l['id']!='full']; I['layouts']=[l for l in I['layouts'] if l['id']!='full']
LY={l['id']:l for l in D['layouts']}; G,N=[np.array(LY[k]['pts']) for k in('gp','nord')]; GH,NH=[np.array(LY[k]['hw']) for k in('gp','nord')]; kg,kn=cKDTree(G),cKDTree(N)
W={}
for e in json.load(open(CACHE+'/osm/race.json'))['elements']:
    if e['type']=='way' and e['id'] in(31010602,26543901,27852583): g=e['geometry']; x,y=warp('EPSG:4326','EPSG:25832',[a['lon'] for a in g],[a['lat'] for a in g]); W[e['id']]=np.c_[np.array(x)-E0,N0-np.array(y)]
def fine(p,step=2.): d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; s=np.linspace(0,d[-1],max(2,int(round(d[-1]/step))+1)); return np.c_[np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])]
def link(w,ka,kb,trim): # part of a link that is clear of both circuits, with the stations where it leaves and joins
    q=fine(w); da,ia=ka.query(q); db,ib=kb.query(q); a=0; b=len(q)-1
    while da[a]<trim and a<b: a+=1
    while db[b]<trim and b>a: b-=1
    return q[a:b+1],int(ia[a]),int(ib[b])
S=json.loads(os.environ.get('RING','{}')); HW=S.get('hw',5.2)
v,g1,g2=link(W[31010602],kg,kg,3); u=np.linspace(0,1,len(v)); v=v+np.c_[0*u,-3.6*np.sin(np.pi*u)] # the map marks this piece as a guess; the aerial picture shows it wider and further out
o,g3,n1=link(W[26543901],kg,kn,3); t=np.gradient(o,axis=0); t/=np.hypot(*t.T)[:,None]; o=o+np.c_[-t[:,1],t[:,0]]*np.sin(np.pi*np.linspace(0,1,len(o)))[:,None]*1. # clear of the rail on the left
r,n2,g4=link(W[27852583],kn,kg,3)
B=S.get('back',7) # points given up on either side of a join, so that the curve can swing over
rng=lambda P,H,a,b:(P[a:b],H[a:b]) if a<b else (np.vstack([P[a:],P[:b]]),np.r_[H[a:],H[:b]])
parts=[rng(G,GH,0,g1-B),(v,None),rng(G,GH,g2+B,g3-B),(o,None),rng(N,NH,n1+B,n2-B),(r,None),rng(G,GH,(g4+B)%len(G),len(G))]
P=[];H=[];J=[]
for q,h in parts:
    if h is None: J.append((sum(map(len,P))-3,sum(map(len,P))+len(q)+3)); h=np.full(len(q),HW if q is not v else 6.4)
    P.append(q);H.append(h)
P=np.vstack(P);H=np.concatenate(H); n=len(P); d=np.r_[0,np.cumsum(np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T))]; mark=np.zeros(n)
for a,b in J: mark[max(0,a-8):b+8]=1
def res(P,H,mark):
    q=np.vstack([P,P[:1]]); d=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; m=int(round(d[-1]/2)); s=np.linspace(0,d[-1],m+1)[:-1]; f=lambda v:np.interp(s,d,np.r_[v,v[:1]]); return np.c_[f(P[:,0]),f(P[:,1])],f(H),f(mark)
P,H,mark=res(P,H,mark)
for sg in(6,4):
    w=np.clip(gaussian_filter1d(mark,5,mode='wrap'),0,1)[:,None]; P=P*(1-w)+np.c_[gaussian_filter1d(P[:,0],sg,mode='wrap'),gaussian_filter1d(P[:,1],sg,mode='wrap')]*w; H=H*(1-w[:,0])+gaussian_filter1d(H,6,mode='wrap')*w[:,0]; P,H,mark=res(P,H,mark)
# keep the joins clear of the rails: shift the line sideways wherever an edge comes closer than 1.6 m
M=D['near']; TS=M['tiles']; ST=M['step']; SZ=TS*ST; K=TS+1; BAR=np.fromfile(OUT+'/nurburgring-cover.bin',np.int8)[:len(M['list'])*K*K].reshape(-1,K,K)/8.; IDX={tuple(t):k for k,t in enumerate(M['list'])}
def rail(q):
    o=np.empty(len(q))
    for m,(x,z) in enumerate(q):
        i,j=int(x//SZ),int(z//SZ); b=BAR[IDX[(i,j)]]; u=(x-i*SZ)/ST; v=(z-j*SZ)/ST; a=min(int(u),TS-1); c=min(int(v),TS-1); u-=a; v-=c; o[m]=(b[c,a]*(1-u)+b[c,a+1]*u)*(1-v)+(b[c+1,a]*(1-u)+b[c+1,a+1]*u)*v
    return o
near=np.flatnonzero(gaussian_filter1d(mark,8,mode='wrap')>.02)
for _ in range(12):
    t=np.roll(P,-1,0)-np.roll(P,1,0); t/=np.hypot(*t.T)[:,None]; nn=np.c_[-t[:,1],t[:,0]]; sh=np.zeros(len(P)); e=nn[near]*H[near,None]; sh[near]=np.clip(1.6-rail(P[near]-e),0,1)-np.clip(1.6-rail(P[near]+e),0,1)
    if np.abs(sh).max()<.05: break
    P=P+nn*gaussian_filter1d(sh,7,mode='wrap')[:,None]
P,H,mark=res(P,H,mark); print('rail clearance on the joins',round(min(rail(P[near]+nn[near]*H[near,None]).min(),rail(P[near]-nn[near]*H[near,None]).min()),2))
ds=float(np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T).sum())/len(P); kf=cKDTree(P); names=[]
def put(l,lo,hi,skip=()):
    for s,nm in LY[l]['names']:
        i=int(round(s/ (LY[l]['length']/len(LY[l]['pts']))))%len(LY[l]['pts']); d,j=kf.query(LY[l]['pts'][i])
        if d<4 and lo<=j<=hi and nm not in skip: names.append([round(j*ds),nm])
iv=kf.query(o[len(o)//2])[1]; ir=kf.query(r[len(r)//2])[1]; put('gp',0,iv,('Mercedes-Arena',)); put('nord',iv,ir,('T13',)); names.append([round((iv-len(o)//2)*ds),'T13']); names.sort()
s0=min((kf.query(N[i])[1] for i in range(LY['nord']['conc'][0][0]//2,LY['nord']['conc'][0][0]//2+1))); conc=[[round(kf.query(N[int(a//2)])[1]*ds),round(kf.query(N[int(b//2)])[1]*ds),sd] for a,b,sd in LY['nord']['conc']]
L=dict(id='full',name='Общий круг',length=round(ds*len(P),1),pts=np.round(P,2).tolist(),hw=np.round(H,2).tolist(),names=names,conc=conc); D['layouts'].append(L)
# heights for the menu profile come from the two circuits: links are short
hg={l['id']:(np.array(l['pts']),np.array(l['h'])) for l in I['layouts']}; A=np.vstack([hg['gp'][0],hg['nord'][0]]); AH=np.r_[hg['gp'][1],hg['nord'][1]]; q=P[::4]; I['layouts'].append(dict(id='full',name=L['name'],length=L['length'],pts=np.round(q,1).tolist(),h=np.round(AH[cKDTree(A).query(q)[1]],1).tolist()))
json.dump(D,open(OUT+'/nurburgring.json','w'),ensure_ascii=False,separators=(',',':')); json.dump(I,open(OUT+'/nurburgring-info.json','w'),ensure_ascii=False,separators=(',',':'))
print('length',L['length'],'links',[len(x)*2 for x in(v,o,r)],'at',[round(kf.query(x[len(x)//2])[1]*ds) for x in(v,o,r)],'conc',conc,LY['nord']['conc']); print(names[:9],names[-3:])
