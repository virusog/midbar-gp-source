"""Nürburgring: Grand Prix circuit and Nordschleife in one sparse world (128 m tiles along 26 km of road).
usage: build_ring.py <cache dir>
cache: osm/race.json, osm/all.json (Overpass, `out tags geom`), dgm|dom/<E km>_<N km>.tif (LVermGeo RLP, 1 m terrain and surface, EPSG:25832),
       im/<E/400>_<N/400>.jpg (DOP20 at 0.25 m), im/mid<a><b>.jpg (DOP20 at 1.8 m), dem/*.tif (Copernicus GLO-30), s2/ (Sentinel-2 tiles, fetched)
Local frame: x = east - E0, z = N0 - north, metres of UTM 32."""
import json,math,os,sys,subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2, rasterio
from rasterio.warp import transform as warp
from scipy.ndimage import gaussian_filter,gaussian_filter1d,map_coordinates,median_filter,maximum_filter,minimum_filter1d
from scipy.spatial import cKDTree
CACHE=sys.argv[1]; HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'../public/tracks'); ID='nurburgring'
E0,N0=355104,5579808; TS=64; STEP=2.0; TM=TS*STEP; MID=(4608,16.0); FAR=(20000,125.0); RNG=np.random.default_rng(5)
smooth01=lambda v:np.clip(v,0,1)**2*(3-2*np.clip(v,0,1))
utm=lambda ge:(lambda r:np.c_[r[0],r[1]])(warp('EPSG:4326','EPSG:25832',[a['lon'] for a in ge],[a['lat'] for a in ge])); loc=lambda p:np.c_[p[:,0]-E0,N0-p[:,1]]
RACE=json.load(open(CACHE+'/osm/race.json'))['elements']; ALL=json.load(open(CACHE+'/osm/all.json'))['elements']
W={e['id']:(loc(utm(e['geometry'])),e['tags']) for e in RACE if e['type']=='way' and e.get('tags',{}).get('highway')=='raceway'}
K=lambda p:(round(p[0],1),round(p[1],1)); node={}
for i,(p,t) in W.items():
    for k,q in enumerate(p): node.setdefault(K(q),[]).append((i,k))
GPW=[1149161210,1149161208,1443047846,1443047847,1079809244,820679447,820679448,820679446,1113009623,820679445,820330155,820330154,1113009624,820330153,820330152,1079809245,1443047845,1443047844,27852990,820679450]
def nordways():
    s=[1009142895]
    while 1:
        c=[j for j,k in node[K(W[s[-1]][0][-1])] if j!=s[-1] and k<len(W[j][0])-1 and not any(b in W[j][1].get('name','') for b in('Boxengasse','Anbindung'))]
        assert len(c)==1,(s[-1],c)
        if c[0]==s[0]: return s
        s.append(c[0])
def follow(seq):
    out=[];tag=[];cur=None
    for a,i in enumerate(seq):
        p,t=W[i]; keys={K(q) for q in W[seq[(a+1)%len(seq)]][0]}; k0=next(k for k,q in enumerate(p) if K(q)==cur) if cur else 0; k1=next((k for k in range(k0+1,len(p)) if K(p[k]) in keys),None); st=1
        if k1 is None: st=-1; k1=next(k for k in range(k0-1,-1,-1) if K(p[k]) in keys)
        for k in range(k0,k1,st): out.append(p[k]); tag.append((t.get('name',''),float(t.get('width',0)),'yes'==t.get('bridge')))
        cur=K(p[k1])
    return np.array(out),tag
def resample(p,step,closed=True,extra=()):
    q=np.vstack([p,p[:1]]) if closed else np.asarray(p); d=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; kp=np.r_[True,np.diff(d)>1e-6]; n=max(1,int(round(d[-1]/step))); s=np.linspace(0,d[-1],n+1); cut=slice(None,-1) if closed else slice(None)
    f=lambda v:np.interp(s,d[kp],v[kp])[cut]; o=np.c_[f(q[:,0]),f(q[:,1])]; return (o,*[f(np.r_[e,e[:1]] if closed else np.asarray(e)) for e in extra]) if extra else o
def tang(p,s=1,md='wrap'): t=np.c_[gaussian_filter1d(p[:,0],s,order=1,mode=md),gaussian_filter1d(p[:,1],s,order=1,mode=md)]; return t/np.maximum(np.hypot(*t.T),1e-9)[:,None]
def normal(t): return np.c_[-t[:,1],t[:,0]]
class Mosaic:
    def __init__(s,kind): s.k=kind; s.c={}
    def load(s,a,b):
        f=f'{CACHE}/im/{a}_{b}.jpg' if s.k=='im' else f'{CACHE}/{s.k}/{a}_{b}.tif'
        if not os.path.exists(f): return None
        if s.k=='im': return cv2.imread(f)
        v=rasterio.open(f).read(1).astype(np.float32); v[v<-100]=np.nan; return np.where(np.isnan(v),np.nanmedian(v),v)
    def get(s,X,Z):
        E,N=X+E0,N0-Z; im=s.k=='im'; out=np.full(X.shape+((3,) if im else ()),np.nan,np.float32); size,res=(400,.25) if im else (1000,1.); kx=np.floor(E/size).astype(int); ky=np.floor(N/size).astype(int)
        for a,b in {(int(a),int(b)) for a,b in np.unique(np.c_[kx.ravel(),ky.ravel()],axis=0)}:
            if (a,b) not in s.c: s.c[a,b]=s.load(a,b)
            g=s.c[a,b]; m=(kx==a)&(ky==b)
            if g is None: continue
            r=(b*size+size-N[m])/res-.5; c=(E[m]-a*size)/res-.5; out[m]=np.stack([map_coordinates(g[...,q],[r,c],order=1,mode='nearest') for q in range(3)],-1) if im else map_coordinates(g,[r,c],order=1,mode='nearest')
        return out
