"""The buildings of Putrajaya for the map, in their true shapes and heights.

Run in an empty folder, then cut the result into tiles:
  pip install overturemaps rasterio shapely pyproj scipy
  python3 <repo>/scripts/map/buildings.py
  npm i geojson-vt@4 vt-pbf@3 && cp <repo>/scripts/map/tiles.mjs . && node tiles.mjs <repo>/public/map

Shapes: OpenStreetMap; houses it lacks: Overture (Microsoft, Google).
Heights, first that is known: FIX and CAP below, OpenStreetMap, floors, Google Open Buildings 2.5D Temporal
(satellite, 2023, no higher than 100 m, a tenth too high here), a guess by kind. They are estimates, not a survey.
Needs about 2.5 GB for the satellite tiles. Both apps draw the same tiles from wawasanhub.vercel.app/map.
"""
import warnings;warnings.filterwarnings("ignore")
import os,subprocess,sys
import json,math,re,glob,numpy as np,rasterio
from rasterio.features import geometry_mask,shapes as rshapes
from rasterio.windows import from_bounds
from pyproj import Transformer
from shapely.geometry import Polygon,MultiPolygon,Point,box,shape,mapping
from shapely.ops import unary_union,transform,linemerge,polygonize
from shapely.strtree import STRtree
from shapely import affinity
W=Transformer.from_crs(4326,32647,always_xy=True).transform;G=Transformer.from_crs(32647,4326,always_xy=True).transform
DL='''import math,subprocess,json,time
z=14;n=2**z
X=lambda l:int((l+180)/360*n);Y=lambda a:int((1-math.asinh(math.tan(math.radians(a)))/math.pi)/2*n)
lon=lambda x:x/n*360-180;lat=lambda y:math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n))))
x0,x1,y0,y1=X(101.645),X(101.742),Y(2.985),Y(2.872)
R=[lon(x0),lat(y1+1),lon(x1+1),lat(y0)];json.dump({'bbox':R,'tiles':[x0,x1,y0,y1]},open('area.json','w'));print(R,(x1-x0+1)*(y1-y0+1))
b=f'({R[1]},{R[0]},{R[3]},{R[2]})'
q='[out:json][timeout:160];('+''.join(f'{t}["{k}"]{b};' for t in('way','relation') for k in('building','building:part'))+');out tags geom;'
for i in range(5):
  for h in('overpass.kumi.systems','overpass-api.de'):
    subprocess.run(['curl','-sS','-m','170','--data-urlencode','data='+q,'-o','osm.json',f'https://{h}/api/interpreter'])
    try:print(len(json.load(open('osm.json'))['elements']));raise SystemExit
    except ValueError:time.sleep(8)
'''
GET='''import json,subprocess,os
m=json.load(open('man.json'));x0,y0,x1,y1=793502,318115,805711,330317;L=[]
for t in m['tilesets']:
  for s in t['sources']:
    a,d=s['affineTransform'],s['dimensions'];l=a['translateX'];T=a['translateY'];r=l+d['width']*.5;b=T-d['height']*.5
    if l<x1 and r>x0 and b<y1 and T>y0:L.append(s['uris'][0])
print(m['uriPrefix'],L)
for i,u in enumerate(L):
  url=(m['uriPrefix']+u).replace('gs://','https://storage.googleapis.com/');subprocess.run(['curl','-sS','-m','200','-o',f'h{i}.tif',url]);print(os.path.getsize(f'h{i}.tif'))
'''

def download():
  subprocess.run([sys.executable,'-c',DL],check=True);subprocess.run(['overturemaps','download','--bbox='+','.join(map(str,json.load(open('area.json'))['bbox'])),'-f','geojson','--type=building','-o','ob.geojson'],check=True)
  subprocess.run(['curl','-sS','-o','man.json','https://storage.googleapis.com/open-buildings-temporal-data/v1/manifests/31_EPSG_32647_2023_06_30.json'],check=True)
  subprocess.run([sys.executable,'-c',GET],check=True)
if not os.path.exists('h0.tif'):download()
fs=[rasterio.open(f) for f in sorted(glob.glob('h*.tif'))]
def num(t,k):
  m=re.match(r'\s*([0-9.]+)',t.get(k,''));return float(m[1]) if m else None
def geom(x):
  def L(g):return [W(p['lon'],p['lat']) for p in g if p]
  try:
    if 'geometry' in x:p=Polygon(L(x['geometry']))
    else:
      o=unary_union([*polygonize(linemerge([L(m['geometry']) for m in x['members'] if m.get('geometry') and m['role']!='inner']))]) if x.get('members') else None
      if o is None or o.is_empty:return None
      i=[*polygonize(unary_union([shape({'type':'LineString','coordinates':L(m['geometry'])}) for m in x['members'] if m.get('geometry') and m['role']=='inner']))]
      p=o.difference(unary_union(i)) if i else o
    p=p.buffer(0);return p if p.area>3 else None
  except Exception:return None
