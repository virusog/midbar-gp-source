"""Second generation builder: Laguna Seca (1 m USGS 3DEP lidar) and the hill climbs of Ma'ale Akrabim and Ma'ale Poria (open stages).
usage: build_world.py <cache dir> [track id]
cache: dem/<N36_00_W122>.tif (Copernicus GLO-30), li/<x>_<y>.tif (3DEP, EPSG:32610, 1 m, 520 px tiles), osm/<id>.json (Overpass), trees-<id>.json, lake-<id>.json (shore ring, trace pixels)
Centrelines were traced on imagery and live in trace2.json: origin (z18 mercator pixels), size, metres per pixel, points, half widths."""
import json,math,os,sys,glob,subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2, rasterio
from rasterio.warp import transform as warp
from scipy.ndimage import gaussian_filter,gaussian_filter1d,map_coordinates
from scipy.spatial import cKDTree
import scipy.sparse as sp, scipy.sparse.linalg as spl
CACHE=sys.argv[1]; ONLY=sys.argv[2] if len(sys.argv)>2 else None
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'../public/tracks'); TR=json.load(open(HERE+'/trace2.json'))
NW=256*2**18; STEP=2.0; MID=(3200,20.0); FAR=(20000,125.0)
T={
'laguna':dict(name='Лагуна Сека',he='לגונה סקה',en='Laguna Seca',place='Монтерей, Калифорния',opened='1957',dir='ccw',margin=9,near=200,lidar=1,
  start=(672,272),layout=dict(id='full',name='Полная'),hw=6.2,
  pit=1,
  polys=[('gravel',[(245,760),(205,820),(150,930),(110,1060),(70,1200),(58,1300),(60,1450),(75,1550),(110,1650),(180,1695),(280,1765),(300,1710),(340,1640),(375,1560),(385,1480),(360,1400),(350,1300),(325,1200),(318,1120),(345,1070),(400,1055),(400,1000),(330,920),(290,960),(265,990),(245,1080),(238,1200),(245,1300),(255,1440),(225,1490),(205,1490),(195,1400),(185,1250),(190,1120),(225,980),(290,850),(300,790)]),
         ('gravel',[(330,920),(350,900),(560,1000),(720,1055),(980,1120),(985,1200),(985,1300),(975,1500),(975,1620),(945,1720),(915,1800),(870,1950),(850,2040),(855,2085),(960,2125),(1010,2135),(1150,2118),(1330,2095),(1385,2108),(1390,2165),(1250,2195),(1110,2230),(1000,2245),(840,2235),(790,2215),(745,2160),(735,2110),(775,2020),(790,1950),(830,1820),(870,1650),(893,1500),(893,1330),(885,1230),(850,1165),(760,1125),(600,1095),(480,1062),(400,1055)]),
         ('gravel',[(1400,2100),(1560,2065),(1640,2010),(1690,1930),(1720,1950),(1745,1860),(1760,1770),(1785,1770),(1790,1870),(1770,1960),(1735,2050),(1710,2100),(1600,2110),(1400,2135)]),
         ('tarmac',[(1712,1230),(1785,1230),(1785,1770),(1760,1800),(1735,1900),(1690,1990),(1660,2030),(1655,2010),(1690,1930),(1708,1800),(1712,1500)]),
         ('gravel',[(1690,930),(1705,955),(1760,972),(1810,962),(1860,915),(1885,912),(1860,1000),(1835,1090),(1815,1180),(1790,1190),(1790,1120),(1810,1060),(1790,1020),(1720,1000)]),
         ('gravel',[(1770,1070),(1745,1100),(1715,1200),(1735,1215),(1770,1120)]),
         ('tarmac',[(1648,820),(1665,820),(1672,930),(1680,990),(1650,985),(1640,930)]),
         ('gravel',[(1080,605),(1200,590),(1350,548),(1440,505),(1560,455),(1640,425),(1690,445),(1700,500),(1706,640),(1716,800),(1690,800),(1680,690),(1640,620),(1570,575),(1480,565),(1300,620),(1100,680),(1040,650)]),
         ('gravel',[(790,60),(860,90),(880,160),(960,290),(1000,370),(1050,490),(1080,605),(1040,650),(1000,600),(930,440),(860,290),(830,200),(790,150),(740,160),(690,220),(650,270),(625,200),(630,140),(680,90),(730,62)]),
         ('gravel',[(885,380),(925,440),(990,590),(1040,660),(1100,700),(1190,700),(1160,745),(1100,760),(1060,760),(1040,745),(960,735),(925,600),(890,440)]),
         ('tarmac',[(1190,690),(1300,640),(1450,595),(1560,575),(1570,590),(1480,605),(1300,665),(1200,712)]),
         ('tarmac',[(430,700),(610,500),(830,265),(850,290),(870,375),(905,560),(915,700),(955,800),(1100,815),(1130,850),(1110,990),(1060,1100),(960,1090),(740,1040),(620,1000),(560,980),(420,900),(385,790)])],
  boxes=[(735,372,302,30,5,-51,'garage'),(437,885,72,50,6,20,'white'),(620,835,40,64,5,15,'white'),(565,918,46,30,4,25,'white'),(455,725,26,60,4,38,'white'),(998,925,32,40,4,4,'white')],
  # stands and suites live outside of the barrier: scenery only
  stands=[(490,432,311,30,7,-53.5,'suite'),(1047,505,134,18,4,61,'suite'),(1018,1250,230,30,8,91,'stand'),(1010,1420,120,30,8,91,'stand'),(873,128,112,14,6,61,'stand'),(328,650,44,28,6,-72,'suite')],
  bridges=[dict(a=(283,712),b=(392,792),w=5,h=6.2,kind='foot',c='#c8102e'),dict(a=(652,1118),b=(664,1030),w=4.5,h=5.8,kind='foot',c='#1b2a49'),dict(a=(803,1858),b=(890,1882),w=5,h=5.8,kind='foot',c='#1b2a49'),dict(a=(1377,2062),b=(1402,2188),w=9,h=6.4,kind='road',c='#b9b4a8'),dict(a=(1638,806),b=(1737,826),w=4,h=5.8,kind='foot',c='#1b2a49')],
  scatter=dict(kind='oak',n=0,seed=4,avoid=1,bias=(.8,.6)),look=dict(kerb=['#f2f0e8','#c92a1f'],grass=1)),
'akrabim':dict(name='Маале-Акрабим',he='מעלה עקרבים',en="Ma'ale Akrabim",place='Негев, дорога 227',opened='1927',dir='up',margin=2.0,near=150,open=1,
  start=(302,3882),finish=(1955,382),lead=110,run=170,layout=dict(id='up',name='Серпантин'),
  polys=[('tarmac',[(272,3838),(300,3835),(330,3840),(398,3875),(345,3925),(318,3890)])],
  boxes=[],scatter=dict(kind='bush',n=210,seed=6,avoid=1,bias=(.4,.5)),groves=[(385,3880,26,5,'acacia'),(150,3920,40,9,'acacia'),(600,3850,60,10,'acacia'),(1180,2020,60,8,'bush')],look=dict(stage=1)),
# road 7677 from the shore of the Kinneret to the first houses of Poria Illit; start and finish are estimated: 4.5 km is the published length
'poria':dict(name='Маале-Пория',he='מעלה פוריה',en="Ma'ale Poria",place='Кинерет, дорога 7677',opened='здесь проводят ралли-спринты',dir='up',margin=2.3,near=150,open=1,gully=.22,ref='7677',lake=-214.3,winter=.62,village=1,
  start=(3128.7,826.0),finish=(816,2872),lead=110,run=170,layout=dict(id='up',name='Серпантин'),polys=[],boxes=[],scatter=dict(kind='bush',n=160,seed=8,avoid=1,bias=(.5,.5)),look=dict(stage=1,green=1,rail=1,lines=1,basalt=1,village=1)),
}
def ll(px,py): return px/NW*360-180, np.degrees(np.arctan(np.sinh(np.pi*(1-2*py/NW))))
def gpx(lon,lat): return (lon+180)/360*NW,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*NW
_dem={}
def dem(lat,lon):
    out=np.zeros(lat.shape,np.float32)
    for la in range(math.floor(lat.min()),math.floor(lat.max())+1):
        for lo in range(math.floor(lon.min()),math.floor(lon.max())+1):
            m=(np.floor(lat)==la)&(np.floor(lon)==lo)
            if not m.any(): continue
            k=f'N{la:02d}_00_'+(f'E{lo:03d}' if lo>=0 else f'W{-lo:03d}'); f=f'{CACHE}/dem/{k}.tif'
            if k not in _dem: _dem[k]=(lambda d:(d.read(1),d.transform))(rasterio.open(f)) if os.path.exists(f) else None
            if _dem[k] is None: print('  no tile (sea level)',k); continue
            a,t=_dem[k]; out[m]=map_coordinates(a,[(lat[m]-t.f)/t.e-.5,(lon[m]-t.c)/t.a-.5],order=3 if m.sum()<2e6 else 1,mode='nearest')
    return out