IM,DGM,DOM=Mosaic('im'),Mosaic('dgm'),Mosaic('dom')
def dp(cost,sm): # smooth minimal path through a cost strip
    n,m=cost.shape; D=cost[0].copy(); B=np.zeros((n,m),np.int8)
    for i in range(1,n): c=np.stack([np.r_[1e9,D[:-1]]+sm,D,np.r_[D[1:],1e9]+sm]); k=c.argmin(0); D=c[k,np.arange(m)]+cost[i]; B[i]=k-1
    j=int(D.argmin()); o=np.zeros(n,int)
    for i in range(n-1,-1,-1): o[i]=j; j+=B[i,j]
    return o
def edges(p,w0,lo,hi,prior,white): # asphalt edge on both sides from the aerial image, 1 m stations
    o=np.arange(-16,16.01,.25); N=normal(tang(p,3)); S=p[:,None]+N[:,None]*o[None,:,None]; A=np.nan_to_num(IM.get(S[...,0],S[...,1])); s=A.sum(2); g1=gaussian_filter1d
    f=g1(g1(((A[...,2]+A[...,1])/2-A[...,0])/(s/3+18),3,axis=0,mode='wrap'),1,axis=1); V=g1(A.min(2),2.5,axis=0,mode='wrap'); lum=g1(s/3,8,axis=0,mode='wrap'); E=[]; ds=np.arange(lo,hi+.01,.25)
    for sg in(-1,1):
        C=np.zeros((len(A),len(ds)),np.float32)
        for a,d in enumerate(ds):
            j=int(np.argmin(abs(o-sg*d))); cl=lambda k:min(128,max(0,k)); g=np.clip((f[:,[cl(j+sg*k) for k in(1,2,3,4)]].mean(1)-f[:,[j-sg*k for k in(1,2,3,4,5)]].mean(1))*9,-1,1); ridge=np.clip((V[:,j]-np.maximum(V[:,j-3*sg],V[:,cl(j+3*sg)]))/40,-.3,1)
            C[:,a]=-(g*(1-white)+ridge*white*1.6)*np.clip((lum[:,j-3*sg]-45)/40,.1,1)+prior*np.abs(d-w0/2)
        E.append(ds[dp(np.vstack([C[-60:],C,C[:60]]),.9)[60:-60]])
    return E
