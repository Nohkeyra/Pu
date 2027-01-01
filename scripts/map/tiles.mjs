// Cuts putrajaya.geojson of buildings.py into vector tiles; see there.
import fs from'fs';import gv from'geojson-vt';import vp from'vt-pbf';import zlib from'zlib';
const a=JSON.parse(fs.readFileSync('area.json')).tiles,[x0,x1,y0,y1]=a,g=JSON.parse(fs.readFileSync('putrajaya.geojson'));
const out=process.argv[2];fs.rmSync(out,{recursive:true,force:true});
const area=f=>{const r=f.geometry.coordinates[0];let s=0;for(let i=1;i<r.length;i++)s+=(r[i-1][0]-r[0][0])*(r[i][1]-r[0][1])-(r[i][0]-r[0][0])*(r[i-1][1]-r[0][1]);return Math.abs(s/2)*111320**2};
let n=0,b=0,gz=0,big=0;
for(const z of[13,14,15]){
 const fs2=z==13?g.features.filter(f=>area(f)>350):g.features;
 const ix=gv({type:'FeatureCollection',features:fs2},{maxZoom:z,indexMaxZoom:z,indexMaxPoints:0,tolerance:z==15?1:2,buffer:32,extent:4096});
 const k=2**(z-14),X0=Math.floor(x0*k),X1=Math.ceil((x1+1)*k)-1,Y0=Math.floor(y0*k),Y1=Math.ceil((y1+1)*k)-1;
 for(let x=X0;x<=X1;x++)for(let y=Y0;y<=Y1;y++){const t=ix.getTile(z,x,y);const d=t&&t.features.length?Buffer.from(vp.fromGeojsonVt({building:t},{version:2,extent:4096})):Buffer.alloc(0);fs.mkdirSync(`${out}/${z}/${x}`,{recursive:true});fs.writeFileSync(`${out}/${z}/${x}/${y}.pbf`,d);n++;b+=d.length;const q=zlib.gzipSync(d).length;gz+=q;big=Math.max(big,q)}
}
console.log(n,'tiles raw',b,'gz',gz,'biggest gz',big);
