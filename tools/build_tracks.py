"""Builds public/tracks/* from: traced centrelines (OSM + imagery), Copernicus GLO-30 DEM,
Sentinel-2 cloudless 2016 (EOX, CC BY 4.0) and OSM surroundings.
usage: build_tracks.py <cache dir with dem/ and osm/env.json>"""
import json,math,os,sys,urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2, rasterio
from rasterio.windows import from_bounds
from scipy.ndimage import gaussian_filter,gaussian_filter1d,map_coordinates,distance_transform_edt
from scipy.spatial import cKDTree
CACHE=sys.argv[1]; HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'../public/tracks'); os.makedirs(OUT,exist_ok=True)
TR=json.load(open(HERE+'/trace.json')); META=json.load(open(HERE+'/trace-meta.json')); ENV=json.load(open(CACHE+'/osm/env.json'))['elements']
Z=18; NW=256*2**Z
NEAR_STEP=2.0; NEAR_MARGIN=260
MID=(3200,20.0); FAR=(20000,125.0)   # half extent, step
T={
'pezael':dict(name='Пецаэль',he='פצאל',en="Peza'el Circuit",place='Иорданская долина',opened='2017',
  start=(866,700),
  layouts=[dict(id='long',name='Большая',way='long'),dict(id='full',name='Полная с петлями',way='full',start=(910,808)),dict(id='club',name='Клубная 2017',way='club')],
  network=['long','full','club','infield','esse','conn','chev','pit'],
  polys=[('tarmac',[(858,640),(905,650),(1010,720),(1040,745),(1090,770),(1060,880),(1030,900),(985,850),(975,830),(950,760),(900,690)]),
         ('tarmac',[(640,880),(740,905),(738,960),(712,975),(690,930)]),
         ('tarmac',[(800,600),(850,640),(895,760),(905,850),(880,860),(850,740)]),
         ('tarmac',[(225,440),(270,470),(255,490),(222,480)])],
  boxes=[(1015,826,32,20,4,20,'white'),(988,860,22,12,3,35,'white'),(1015,884,40,14,4,35,'white'),(1030,708,34,12,3,30,'white'),(1080,960,30,8,3,48,'red'),(909,650,12,12,5,0,'tower')],
  rows=[(1050,715,1245,805,15,'cypress'),(1095,790,1060,870,7,'cypress'),(1245,815,1180,955,12,'cypress'),(955,700,1000,735,6,'bush'),(1300,1165,1454,1240,14,'cypress')],
  groves=[(810,820,22,6,'tamarisk'),(570,492,16,3,'bush'),(1420,790,70,36,'orchard')],
  scatter=dict(kind='acacia',n=230,seed=3,avoid=1,bias=(0.15,0.75)),gridside=1,
  corners='',dir='cw'),
'arad':dict(name='Арад',he='ערד',en='Arad Racing Track',place='Негев, 510 м над морем',opened='2018',
  start=(915,461),
  layouts=[dict(id='full',name='Полная',way='full'),dict(id='outer',name='Внешняя',way='outerloop')],
  network=['full','outer','linkS','linkM','linkN','w1','w2','pit'],
  polys=[('tarmac',[(862,255),(960,265),(1000,330),(1045,440),(1040,465),(945,440),(935,380),(900,310)]),
         ('tarmac',[(735,170),(800,168),(848,195),(850,232),(820,235),(770,205)]),
         ('tarmac',[(935,540),(955,525),(965,620),(900,625),(905,590)]),
         ('tarmac',[(305,590),(330,585),(365,612),(460,615),(455,632),(330,625)]),
         ('tarmac',[(158,350),(178,345),(182,390),(215,405),(180,412),(160,390)]),
         ('tarmac',[(485,155),(540,152),(500,180),(485,215),(472,210)]),
         ('green',[(845,150),(880,122),(918,160),(890,195)])],
  boxes=[(955,288,52,22,4,72,'white'),(915,262,34,10,3,-14,'white'),(877,470,8,56,3,3,'canopy'),(1012,460,10,8,3,0,'red')],
  rows=[],
  groves=[(590,95,38,16,'pine'),(376,210,44,20,'pine'),(95,470,34,9,'pine'),(190,478,34,26,'pine'),(390,470,30,24,'pine'),(592,466,32,28,'pine'),(862,476,28,20,'pine'),(180,230,70,60,'pine'),(60,110,75,60,'pine'),(330,60,80,60,'orchard')],
  scatter=dict(kind='bush',n=150,seed=5,avoid=1,bias=(0.5,0.5)),
  dir='ccw'),
'motorcity':dict(name='Motor City',he='מוטור סיטי',en='Motor City',place='Шде-Тейман, Беэр-Шева',opened='2018',
  start=(322,434),
  layouts=[dict(id='main',name='Основная',way='main')],
  network=['main','cutA','cutB','pit'],
  polys=[('tarmac',[(385,345),(460,385),(375,665),(285,635)]),
         ('tarmac',[(200,730),(262,700),(275,820),(300,850),(262,860),(205,800)]),
         ('gravel',[(395,215),(440,120),(560,110),(690,140),(780,210),(840,330),(870,460),(835,490),(760,350),(700,250),(640,205),(520,195)]),
         ('gravel',[(130,730),(180,620),(235,560),(270,540),(215,680),(195,750),(215,810),(180,790)]),
         ('gravel',[(1065,825),(1120,860),(1195,950),(1180,1010),(1050,1150),(850,1290),(815,1240),(930,1110),(1035,990),(1062,900)]),
         ('tarmac',[(1060,900),(1075,930),(1050,1010),(940,1120),(850,1190),(830,1200),(930,1090),(1030,970)]),
         ('gravel',[(345,1560),(365,1610),(420,1640),(470,1620),(330,1735),(285,1700),(290,1620)]),
         ('tarmac',[(355,1540),(365,1600),(420,1632),(470,1610),(440,1645),(390,1645),(352,1600)]),
         ('gravel',[(340,1215),(430,1130),(500,1112),(640,1135),(640,1170),(480,1172),(400,1200),(360,1250)]),
         ('gravel',[(715,1060),(745,1050),(775,1120),(740,1230),(660,1235),(655,1210),(720,1150)]),
         ('gravel',[(245,880),(290,885),(440,1030),(410,1050),(330,1000)]),
         ('tarmac',[(120,960),(200,880),(255,950),(400,1115),(255,1235),(140,1070)])],
  boxes=[(456,364,40,20,4,20,'white'),(150,840,40,16,5,-35,'white'),(110,905,34,14,3,-35,'red'),(118,1005,30,14,3,50,'white'),(280,640,6,6,5,20,'tower')],
  rows=[(860,1330,1210,1230,26,'bush'),(840,1390,1220,1300,28,'bush'),(800,1450,1200,1380,28,'bush'),(780,1510,1180,1450,28,'bush'),(740,1570,1150,1530,28,'bush'),(700,1620,1120,1600,28,'bush'),(960,430,1200,470,14,'bush'),(960,520,1210,560,16,'bush'),(980,570,1200,640,14,'bush'),(1080,680,1230,740,10,'bush'),(860,210,1230,330,18,'tamarisk')],
  groves=[(560,770,110,46,'bush'),(700,900,110,50,'bush'),(120,1330,110,60,'bush'),(1150,60,80,30,'bush'),(130,400,60,20,'tamarisk')],
  scatter=dict(kind='bush',n=320,seed=8,avoid=1,bias=(0.5,0.4)),
  dir='cw'),
}
def ll(px,py): # global pixel -> lon,lat
    return px/NW*360-180, math.degrees(math.atan(math.sinh(math.pi*(1-2*py/NW))))