# ------------------------------------------------------------ centre lines and widths
LAY={}
for lid,seq,lo,hi,pr,wh in(('gp',GPW,4,9.5,.02,.8),('nord',nordways(),3,8,.16,.15)):
    raw,tg=follow(seq); w=np.array([t[1] or (12. if lid=='gp' else 9.) for t in tg]); p,w1=resample(raw,1.,True,(w,)); p=np.c_[gaussian_filter1d(p[:,0],4,mode='wrap'),gaussian_filter1d(p[:,1],4,mode='wrap')]
    for it in range(2):
        L,R=edges(p,w1,lo,hi,pr,wh); L,R=[gaussian_filter1d(median_filter(v,15,mode='wrap'),5,mode='wrap') for v in(L,R)]; p=p+normal(tang(p,3))*((R-L)/2)[:,None]; p=np.c_[gaussian_filter1d(p[:,0],2,mode='wrap'),gaussian_filter1d(p[:,1],2,mode='wrap')]; 
        p,h,w1=resample(p,1.,True,((L+R)/2,w1))
    if lid=='gp': st=735
    else: a=cKDTree(p); q=W[41395670][0]; st=int(a.query(q[len(q)//2])[1])
    p=np.roll(p,-st,0); h=np.roll(h,-st);     p,h=resample(p,2.,True,(gaussian_filter1d(h,3,mode='wrap')-.05,)); n=len(p)
    # straights: iron out the survey wobble, leave the corners
    for _ in range(2):
        t=tang(p); kk=gaussian_filter1d(np.abs(t[:,0]*np.gradient(t[:,1])-t[:,1]*np.gradient(t[:,0]))/2,4,mode='wrap'); wv=gaussian_filter1d(np.clip((1/90-kk)/(1/90-1/260),0,1),4,mode='wrap')[:,None]; f=lambda s:np.c_[gaussian_filter1d(p[:,0],s,mode='wrap'),gaussian_filter1d(p[:,1],s,mode='wrap')]; p=f(1.2)*(1-wv)+f(7)*wv
    p,h=resample(p,2.,True,(h,)); seg=np.vstack([raw,raw[:1]]); D_=np.hypot(*np.diff(seg,axis=0).T); fine=np.vstack([seg[i]+(seg[i+1]-seg[i])*np.linspace(0,1,max(2,int(D_[i])+1),endpoint=False)[:,None] for i in range(len(raw))]); own=np.concatenate([np.full(max(2,int(D_[i])+1),i) for i in range(len(raw))]); k2=own[cKDTree(fine).query(p)[1]]
    LAY[lid]=dict(p=p,hw=h,names=[tg[k][0] for k in k2],bridge=maximum_filter(np.array([tg[k][2] for k in k2]).astype(np.uint8),9,mode='wrap')>0)
    print(lid,'length',round(float(np.hypot(*np.diff(np.vstack([p,p[:1]]),axis=0).T).sum()),1),'width',np.percentile(h*2,[2,50,98]).round(1))
NETW={27852583:4.5,26543901:4.5,1149161211:5,1149161209:5,31010602:5,32894541:5.5,30815119:4.,46194345:4.,769107218:4.,31009257:4,710354617:4,32894825:4,32894842:4,199642470:4,199642469:4,32894824:4,41395673:4.5,1113009320:4.5}
used=set(GPW)|set(nordways()); net=[dict(p=resample(W[i][0],2.,False),hw=hw,name=W[i][1].get('name','')) for i,hw in NETW.items() if i in W and i not in used]
# ------------------------------------------------------------ road height: long profile and cross fall from lidar
O=np.linspace(-1,1,11)
for lid,y in LAY.items():
    p,h=y['p'],y['hw']; t=tang(p); N=normal(t); lat=O[None]*(h[:,None]-.3); Q=p[:,None]+N[:,None]*lat[...,None]; S=DGM.get(Q[...,0],Q[...,1]); D=DOM.get(Q[...,0],Q[...,1]); b=y['bridge']; ix=np.arange(len(p)); under=(np.median(D,1)-np.median(S,1)>1)&(np.abs(np.median(D,1)-median_filter(np.median(D,1),41,mode='wrap'))<1.2)&(median_filter(np.median(S,1),41,mode='wrap')-np.median(S,1)>.8); b=y['bridge']=b|(maximum_filter(under.astype(np.uint8),9,mode='wrap')>0); per=lambda v:np.interp(ix,np.r_[ix[~b]-len(p),ix[~b],ix[~b]+len(p)],np.tile(v[~b],3)); S=np.where(b[:,None],np.stack([per(S[:,j]) for j in range(11)],1),S) # the terrain model cuts bridges out: span them
    c=np.median(S,1); y['D']=D; e=gaussian_filter1d(c,2.6,mode='wrap'); k=gaussian_filter1d((S*lat).sum(1)/(lat**2).sum(1),3,mode='wrap'); k=np.clip(k,-.14,.14); res=S-c[:,None]-k[:,None]*lat; rs=np.stack([gaussian_filter1d(median_filter(res[:,j],5,mode='wrap'),1.5,mode='wrap') for j in range(11)],1)
    car=np.array([v in('Karussell','Mini-Karussell') for v in y['names']]); full=gaussian_filter1d(maximum_filter(car.astype(float),9,mode='wrap'),3,mode='wrap')[:,None]; bow=gaussian_filter1d(rs,6,axis=0,mode='wrap'); y['prof']=np.clip(rs*full+np.clip(bow,-.06,.06)*(1-full),-1.6,.8); y['e']=e; y['k']=k
    g=np.diff(e)/2; print(lid,'height',e.min().round(1),e.max().round(1),'grade %',(g.min()*100).round(1),(g.max()*100).round(1),'cross fall %',(np.percentile(k,[1,50,99])*100).round(1),'rest rms cm',round(float(np.sqrt((res**2).mean())*100),1),'karussell cm',(rs[car].min()*100).round() if car.any() else '','bridges',int(b.sum()))
# ------------------------------------------------------------ barriers
LN=[]
for e_ in RACE:
    k=e_.get('tags',{}).get('barrier')
    if k in('guard_rail','wall','jersey_barrier','fence') and e_.get('geometry') and len(e_['geometry'])>1: LN.append((k,loc(utm(e_['geometry']))))
def offs(p,h,cap,kinds,ray,md='wrap'): # distance of the first obstacle on both sides
    N=normal(tang(p,3,md)); kd=cKDTree(p); B=np.full((2,len(p)),np.nan)
    for k,l in LN:
        if k not in kinds: continue
        q=resample(l,.7,False); d,i=kd.query(q); la=((q-p[i])*N[i]).sum(1)
        for a,b in zip(i[d<cap+3],la[d<cap+3]):
            s=int(b>0); b=abs(b)
            if b>h[a]+.9 and not b>=B[s,a]: B[s,a]=b
    o=np.arange(0,cap+1,.5)
    for s in(0,1):
        if ray:
            Q=p[:,None]+N[:,None]*((1 if s else -1)*o)[None,:,None]; nd=DOM.get(Q[...,0],Q[...,1])-DGM.get(Q[...,0],Q[...,1]); hit=(nd>ray)&(o[None]>h[:,None]+2.2); hit=hit&np.roll(hit,-1,1); first=np.where(hit.any(1),o[hit.argmax(1)]-.5,cap)
        else: first=np.full(len(p),np.nan)
        b=B[s]; ok=~np.isnan(b); idx=np.arange(len(p))
        if ok.any():
            gap=np.interp(idx,idx[ok],b[ok]); far=cKDTree(idx[ok][:,None]).query(idx[:,None])[0]; b=np.where(ok,b,np.where(far<14,gap,np.where(np.isnan(first),np.minimum(gap,h+6),first)))
        else: b=np.where(np.isnan(first),h+4,first)
        if ray: b=np.minimum(b,first)
        b=gaussian_filter1d(median_filter(np.minimum(b,cap),9,mode=md),3,mode=md); B[s]=np.maximum(b,h+1.75)
    return B,N
X0,Z0=-3392,-3520; NX=NZ=7168; free=np.zeros((NZ,NX),np.uint8); roadm=np.zeros_like(free); px=lambda q:np.round((np.asarray(q)-[X0,Z0])*8).astype(np.int32)
def quads(m,p,N,a,b,closed):
    n=len(p)
    for i in range(n if closed else n-1): j=(i+1)%n; cv2.fillConvexPoly(m,px([p[i]-N[i]*a[i],p[j]-N[j]*a[j],p[j]+N[j]*b[j],p[i]+N[i]*b[i]]),1,8,3)
for lid,cap,kinds,ray in(('nord',21,('guard_rail','wall','jersey_barrier'),0),('gp',44,('guard_rail','wall','jersey_barrier'),1.3)):
    y=LAY[lid]; B,N=offs(y['p'],y['hw'],cap,kinds,ray); quads(free,y['p'],N,B[0],B[1],1); quads(roadm,y['p'],N,y['hw']+1.7,y['hw']+1.7,1); y['bar']=B; print(lid,'barrier distance from edge',np.percentile(B-y['hw'],[2,25,50,75,98]).round(1))
for w in net:
    if len(w['p'])<4: continue
    h=np.full(len(w['p']),w['hw']); B,N=offs(w['p'],h,14,('guard_rail','wall','jersey_barrier'),1.1,'nearest'); quads(free,w['p'],N,B[0],B[1],0); quads(roadm,w['p'],N,h+.6,h+.6,0)
for k,l in LN:
    if k in('wall','guard_rail','jersey_barrier') and cKDTree(LAY['gp']['p']).query(l)[0].min()<40: cv2.polylines(free,[px(l)],False,0,2,8,3)
free|=roadm; ker=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7)); free=cv2.morphologyEx(free,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3))); free=cv2.morphologyEx(free,cv2.MORPH_OPEN,ker)|roadm
nlab,lab=cv2.connectedComponents(free); q=((LAY['nord']['p'][::50]-[X0,Z0])).astype(int); q2=((LAY['gp']['p'][::50]-[X0,Z0])).astype(int); keep=set(np.unique(np.r_[lab[q[:,1],q[:,0]],lab[q2[:,1],q2[:,0]]]))-{0}; free=np.isin(lab,list(keep)).astype(np.uint8); print('free areas',len(keep),'m2',int(free.sum()))
SD=cv2.distanceTransform(free,cv2.DIST_L2,5)-cv2.distanceTransform(1-free,cv2.DIST_L2,5); SD=gaussian_filter(np.clip(SD,-40,40),1.3) # value at integer metre nodes
# ------------------------------------------------------------ tiles
ALLP=np.vstack([resample(y['p'],8.) for y in LAY.values()]); tx0,tz0=math.floor(X0/TM),math.floor(Z0/TM); T=set()
for x,z in ALLP:
    for a in range(math.floor((x-72)/TM),math.floor((x+72)/TM)+1):
        for b in range(math.floor((z-72)/TM),math.floor((z+72)/TM)+1):
            dx=max(a*TM-x,0,x-(a+1)*TM); dz=max(b*TM-z,0,z-(b+1)*TM)
            if math.hypot(dx,dz)<72: T.add((a,b))
