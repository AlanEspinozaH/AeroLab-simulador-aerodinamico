import {Fluid} from './Fluid.js';
import {geometry,inside} from './geometry.js';
export const NX=160, NY=80, H=.1;
export class Tunnel {
  constructor(kind='block', speed=4) {
    this.speed=speed;
    this.time=0;
    this.steps=0;
    this.shapes=geometry(kind);
    this.f=new Fluid(1.2,NX,NY,H);
    const f=this.f, n=f.numY;
    f.s.fill(1);
    f.u.fill(speed);
    for(let i=0;i<f.numX;i++) {
      for(let j=0;j<f.numY;j++) {
        const k=i*n+j;
        if(i===0 || j===0 || j===NY+1) f.s[k]=0;
        if(i>=1 && i<=NX && j>=1 && j<=NY &&
          this.shapes.some(poly=>inside(poly,(i-.5)*H,(j-.5)*H))) {
          f.s[k]=0;
          f.u[k]=f.u[k+n]=f.v[k]=f.v[k+1]=0;
        }
      }
    }
    for(let j=1;j<=NY;j++) f.m[j]=(j%8<2)?0:1;
  }
  velocity(x,y) {
    // Müller's array has one ghost cell before the physical origin.
    return [this.f.sampleField(x+H,y+H,0),this.f.sampleField(x+H,y+H,1)];
  }
  step(cap=1/60) {
    const f=this.f;
    let peak=this.speed;
    for(let k=0;k<f.numCells;k++) peak=Math.max(peak,Math.abs(f.u[k])+Math.abs(f.v[k]));
    if (!Number.isFinite(peak)) throw Error('Campo no finito');
    const dt=Math.min(cap,1/60,.65*H/peak);
    // Project after advection so the displayed field is the projected one.
    f.extrapolate();
    f.advectVel(dt);
    f.p.fill(0);
    f.solveIncompressibility(32,dt);
    f.extrapolate();
    f.advectSmoke(dt);
    this.time+=dt;
    this.steps++;
    return dt;
  }
}
