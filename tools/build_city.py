#!/usr/bin/env python3
"""Street circuits laid on the real streets of Tel Aviv, Haifa and Eilat.
   tools/build_city.py telaviv|haifa|eilat      cache: $CITY_CACHE (default ~/.cache/midbar-gp/city), filled from the net when empty
   Streets, footprints, parks, beaches, water: OpenStreetMap contributors (ODbL). Relief: Copernicus DEM GLO-30.
   Far picture: Sentinel-2 cloudless by EOX (CC BY 4.0). The circuits are invented, the streets are real; heights of
   houses without a tag are estimated."""
import json,math,os,sys,subprocess,heapq,collections
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2, rasterio
from scipy.ndimage import gaussian_filter,gaussian_filter1d,map_coordinates,grey_opening,distance_transform_edt,minimum_filter1d,median_filter
from scipy.spatial import cKDTree
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT=ROOT+'/public/tracks'; CACHE=os.environ.get('CITY_CACHE',os.path.expanduser('~/.cache/midbar-gp/city')); ID=sys.argv[1]
CITY={
 'telaviv':dict(name='Тель-Авив',he='תל אביב',en='Tel Aviv',place='Набережная и Белый город',cen=(32.0725,34.7735),box=(32.052,34.752,32.094,34.802),kerb='#1c6fa3',
    names=['Herbert Samuel','Frishman','Ibn Gabirol','Dizengoff','Sderot Tarsat','Kikar HaBima','Sderot Rothschild','Allenby'],
    way=[('Herbert Samuel','Frishman'),('Frishman','Ibn Gabirol'),('Ibn Gabirol','Dizengoff'),('Dizengoff','Sderot Tarsat'),('Sderot Tarsat','Kikar HaBima'),('Kikar HaBima','Sderot Rothschild'),('Sderot Rothschild','Allenby'),('Allenby','HaMelekh George'),('Allenby','HaYarkon'),('Herbert Samuel','Yona HaNavi')],
    start=('Herbert Samuel',.3),wide={'Allenby':6.2,'Herbert Samuel':6.4,'Sderot Rothschild':4.8,'Frishman':5.2},ground=(178,172,162),roof=(216,212,204),open=11,sig=9,along=90,grade=.05,blend=26,
    floors=lambda A,r:1 if A<70 else 3+int(r*2) if A<260 else 4+int(r*3) if A<900 else 5+int(r*4),
    ru={'Herbert Samuel':'Набережная Герберта Самуэля','Frishman':'Фришман','Malkhei Israel':'Площадь Рабина','Ibn Gabirol':'Ибн-Габироль','Dizengoff':'Дизенгоф','Sderot Tarsat':'Бульвар Тарсат','Kikar HaBima':'Площадь Габимы','Sderot Rothschild':'Бульвар Ротшильда','Allenby':'Алленби','HaYarkon':'Ха-Яркон'}),
 'haifa':dict(name='Хайфа',he='חיפה',en='Haifa',place='Немецкая колония, Бахайские сады, Кармель',cen=(32.8165,34.9895),box=(32.798,34.968,32.832,35.012),kerb='#c92a1f',
    names=['Sderot David Ben Gurion','HaGefen','Sderot HaZionut','Tchernichovsky','Stella Maris','Baron Hirsch','Allenby','Sderot James de Rothschild','Jaffa','HaAtzmaut'],
    way=[('HaAtzmaut','Sderot David Ben Gurion'),('Sderot David Ben Gurion','HaGefen'),('HaGefen','Sderot HaZionut'),(-250,300),('Sderot HaZionut','Tchernichovsky'),('Tchernichovsky','Stella Maris'),('Baron Hirsch','Stella Maris'),('Sderot James de Rothschild','Sderot HaMeginim'),('Jaffa','Sderot James de Rothschild')],
    start=('Sderot David Ben Gurion',.55),wide={'Sderot David Ben Gurion':5.6},ground=(172,168,158),roof=(204,200,192),open=9,sig=3,along=44,grade=.115,blend=13,colony='Sderot David Ben Gurion',
    floors=lambda A,r:1 if A<70 else 2+int(r*2) if A<260 else 3+int(r*3) if A<900 else 4+int(r*4),
    ru={'Sderot David Ben Gurion':'Бульвар Бен-Гуриона','HaGefen':'Ха-Гефен','Sderot HaZionut':'Бульвар Ха-Ционут','Tchernichovsky':'Черниховский','Stella Maris':'Стелла Марис','Baron Hirsch':'Барон Гирш','Sderot James de Rothschild':'Бульвар Ротшильда','Jaffa':'Яффо','HaAtzmaut':'Ха-Ацмаут'}),
 'eilat':dict(name='Эйлат',he='אילת',en='Eilat',place='Лагуна и гостиничная набережная',cen=(29.5525,34.9555),box=(29.530,34.925,29.575,34.985),kerb='#e07a1f',
    names=['HaArava','Mitsrayim','Durban','Kamen','Antibes','HaYam','Kampen','Sderot Ovda'],
    way=[('Sderot Ovda','HaArava'),(-180,60),('Yotam','Durban'),('Durban','Kamen'),('Kamen','Antibes'),('Antibes','HaYam'),('Shopron','HaYam'),('Shopron','Kampen'),('Kampen','Sderot Ovda')],
    start=('HaArava',.32),wide={},ground=(200,178,146),roof=(222,216,206),open=13,sig=8,along=80,grade=.05,blend=24,flag=(29.5166,35.0010),
    floors=lambda A,r:1 if A<110 else 2 if A<320 else 2+int(r*3) if A<1500 else 4+int(r*5),
    ru={'HaArava':'Ха-Арава','Mitsrayim':'Мицраим','Durban':'Дурбан','Kamen':'Камен','Antibes':'Антиб','HaYam':'Ха-Ям','Shopron':'Шопрон','Kampen':'Кампен','Sderot Ovda':'Бульвар Овда'}),
}
K=CITY[ID]; la0,lo0=K['cen']; kx=math.cos(math.radians(la0))*111320; kz=110574.; TS,STEP=64,2; TM=TS*STEP; REACH=96; MID=(3200,20); FAR=(20000,125); HALF=3500
for d_ in('osm','dem','s2','dbg'): os.makedirs(f'{CACHE}/{d_}',exist_ok=True)
smooth01=lambda t:(lambda u:u*u*(3-2*u))(np.clip(t,0,1)); rnd=np.random.default_rng(len(ID)*977)
hsh=lambda c:(math.sin(c[0]*12.9898+c[1]*78.233)*43758.5453)%1
# ------------------------------------------------------------ map data
def fetch():
    f=f'{CACHE}/osm/{ID}.json'
    if not os.path.exists(f):
        B=','.join(map(str,K['box'])); q='[out:json][timeout:170];('+''.join(f'{a}({B});' for a in('way[highway]','way[building]','relation[building]','way["building:part"]','way[natural]','relation[natural]','way[leisure]','relation[leisure]','way[landuse]','relation[landuse]','way[waterway]','way[man_made]','way[barrier]','way[railway]','way[amenity]','way[tourism]','way[place]','relation[place]','node[natural=tree]','node[highway]','node[tourism]','node[historic]','node[man_made]','way[historic]','way[aeroway]','way[bridge]'))+');out geom tags;'
        for h in('https://overpass-api.de','https://overpass.kumi.systems','https://overpass.private.coffee'):
            subprocess.run(['curl','-s','-m','240','-A','track-builder/1.0','--data-urlencode','data='+q,'-o',f,h+'/api/interpreter'])
            if os.path.exists(f) and b'"version"' in open(f,'rb').read(80): break
            if os.path.exists(f): os.remove(f)
        else: sys.exit('no map data')
    return json.load(open(f))['elements']