fz=np.argwhere(cv2.resize(free,(NX//16,NZ//16),interpolation=cv2.INTER_AREA)>0) if 0 else np.argwhere(free[::8,::8]>0)*8
for z,x in fz: T.add((math.floor((x+X0)/TM),math.floor((z+Z0)/TM)))
T=sorted(T,key=lambda t:(t[1],t[0])); print('tiles',len(T))
P=np.vstack([y['p'] for y in LAY.values()]); Hw=np.concatenate([y['hw'] for y in LAY.values()]); TG=np.vstack([tang(y['p']) for y in LAY.values()]); NN=normal(TG); EE=np.concatenate([y['e'] for y in LAY.values()]); KK=np.concatenate([y['k'] for y in LAY.values()]); PR=np.vstack([y['prof'] for y in LAY.values()]); n0=len(LAY['gp']['p']); base=np.r_[np.zeros(n0,int),np.full(len(P)-n0,n0)]; cnt=np.r_[np.full(n0,n0),np.full(len(P)-n0,len(P)-n0)]; kd=cKDTree(P)
def road_at(X,Z,G,reach=60): # terrain with the fitted road pressed in
    q=np.c_[X.ravel(),Z.ravel()]; d,i=kd.query(q,distance_upper_bound=reach); far=~np.isfinite(d); i=np.where(far,0,i); r=q-P[i]; al=(r*TG[i]).sum(1); la=(r*NN[i]).sum(1); j=base[i]+(i-base[i]+np.sign(al).astype(int))%cnt[i]; u=np.clip(np.abs(al)/2,0,1); mix=lambda v:v[i]*(1-u)+v[j]*u
    h=mix(Hw); f=np.clip((la/np.maximum(h-.3,.1)+1)*5,0,9.999); c=f.astype(int); w=f-c; pr=(PR[i,c]*(1-w)+PR[i,c+1]*w)*(1-u)+(PR[j,c]*(1-w)+PR[j,c+1]*w)*u; road=mix(EE)+mix(KK)*np.clip(la,-h-1.5,h+1.5)+pr; e=np.where(far,1e3,np.abs(la)-h); e=np.where(np.abs(al)>4,1e3,e); m=1-smooth01((e-1.3)/3.5); return G*(1-m.reshape(G.shape))+road.reshape(G.shape)*m.reshape(G.shape),e.reshape(G.shape)
hdr=[];Hs=[];BS=[];CN=[];tw=len(T); AT=math.ceil(math.sqrt(tw)); atlas=np.zeros((AT*TS*2,AT*TS*2,3),np.uint8); pad=6
MI=np.zeros((5120,5120,3),np.uint8)
for a in range(4):
    for b in range(4): MI[(3-b)*1280:(4-b)*1280,a*1280:(a+1)*1280]=cv2.imread(f'{CACHE}/im/mid{a}{b}.jpg')
def midpic(X,Z): r=(Z+4608)/1.8-.5; c=(X+4608)/1.8-.5; return np.stack([map_coordinates(MI[...,q],[r,c],order=1,mode='nearest') for q in range(3)],-1).astype(np.float32)
bmask=np.zeros((NZ,NX),np.uint8); BLD=[]
for e_ in ALL:
    ta=e_.get('tags',{})
    if 'building' in ta and e_.get('geometry') and len(e_['geometry'])>3: q=loc(utm(e_['geometry'])); BLD.append((q[:-1],ta)); cv2.fillPoly(bmask,[px(q)],1,8,3)
bmask=cv2.dilate(bmask,ker)
for n,(a,b) in enumerate(T):
    x0,z0=a*TM,b*TM; g=np.arange(-pad-1,TS+2+pad)*STEP; X,Z=np.meshgrid(x0+g,z0+g); G=DGM.get(X,Z); bad=np.isnan(G); G=np.where(bad,np.nanmedian(G),G); G=gaussian_filter(G,.6); G,e=road_at(X,Z,G); G=G[pad:-pad,pad:-pad]; lo=float(G.min()); sc=max((float(G.max())-lo)/65535,1e-6); hdr.append((lo,sc)); Hs.append(np.round((G-lo)/sc).astype('<u2'))
    g=np.arange(TS+1)*STEP; X,Z=np.meshgrid(x0+g,z0+g); BS.append(np.clip(np.round(map_coordinates(SD,[Z-Z0,X-X0],order=1,mode='nearest')*8),-127,127).astype(np.int8))
    # canopy on 4 m cells: height, conifer flag
    g=np.arange(128)+.5; X,Z=np.meshgrid(x0+g,z0+g); nd=np.nan_to_num(DOM.get(X,Z)-DGM.get(X,Z)); iz,ix=(Z-Z0).astype(int),(X-X0).astype(int); inside=(iz>=0)&(ix>=0)&(iz<NZ)&(ix<NX); iz=np.clip(iz,0,NZ-1);ix=np.clip(ix,0,NX-1); veg=np.where((bmask[iz,ix]>0)|(SD[iz,ix]>-1.2),0,nd)
    col=IM.get(X,Z); m2=midpic(X,Z); col=np.where(np.isnan(col),m2,col); V=col.mean(2); c4=np.sort(veg.reshape(32,4,32,4).swapaxes(1,2).reshape(32,32,16),2); ch=c4[...,11]; ch=np.where(ch>2.2,np.clip(ch,2.5,40),0); vb=gaussian_filter(np.where(veg>4,V,0),5)/np.maximum(gaussian_filter((veg>4)*1.,5),.02); con=(vb.reshape(32,4,32,4).mean((1,3))<63); CN.append((np.round(ch*3).astype(np.uint8)|(con.astype(np.uint8)<<7)).astype(np.uint8))
    # ground colour without trees and their shadows
    ok=((nd<1.2)&(V>66)).astype(np.float32); ok=cv2.erode(ok,np.ones((3,3))); f1=cv2.GaussianBlur(ok,(0,0),3)[...,None]; f2=cv2.GaussianBlur(ok,(0,0),16)[...,None]; b1=cv2.GaussianBlur(col*ok[...,None],(0,0),3)/np.maximum(f1,1e-3); b2=cv2.GaussianBlur(col*ok[...,None],(0,0),16)/np.maximum(f2,1e-3); dfl=np.float32([66,98,88]); fill=np.where(f1>.12,b1,np.where(f2>.03,b2,dfl)); w=cv2.GaussianBlur(ok,(0,0),1.2)[...,None]; c=col*w+fill*(1-w); fl=np.clip(cv2.GaussianBlur((nd>3).astype(np.float32),(0,0),2.5)*1.3-.15,0,1)[...,None]; c=c*(1-fl*.75)+np.float32([38,58,62])*fl*.75
    r,q=divmod(n,AT); atlas[r*128:r*128+128,q*128:q*128+128]=np.clip(c,0,255).astype(np.uint8)
np.concatenate([np.float32(hdr).ravel().view(np.uint8),np.stack(Hs).ravel().view(np.uint8)]).tofile(f'{OUT}/{ID}-near.bin'); np.concatenate([np.stack(BS).ravel().view(np.uint8),np.stack(CN).ravel()]).tofile(f'{OUT}/{ID}-cover.bin'); cv2.imwrite(f'{OUT}/{ID}-near.jpg',atlas,[cv2.IMWRITE_JPEG_QUALITY,80])
# ------------------------------------------------------------ gravel and spare tarmac from the picture
kinds={'gravel':np.zeros((NZ,NX),np.uint8),'tarmac':np.zeros((NZ,NX),np.uint8)}; gpk=cKDTree(LAY['gp']['p'][::4])
for a,b in T:
    x0,z0=a*TM,b*TM; g=np.arange(128)+.5; X,Z=np.meshgrid(x0+g,z0+g); iz,ix=int(z0-Z0),int(x0-X0)
    if iz<0 or ix<0 or iz+128>NZ or ix+128>NX: continue
    S=SD[iz:iz+128,ix:ix+128]; gd=gpk.query(np.c_[X.ravel(),Z.ravel()])[0].reshape(X.shape); reg=(S>-.5)|(gd<62)
    if not reg.any(): continue
    C=np.nan_to_num(IM.get(X,Z)); C=cv2.GaussianBlur(C,(0,0),1.); s=C.mean(2); f=((C[...,2]+C[...,1])/2-C[...,0])/(s+6); ex=(2*C[...,1]-C[...,2]-C[...,0])/(s+6); nd=DOM.get(X,Z)-DGM.get(X,Z); flat=nd<.7
    kinds['gravel'][iz:iz+128,ix:ix+128]=reg&flat&(s>158)&(f>.012)&(ex<.06)&(S>-.5); kinds['tarmac'][iz:iz+128,ix:ix+128]=reg&flat&(s>58)&(s<178)&(f<.012)&(ex<.02)&(gd<62)
for q in(LAY['gp'],LAY['nord']): N=normal(tang(q['p'])); m=np.zeros((NZ,NX),np.uint8); quads(m,q['p'],N,q['hw']+.3,q['hw']+.3,1); kinds['gravel'][m>0]=0; kinds['tarmac'][m>0]=1
polys=[]
for k,m in kinds.items():
    m=cv2.morphologyEx(cv2.morphologyEx(m,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5))),cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)))
    if k=='tarmac':
        for q in(LAY['gp'],LAY['nord']): N=normal(tang(q['p'])); mm=np.zeros((NZ,NX),np.uint8); quads(mm,q['p'],N,q['hw']*.6,q['hw']*.6,1); m[mm>0]=0 # the race surface is a layer of its own
        m=cv2.morphologyEx(m,cv2.MORPH_OPEN,ker)
    for c in cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0]:
        ar=cv2.contourArea(c)
        if ar<(90 if k=='gravel' else 160): continue
        if k=='tarmac' and (SD[c[:,0,1],c[:,0,0]]>-3).mean()<.25: continue
        c=c[:,0].astype(float); c=np.c_[gaussian_filter1d(c[:,0],2,mode='wrap'),gaussian_filter1d(c[:,1],2,mode='wrap')]; c=cv2.approxPolyDP(c.astype(np.float32)[:,None],.45,True)[:,0].astype(float); polys.append(dict(kind=k,pts=np.round(c+[X0+.5,Z0+.5],1).tolist()))
