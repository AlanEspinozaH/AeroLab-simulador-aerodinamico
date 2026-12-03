import {H,NX,NY,STEP_CAP,Tunnel} from './tunnel.js';
import {centerU,centerV,rgb,SOLID_COLOR,SPEED_COLORS,SPEED_MAX} from './field.js';

export const COMPARISON_TIME=.6;
const DEFLECTOR_REGION={left:4.5,right:6.3,bottom:2.15,top:3.45};
export class TruckComparison {
  constructor(speed,target=COMPARISON_TIME) {
    this.b=new Tunnel('B',speed);
    this.c=new Tunnel('C',speed);
    this.target=target;
  }
  get time(){ return this.b.time; }
  get complete(){ return this.target-this.time<=1e-12; }
  advance(){
    if(this.complete) return;
    const cap=Math.min(STEP_CAP,this.target-this.time);
    const dt=Math.min(this.b.timeStep(cap),this.c.timeStep(cap));
    this.b.step(dt);
    this.c.step(dt);
  }
  metrics(){
    const b=this.b.f, c=this.c.f, n=b.numY;
    let sum=0, common=0, localSum=0, localCount=0, divB=0, divC=0, cellsB=0, cellsC=0;
    for(let i=1;i<=NX;i++) for(let j=1;j<=NY;j++) {
      const k=i*n+j;
      if(b.s[k]) {
        divB+=divergence(b,k,n)**2;
        cellsB++;
      }
      if(c.s[k]) {
        divC+=divergence(c,k,n)**2;
        cellsC++;
      }
      if(b.s[k] && c.s[k]) {
        const squared=(centerU(b,k)-centerU(c,k))**2+(centerV(b,k)-centerV(c,k))**2;
        sum+=squared;
        common++;
        const x=(i-.5)*H, y=(j-.5)*H, region=DEFLECTOR_REGION;
        if(x>=region.left && x<region.right && y>=region.bottom && y<region.top) {
          localSum+=squared;
          localCount++;
        }
      }
    }
    return {
      difference:Math.sqrt(sum/common),localDifference:Math.sqrt(localSum/localCount),common,
      divB:Math.sqrt(divB/cellsB),divC:Math.sqrt(divC/cellsC),
    };
  }
}

function divergence(f,k,n) {
  return (f.u[k+n]-f.u[k]+f.v[k+1]-f.v[k])/H;
}

const palette=SPEED_COLORS.map(rgb), solid=rgb(SOLID_COLOR);
export function drawSnapshot(canvas,tunnel) {
  canvas.width=NX;
  canvas.height=NY;
  const context=canvas.getContext('2d');
  const {f}=tunnel, image=context.createImageData(NX,NY);
  let clipped=0;
  for(let j=1;j<=NY;j++) for(let i=1;i<=NX;i++) {
    const k=i*f.numY+j;
    const pixel=4*((NY-j)*NX+i-1);
    image.data[pixel+3]=255;
    if(!f.s[k]) {
      image.data.set(solid,pixel);
      continue;
    }
    const speed=Math.hypot(centerU(f,k),centerV(f,k));
    if(speed>SPEED_MAX) clipped++;
    const position=Math.min(speed/SPEED_MAX,1)*(palette.length-1);
    const lower=Math.min(Math.floor(position),palette.length-2);
    const fraction=position-lower;
    for(let channel=0;channel<3;channel++) {
      const low=palette[lower][channel], high=palette[lower+1][channel];
      image.data[pixel+channel]=low+fraction*(high-low);
    }
  }
  context.putImageData(image,0,0);
  return clipped;
}