E=fetch(); loc=lambda g:np.array([((q['lon']-lo0)*kx,-(q['lat']-la0)*kz) for q in g])
WAYS=[(e['tags'],loc(e['geometry'])) for e in E if e['type']=='way' and e.get('geometry') and e.get('tags')]
NODES=[(e['tags'],((e['lon']-lo0)*kx,-(e['lat']-la0)*kz)) for e in E if e['type']=='node' and e.get('tags')]
def stitch(mem): # outer rings of a relation whose members are open pieces
    segs=[loc(m['geometry']) for m in mem if m.get('role') in('outer','') and m.get('geometry') and len(m['geometry'])>1]; out=[]
    while segs:
        r=segs.pop(0)
        while not np.allclose(r[0],r[-1],atol=.05):
            for k,s in enumerate(segs):
                if np.allclose(s[0],r[-1],atol=.05): r=np.vstack([r,s[1:]]); segs.pop(k); break
                if np.allclose(s[-1],r[-1],atol=.05): r=np.vstack([r,s[::-1][1:]]); segs.pop(k); break
            else: break
        if len(r)>3 and np.allclose(r[0],r[-1],atol=.05): out.append(r[:-1])
    return out
AREAS=[(t,q[:-1]) for t,q in WAYS if len(q)>3 and np.allclose(q[0],q[-1])]
for e in E:
    if e['type']=='relation' and e.get('tags'): AREAS+=[(e['tags'],r) for r in stitch(e.get('members',[]))]
def shoe(q): return float((q[:,0]*np.roll(q[:,1],-1)-np.roll(q[:,0],-1)*q[:,1]).sum()/2)
# ------------------------------------------------------------ the lap: shortest way over the street graph through named junctions
def route():
    COST={'motorway':9,'trunk':1,'primary':1,'secondary':1,'tertiary':1,'unclassified':1.15,'residential':1.25,'living_street':1.6,'service':2.2,'pedestrian':2.5,'construction':2.5,'busway':2}
    G=collections.defaultdict(list); XY={}; TG={}; NAME=collections.defaultdict(set)
    for e in E:
        t=e.get('tags',{}); ge=e.get('geometry')
        if e['type']!='way' or not ge or 'highway' not in t: continue
        h=t['highway'].replace('_link','')
        if h not in COST or t.get('tunnel') in('yes','building_passage') or t.get('area')=='yes' or t.get('access') in('private','no') and h=='service': continue
        nm=t.get('name:en') or t.get('name') or ''; c=COST[h]*(.45 if nm in K['names'] else 1.25 if not nm else 3.5); ks=[]
        if h=='pedestrian' and nm not in K['names']: continue
        TG[e['id']]=t
        for a in ge: k=(a['lat'],a['lon']); XY[k]=((a['lon']-lo0)*kx,-(a['lat']-la0)*kz); ks.append(k)
        for a,b in zip(ks[:-1],ks[1:]): NAME[a].add(nm); NAME[b].add(nm); L=math.hypot(XY[a][0]-XY[b][0],XY[a][1]-XY[b][1]); G[a].append((b,L*c,e['id'])); G[b].append((a,L*c,e['id']))
    keys=list(G); P=np.array([XY[k] for k in keys])
    def snap(w):
        if isinstance(w[0],str):
            A=[k for k in keys if w[0] in NAME[k]]; Ap=np.array([XY[k] for k in A]); Bp=np.array([XY[k] for k in keys if w[1] in NAME[k]]); d=np.hypot(Ap[:,None,0]-Bp[None,:,0],Ap[:,None,1]-Bp[None,:,1]).min(1); near=[i for i in range(len(A)) if d[i]<=d.min()+.5]; c=Ap[near].mean(0); return A[near[int(np.argmin(np.hypot(*(Ap[near]-c).T)))]]
        return keys[int(np.argmin(np.hypot(*(P-np.array(w,float)).T)))]
    used=set()
    def path(a,b):
        dist={a:0}; prev={}; pq=[(0,0,a)]; n=0
        while pq:
            d,_,u=heapq.heappop(pq)
            if u==b: break
            if d>dist[u]: continue
            for v,w,i in G[u]:
                if (u,v) in used or (v,u) in used: w*=3000
                nd=d+w
                if nd<dist.get(v,1e18): dist[v]=nd; prev[v]=(u,i); n+=1; heapq.heappush(pq,(nd,n,v))
        out=[]; u=b
        while u!=a: q,i=prev[u]; out.append((u,i)); used.add((q,u)); u=q
        return out[::-1]
    W=[snap(w) for w in K['way']]; r=[]
    for a,b in zip(W,W[1:]+W[:1]): r+=path(a,b)
    return np.array([XY[k] for k,_ in r]),[i for _,i in r],TG