def raster(p,pad=0):
  for f in fs:
    b=f.bounds;q=p.bounds
    if b.left<=q[0]-pad and b.right>=q[2]+pad and b.bottom<=q[1]-pad and b.top>=q[3]+pad:
      w=from_bounds(q[0]-pad,q[1]-pad,q[2]+pad,q[3]+pad,f.transform).round_offsets(op='floor').round_lengths(op='ceil');a=f.read([2,3],window=w);t=f.window_transform(w);return a[0],a[1],t,~geometry_mask([p],a.shape[1:],t)
def sat(p):
  r=raster(p)
  if r is None or r[3].sum()<12:return None
  h,s,_,g=r;k=g&(s>.45)
  if k.sum()<max(12,.2*g.sum()):return None
  return float(np.percentile(h[k],60))
osm=[x for x in json.load(open('osm.json'))['elements']]
import sys,time
OUT=[];hh=lambda v:round(v*2)/2
def add(p,b,t,**k):
  for q in(p.geoms if hasattr(p,'geoms') else [p]):
    if q.geom_type=='Polygon' and q.area>1 and t>b:OUT.append((q,hh(b) if b else 0,hh(t),k))
def height(t,p):
  h=num(t,'height')
  if h:return h
  l=num(t,'building:levels');s=sat(p) if p.area>40 else None
  if l and l>=1:
    r=3.3 if t.get('building') in('apartments','residential','house','terrace','semidetached_house','detached') else 3.9
    return l*r+1
  if s:return max(3.5,s*.9)
  return {'house':7,'terrace':7,'semidetached_house':7,'detached':7,'residential':7,'apartments':16,'roof':4,'shed':3,'hut':3,'garage':3,'school':10,'mosque':9}.get(t.get('building') or '',4 if p.area<400 else 6)
def roof(p,b,h,s,q):
  n=max(4,min(14,round(q/1.5)));c=p.centroid
  if h-q>b:add(p,b,h-q)
  for i in range(n):
    u=(i+.5)/n;k=math.sqrt(1-u*u) if s in('dome','onion','round') else 1-u
    if s in('hipped','gabled'):
      e=p.minimum_rotated_rectangle;m=min(math.dist(*e.exterior.coords[:2]),math.dist(*e.exterior.coords[1:3]));r=p.buffer(-m/2*u,join_style=2)
    else:r=affinity.scale(p,k,k,origin=c)
    if not r.is_empty:add(r,h-q+q*i/n,h-q+q*(i+1)/n)
def zones(p,known=None):
  """A large building of several heights: the satellite's own steps, drawn within the outline."""
  r=raster(p)
  if r is None:return None
  h,s,t,g=r;v=h*.9;k=g&(s>.4)
  if k.sum()<400:return None
  lo,hi=np.percentile(v[k],[12,92])
  if hi-lo<10 or hi<16:return None
  from scipy.ndimage import gaussian_filter,median_filter
  w=gaussian_filter(k.astype(float),3)+1e-6;v=gaussian_filter(np.where(k,v,0),3)/w
  base=max(4,lo);out=[(p,0,base)];n=3 if hi-lo>25 else 2;prev=base
  for i in range(1,n+1):
    cut=lo+(hi-lo)*(i-.5)/n;top=lo+(hi-lo)*i/n;m=((v>cut)&g).astype('uint8');Q=[shape(a) for a,z in rshapes(m,mask=m>0,transform=t)]
    Q=[q.buffer(3,join_style=2).buffer(-5,join_style=2).buffer(2,join_style=2).simplify(2.2).buffer(0) for q in Q if q.area>120]
    u=unary_union([q for q in Q if q.area>100]).intersection(p) if Q else None
    if u is None or u.is_empty:continue
    low=out[-1][0].difference(u)
    if low.buffer(-6).area<120:u=out[-1][0]
    out.append((u,prev,top));prev=top
  if known:
    k=known/prev;out=[(a,b*k,c*k) for a,b,c in out]
  return out if any(a.area<p.area*.97 for a,_,_ in out) else None
def tiers(p):
  # The minaret of the Putra mosque: five tiers, each smaller than the one below, 116 m (New Straits Times, 22 Sep 2018).
  c=p.centroid;return [(affinity.scale(p,k,k,origin=c),b,t) for k,b,t in((1,0,42),(.84,42,64),(.68,64,82),(.52,82,95))]+[(affinity.scale(p,.4,.4,origin=c),95,116,'pyramidal',16)]
def perdana(p,t):
  # Six storeys and a large dome in the middle with smaller ones around it (penang-traveltips.com, Wikipedia).
  if t['building']=='tower':return(52,'dome',14) if p.area>250 else(37,'dome',5)
  if p.area>1500:return(30,'hipped',6)
  if t['building']=='roof':return(30,'hipped',5)
  return(25,)
FIX={265385276:tiers,265385275:lambda p:[],1289822171:lambda p:[(p,0,171.8)]}
def justice(p,t):
  # The towers with a dome of the Palace of Justice.
  s=(sat(p) or 30)*.8;r=p.area/p.minimum_rotated_rectangle.area
  return (s,'dome',math.sqrt(p.area)*.5) if p.area<1600 and .74<r<.83 else (s,)
