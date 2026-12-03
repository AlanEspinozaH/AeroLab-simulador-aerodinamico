import assert from 'node:assert/strict';
import {Group,Raycaster,Vector3} from 'three';
import {Tunnel,H,NX,NY,STEP_CAP} from './src/tunnel.js';
import {inside} from './src/geometry.js';
import {Particles} from './src/particles.js';
import {COMPARISON_TIME,TruckComparison} from './src/experiment.js';
import {buildModel,disposeModel} from './src/models.js';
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
// Compare B and C with the same adaptive step and a shared stopping time.
const shortComparison=new TruckComparison(4,.3);
while(!shortComparison.complete) shortComparison.advance();
results.B=shortComparison.b;
results.C=shortComparison.c;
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
assert(Math.abs(b.time-.3)<1e-12);
assert(Math.abs(shortComparison.metrics().difference-Math.sqrt(delta/count))<1e-12);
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

for (const kind of ['empty','circle','block','triangle','wedge','airfoil','sports','A','B','C']) {
  const t=new Tunnel(kind);
  for (let i=0;i<NX;i++) for (let j=0;j<NY;j++) {
    const x=(i+.5)*H, y=(j+.5)*H;
    assert.equal(t.isFluid(x,y),!t.shapes.some(poly=>inside(poly,x,y)),`${kind} (${i}, ${j})`);
  }
  const group=new Group();
  buildModel(group,t.shapes,kind);
  group.updateMatrixWorld(true);
  const ray=new Raycaster(new Vector3(),new Vector3(1,0,0));
  for (const y of [.31,.67,1.471,1.87,2.571,3.051,3.319,4.143]) for (let i=0;i<70;i++) {
    const x=.035+.191*i;
    ray.ray.origin.set(x,y,0);
    const surfaces=new Map();
    for (const {object,distance} of ray.intersectObject(group)) {
      const surface=surfaces.get(object);
      if (!surface) surfaces.set(object,{distance,count:1});
      else if (distance-surface.distance>1e-6) {
        surface.distance=distance;
        surface.count++;
      }
    }
    const meshContainsPoint=[...surfaces.values()].some(({count})=>count%2===1);
    assert.equal(meshContainsPoint,t.shapes.some(poly=>inside(poly,x,y)),`${kind} z=0 (${x}, ${y})`);
  }
  const materials=new Set(group.children.map(mesh=>mesh.material));
  let releasedGeometries=0, releasedMaterials=0;
  for(const mesh of group.children) mesh.geometry.addEventListener('dispose',()=>releasedGeometries++);
  for(const material of materials) material.addEventListener('dispose',()=>releasedMaterials++);
  const meshCount=group.children.length;
  disposeModel(group);
  assert.equal(group.children.length,0);
  assert.equal(releasedGeometries,meshCount);
  assert.equal(releasedMaterials,materials.size);
}
for (const speed of [2,8]) {
  for (const kind of ['empty','C']) {
    const t=new Tunnel(kind,speed);
    for (let step=0;step<100;step++) assert(t.step(STEP_CAP)<=STEP_CAP);
    const {u,v,p,m,numY:n}=t.f;
    assert([u,v,p,m].every(field=>field.every(Number.isFinite)));
    for (let j=1;j<=NY;j++) assert.equal(u[n+j],speed);
    for (let i=1;i<=NX;i++) {
      assert.equal(v[i*n+1],0);
      assert.equal(v[i*n+NY+1],0);
    }
    if (kind==='empty') {
      assert(u.every(value=>value===speed));
      assert(v.every(value=>value===0));
    }
  }
}
const cfl=new Tunnel('empty');
cfl.f.u[20*cfl.f.numY+20]=50;
cfl.f.v[40*cfl.f.numY+40]=50;
assert.equal(cfl.step(),.65*H/100);
assert.throws(()=>cfl.step(0),RangeError);
const block=results.block;
assert(!block.segmentIsFluid(5.5,4,15,4)); // Both endpoints and the midpoint are fluid.
assert(!block.segmentIsFluid(5.95,3.05,6.05,2.95)); // Contact at the solid cell corner.
assert(block.segmentIsFluid(5.5,2.9,15,2.9));
assert(!block.segmentIsFluid(1,1,-.1,1));
console.log('Entrada y paredes, CFL, máscaras, sección de las mallas, liberación y segmentos: OK');

const tracers=new Particles();
tracers.reset(block);
const seedPositions=tracers.positions.slice();
for (let i=0;i<55;i++) tracers.advance(block,STEP_CAP);
tracers.updateGeometry();
const trail=tracers.trailGeometry.attributes.position;
const vertexCount=tracers.trailGeometry.drawRange.count;
assert(vertexCount>0);
for (let i=0;i<vertexCount;i+=2) {
  assert(block.segmentIsFluid(trail.getX(i),trail.getY(i),trail.getX(i+1),trail.getY(i+1)));
  assert(Math.hypot(trail.getX(i)-trail.getX(i+1),trail.getY(i)-trail.getY(i+1))<H);
}
tracers.reset(block);
assert.deepEqual(tracers.positions,seedPositions);
assert.equal(tracers.trailGeometry.drawRange.count,0);
const empty=new Tunnel('empty');
tracers.reset(empty);
tracers.setDensity(60,empty);
tracers.positions.set([1,1,0]);
tracers.positions.set([15.999,2,0],3);
tracers.advance(empty,STEP_CAP);
assert(Math.abs(tracers.positions[0]-(1+4*STEP_CAP))<1e-6);
assert.equal(tracers.positions[1],1);
assert(tracers.positions[3]<H);
assert.equal(tracers.samples[1],1);
tracers.setDensity(480,empty);
assert.equal(tracers.pointsGeometry.drawRange.count,480);
console.log('Integración, reinyección, densidad y estelas de trazadores: OK');

for (const speed of [4,8]) {
  const run=new TruckComparison(speed);
  let adapted=false;
  while(!run.complete) {
    const previous=run.time;
    run.advance();
    assert.equal(run.b.time,run.c.time);
    assert.equal(run.b.steps,run.c.steps);
    if(!run.complete && run.time-previous<STEP_CAP-1e-12) adapted=true;
  }
  if(speed===8) assert(adapted);
  assert(Math.abs(run.time-COMPARISON_TIME)<1e-12);
  const metrics=run.metrics();
  assert(Object.values(metrics).every(Number.isFinite));
  assert.equal(metrics.common,NX*NY-1422);
  assert(metrics.difference>0 && metrics.localDifference>metrics.difference);
  assert(metrics.divB<.1 && metrics.divC<.1);
  console.log(`Comparación B/C a ${speed} m/s`,JSON.stringify({time:run.time,steps:run.b.steps,...metrics}));
}

await import('./tests/flow-probe.test.js');
await import('./tests/probe-raycast.test.js');
await import('./tests/ar.test.js');
await import('./tests/cfd-viewer.test.js');