def resample(q,step,closed=True):
    c=np.vstack([q,q[:1]]) if closed else q; d=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; n=int(round(d[-1]/step)); s=np.arange(n)*d[-1]/n if closed else np.linspace(0,d[-1],n+1); i=np.clip(np.searchsorted(d,s,'right')-1,0,len(c)-2); u=((s-d[i])/np.maximum(d[i+1]-d[i],1e-9))[:,None]; return c[i]*(1-u)+c[i+1]*u,i
def tang(q,s=1,md='wrap'): t=np.c_[gaussian_filter1d(q[:,0],s,order=1,mode=md),gaussian_filter1d(q[:,1],s,order=1,mode=md)]; return t/np.maximum(np.hypot(*t.T),1e-9)[:,None]
def normal(t): return np.c_[-t[:,1],t[:,0]]
def turn(q,k=3): a=q-np.roll(q,k,0); b=np.roll(q,-k,0)-q; return np.abs(np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],(a*b).sum(1)))/np.maximum((np.hypot(*a.T)+np.hypot(*b.T))/2,1e-6)
def soften(q,rmin): # junction corners become arcs no tighter than rmin, real bends and roundabouts stay
    for it in range(900):
        w=(turn(q)>1/rmin).astype(float)
        if not w.any(): break
        w=np.minimum(1,gaussian_filter1d(w,4,mode='wrap')*3)[:,None]; q=q+((np.roll(q,1,0)+np.roll(q,-1,0))/2-q)*w*.6
        if it%60==59: q=resample(q,1.)[0]
    return q
raw,ids,TG=route(); d1,seg=resample(raw,1.); wid=[ids[(i+1)%len(raw)] for i in seg]
p=resample(soften(d1,K.get('rmin',14)),2.)[0]; p=resample(np.c_[gaussian_filter1d(p[:,0],1.2,mode='wrap'),gaussian_filter1d(p[:,1],1.2,mode='wrap')],2.)[0]; n=len(p)
way=[wid[k] for k in cKDTree(d1).query(p)[1]]; nm=[TG[w].get('name:en') or TG[w].get('name') or '' for w in way]
def lanes(t):
    try: v=int(float(t.get('lanes','').split(';')[0]))
    except ValueError: v=0
    return v or 2
hw=np.array([K['wide'].get(nm[k],float(np.clip(lanes(TG[w])*1.65+1.2,4.6,8.2))) for k,w in enumerate(way)]); hw=gaussian_filter1d(median_filter(hw,25,mode='wrap'),8,mode='wrap')
k0=next(k for k in range(n) if nm[k]==K['start'][0] and nm[k-1]!=K['start'][0]); ln=next(j for j in range(1,n) if nm[(k0+j)%n]!=K['start'][0]); s0=(k0+int(ln*K['start'][1]))%n
p=np.roll(p,-s0,0); hw=np.roll(hw,-s0); nm=nm[s0:]+nm[:s0]; way=way[s0:]+way[:s0]; T_=tang(p,2); N=normal(T_); kd=cKDTree(p); LEN=float(np.hypot(*np.diff(np.vstack([p,p[:1]]),axis=0).T).sum())
print(ID,'lap',round(LEN),'m, stations',n,'tightest radius',round(1/turn(p,2).max(),1),'m, width',round(hw.min()*2,1),'…',round(hw.max()*2,1),'dir','cw' if shoe(p)>0 else 'ccw')
# ------------------------------------------------------------ relief and water
_D={}
def dsm(X,Z):
    la=la0-Z/kz; lo=lo0+X/kx; out=np.zeros(X.shape,np.float32)
    for a in range(int(math.floor(la.min())),int(math.floor(la.max()))+1):
        for b in range(int(math.floor(lo.min())),int(math.floor(lo.max()))+1):
            key=f'N{a:02d}_00_E{b:03d}'; f=f'{CACHE}/dem/{key}.tif'
            if not os.path.exists(f): subprocess.run(['curl','-sf','--retry','3','-m','180','-A','track-builder/1.0','-o',f,f'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{key}_00_DEM/Copernicus_DSM_COG_10_{key}_00_DEM.tif'])
            if not os.path.exists(f): continue # open sea has no tile
            if key not in _D: d=rasterio.open(f); _D[key]=(d.read(1),d.transform)
            A,t=_D[key]; m=(np.floor(la)==a)&(np.floor(lo)==b); out[m]=map_coordinates(A,[(la[m]-t.f)/t.e-.5,(lo[m]-t.c)/t.a-.5],order=1,mode='nearest')
    return out