print('polys',{k:sum(q['kind']==k for q in polys) for k in kinds},'points',sum(len(q['pts']) for q in polys))
# ------------------------------------------------------------ surroundings
def dem30(X,Z):
    lo,la=warp('EPSG:25832','EPSG:4326',(X+E0).ravel(),(N0-Z).ravel()); lo,la=np.array(lo),np.array(la); out=np.zeros(len(lo),np.float32)
    for f in os.listdir(CACHE+'/dem'):
        if not f.endswith('.tif'): continue
        d=rasterio.open(f'{CACHE}/dem/{f}'); t=d.transform; a=d.read(1); r=(la-t.f)/t.e-.5; c=(lo-t.c)/t.a-.5; m=(r>-.6)&(c>-.6)&(r<a.shape[0]-.4)&(c<a.shape[1]-.4); out[m]=map_coordinates(a,[r[m],c[m]],order=1,mode='nearest')
    return out.reshape(X.shape)
def save(nm,g): lo,hi=float(g.min()),float(g.max()); sc=(hi-lo)/65535; np.round((g-lo)/sc).astype('<u2').tofile(f'{OUT}/{nm}'); return dict(file=nm,min=lo,scale=sc)
rings={}
half,st=MID; n=int(2*half/st)+1; a=-half+np.arange(n)*st; X,Z=np.meshgrid(a,a); o=(np.arange(4)-1.5)*4; acc=0
for dz in o:
    for dx in o: acc=acc+DOM.get(X+dx,Z+dz)
