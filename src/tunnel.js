import {Fluid} from './Fluid.js';
import {geometry,inside} from './geometry.js';
export const NX=160, NY=80, H=.1;
export const WIDTH=NX*H, HEIGHT=NY*H, STEP_CAP=.003;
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
  isFluid(x,y) {
    return x>=0 && x<WIDTH && y>=0 && y<HEIGHT &&
      this.f.s[(1+Math.floor(x/H))*this.f.numY+1+Math.floor(y/H)]===1;
  }
  segmentIsFluid(x,y,endX,endY) {
    if (!this.isFluid(x,y) || !this.isFluid(endX,endY)) return false;
    let i=Math.floor(x/H), j=Math.floor(y/H);
    const lastI=Math.floor(endX/H), lastJ=Math.floor(endY/H);
    const dx=endX-x, dy=endY-y, di=Math.sign(dx), dj=Math.sign(dy);
    const periodX=di ? H/Math.abs(dx) : Infinity;
    const periodY=dj ? H/Math.abs(dy) : Infinity;
    let nextX=di ? ((i+(di>0 ? 1 : 0))*H-x)/dx : Infinity;
    let nextY=dj ? ((j+(dj>0 ? 1 : 0))*H-y)/dy : Infinity;
    const fluid=(col,row)=>this.f.s[(col+1)*this.f.numY+row+1]===1;
    // Visit every crossed cell. At a corner, check both incident side cells.
    while (i!==lastI || j!==lastJ) {
      if (i!==lastI && j!==lastJ && Math.abs(nextX-nextY)<1e-12) {
        if (!fluid(i+di,j) || !fluid(i,j+dj)) return false;
        i+=di;
        j+=dj;
        nextX+=periodX;
        nextY+=periodY;
      } else if (j===lastJ || (i!==lastI && nextX<nextY)) {
        i+=di;
        nextX+=periodX;
      } else {
        j+=dj;
        nextY+=periodY;
      }
      if (!fluid(i,j)) return false;
    }
    return true;
  }
  timeStep(cap=1/60) {
    if (!(cap>0)) throw new RangeError('El paso físico debe ser positivo');
    const f=this.f;
    let maxU=0, maxV=0;
    for(let k=0;k<f.numCells;k++) {
      maxU=Math.max(maxU,Math.abs(f.u[k]));
      maxV=Math.max(maxV,Math.abs(f.v[k]));
    }
    // The maxima bound the sum even when the two faces are sampled at different indices.
    const peak=maxU+maxV;
    if (!Number.isFinite(peak)) throw Error('Campo no finito');
    return Math.min(cap,1/60,.65*H/peak);
  }
  step(cap=1/60) {
    const dt=this.timeStep(cap);
    const f=this.f;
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