g10=np.arange(-HALF,HALF+1,10.); GX,GZ=np.meshgrid(g10,g10); D10=dsm(GX,GZ); OP=grey_opening(D10,size=(K['open'],K['open'])); GR=gaussian_filter(OP,K['sig'])
samp=lambda A,X,Z,st=10:map_coordinates(A,[np.atleast_1d((Z+HALF)/st),np.atleast_1d((X+HALF)/st)],order=1,mode='nearest')
WN=2*HALF//4+1; wx=lambda q:np.round((np.asarray(q)+HALF)/4*8).astype(np.int32); line=np.zeros((WN,WN),np.uint8); s_,w_,n_,e_=K['box']; bx0,bx1,bz0,bz1=(w_-lo0)*kx,(e_-lo0)*kx,-(n_-la0)*kz,-(s_-la0)*kz
for t,q in WAYS:
    if t.get('natural')=='coastline': cv2.polylines(line,[wx(q)],False,1,1,8,3)
g4=np.arange(WN)*4.-HALF; X4,Z4=np.meshgrid(g4,g4); inbox=(X4>bx0+30)&(X4<bx1-30)&(Z4>bz0+30)&(Z4<bz1-30); line[~inbox]=1; low=samp(D10,X4,Z4)<=.3
dist=distance_transform_edt((samp(D10,X4,Z4)<=.05)&inbox&(line==0)); sea=low&~inbox
if dist.max()>12:
    sz,sx=np.unravel_index(dist.argmax(),dist.shape); fl=line.copy(); cv2.floodFill(fl,None,(int(sx),int(sz)),2); fl=fl==2; leak=float((samp(D10,X4,Z4)[fl]>6).mean())
    print('sea from the coastline, share above 6 m',round(leak,3)); sea|=cv2.dilate(fl.astype(np.uint8),np.ones((3,3),np.uint8))>0 if leak<.04 else low&inbox
sea=sea.astype(np.uint8)
for t,q in AREAS:
    if (t.get('natural')=='water' and t.get('water') not in('pond','fountain','reflecting_pool') or t.get('waterway') in('dock','riverbank')) and abs(shoe(q))>400: cv2.fillPoly(sea,[wx(q)],1,8,3)
sea=(gaussian_filter(sea.astype(np.float32),1.6)>.5).astype(np.uint8); WSD=gaussian_filter((distance_transform_edt(sea)-distance_transform_edt(1-sea))*4.,1.2)
def ground(X,Z): g=np.maximum(samp(GR,X,Z),1.); t=smooth01((samp(WSD,X,Z,4)+2)/8); return g*(1-t)-1.6*t
e0=np.maximum(ground(p[:,0],p[:,1]),1.7); e=gaussian_filter1d(e0,K['along']/4,mode='wrap')
for _ in range(400):
    bad=np.abs(np.diff(np.r_[e,e[0]]))>K['grade']*2.
    if not bad.any(): break
    w=np.minimum(1,gaussian_filter1d(bad.astype(float),6,mode='wrap')*4); e=e*(1-w)+gaussian_filter1d(e,4,mode='wrap')*w
e=np.maximum(e,1.7); print('heights',round(float(e.min()),1),'…',round(float(e.max()),1),'steepest',round(float(np.abs(np.diff(e)).max()/2*100),1),'%')
def press(X,Z,G): # terrain with the street pressed in
    q=np.c_[X.ravel(),Z.ravel()]; d,i=kd.query(q,distance_upper_bound=K['blend']+30); far=~np.isfinite(d); i=np.where(far,0,i); r=q-p[i]; al=(r*T_[i]).sum(1); la=(r*N[i]).sum(1); j=(i+np.sign(al).astype(int))%n; u=np.clip(np.abs(al)/2,0,1)
    ed=np.where(far|(np.abs(al)>4),1e3,np.abs(la)-(hw[i]*(1-u)+hw[j]*u)); m=(1-smooth01((ed-3.)/K['blend'])).reshape(G.shape); return G*(1-m)+(e[i]*(1-u)+e[j]*u).reshape(G.shape)*m
H=lambda X,Z:press(X,Z,ground(X,Z))
# ------------------------------------------------------------ houses, corridor, barrier
X0,Z0=np.floor(p.min(0)-REACH-200); NX,NZ=(np.ceil(p.max(0)+REACH+200)-[X0,Z0]).astype(int); px=lambda q:np.round((np.asarray(q)-[X0,Z0])*8).astype(np.int32)
at=lambda A,q:A[np.clip((q[...,1]-Z0).astype(int),0,NZ-1),np.clip((q[...,0]-X0).astype(int),0,NX-1)]
BLD=[(t,q if shoe(q)>0 else q[::-1]) for t,q in AREAS if t.get('building') not in(None,'no','roof') and len(q)>2]; bmask=np.zeros((NZ,NX),np.uint8)
for t,q in BLD: cv2.fillPoly(bmask,[px(q)],1,8,3)
o=np.arange(0,4.,.4)
for s in(-1,1): h=at(bmask,p[:,None]+N[:,None]*(s*(hw[:,None]+o[None]))[...,None])>0; hw=np.minimum(hw,np.maximum(hw+np.where(h.any(1),o[h.argmax(1)],9)-2.3,3.6))
hw=gaussian_filter1d(minimum_filter1d(hw,7,mode='wrap'),3,mode='wrap'); free=np.zeros((NZ,NX),np.uint8); B=hw+1.6
for i in range(n): j=(i+1)%n; cv2.fillConvexPoly(free,px([p[i]-N[i]*B[i],p[j]-N[j]*B[j],p[j]+N[j]*B[j],p[i]+N[i]*B[i]]),1,8,3)
SD=(distance_transform_edt(free)-distance_transform_edt(1-free)).astype(np.float32); sd=lambda X,Z:map_coordinates(SD,[Z-Z0-.5,X-X0-.5],order=1,mode='nearest')
cl=np.zeros((NZ,NX),np.uint8); cv2.polylines(cl,[px(p)],True,1,1,8,3); RD=distance_transform_edt(1-cl).astype(np.float32); rdist=lambda c:float(RD[int(np.clip(c[1]-Z0,0,NZ-1)),int(np.clip(c[0]-X0,0,NX-1))]) if X0<=c[0]<X0+NX and Z0<=c[1]<Z0+NZ else float(kd.query(c)[0])
keep=[]; cut=0
for t,q in BLD:
    c=q.mean(0)
    if rdist(c)<60 and (sd(*(resample(q,1.5)[0] if np.hypot(*np.diff(q,axis=0).T).sum()>6 else q).T)>-.4).any(): cut+=1; continue
    keep.append((t,q,c))