dm=acc/16; c30=dem30(X,Z); ok=~np.isnan(dm); off=float(np.median((c30-dm)[ok])); print('Copernicus minus lidar surface',round(off,2),'covered',round(ok.mean(),2)); m=np.where(ok,dm,c30-off); rings['mid']=save(f'{ID}-mid.bin',m); rings['mid'].update(x0=-half,z0=-half,nx=n,nz=n,step=st)
cv2.imwrite(f'{OUT}/{ID}-mid.jpg',cv2.resize(MI,(2048,2048),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,82]); rings['mid']['tex']=f'{ID}-mid.jpg'
half,st=FAR; n=int(2*half/st)+1; a=-half+np.arange(n)*st; X,Z=np.meshgrid(a,a); rings['far']=save(f'{ID}-far.bin',dem30(X,Z)-off); rings['far'].update(x0=-half,z0=-half,nx=n,nz=n,step=st)
def s2(half,z,size):
    NW=256*2**z; g=(np.arange(size)+.5)/size*2*half-half; X,Z=np.meshgrid(g,g); lo,la=warp('EPSG:25832','EPSG:4326',(X+E0).ravel(),(N0-Z).ravel()); lo,la=np.array(lo),np.radians(la); u=(lo+180)/360*NW; v=(1-np.arcsinh(np.tan(la))/np.pi)/2*NW; tx,ty=range(int(u.min()//256),int(u.max()//256)+1),range(int(v.min()//256),int(v.max()//256)+1); K_=[(a,b) for a in tx for b in ty]; os.makedirs(CACHE+'/s2',exist_ok=True)
    def one(k):
        f=f'{CACHE}/s2/{z}_{k[0]}_{k[1]}.jpg'
        if not os.path.exists(f): subprocess.run(['curl','-sf','--retry','3','-m','50','-A','Mozilla/5.0','-o',f,f'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{k[1]}/{k[0]}.jpg'],check=True)
        return cv2.imread(f)
    with ThreadPoolExecutor(10) as ex: L=dict(zip(K_,ex.map(one,K_)))
    im=np.zeros((len(ty)*256,len(tx)*256,3),np.uint8)
    for (a,b),t in L.items(): im[(b-ty[0])*256:(b-ty[0]+1)*256,(a-tx[0])*256:(a-tx[0]+1)*256]=t
    return cv2.remap(im,(u-tx[0]*256-.5).astype(np.float32).reshape(size,size),(v-ty[0]*256-.5).astype(np.float32).reshape(size,size),cv2.INTER_LINEAR)
cv2.imwrite(f'{OUT}/{ID}-far.jpg',s2(FAR[0],12,2048),[cv2.IMWRITE_JPEG_QUALITY,86]); rings['far']['tex']=f'{ID}-far.jpg'
RW={'trunk':(9,1),'primary':(8,1),'secondary':(7.5,1),'tertiary':(6.5,1),'unclassified':(5,1),'residential':(5.5,1),'service':(4,1)}; roads=[]; bridges=[]; kdn=cKDTree(ALLP)
def cross(q,y): # where a polyline crosses a layout
    r=[]
    for a,b in zip(q[:-1],q[1:]):
        m=(a+b)/2
        for i in cKDTree(y['p']).query_ball_point(m,np.hypot(*(b-a))/2+3):
            c,d=y['p'][i],y['p'][(i+1)%len(y['p'])]; u=b-a; v=d-c; D=u[0]*v[1]-u[1]*v[0]
            if abs(D)<1e-6: continue
            w=c-a; s=(w[0]*v[1]-w[1]*v[0])/D; t=(w[0]*u[1]-w[1]*u[0])/D
            if 0<=s<=1 and 0<=t<=1: r.append((i,a+u*s,u/np.hypot(*u)))
    return r
seen=[]
def bridge(q,w,kind):
    for lid,y in LAY.items():
        for i,c,u in cross(q,y):
            if any(np.hypot(*(c-s))<14 for s in seen): continue
            hh=float(np.median(DOM.get(c[0]+u[0]*np.linspace(-3,3,7),c[1]+u[1]*np.linspace(-3,3,7)))-y['e'][i])
            if hh<3.6: continue
            seen.append(c); s=abs(u[0]*NN[0][0]*0+(u*normal(tang(y['p']))[i]).sum()); L=(y['bar'][:,i].max()+3)/max(s,.35); L=min(L,34); bridges.append(dict(a=np.round(c-u*L,1).tolist(),b=np.round(c+u*L,1).tolist(),w=w,h=round(max(4.8,min(hh-.6 if hh<9 else 6.2,8.5)),1),kind=kind,c='#8f8c84' if kind=='road' else '#1f5f3a',s=[lid,round(i*2)]))
for e_ in ALL:
    ta=e_.get('tags',{}); ge=e_.get('geometry')
    if not ge or len(ge)<2 or 'highway' not in ta: continue
    q=loc(utm(ge)); hw_=ta['highway']
    if ta.get('bridge') and hw_!='raceway' : bridge(q,RW.get(hw_,(3,))[0]+1.5,'road' if hw_ in RW else 'foot')
    if hw_ in RW and not ta.get('tunnel') and kdn.query(q)[0].min()<130: roads.append(dict(w=RW[hw_][0],paved=1,pts=np.round(q,1).tolist()))
for e_ in ALL:
    ta=e_.get('tags',{}); ge=e_.get('geometry')
    if ge and ta.get('man_made')=='bridge' and len(ge)>3:
        q=loc(utm(ge)); (cx,cy),(w,h),an=cv2.minAreaRect(q.astype(np.float32)); a=math.radians(an); u=np.array([math.cos(a),math.sin(a)]) if w>h else np.array([-math.sin(a),math.cos(a)]); L=max(w,h)/2; bridge(np.array([[cx,cy]-u*L,[cx,cy]+u*L]),max(2.5,min(w,h)),'road' if min(w,h)>4.5 else 'foot')
for lid,y in LAY.items():
    ab=y['D']-y['e'][:,None]; ok=(ab.min(1)>3.4)&(ab.std(1)<.9)&(ab.max(1)<11); i=0
    while i<len(ok):
        if not ok[i]: i+=1; continue
        j=i
        while j+1<len(ok) and ok[j+1]: j+=1
        if (j-i)*2<=12: c=y['p'][(i+j)//2]; u=normal(tang(y['p']))[(i+j)//2]; bridge(np.array([c-u*30,c+u*30]),max(1.6,(j-i+1)*2.-.5),'foot')
        i=j+1
print('bridges',[(b['s'],b['kind'],b['w'],b['h']) for b in bridges])
bld=[];stands=[];terr=[]; Y=np.vstack([y['p'] for y in LAY.values()]); ky=cKDTree(Y)
for q,ta in BLD:
    ar=cv2.contourArea(q.astype(np.float32)); d=ky.query(q)[0].min()
    if ar<22 or d>(1000 if ar>70 else 420) or d<6: continue
    (cx,cz),(w,h),an=cv2.minAreaRect(q.astype(np.float32)); gx,gz=np.meshgrid(np.linspace(-.3,.3,7),np.linspace(-.3,.3,7)); a=math.radians(an); xx=cx+gx*w*math.cos(a)-gz*h*math.sin(a); zz=cz+gx*w*math.sin(a)+gz*h*math.cos(a); hh=float(np.nanpercentile(DOM.get(xx,zz)-DGM.get(xx,zz),70))
    base=float(np.nanpercentile(DGM.get(q[:,0],q[:,1]),20)) if not np.isnan(DGM.get(q[:,0],q[:,1])).all() else None
    if ta['building']=='grandstand' and hh<=1.8: terr.append(np.round(cv2.approxPolyDP(q.astype(np.float32)[:,None],.8,True)[:,0].astype(float),1).tolist())
    if not hh>1.8 or base is None: continue
    if ta['building']=='grandstand':
        if w<h: w,h,an=h,w,an+90
        stands.append(dict(x=round(cx,1),z=round(cz,1),w=round(w,1),d=round(h,1),h=round(min(hh,20),1),rot=round(an,1),kind='stand',name=ta.get('name',''))); continue
    c=cv2.approxPolyDP(q.astype(np.float32)[:,None],.6,True)[:,0]; bld.append(dict(pts=np.round(c.astype(float),1).tolist(),h=round(min(hh,45),1),y=round(base,1),**({'k':'castle'} if ta.get('historic') or ta['building'] in('castle','tower') else {})))
lo,la=warp('EPSG:25832','EPSG:4326',[E0],[N0]); lays=[]; H=lambda y:(y['e'])
GPN=[(1060,'Yokohama-S'),(1330,'Mercedes-Arena'),(1900,'Müllenbach'),(2270,'Ford-Kurve'),(2820,'Dunlop-Kehre'),(3330,'Schumacher-S'),(3870,'Michelin-Kurve'),(4080,'Bit-Kurve'),(4560,'Advan-Bogen')]
for lid,nm in(('gp','Гран-при'),('nord','Нордшляйфе')):
    y=LAY[lid]; p=y['p']; ds=float(np.hypot(*np.diff(np.vstack([p,p[:1]]),axis=0).T).sum())/len(p); N=[]
    if lid=='nord':
        for i,v in enumerate(y['names']):
            if v and v!=y['names'][i-1] and not any(a[1]==v and i*ds-a[0]<900 for a in N): N.append([round(i*ds),v])
    else: N=sorted([[ (s-735)%round(ds*len(p)),v] for s,v in GPN]+[[round(next(i for i in range(len(p)) if y['names'][i]=='NGK-Schikane' and y['names'][i-1]!='NGK-Schikane')*ds),'NGK-Schikane'],[(10-735)%round(ds*len(p)),'Coca-Cola-Kurve']])
    d=dict(id=lid,name=nm,length=round(ds*len(p),1),pts=np.round(p,2).tolist(),hw=np.round(y['hw'],2).tolist(),names=N)
    if lid=='nord':
        d['conc']=[]
        for nm_ in('Karussell','Mini-Karussell'):
            c=[i for i,v in enumerate(y['names']) if v==nm_]; pr=y['prof']; sg=-1 if pr[c][:,:4].min()<pr[c][:,7:].min() else 1; dep=pr[c][:,:4].min(1) if sg<0 else pr[c][:,7:].min(1); low=[c[k] for k in range(len(c)) if dep[k]<dep.min()*.45]; print(nm_,c[0],c[-1],'bowl',low[0],low[-1],'side',sg,pr[c].min(0).round(2)); d['conc'].append([low[0]*2-2,low[-1]*2+4,sg])
    lays.append(d); print(lid,'names',N)
data=dict(id=ID,name='Нюрбургринг',he='נורבורגרינג',en='Nürburgring',place='Айфель, Германия',opened='1927',dir='cw',lat=float(la[0]),lon=float(lo[0]),margin=6,look=dict(kerb=['#f2f0e8','#c92a1f'],grass=1,green=1),near=dict(file=f'{ID}-near.bin',cover=f'{ID}-cover.bin',tex=f'{ID}-near.jpg',tiles=TS,step=STEP,list=[list(t) for t in T],atlas=AT),mid=rings['mid'],far=rings['far'],layouts=lays,
    network=[dict(name=w['name'],closed=False,pts=np.round(w['p'],2).tolist(),hw=[w['hw']]*len(w['p'])) for w in net],polys=polys,boxes=[],stands=stands,terraces=terr,bridges=bridges,rows=[],groves=[],scatter=dict(kind='oak',n=0,seed=4,avoid=1,bias=[.5,.5]),roads=roads,buildings=bld)
json.dump(data,open(f'{OUT}/{ID}.json','w'),ensure_ascii=False,separators=(',',':'))
json.dump(dict(id=ID,**{k:data[k] for k in('name','he','en','place','opened')},layouts=[dict(id=l['id'],name=l['name'],length=l['length'],pts=np.round(LAY[l['id']]['p'][::4],1).tolist(),h=np.round(LAY[l['id']]['e'][::4],1).tolist()) for l in lays]),open(f'{OUT}/{ID}-info.json','w'),ensure_ascii=False,separators=(',',':'))
print('buildings',len(bld),'stands',len(stands),'roads',len(roads)); [print(f,os.path.getsize(f'{OUT}/{f}')//1024,'kB') for f in sorted(os.listdir(OUT)) if f.startswith(ID)]
np.savez_compressed(CACHE+'/dbg.npz',free=free,sd=SD.astype(np.float16),gravel=kinds['gravel'],tarmac=kinds['tarmac'])