def gpx(lon,lat): return (lon+180)/360*NW,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*NW
_dem={}
def dem(lat,lon):
    out=np.zeros(lat.shape,np.float32)
    for la in range(int(lat.min()//1),int(lat.max()//1)+1):
        for lo in range(int(lon.min()//1),int(lon.max()//1)+1):
            m=(np.floor(lat)==la)&(np.floor(lon)==lo)
            if not m.any(): continue
            k=f'N{la:02d}_00_E{lo:03d}'
            if k not in _dem:
                with rasterio.open(f'{CACHE}/dem/{k}.tif') as d: _dem[k]=(d.read(1),d.transform)
            a,t=_dem[k]; c=(lon[m]-t.c)/t.a-.5; r=(lat[m]-t.f)/t.e-.5
            out[m]=map_coordinates(a,[r,c],order=3 if m.sum()<2e6 else 1,mode='nearest')
    return out
def tile(z,x,y):
    f=f'{CACHE}/s2/{z}_{x}_{y}.jpg'
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f),exist_ok=True)
        q=urllib.request.Request(f'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',headers={'User-Agent':'Mozilla/5.0'})
        open(f,'wb').write(urllib.request.urlopen(q,timeout=90).read())
    return cv2.imread(f)
def s2(cx,cy,half_m,mpp,z,size):
    n=2**(Z-z); r=half_m/mpp; x0,x1,y0,y1=[(v)/n for v in(cx-r,cx+r,cy-r,cy+r)]
    tx=range(int(x0//256),int(x1//256)+1);ty=range(int(y0//256),int(y1//256)+1)
    with ThreadPoolExecutor(8) as p: L=dict(zip([(a,b) for a in tx for b in ty],p.map(lambda t:tile(z,*t),[(a,b) for a in tx for b in ty])))
    im=np.zeros((len(ty)*256,len(tx)*256,3),np.uint8)
    for (a,b),v in L.items(): im[(b-ty[0])*256:(b-ty[0]+1)*256,(a-tx[0])*256:(a-tx[0]+1)*256]=v
    M=np.float32([[size/(x1-x0),0,-(x0-tx[0]*256)*size/(x1-x0)],[0,size/(y1-y0),-(y0-ty[0]*256)*size/(y1-y0)]])
    return cv2.warpAffine(im,M,(size,size),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
def resample(p,h,closed,step):
    p=np.asarray(p);h=np.asarray(h)
    if closed: p=np.vstack([p,p[:1]]);h=np.r_[h,h[:1]]
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; n=max(2,int(round(d[-1]/step))); s=np.linspace(0,d[-1],n+1)
    q=np.c_[np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])];w=np.interp(s,d,h)
    return (q[:-1],w[:-1]) if closed else (q,w)
def save_grid(name,g):
    lo,hi=float(g.min()),float(g.max()); sc=(hi-lo)/65535
    np.round((g-lo)/sc).astype('<u2').tofile(f'{OUT}/{name}'); return dict(file=name,min=lo,scale=sc)
INDEX=[]
for tid,t in T.items():
    mx,my,(iw,ih)=META[tid]; mpp=TR['_mpp'][tid]; w=TR[tid]
    cx,cy=iw/2,ih/2                                 # world origin = mosaic centre
    W=lambda p:(np.asarray(p,float)-[cx,cy])*mpp      # px -> metres, x east z south
    ways={}
    for n,v in w.items():
        p=W(v['pts']);h=np.array(v['hw'])
        ways[n]=[p,h,bool(v['closed'])]
    if tid=='pezael':
        base,_,_=ways['long']; bh=ways['long'][1]; k=cKDTree(base)
        for n in('full','club'):
            p,h,c=ways[n]; d,i=k.query(p); f=np.clip((9-d)/4,0,1)
            f=gaussian_filter1d(f,2,mode='wrap'); p=p*(1-f[:,None])+base[i]*f[:,None]; h=(3.9 if n=='full' else 5)*(1-f)+bh[i]*f
            p=np.c_[gaussian_filter1d(p[:,0],1.5,mode='wrap'),gaussian_filter1d(p[:,1],1.5,mode='wrap')]
            ways[n]=[p,h,c]
        for n,hh in(('esse',3.6),('conn',3.6),('infield',4),('chev',5.5),('pit',4.5)): ways[n][1][:]=hh
    if tid=='arad':
        # outer loop = full without the infield detour
        f,fh,_=ways['full']; o=ways['outer'][0]; i0=int(np.argmin(np.hypot(*(f-o[0]).T))); i1=int(np.argmin(np.hypot(*(f-o[-1]).T)))
        n=len(f); keep=[(i1+j)%n for j in range((i0-i1)%n+1)]
        p=np.vstack([f[keep],o[2:-2]]);h=np.r_[fh[keep],np.full(len(o)-4,5.2)]
        p,h=resample(p,h,1,2.0); p=np.c_[gaussian_filter1d(p[:,0],3,mode='wrap'),gaussian_filter1d(p[:,1],3,mode='wrap')]
        ways['outerloop']=[p,h,True]
        for n,hh in(('w1',4),('w2',3.5),('linkS',3.6),('linkM',3.6),('pit',4)): ways[n][1][:]=hh
    if tid=='motorcity':
        ways['main'][1][:]=np.clip(ways['main'][1],6,6.4); ways['pit'][1][:]=4.6; ways['cutA'][1][:]=4.5; ways['cutB'][1][:]=4
    st=W(t['start'])
    lay=[]
    for L in t['layouts']:
        p,h,c=ways[L['way']]; p,h=resample(p,np.minimum(h,7.2),1,2.0)
        s0=W(L['start']) if 'start' in L else st; i=int(np.argmin(np.hypot(*(p-s0).T))); p=np.roll(p,-i,0);h=np.roll(h,-i)
        p=np.c_[gaussian_filter1d(p[:,0],1.6,mode='wrap'),gaussian_filter1d(p[:,1],1.6,mode='wrap')]
        # curvature-adaptive smoothing: iron out tracing wobble on straights, leave corners alone
        for _ in range(2):
            tv=np.roll(p,-1,0)-np.roll(p,1,0); th=np.unwrap(np.arctan2(tv[:,1],tv[:,0])); kk=np.abs(gaussian_filter1d((np.roll(th,-1)-np.roll(th,1)+np.pi)%(2*np.pi)-np.pi,3,mode='wrap'))/4
            kk=gaussian_filter1d(kk,4,mode='wrap'); wv=np.clip((1/70-kk)/(1/70-1/220),0,1)[:,None]; wv=gaussian_filter1d(wv,4,axis=0,mode='wrap')
            hv=np.c_[gaussian_filter1d(p[:,0],9,mode='wrap'),gaussian_filter1d(p[:,1],9,mode='wrap')]; p=p*(1-wv)+hv*wv
        h=gaussian_filter1d(h,5,mode='wrap'); p,h=resample(p,h,1,2.0)
        ways['_'+L['id']]=[p,h,True]; ln=np.hypot(*(np.roll(p,-1,0)-p).T).sum()
        lay.append(dict(id=L['id'],name=L['name'],length=round(float(ln),1),pts=np.round(p,2).tolist(),hw=np.round(h,2).tolist()))
    # ---- near height grid
    allp=np.vstack([ways[n][0] for n in t['network']])
    x0,z0=np.floor((allp.min(0)-NEAR_MARGIN)/8)*8; x1,z1=np.ceil((allp.max(0)+NEAR_MARGIN)/8)*8
    nx,nz=int((x1-x0)/NEAR_STEP)+1,int((z1-z0)/NEAR_STEP)+1
    X,Zz=np.meshgrid(x0+np.arange(nx)*NEAR_STEP,z0+np.arange(nz)*NEAR_STEP)
    def geo(X,Zz):
        gx=mx+cx+X/mpp; gy=my+cy+Zz/mpp
        return np.degrees(np.arctan(np.sinh(np.pi*(1-2*gy/NW)))),gx/NW*360-180
    raw=dem(*geo(X,Zz)); base=gaussian_filter(raw,9/NEAR_STEP)
    broad=gaussian_filter(raw,30/NEAR_STEP)
    samp=lambda g,p:map_coordinates(g,[(p[:,1]-z0)/NEAR_STEP,(p[:,0]-x0)/NEAR_STEP],order=1,mode='nearest')
    # longitudinal road profiles, limited gradient
    cps=[];chs=[];cw=[];cb=[];ct=[]
    prof={}
    order=[ '_'+L['id'] for L in t['layouts']]+[n for n in t['network'] if n not in [L['way'] for L in t['layouts']]]
    for n in order:
        p,h,c=ways[n]; p,h=resample(p,h,c,2.0)
        e=.35*samp(base,p)+.65*samp(broad,p); md='wrap' if c else 'nearest'
        e=gaussian_filter1d(e,min(9,len(e)/6),mode=md)
        tg=np.gradient(p,axis=0); tg/=np.hypot(*tg.T)[:,None]
        th=np.unwrap(np.arctan2(tg[:,1],tg[:,0])); kp=gaussian_filter1d(np.gradient(th)/2,4,mode='nearest')
        bank=np.clip(kp*1.1,-.035,.035)               # up to 3.5 % superelevation
        cps.append(p);chs.append(e);cw.append(h);cb.append(bank);ct.append(tg); prof[n]=e
        if n.startswith('_'):
            g=np.diff(e)/2; print(tid,n,'len',round(len(p)*2),'elev',round(e.min(),1),round(e.max(),1),'grade %',round(g.min()*100,1),round(g.max()*100,1))
    P=np.vstack(cps);H=np.concatenate(chs);B=np.concatenate(cb);TG=np.vstack(ct);HW=np.concatenate(cw)
    kd=cKDTree(P); q=np.c_[X.ravel(),Zz.ravel()]; d,i=kd.query(q,k=10,distance_upper_bound=70)
    ok=np.isfinite(d); ii=np.where(ok,i,0); wt=np.where(ok,1/(np.where(ok,d,1)**2+4)**2,0); sw=wt.sum(1)+1e-12
    rel=q[:,None,:]-P[ii]; lat=TG[ii][...,0]*rel[...,1]-TG[ii][...,1]*rel[...,0]     # + = right of travel
    rh=((H[ii]-np.clip(lat,-9,9)*-0+np.clip(lat,-8,8)*-B[ii])*wt).sum(1)/sw
    edge=np.where(ok[:,0],d[:,0]-HW[ii[:,0]],1e3)
    f=1-np.clip((edge-3)/34,0,1); f=f*f*(3-2*f)
    G=(base.ravel()*(1-f)+rh*f).reshape(nz,nx)
    # runoff polygons / paddocks are levelled a little
    G2=gaussian_filter(G,3.2/NEAR_STEP); e2=edge.reshape(nz,nx); m=np.clip((e2+1)/14,0,1); Gm=gaussian_filter(G,8/NEAR_STEP)
    pm=np.zeros((nz,nx),np.float32)
    for kind,poly in t['polys']: cv2.fillPoly(pm,[np.round((W(poly)-[x0,z0])/NEAR_STEP).astype(np.int32)],1.0)
    pm=gaussian_filter(pm,2)
    G=G2*(1-pm*m)+Gm*pm*m
    near=save_grid(f'{tid}-near.bin',G); near.update(x0=float(x0),z0=float(z0),nx=nx,nz=nz,step=NEAR_STEP)
    rings={}
    for nm,(half,step),z,size in(('mid',MID,14,1024),('far',FAR,12,2048)):
        n=int(2*half/step)+1; a=-half+np.arange(n)*step; XX,ZZ=np.meshgrid(a,a); g=dem(*geo(XX,ZZ))
        if nm=='mid':
            g=gaussian_filter(g,.6)
            inside=(XX>x0+20)&(XX<x1-20)&(ZZ>z0+20)&(ZZ<z1-20)
            g[inside]=map_coordinates(G,[(ZZ[inside]-z0)/NEAR_STEP,(XX[inside]-x0)/NEAR_STEP],order=1)
        rings[nm]=save_grid(f'{tid}-{nm}.bin',g); rings[nm].update(x0=-half,z0=-half,nx=n,nz=n,step=step)
        im=s2(mx+cx,my+cy,half,mpp,z,size); cv2.imwrite(f'{OUT}/{tid}-{nm}.jpg',im,[cv2.IMWRITE_JPEG_QUALITY,86]); rings[nm]['tex']=f'{tid}-{nm}.jpg'
        cv2.imwrite(f'{CACHE}/{tid}-{nm}-view.jpg',im)
    # ---- OSM surroundings
    roads=[];bld=[]
    RW={'trunk':(10,1),'primary':(9,1),'secondary':(8,1),'tertiary':(7,1),'unclassified':(5.5,1),'residential':(6,1),'trunk_link':(6,1),'service':(4,1),'track':(3,0)}
    for e in ENV:
        g=e.get('geometry'); tg=e.get('tags',{})
        if not g or len(g)<2: continue
        q=np.array([gpx(a['lon'],a['lat']) for a in g]); p=(q-[mx+cx,my+cy])*mpp
        if np.abs(p).min(0).max()>2600: continue
        if tg.get('highway') in RW and np.abs(p[len(p)//2]).max()<2600:
            wd,pv=RW[tg['highway']]
            # skip public "ways" lying on top of our own asphalt
            if np.median(kd.query(p)[0])<9: continue
            roads.append(dict(w=wd,paved=pv,pts=np.round(p,1).tolist()))
        elif 'building' in tg and np.abs(p).max()<2600 and kd.query(p)[0].min()>12:
            bld.append(dict(pts=np.round(p[:-1],1).tolist(),h=3.2 if len(p)<9 else 4.5))
    def pt(v): return [round(float(a),2) for a in W(v)]
    data=dict(id=tid,name=t['name'],he=t['he'],en=t['en'],place=t['place'],opened=t['opened'],dir=t['dir'],
        lat=ll(mx+cx,my+cy)[1],lon=ll(mx+cx,my+cy)[0],near=near,mid=rings['mid'],far=rings['far'],layouts=lay,
        network=[dict(name=n,closed=ways[n][2],pts=np.round(resample(ways[n][0],ways[n][1],ways[n][2],3)[0],2).tolist(),hw=np.round(resample(ways[n][0],ways[n][1],ways[n][2],3)[1],2).tolist()) for n in t['network'] if n not in[L['way'] for L in t['layouts']]],
        polys=[dict(kind=k,pts=[pt(v) for v in p]) for k,p in t['polys']],
        boxes=[dict(x=pt(b[:2])[0],z=pt(b[:2])[1],w=round(b[2]*mpp,1),d=round(b[3]*mpp,1),h=b[4],rot=b[5],kind=b[6]) for b in t['boxes']],
        rows=[dict(a=pt(r[:2]),b=pt(r[2:4]),n=r[4],kind=r[5]) for r in t['rows']],
        groves=[dict(c=pt(g[:2]),r=round(g[2]*mpp,1),n=g[3],kind=g[4]) for g in t['groves']],scatter=t['scatter'],roads=roads,buildings=bld)
    json.dump(data,open(f'{OUT}/{tid}.json','w'),ensure_ascii=False,separators=(',',':'))
    print(tid,'grid',nx,nz,'near relief',round(float(G.max()-G.min()),1),'roads',len(roads),'buildings',len(bld),'json kB',os.path.getsize(f'{OUT}/{tid}.json')//1024)
    sh=cv2.normalize(np.clip(np.gradient(G)[0]+np.gradient(G)[1],-.6,.6),None,0,255,cv2.NORM_MINMAX).astype(np.uint8); cv2.imwrite(f'{CACHE}/{tid}-shade.png',sh)
    INDEX.append(tid)