print('houses',len(BLD),'in the way of the street and left out',cut,'narrowest street',round(float(hw.min()*2),1))
# ------------------------------------------------------------ tiles: heights, barrier distance, ground colour
T=set()
for x,z in p:
    for a in range(math.floor((x-REACH)/TM),math.floor((x+REACH)/TM)+1):
        for b in range(math.floor((z-REACH)/TM),math.floor((z+REACH)/TM)+1):
            if math.hypot(max(a*TM-x,0,x-(a+1)*TM),max(b*TM-z,0,z-(b+1)*TM))<REACH: T.add((a,b))
T=sorted(T,key=lambda t:(t[1],t[0])); AT=math.ceil(math.sqrt(len(T))); print('tiles',len(T))
COL=dict(base=K['ground'],earth=(172,152,122),concrete=(152,152,150),scrub=(128,128,90),wood=(66,92,54),green=(98,126,62),pitch=(86,132,72),sand=(224,206,162),tarmac=(78,80,84),paved=(198,190,176),water=(30,86,112),pool=(74,172,204),walk=(188,182,172),plot=(150,146,140),road=(72,74,78))
def kind(t):
    a=t.get('natural'); l=t.get('landuse'); le=t.get('leisure')
    if le=='swimming_pool': return 'pool'
    if a in('beach','sand'): return 'sand'
    if a=='wood' or l=='forest': return 'wood'
    if a in('scrub','heath','grassland'): return 'scrub'
    if le in('park','garden','playground','dog_park','golf_course') or l in('grass','meadow','village_green','recreation_ground','cemetery','orchard','flowerbed'): return 'green'
    if le=='pitch': return 'pitch'
    if t.get('amenity')=='parking': return 'tarmac'
    if l in('industrial','harbour','port','railway') or t.get('man_made') in('pier','quay','breakwater'): return 'concrete'
    if l in('construction','brownfield','greenfield','quarry') or a in('bare_rock','scree','shingle'): return 'earth'
    if t.get('highway') in('pedestrian','footway') or t.get('place')=='square': return 'paved'
POLY=collections.defaultdict(list)
for t,q in AREAS:
    if 'building' not in t and kind(t): POLY[kind(t)].append(q)
RW={'motorway':11,'trunk':10,'primary':10,'secondary':9,'tertiary':8,'unclassified':6.5,'residential':6.5,'living_street':5.5,'service':4,'pedestrian':6,'busway':7}; ROADS=[]
for t,q in WAYS:
    h=t.get('highway','').replace('_link','')
    if h in RW and t.get('tunnel') not in('yes','building_passage') and t.get('area')!='yes' and not str(t.get('layer','0')).startswith('-'): ROADS.append((lanes(t)*3.2+1.5 if 'lanes' in t else RW[h],q,h))
def paint(x0,z0,sc,W,Hh,roofs):
    im=np.empty((Hh,W,3),np.uint8); im[:]=COL['base'][::-1]; P=lambda q:np.round((np.asarray(q)-[x0,z0])*sc*8).astype(np.int32); f=lambda k:tuple(int(v) for v in COL[k][::-1])
    for k in('earth','concrete','scrub','wood','green','pitch','sand','tarmac','paved'):
        for q in POLY[k]: cv2.fillPoly(im,[P(q)],f(k),cv2.LINE_AA,3)
    g=(np.arange(W)+.5)/sc+x0; gz=(np.arange(Hh)+.5)/sc+z0; Xp,Zp=np.meshgrid(g,gz); im[samp(WSD,Xp,Zp,4)>0]=f('water')
    for q in POLY['pool']: cv2.fillPoly(im,[P(q)],f('pool'),cv2.LINE_AA,3)
    for w,q,h in ROADS:
        if h!='pedestrian': cv2.polylines(im,[P(q)],False,f('walk'),max(1,round((w+5)*sc)),cv2.LINE_AA,3)
    for w,q,h in ROADS: cv2.polylines(im,[P(q)],False,f('paved' if h=='pedestrian' else 'road'),max(1,round(w*sc)),cv2.LINE_AA,3)
    cv2.polylines(im,[P(p)],True,f('road'),max(1,round(float(hw.mean())*2*sc)),cv2.LINE_AA,3)
    for t,q,c in keep: v=.86+.28*hsh(c); cv2.fillPoly(im,[P(q)],tuple(int(min(255,u*v)) for u in K['roof'][::-1]) if roofs else f('plot'),cv2.LINE_AA,3)
    return im
PA=paint(X0,Z0,1,NX,NZ,False); PA=cv2.GaussianBlur(PA,(0,0),.6); hdr=[];Hs=[];BS=[]; atlas=np.zeros((AT*128,AT*128,3),np.uint8); atlas[:]=COL['base'][::-1]
for k,(a,b) in enumerate(T):
    x0,z0=a*TM,b*TM; g=np.arange(-1,TS+2)*STEP; X,Z=np.meshgrid(x0+g,z0+g); G=H(X,Z); lo=float(G.min()); sc=max((float(G.max())-lo)/65535,1e-6); hdr.append((lo,sc)); Hs.append(np.round((G-lo)/sc).astype('<u2'))
    g=np.arange(TS+1)*STEP; X,Z=np.meshgrid(x0+g,z0+g); BS.append(np.clip(np.round(sd(X,Z)*8),-127,127).astype(np.int8))
    r,q=divmod(k,AT); iz,ix=int(z0-Z0),int(x0-X0); c=PA[max(iz,0):iz+128,max(ix,0):ix+128]; atlas[r*128+max(-iz,0):r*128+max(-iz,0)+c.shape[0],q*128+max(-ix,0):q*128+max(-ix,0)+c.shape[1]]=c