def lidar(lat,lon):
    """bare earth 1 m, averaged over ~2 m; nan outside"""
    global _li
    if '_li' not in globals():
        fs=[tuple(map(int,os.path.basename(f)[:-4].split('_'))) for f in glob.glob(CACHE+'/li/*_*.tif')]; x0=min(f[0] for f in fs); y1=max(f[1] for f in fs)+520; W=max(f[0] for f in fs)+520-x0; H=y1-min(f[1] for f in fs); a=np.full((H,W),np.nan,np.float32)
        for x,y in fs: a[y1-y-520:y1-y,x-x0:x-x0+520]=rasterio.open(f'{CACHE}/li/{x}_{y}.tif').read(1)
        a[a<-100]=np.nan; print('  lidar',a.shape,'gaps',int(np.isnan(a).sum())); _li=(gaussian_filter(a,.8),x0,y1)
    a,x0,y1=_li; X,Y=warp('EPSG:4326','EPSG:32610',lon.ravel(),lat.ravel()); return map_coordinates(a,[y1-np.array(Y)-.5,np.array(X)-x0-.5],order=1,cval=np.nan).reshape(lat.shape)
def tile(src,z,x,y):
    f=f'{CACHE}/{src}/{z}_{x}_{y}.jpg'
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f),exist_ok=True)
        u={'s2':'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/%d/%d/%d.jpg','usgs':'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/%d/%d/%d'}[src]%(z,y,x)
        subprocess.run(['curl','-sf','--retry','3','-m','50','-A','Mozilla/5.0','-o',f,u],check=True)
    return cv2.imread(f)