def onhill(p,t):
  # It stands on a hill, which the satellite counts as building.
  return (max(4,(sat(p) or 12)*.55),)
CAP=[(Point(*W(101.6874,2.9171)),110,justice),(Point(*W(101.6771,2.8948)),175,onhill),(Point(*W(101.68925,2.93585)),120,lambda p,t:(num(t,'height') or 8,)),(Point(*W(101.69232,2.93869)),118,perdana)]
def pjh(p):
  # Twelve storeys with lower wings on the side of the roundabout (pjh.com.my, and the satellite).
  top=12*3.9+1;r=raster(p,60);a=p.buffer(55);h,s_,t,_=r
  m=((s_>.45)&(h>12)).astype('uint8');Q=[shape(g).buffer(2,join_style=2).buffer(-2,join_style=2).simplify(2) for g,z in rshapes(m,mask=m>0,transform=t)]
  c=p.centroid;w=[q for g in Q for q in getattr(g.intersection(a).difference(p.buffer(1)).buffer(-3).buffer(3,join_style=2),'geoms',[g.intersection(a).difference(p.buffer(1)).buffer(-3).buffer(3,join_style=2)]) if q.area>150 and q.distance(p)<6 and q.centroid.x>c.x-25]
  PJH.extend(w);return[(p,0,top)]+[(q.simplify(1.5),0,max(12,(sat(q) or 30)*.54)) for q in w]
PJH=[];FIX[449232682]=pjh
# The floor of the Putra mosque, between the hall and the arcades: with it the map knows all of them as one building.
add(unary_union([geom(x) for x in osm if x['id'] in(265385281,265385283,265385290,265385294)]).convex_hull.buffer(9),0,4)
T0=time.time();L=[(x,geom(x)) for x in osm];L=[(x,p) for x,p in L if p is not None]
parts=[(x,p) for x,p in L if 'building:part' in x['tags']];PT=STRtree([p for _,p in parts]);st=dict(part=0,tag=0,zone=0,sat=0,guess=0,ml=0,hid=0);B=[]
for x,p in L:
  t=x['tags']
  if 'building' in t and t['building']!='no':
    B.append(p)
    if 'building:part' not in t:
      I=[parts[i][1] for i in PT.query(p) if parts[i][1].representative_point().within(p)]
      if I and not num(t,'height') and unary_union(I).intersection(p).area>.6*p.area:st['hid']+=1;continue
      if I and not num(t,'height') and not num(t,'building:levels'):add(p,0,5);st['part']+=1;continue
  if x['id'] in FIX:
    for a in FIX[x['id']](p):add(*a[:3]) if len(a)==3 else roof(*a)
    st['fix']=st.get('fix',0)+1;continue
  near=None if num(t,'height') or 'building:part' in t else next((c for c in CAP if p.centroid.distance(c[0])<c[1]),None)
  if near:
    k=near[2](p,t);st['fix']=st.get('fix',0)+1
    if k[2:]:roof(p,0,k[0],k[1],k[2])
    else:add(p,0,k[0])
    continue
  h=height(t,p);b=num(t,'min_height') or (num(t,'building:min_level') or 0)*3.9;s=t.get('roof:shape');q=num(t,'roof:height')
  if s in('dome','onion','round','pyramidal','hipped','gabled'):
    w=math.sqrt(p.area);q=min(q or w*({'dome':.5,'onion':.6}.get(s,.25)),h*.7);roof(p,b,h,s,q);st['part']+=1;continue
  z=zones(p,h if num(t,'building:levels') else None) if p.area>1200 and not num(t,'height') and 'building:part' not in t else None
  if z:
    for a in z:add(*a)
    st['zone']+=1;continue
  add(p,b,h);st['tag' if num(t,'height') or num(t,'building:levels') else 'sat' if p.area>40 and sat(p) else 'guess']+=1
B+=PJH;BT=STRtree(B)
for f in json.load(open('ob.geojson'))['features']:
  r=f['properties']['sources'][0]['dataset']
  if r=='OpenStreetMap':continue
  p=transform(W,shape(f['geometry'])).buffer(0)
  if p.area<25 or any(B[i].intersection(p).area>.15*p.area for i in BT.query(p)):continue
  s=sat(p);r=raster(p)
  if not s and (r is None or np.median(r[1][r[3]] if r[3].any() else [0])<.25):continue
  z=zones(p) if p.area>1200 else None
  for a in z or [(p,0,max(3.5,(s or 5)*.9))]:add(*a)
  st['ml']+=1
F=[]
for p,b,h,k in OUT:
  q=p.simplify(.25)
  if q.geom_type!='Polygon' or q.is_empty:q=p
  F.append({'type':'Feature','properties':{'render_height':h,**({'render_min_height':b} if b else {})},'geometry':{'type':'Polygon','coordinates':[[[round(c,7) for c in G(*a[:2])] for a in r.coords] for r in(q.exterior,*q.interiors)]}})
json.dump({'type':'FeatureCollection','features':F},open('putrajaya.geojson','w'),separators=(',',':'));print(st,len(F),round(time.time()-T0),'s')
