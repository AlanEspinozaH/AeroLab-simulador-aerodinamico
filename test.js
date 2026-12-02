import assert from 'node:assert/strict';
import {Tunnel,H,NX,NY} from './src/tunnel.js';
import {performance} from 'node:perf_hooks';
const results={};
for(const kind of ['empty','circle','block','A','B','C']) {
  const t=new Tunnel(kind), start=performance.now();
  for(let n=0;n<100;n++) t.step();
  const ms=(performance.now()-start)/100;
  const f=t.f, stride=f.numY;
  for(const field of [f.u,f.v,f.m,f.p]) assert(field.every(Number.isFinite));
  let solid=0, maxNormal=0, maxV=0, residual=0, cells=0;
  for(let i=1;i<=NX;i++) for(let j=1;j<=NY;j++) {
    const k=i*stride+j;
    if(!f.s[k]) {
      solid++;
      maxNormal=Math.max(maxNormal,...[f.u[k],f.u[k+stride],f.v[k],f.v[k+1]].map(Math.abs));
    } else {
      maxV=Math.max(maxV,Math.abs(f.v[k]));
      residual+=((f.u[k+stride]-f.u[k]+f.v[k+1]-f.v[k])/H)**2;
      cells++;
      if(kind==='empty') assert.equal(f.u[k],4);
    }
  }
  assert.equal(maxNormal,0);
  assert(Math.sqrt(residual/cells)<0.1);
  if(kind==='block') assert.equal(solid,360);
  if(kind==='empty') assert.equal(maxV,0);
  else assert(maxV>.1);
  results[kind]=t;
  console.log(kind,JSON.stringify({solid,maxNormal,maxV,rmsDiv:Math.sqrt(residual/cells),ms,steps:t.steps,time:t.time}));
}
const repeat=new Tunnel('block');
for(let n=0;n<100;n++) repeat.step();
for(const key of ['u','v','m','p']) assert.deepEqual(repeat.f[key],results.block.f[key]);
// Compare B and C at identical physical time using the same conservative fixed dt.
for(const kind of ['B','C']) {
  const t=new Tunnel(kind);
  for(let i=0;i<100;i++) t.step(.003);
  results[kind]=t;
}
const b=results.B,c=results.C;
assert.equal(b.time,c.time);
let delta=0, count=0;
for(let i=1;i<=NX;i++) for(let j=1;j<=NY;j++) {
  const k=i*b.f.numY+j;
  if(b.f.s[k] && c.f.s[k]) {
    const x=(i-.5)*H,y=(j-.5)*H;
    const [u,v]=b.velocity(x,y),[w,z]=c.velocity(x,y);
    delta+=(u-w)**2+(v-z)**2; count++;
  }
}
assert(delta>0);
console.log('B/C t=',b.time,'RMS diferencia vectorial (m/s)',Math.sqrt(delta/count));

function occupancy(kind,x,y) {
  const f=results[kind].f;
  return f.s[(1+Math.floor(x/H))*f.numY+1+Math.floor(y/H)];
}
for(const kind of ['A','B','C']) {
  assert.equal(occupancy(kind,5.15,1.65),0); // cabina
  assert.equal(occupancy(kind,5.35,3.05),0); // voladizo
  assert.equal(occupancy(kind,4.85,.25),1); // rueda lateral fuera del corte
}
assert.equal(occupancy('A',7.55,2.55),1);
assert.equal(occupancy('B',7.55,2.55),0);
assert.equal(occupancy('B',5.55,2.55),1);
assert.equal(occupancy('C',5.55,2.55),0);
console.log('Puntos interiores, exteriores, voladizo y cuña: OK');

// New profiles: identical initial state, wind speed and physical time.
for(const kind of ['triangle','wedge','airfoil','sports']) {
  const t=new Tunnel(kind,4);for(let i=0;i<100;i++) t.step(.003);
  const f=t.f,n=f.numY;let solid=0,sum=0,c=0,normal=0;
  for(let i=1;i<=NX;i++) for(let j=1;j<=NY;j++) {
    const k=i*n+j;
    if(!f.s[k]) {solid++;normal=Math.max(normal,...[f.u[k],f.u[k+n],f.v[k],f.v[k+1]].map(Math.abs));}
    else {sum+=((f.u[k+n]-f.u[k]+f.v[k+1]-f.v[k])/H)**2;c++;}
  }
  assert(solid>0);assert.equal(normal,0);assert(Math.sqrt(sum/c)<.1);
  assert([f.u,f.v,f.m,f.p].every(a=>a.every(Number.isFinite)));
  assert(Math.abs(t.time-.3)<1e-9);
  console.log(kind,JSON.stringify({solid,rms:Math.sqrt(sum/c),normal,time:t.time}));
}