np.concatenate([np.float32(hdr).ravel().view(np.uint8),np.stack(Hs).ravel().view(np.uint8)]).tofile(f'{OUT}/{ID}-near.bin'); np.concatenate([np.stack(BS).ravel().view(np.uint8),np.zeros(len(T)*1024,np.uint8)]).tofile(f'{OUT}/{ID}-cover.bin'); cv2.imwrite(f'{OUT}/{ID}-near.jpg',atlas,[cv2.IMWRITE_JPEG_QUALITY,86])
# ------------------------------------------------------------ the land around: 6.4 km in detail, 40 km of horizon
def save(nm_,g): lo,hi=float(g.min()),float(g.max()); sc=(hi-lo)/65535; np.round((g-lo)/sc).astype('<u2').tofile(f'{OUT}/{nm_}'); return dict(file=nm_,min=lo,scale=sc)
def s2(half,z,size):
    NW=256*2**z; g=(np.arange(size)+.5)/size*2*half-half; X,Z=np.meshgrid(g,g); lo=lo0+X/kx; la=np.radians(la0-Z/kz); u=(lo+180)/360*NW; v=(1-np.arcsinh(np.tan(la))/np.pi)/2*NW; tx,ty=range(int(u.min()//256),int(u.max()//256)+1),range(int(v.min()//256),int(v.max()//256)+1); K_=[(a,b) for a in tx for b in ty]
    def one(k):
        f=f'{CACHE}/s2/{z}_{k[0]}_{k[1]}.jpg'
        if not os.path.exists(f): subprocess.run(['curl','-sf','--retry','3','-m','50','-A','Mozilla/5.0','-o',f,f'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{k[1]}/{k[0]}.jpg'],check=True)
        return cv2.imread(f)
    with ThreadPoolExecutor(10) as ex: L=dict(zip(K_,ex.map(one,K_)))
    im=np.zeros((len(ty)*256,len(tx)*256,3),np.uint8)
    for (a,b),t in L.items(): im[(b-ty[0])*256:(b-ty[0]+1)*256,(a-tx[0])*256:(a-tx[0]+1)*256]=t
    return cv2.remap(im,(u-tx[0]*256-.5).astype(np.float32),(v-ty[0]*256-.5).astype(np.float32),cv2.INTER_LINEAR)
rings={}; half,st=MID; m=int(2*half/st)+1; a=-half+np.arange(m)*st; X,Z=np.meshgrid(a,a); rings['mid']=save(f'{ID}-mid.bin',H(X,Z)); rings['mid'].update(x0=-half,z0=-half,nx=m,nz=m,step=st,tex=f'{ID}-mid.jpg')
sat=s2(half,14,2048).astype(np.float32); pm=paint(-half,-half,2048/(2*half),2048,2048,True).astype(np.float32); g=(np.arange(2048)+.5)/2048*2*half-half; Xm,Zm=np.meshgrid(g,g); wgt=(.72*smooth01(np.minimum(np.minimum(Xm-bx0,bx1-Xm),np.minimum(Zm-bz0,bz1-Zm))/300))[...,None]
cv2.imwrite(f'{OUT}/{ID}-mid.jpg',np.clip(sat*(1-wgt)+pm*wgt,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,84])
half,st=FAR; m=int(2*half/st)+1; a=-half+np.arange(m)*st; X,Z=np.meshgrid(a,a); F=dsm(X,Z); rings['far']=save(f'{ID}-far.bin',np.where(F<=.02,-3.,np.maximum(F,1.))); rings['far'].update(x0=-half,z0=-half,nx=m,nz=m,step=st,tex=f'{ID}-far.jpg'); cv2.imwrite(f'{OUT}/{ID}-far.jpg',s2(half,12,2048),[cv2.IMWRITE_JPEG_QUALITY,86])
# ------------------------------------------------------------ side streets
roads=[]
for w,q,h in ROADS:
    d=resample(q,3.,False)[0] if len(q)>1 and np.hypot(*np.diff(q,axis=0).T).sum()>3 else q; ok=kd.query(d)[0]<REACH+70; run=[]
    for k in range(len(d)+1):
        if k<len(d) and ok[k]: run.append(d[k]); continue
        if len(run)>1: c=cv2.approxPolyDP(np.float32(run)[:,None],.35,False)[:,0]; roads.append(dict(w=round(w,1),paved=1,pts=np.round(c.astype(float),1).tolist()))
        run=[]
# ------------------------------------------------------------ houses: height from the tag, from the floors, or from the look of the quarter
def height(t,A,nd,c):
    r=hsh(c)
    for k,f in(('height',1.),('building:levels',3.1)):
        try: v=float(str(t.get(k,'')).lower().replace('m','').strip() or 0)
        except ValueError: v=0
        if v>0: return v*f+(1.2 if k!='height' else 0)
    b=t['building']
    if b in('garage','garages','shed','hut','kiosk','carport','service','guardhouse','toilets','container') or A<45: return 3.2
    f=K['floors'](A,r)
    if (t.get('tourism')=='hotel' or b=='hotel') and A>900: f=max(f,7+int(r*5))
    h=f*3.1+1.2
    return min(nd*1.05,h*2.4) if A>350 and nd>h+8 else h
def style(t,A,h):
    b=t['building']
    if t.get('tourism')=='hotel' or b=='hotel': return 2
    if h>=45 or b in('office','commercial') and h>=24: return 1
    if b in('retail','industrial','warehouse','supermarket','hangar','parking','train_station','stadium','sports_hall') or A>2600 and h<15: return 3
    if t.get('amenity') in('theatre','townhall','place_of_worship','arts_centre','library','courthouse','university') or b in('synagogue','church','mosque','cathedral','civic','public','university','school','government','museum','theatre','hospital'): return 4
    return 0
col=cKDTree(p[[k for k in range(n) if nm[k]==K.get('colony')]]) if K.get('colony') else None; bld=[]; marks=[]; ND=D10-OP
for t,q,c in keep:
    A=abs(shoe(q)); d=rdist(c); nme=t.get('name:en','')
    if A<12: continue
    if nme.startswith('Shrine of the B'): (cx,cz),(w1,w2),an=cv2.minAreaRect(np.float32(q)); marks.append(dict(k='shrine',x=round(cx,1),z=round(cz,1),r=round(min(w1,w2)/2,1),ry=round(an,1))); continue
    if t.get('man_made')=='lighthouse': marks.append(dict(k='light',x=round(float(c[0]),1),z=round(float(c[1]),1)))
    h=height(t,A,float(samp(ND,c[0],c[1])[0]),c); k=style(t,A,h)
    if col is not None and col.query(c)[0]<150 and A<650 and k==0 and 'height' not in t and 'building:levels' not in t: k=5; h=4.4+3.1*(1+int(hsh(c)*2))
    if not(d<330 or (h>=20 or A>=700) and d<1500 or h>=45): continue
    bld.append((q,h,k,d))
bld.sort(key=lambda b:b[3]); SI=[cv2.approxPolyDP(np.float32(q)[:,None],.5 if d<330 else 1.6,True)[:,0] if len(q)>4 else q for q,h,k,d in bld]; V=np.vstack(SI); cnt=[len(v) for v in SI]
hv=H(V[:,0].astype(float),V[:,1].astype(float)); buildings=[]; i=0
for (q,h,k,d),c in zip(bld,cnt):
    v=V[i:i+c]; y=hv[i:i+c]; i+=c
    if c<3: continue
    lo=float(y.min()); buildings.append(dict(pts=np.round(v.astype(float),1).tolist(),h=round(float(np.median(y))-lo+h,1),y=round(lo,1),k=k))
print('houses kept',len(buildings),'by the street',sum(1 for b in bld if b[3]<330),'towers over 45 m',sum(1 for b in bld if b[1]>=45),'marks',marks)
# ------------------------------------------------------------ trees: mapped ones, rows along the lap, parks and woods
rmask=np.zeros((NZ,NX),np.uint8)
for w,q,h in ROADS: cv2.polylines(rmask,[px(q)],False,1,int(w)+2,8,3)
bm2=cv2.dilate(bmask,np.ones((5,5),np.uint8)); gm=np.zeros((NZ,NX),np.uint8)
for q in POLY['green']: cv2.fillPoly(gm,[px(q)],1,8,3)
for q in POLY['wood']+POLY['scrub']: cv2.fillPoly(gm,[px(q)],2,8,3)
trees=[]; tk=None
def plant(c,kind_,h):
    global tk
    c=np.asarray(c,float)
    if not(X0+2<c[0]<X0+NX-2 and Z0+2<c[1]<Z0+NZ-2) or at(bm2,c) or at(rmask,c) or at(SD,c)>-2. or samp(WSD,c[0],c[1],4)>-3 or at(RD,c)>REACH+95: return
    trees.append([round(float(c[0]),1),round(float(c[1]),1),kind_,round(h,1)])
def species(c,row=False): # 0 date palm, 1 broad crown (ficus), 2 cypress, 3 pine, 4 tall fan palm
    r=rnd.random(); shore=samp(WSD,c[0],c[1],4)>-260
    if ID=='eilat': return (0,7+r*4) if r<.62 else (4,10+r*5) if r<.86 else (1,6+r*3)
    if ID=='telaviv': return ((0,8+r*4) if r<.6 else (4,11+r*5)) if shore else (1,9+r*6) if r<.8 else (0,8+r*4)
    return (1,8+r*5) if r<.42 else (3,10+r*7) if r<.74 else (2,9+r*6) if r<.9 else (0,8+r*3)
for t,c in NODES:
    if t.get('natural')=='tree': plant(c,*species(c))
for s in(-1,1):
    for k in range(int(rnd.integers(0,6)),n,7): c=p[k]+N[k]*s*(B[k]+2.4+rnd.random()*1.2)+T_[k]*(rnd.random()-.5)*5; plant(c,*species(c,True))
iz,ix=np.nonzero((gm>0)&(RD<REACH+90)); pick=rnd.random(len(iz))<np.where(gm[iz,ix]==2,1/42,1/170)
for z,x in zip(iz[pick],ix[pick]):
    c=(X0+x+rnd.random(),Z0+z+rnd.random()); kd_,h=species(c)
    if gm[z,x]==2 and ID=='haifa': kd_,h=(3,9+rnd.random()*8) if rnd.random()<.8 else (2,8+rnd.random()*6)
    plant(c,kd_,h)
if len(trees)>5200: trees=[trees[i] for i in sorted(rnd.choice(len(trees),5200,replace=False))]
# ------------------------------------------------------------ small things: crossings, signals, boats, parasols, landmarks
def along(tagv,lo,hi,gap):
    out=[]
    for t,c in NODES:
        if t.get('highway')!=tagv: continue
        d,i=kd.query(c); la=float(((np.asarray(c)-p[i])*N[i]).sum())
        if lo<=d<=hi and all(min(abs(i-j[0]),n-abs(i-j[0]))*2>gap for j in out): out.append((int(i),1 if la>0 else -1))
    return sorted(out)
zebra=[i*2 for i,_ in along('crossing',0,7,16)]; signals=[[i*2,s] for i,s in along('traffic_signals',0,24,26)]
def scatter(mask,num,gap):
    iz,ix=np.nonzero(mask); out=[]
    if not len(iz): return out
    for k in rnd.permutation(len(iz))[:num*30]:
        c=(X0+ix[k]+.5,Z0+iz[k]+.5)
        if all((c[0]-o[0])**2+(c[1]-o[1])**2>gap*gap for o in out): out.append(c)
        if len(out)>=num: break
    return out
gx=np.arange(NX)+X0+.5; gz=np.arange(NZ)+Z0+.5; XR,ZR=np.meshgrid(gx[::2],gz[::2]); wr=np.repeat(np.repeat(samp(WSD,XR,ZR,4),2,0),2,1)[:NZ,:NX]
boats=[[round(c[0],1),round(c[1],1),round(float(rnd.random()*6.28),2),round(float(7+rnd.random()*9),1)] for c in scatter((wr>5)&(wr<26)&(RD<420)&(RD>B.max()+14),150 if ID=='eilat' else 0,11)]
sm=np.zeros((NZ,NX),np.uint8)
for q in POLY['sand']: cv2.fillPoly(sm,[px(q)],1,8,3)
umbr=[[round(c[0],1),round(c[1],1)] for c in scatter((sm>0)&(wr<-6)&(RD<300)&(SD<-4),260,5.5)]
if K.get('flag'): marks.append(dict(k='flag',x=round((K['flag'][1]-lo0)*kx),z=round(-(K['flag'][0]-la0)*kz),h=130))
if ID=='haifa':
    for t,q in WAYS:
        if t.get('man_made') in('pier','quay') and q[:,1].mean()<p[:,1].min()-60:
            d=resample(q,150.,False)[0] if np.hypot(*np.diff(q,axis=0).T).sum()>150 else q[:1]
            for c in d[:3]:
                if sum(1 for m_ in marks if m_['k']=='crane')<9 and all(math.hypot(c[0]-m_['x'],c[1]-m_['z'])>110 for m_ in marks): marks.append(dict(k='crane',x=round(float(c[0]),1),z=round(float(c[1]),1),ry=round(float(rnd.random()*3.1),2)))
# ------------------------------------------------------------ the files
names=[]
for k in range(n):
    v=K['ru'].get(nm[k]) or (TG[way[k]].get('name:ru') if nm[k] else None)
    if v and (not names or names[-1][1]!=v) and all(nm[(k+j)%n]==nm[k] for j in range(28)): names.append([k*2,v])
lay=dict(id='city',name='Городской круг',length=round(LEN,1),pts=np.round(p,2).tolist(),hw=np.round(hw,2).tolist(),names=names)
data=dict(id=ID,name=K['name'],he=K['he'],en=K['en'],place=K['place'],opened='круг по настоящим улицам',dir='cw' if shoe(p)>0 else 'ccw',lat=la0,lon=lo0,margin=6,look=dict(kerb=['#f2f0e8',K['kerb']],city=ID,sea=1),
    near=dict(file=f'{ID}-near.bin',cover=f'{ID}-cover.bin',tex=f'{ID}-near.jpg',tiles=TS,step=STEP,list=[list(t) for t in T],atlas=AT),mid=rings['mid'],far=rings['far'],layouts=[lay],network=[],polys=[],boxes=[],stands=[],terraces=[],bridges=[],rows=[],groves=[],
    scatter=dict(kind='oak',n=0,seed=4,avoid=1,bias=[.5,.5]),roads=roads,buildings=buildings,trees=trees,zebra=zebra,signals=signals,boats=boats,umbr=umbr,marks=marks)
json.dump(data,open(f'{OUT}/{ID}.json','w'),ensure_ascii=False,separators=(',',':'))
json.dump(dict(id=ID,**{k:data[k] for k in('name','he','en','place','opened')},layouts=[dict(id='city',name=lay['name'],length=lay['length'],pts=np.round(p[::4],1).tolist(),h=np.round(e[::4],1).tolist())]),open(f'{OUT}/{ID}-info.json','w'),ensure_ascii=False,separators=(',',':'))
print('names',names); print('roads',len(roads),'trees',len(trees),'zebra',len(zebra),'signals',len(signals),'boats',len(boats),'parasols',len(umbr)); [print(' ',f,os.path.getsize(f'{OUT}/{f}')//1024,'kB') for f in sorted(os.listdir(OUT)) if f.startswith(ID)]
dbg=PA.copy(); dbg[free>0]=(dbg[free>0]*.5+np.array([40,40,40])).astype(np.uint8)
for b in buildings: cv2.polylines(dbg,[px(b['pts'])],True,(40,40,200) if b['k']==1 else (200,80,40) if b['k']==2 else (60,60,60),1,cv2.LINE_AA,3)
for x,z,k_,h in trees: cv2.circle(dbg,(int(x-X0),int(z-Z0)),2,(30,140,30) if k_ in(1,2,3) else (40,200,220),-1)
for c in boats: cv2.circle(dbg,(int(c[0]-X0),int(c[1]-Z0)),2,(255,255,255),-1)
cv2.circle(dbg,(int(p[0,0]-X0),int(p[0,1]-Z0)),9,(0,0,255),2); cv2.arrowedLine(dbg,tuple(int(v) for v in p[0]-[X0,Z0]),tuple(int(v) for v in p[30]-[X0,Z0]),(0,0,255),2); cv2.imwrite(f'{CACHE}/dbg/{ID}.jpg',dbg,[cv2.IMWRITE_JPEG_QUALITY,82])