def picture(src,box,z,size):
    n=2**(18-z); x0,y0,x1,y1=[v/n for v in box]; tx=range(int(x0//256),int(x1//256)+1);ty=range(int(y0//256),int(y1//256)+1); K=[(a,b) for a in tx for b in ty]
    with ThreadPoolExecutor(12) as p: L=dict(zip(K,p.map(lambda t:tile(src,z,*t),K)))
    im=np.zeros((len(ty)*256,len(tx)*256,3),np.uint8)
    for (a,b),v in L.items(): im[(b-ty[0])*256:(b-ty[0]+1)*256,(a-tx[0])*256:(a-tx[0]+1)*256]=v
    w,h=size; M=np.float32([[w/(x1-x0),0,-(x0-tx[0]*256)*w/(x1-x0)],[0,h/(y1-y0),-(y0-ty[0]*256)*h/(y1-y0)]]); return cv2.warpAffine(im,M,(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
def winter(im,k,seed):
    """the mosaic is a dry-season one: rain turns the pale slopes green, fields and rock less so"""
    f=im.astype(np.float32); b,g,r=[f[...,i] for i in range(3)]; lum=f.sum(2)/3; dry=smooth01((r-b)/(lum+8)/.34)*smooth01((lum-34)/30)*smooth01((190-lum)/50); rg=np.random.default_rng(seed); n=sum(a*(lambda v:v/v.std())(gaussian_filter(rg.standard_normal(lum.shape),s)) for s,a in((3,.35),(11,.65)))
    a=(k*dry*np.clip(1+.3*n,.35,1.45))[...,None]; a=np.clip(a,0,.92); return np.clip(f*(1-a)+(lum[...,None]*np.float32([.46,1.06,.76]))*a,0,255).astype(np.uint8)
def resample(p,h,closed,step):
    p=np.asarray(p,float);h=np.asarray(h,float)
    if closed: p=np.vstack([p,p[:1]]);h=np.r_[h,h[:1]]
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; n=max(2,int(round(d[-1]/step))); s=np.linspace(0,d[-1],n+1); q=np.c_[np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])];w=np.interp(s,d,h); return (q[:-1],w[:-1]) if closed else (q,w)
def save_grid(name,g):
    lo,hi=float(g.min()),float(g.max()); sc=(hi-lo)/65535; np.round((g-lo)/sc).astype('<u2').tofile(f'{OUT}/{name}'); return dict(file=name,min=lo,scale=sc)
def tangents(p,md):
    t=np.c_[gaussian_filter1d(p[:,0],1,order=1,mode=md),gaussian_filter1d(p[:,1],1,order=1,mode=md)]; return t/np.hypot(*t.T)[:,None]
smooth01=lambda v:np.clip(v,0,1)**2*(3-2*np.clip(v,0,1))
for tid,t in T.items():
    if ONLY and tid!=ONLY: continue
    tr=TR[tid]; mx,my=tr['o']; iw,ih=tr['size']; mpp=tr['mpp']; cx,cy=iw/2,ih/2; opened=bool(t.get('open')); md='nearest' if opened else 'wrap'
    W=lambda p:(np.asarray(p,float)-[cx,cy])*mpp
    def geo(X,Z): lo,la=ll(mx+cx+X/mpp,my+cy+Z/mpp); return la,lo
    p=W(tr['pts']); h=np.array(tr['hw']) if 'hw' in tr else np.full(len(p),t['hw'])
    near_=lambda q:int(np.argmin(np.hypot(*(p-W(q)).T)))
    if opened:
        h=gaussian_filter1d(np.clip(h-.25,3.3,5.4),6,mode=md); a,b=near_(t['start']),near_(t['finish']); a0=max(0,a-t['lead']//2); b1=min(len(p),b+t['run']//2+1); p,h=p[a0:b1],h[a0:b1]; p,h=resample(p,h,0,2.0); near2=lambda q:float(np.argmin(np.hypot(*(p-W(q)).T))*2)
    else: i=near_(t['start']); p=np.roll(p,-i,0); h=np.roll(h,-i); p,h=resample(p,h,1,2.0)
    for _ in range(2): # iron the straights, leave the corners
        tg=tangents(p,md); kk=np.abs(tg[:,0]*np.gradient(tg[:,1])-tg[:,1]*np.gradient(tg[:,0]))/2; kk=gaussian_filter1d(kk,4,mode=md); wv=np.clip((1/60-kk)/(1/60-1/200),0,1); wv=gaussian_filter1d(wv,4,mode=md)[:,None]; hv=np.c_[gaussian_filter1d(p[:,0],8,mode=md),gaussian_filter1d(p[:,1],8,mode=md)]; lv=np.c_[gaussian_filter1d(p[:,0],1.3,mode=md),gaussian_filter1d(p[:,1],1.3,mode=md)]; p=lv*(1-wv)+hv*wv
    p,h=resample(p,h,not opened,2.0); L=float(np.hypot(*np.diff(np.vstack([p,p[:1]]) if not opened else p,axis=0).T).sum())
    # ---- near grid
    x0,z0=np.floor((p.min(0)-t['near'])/8)*8; x1,z1=np.ceil((p.max(0)+t['near'])/8)*8; nx,nz=int((x1-x0)/STEP)+1,int((z1-z0)/STEP)+1; X,Z=np.meshgrid(x0+np.arange(nx)*STEP,z0+np.arange(nz)*STEP)
    raw=dem(*geo(X,Z)); at=lambda g,q:map_coordinates(g,[(q[:,1]-z0)/STEP,(q[:,0]-x0)/STEP],order=1,mode='nearest'); tg=tangents(p,md); N=np.c_[-tg[:,1],tg[:,0]]; off=0.
    kd=cKDTree(p); d,i=kd.query(np.c_[X.ravel(),Z.ravel()],distance_upper_bound=90); far=~np.isfinite(d); i=np.where(far,0,i); rel=np.c_[X.ravel(),Z.ravel()]-p[i]; al=(rel*tg[i]).sum(1); lat=(rel*N[i]).sum(1); d=np.where(far,1e3,d); edge=(d-h[i]).reshape(nz,nx); lat=np.where(far,1e3,lat).reshape(nz,nx)
    def onroad(v): # value on the station grid, linear between stations
        j=np.clip(i+np.sign(al).astype(int),0,len(p)-1) if opened else (i+np.sign(al).astype(int))%len(p); u=np.clip(np.abs(al)/2,0,1); return (v[i]*(1-u)+v[j]*u).reshape(nz,nx)
    if t.get('lidar'):
        li=lidar(*geo(X,Z)); off=float(np.nanmedian(li-raw)); hole=np.isnan(li); li=np.where(hole,raw+off,li); print('  dem offset',round(off,2),'holes',int(hole.sum()))
        rim=np.minimum(np.minimum(X-x0,x1-X),np.minimum(Z-z0,z1-Z)); f=smooth01(rim/70); base=(raw+off)*(1-f)+li*f
        o=np.linspace(-5,5,11); q=(p[:,None]+N[:,None]*o[None,:,None]).reshape(-1,2); S=lidar(*geo(q[:,0],q[:,1])).reshape(len(p),-1); e=gaussian_filter1d(np.median(S,1),2.6,mode=md); bank=gaussian_filter1d((S*o).sum(1)/(o*o).sum(),4,mode=md); bank=np.clip(bank,-.12,.12)
        res=S-e[:,None]-bank[:,None]*o; print('  fit residual rms cm',round(float(np.sqrt((res**2).mean())*100),1),'bank %',(np.percentile(bank,[1,50,99])*100).round(1))
        road=onroad(e)+onroad(bank)*np.clip(lat,-9,9); f=1-smooth01((edge-1.2)/4.5); G=gaussian_filter(base,.7)*(1-f)+road*f
    else:
        soft=gaussian_filter(raw,14/STEP); e=gaussian_filter1d(at(soft,p),9,mode=md); g=np.clip(np.gradient(e)/2,-.14,.14); g=gaussian_filter1d(g,5,mode=md); e2=np.r_[0,np.cumsum((g[1:]+g[:-1]))]; e=e2+(e-e2).mean()
        k=gaussian_filter1d((tg[:,0]*np.gradient(tg[:,1])-tg[:,1]*np.gradient(tg[:,0]))/2,3,mode=md); bank=np.clip(-k*.55,-.045,.045)
        # the DEM cannot see a serpentine: pull the hillside through the road, harmonic correction in between
        core=np.zeros((nz,nx),bool); core[np.abs(lat)<1.5]=1; core&=edge<0; free=(edge<75)&~core; idx=-np.ones((nz,nx),int); idx[free]=np.arange(free.sum()); val=np.where(core,onroad(e)-soft,0.); val[~free&~core]=0; J,I=np.where(free); n=len(J); r=[];c=[];v=[];b=np.zeros(n)
        for dj,di in((0,1),(0,-1),(1,0),(-1,0)):
            jj,ii=np.clip(J+dj,0,nz-1),np.clip(I+di,0,nx-1); q=idx[jj,ii]; m=q>=0; r.append(np.where(m)[0]);c.append(q[m]);v.append(-np.ones(m.sum())); b[~m]+=val[jj,ii][~m]
        A=sp.csr_matrix((np.concatenate(v),(np.concatenate(r),np.concatenate(c))),(n,n))+sp.identity(n)*4.02; u,info=spl.cg(A,b,rtol=1e-5,maxiter=2500); cor=val.copy(); cor[free]=u; print('  relief solve',info,'correction m',cor.min().round(1),cor.max().round(1))
        hill=gaussian_filter(soft+cor,.8); rg=np.random.default_rng(7); nz_=sum(a*gaussian_filter(rg.standard_normal((nz,nx)),s)*s*3.5 for s,a in((1.2,.16),(3,.3),(8,.7))); ridge=smooth01((edge-3.5)/14); sl=np.hypot(*np.gradient(gaussian_filter(soft,4),STEP)); rn=lambda s:(lambda a:a/a.std())(gaussian_filter(rg.standard_normal((nz,nx)),s)); gul=-np.maximum(0,1-np.abs(rn(5)*1.5))*1.9-np.maximum(0,1-np.abs(rn(2.6)*1.6))*.75; hill=hill+t.get('gully',1)*gul*np.clip(sl*2.4,.25,1)*smooth01((edge-6)/22)+nz_*ridge+(raw-soft)*.8*smooth01((edge-15)/40)
        road=onroad(e)+onroad(bank)*np.clip(lat,-7,7); up=hill>road; w=np.where(up,2.6,4.2); f=1-smooth01((edge-1.9)/w); G=hill*(1-f)+road*f
    g=np.diff(e)/2; print(tid,'length',round(L),'elev',round(e.min(),1),round(e.max(),1),'grade %',round(g.min()*100,1),round(g.max()*100,1),'grid',nx,nz)
    pm=np.zeros((nz,nx),np.float32)
    for kind,poly in t['polys']:
        if kind=='tarmac': cv2.fillPoly(pm,[np.round((W(poly)-[x0,z0])/STEP).astype(np.int32)],1.0)
    if opened: # the lay-by continues the road level
        f=gaussian_filter(pm,1.5)*np.clip((edge+1)/3,0,1); lvl=gaussian_filter(np.where(pm>0,road,0),3)/np.maximum(gaussian_filter((pm>0)*1.,3),1e-3); G=G*(1-f)+lvl*f
    lk=W(json.load(open(f'{CACHE}/lake-{tid}.json'))) if t.get('lake') else None
    def bed(q,XX,ZZ,step): # sink the lake bed under the water plane, the dem holds its surface
        if lk is None: return q
        k=np.zeros(q.shape,np.uint8); cv2.fillPoly(k,[np.round((lk-[XX[0,0],ZZ[0,0]])/step*16).astype(np.int32)],1,shift=4); y=t['lake']
        d_=(cv2.distanceTransform(k,cv2.DIST_L2,5)-cv2.distanceTransform(1-k,cv2.DIST_L2,5))*step # + in the water; a beach rises 1 in 4 from the shore
        return np.where(k>0,np.minimum(q,y-np.clip(d_*.22,.05,9)),np.where(d_>-60,np.clip(q,y+np.clip(-d_*.06,.05,.6),y-d_*.24+.1),q))
    G=bed(G,X,Z,STEP)
    near=save_grid(f'{tid}-near.bin',G); near.update(x0=float(x0),z0=float(z0),nx=nx,nz=nz,step=STEP)
    if t.get('lidar'):
        size=(1024,int(1024*(z1-z0)/(x1-x0))); bb=[mx+cx+x0/mpp,my+cy+z0/mpp,mx+cx+x1/mpp,my+cy+z1/mpp]; im=picture('usgs',bb,16,size).astype(np.float32); s2=picture('s2',bb,14,size).astype(np.float32); lo_=lambda a:cv2.GaussianBlur(a,(0,0),45); im=np.clip(im*lo_(s2)/np.maximum(lo_(im),8),0,255).astype(np.uint8); cv2.imwrite(f'{OUT}/{tid}-near.jpg',im,[cv2.IMWRITE_JPEG_QUALITY,84]); near['tex']=f'{tid}-near.jpg'
    rings={}
    for nm,(half,step),z,size in(('mid',MID,14,1024),('far',FAR,12,2048)):
        n=int(2*half/step)+1; a=-half+np.arange(n)*step; XX,ZZ=np.meshgrid(a,a); q=dem(*geo(XX,ZZ))+off
        if nm=='mid': q=gaussian_filter(q,.6); ins=(XX>x0+20)&(XX<x1-20)&(ZZ>z0+20)&(ZZ<z1-20); q[ins]=map_coordinates(G,[(ZZ[ins]-z0)/STEP,(XX[ins]-x0)/STEP],order=1)
        q=bed(q,XX,ZZ,step)
        rings[nm]=save_grid(f'{tid}-{nm}.bin',q); rings[nm].update(x0=-half,z0=-half,nx=n,nz=n,step=step); r=half/mpp; im=picture('s2',[mx+cx-r,my+cy-r,mx+cx+r,my+cy+r],z,(size,size)); im=winter(im,t['winter'],len(nm)+size) if t.get('winter') else im; cv2.imwrite(f'{OUT}/{tid}-{nm}.jpg',im,[cv2.IMWRITE_JPEG_QUALITY,86]); rings[nm]['tex']=f'{tid}-{nm}.jpg'
    # ---- OSM surroundings
    roads=[];bld=[];net=[]; RW={'trunk':(10,1),'primary':(7,1),'secondary':(8,1),'tertiary':(7,1),'unclassified':(5.5,1),'residential':(6,1),'service':(4,1),'track':(3,0)}
    for e_ in json.load(open(f'{CACHE}/osm/{tid}.json'))['elements']:
        ge=e_.get('geometry'); ta=e_.get('tags',{})
        if not ge or len(ge)<2: continue
        q=(np.array([gpx(a['lon'],a['lat']) for a in ge])-[mx+cx,my+cy])*mpp
        if ta.get('name')=='Pit Lane': pq,ph=resample(q,np.full(len(q),4.6),0,3); net.append(dict(name='pit',closed=False,pts=np.round(np.c_[gaussian_filter1d(pq[:,0],1.5,mode='nearest'),gaussian_filter1d(pq[:,1],1.5,mode='nearest')],2).tolist(),hw=ph.tolist())); continue
        if ta.get('highway') in RW and np.abs(q[len(q)//2]).max()<2600:
            wd,pv=RW[ta['highway']]
            if opened and (ta.get('ref')==t['ref'] if t.get('ref') else ta['highway']=='primary'): # the same road before and after the stage
                q,_=resample(q,np.zeros(len(q)),0,6); dk,ik=kd.query(q); keep=(dk>3)&((ik<=2)|(ik>=len(p)-3)); run=[]
                for a,k in zip(q,keep):
                    if k: run.append(a)
                    elif len(run)>3: roads.append(dict(w=wd,paved=1,pts=np.round(run,1).tolist())); run=[]
                    else: run=[]
                if len(run)>3: roads.append(dict(w=wd,paved=1,pts=np.round(run,1).tolist()))
                continue
            if np.median(kd.query(q)[0])<12: continue
            roads.append(dict(w=wd,paved=pv,pts=np.round(q,1).tolist()))
        elif 'building' in ta and np.abs(q).max()<2600 and kd.query(q)[0].min()>14: 
            b_=dict(pts=np.round(q[:-1],1).tolist(),h=3.2 if len(q)<9 else 4.5)
            if t.get('village'): c_=q[:-1]; ins=x0+8<c_[:,0].min() and c_[:,0].max()<x1-8 and z0+8<c_[:,1].min() and c_[:,1].max()<z1-8; hs=at(G,c_) if ins else dem(*geo(c_[:,0],c_[:,1])); b_.update(y=round(float(np.min(hs)),1),h=round(4.4+2.6*(abs(float(c_.sum()))%1),1),far=int(not ins))
            bld.append(b_)
    pt=lambda v:[round(float(a),2) for a in W(v)]; bx=lambda b:dict(x=pt(b[:2])[0],z=pt(b[:2])[1],w=round(b[2]*mpp,1),d=round(b[3]*mpp,1),h=b[4],rot=b[5],kind=b[6]); lo,la=ll(mx+cx,my+cy)
    lay=dict(**t['layout'],length=round(L,1),pts=np.round(p,2).tolist(),hw=np.round(h,2).tolist())
    data=dict(id=tid,name=t['name'],he=t['he'],en=t['en'],place=t['place'],opened=t['opened'],dir=t['dir'],lat=float(la),lon=float(lo),margin=t['margin'],look=t['look'],near=near,mid=rings['mid'],far=rings['far'],layouts=[lay],network=net,
        polys=[dict(kind=k,pts=[pt(v) for v in q]) for k,q in t['polys']],boxes=[bx(b) for b in t['boxes']],stands=[bx(b) for b in t.get('stands',[])],bridges=[dict(b,a=pt(b['a']),b=pt(b['b'])) for b in t.get('bridges',[])],rows=[],groves=[dict(c=pt(g[:2]),r=round(g[2]*mpp,1),n=g[3],kind=g[4]) for g in t.get('groves',[])],scatter=t['scatter'],roads=roads,buildings=bld)
    if opened: data['open']=True; lay['start']=near2(t['start']); lay['finish']=near2(t['finish']); lay['length']=round(lay['finish']-lay['start'],1); print('  start',lay['start'],'finish',lay['finish'],'climb',round(float(np.interp(lay['finish'],np.arange(len(e))*2,e)-np.interp(lay['start'],np.arange(len(e))*2,e)),1))
    if lk is not None: data['lake']=dict(y=t['lake'],pts=np.round(lk,1).tolist())
    f=f'{CACHE}/trees-{tid}.json'
    if os.path.exists(f): data['trees']=[[*pt(a[:2]),a[2],a[3]] for a in json.load(open(f))]
    json.dump(data,open(f'{OUT}/{tid}.json','w'),ensure_ascii=False,separators=(',',':')); print('  roads',len(roads),'buildings',len(bld),'trees',len(data.get('trees',[])),'json kB',os.path.getsize(f'{OUT}/{tid}.json')//1024)
    gz,gx=np.gradient(G,STEP); sh=np.clip(.55-.5*gx-.5*gz,0,1)*255; sh=cv2.cvtColor(sh.astype(np.uint8),cv2.COLOR_GRAY2BGR); cv2.polylines(sh,[((p-[x0,z0])/STEP*8).round().astype(np.int32)],not opened,(0,0,255),1,cv2.LINE_AA,3); cv2.imwrite(f'{CACHE}/{tid}-shade.png',sh)
