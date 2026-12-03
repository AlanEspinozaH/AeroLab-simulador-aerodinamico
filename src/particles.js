import * as T from 'three';
import {HEIGHT,WIDTH,H} from './tunnel.js';

const CAPACITY=480, HISTORY=36;
export const DEFAULT_TRACERS=240;

function dynamicAttribute(array) {
  return new T.BufferAttribute(array,3).setUsage(T.DynamicDrawUsage);
}
// Passive markers, deterministic seeds, no influence on the MAC fields.
export class Particles {
  constructor() {
    this.count=DEFAULT_TRACERS;
    this.positions=new Float32Array(CAPACITY*3);
    this.history=new Float32Array(CAPACITY*HISTORY*2);
    this.head=new Uint8Array(CAPACITY);
    this.samples=new Uint8Array(CAPACITY);
    this.remaining=new Float32Array(CAPACITY);
    this.pointsGeometry=new T.BufferGeometry();
    this.pointsGeometry.setAttribute('position',dynamicAttribute(this.positions));
    const points=new T.Points(this.pointsGeometry,new T.PointsMaterial({
      color:0xe0fff7,size:2.4,sizeAttenuation:false,transparent:true,opacity:.94,depthWrite:false,
    }));
    points.renderOrder=3;
    points.frustumCulled=false;
    this.trailGeometry=new T.BufferGeometry();
    const length=CAPACITY*(HISTORY-1)*6;
    this.trailGeometry.setAttribute('position',dynamicAttribute(new Float32Array(length)));
    this.trailGeometry.setAttribute('color',dynamicAttribute(new Float32Array(length)));
    const trails=new T.LineSegments(this.trailGeometry,new T.LineBasicMaterial({
      vertexColors:true,transparent:true,opacity:.78,depthWrite:false,
    }));
    trails.renderOrder=2;
    trails.frustumCulled=false;
    this.colors=Array.from({length:HISTORY},(_,age)=>{
      const fade=new T.Color(0x426981);
      return new T.Color(0x97fbe8).lerp(fade,age/(HISTORY-1)).toArray();
    });
    this.object=new T.Group();
    this.object.add(trails,points);
  }
  random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }
  write(i,slot,x,y){
    const index=2*(i*HISTORY+slot);
    this.history[index]=this.positions[i*3]=x;
    this.history[index+1]=this.positions[i*3+1]=y;
    this.head[i]=slot;
  }
  spawn(t,i,initial){
    let x,y;
    do {
      x=Math.fround(initial ? this.random()*WIDTH : H*.25);
      y=Math.fround(H*.15+this.random()*(HEIGHT-H*.3));
    } while (!t.isFluid(x,y));
    this.write(i,0,x,y);
    this.samples[i]=1;
    this.remaining[i]=WIDTH/Math.max(t.speed,1)*(1.4+.65*this.random());
  }
  setDensity(count,t){
    const next=Math.min(CAPACITY,Math.max(0,count));
    for(let i=this.count;i<next;i++) this.spawn(t,i,false);
    this.count=next;
    this.updateGeometry();
  }
  reset(t){
    this.seed=17;
    for(let i=0;i<this.count;i++) this.spawn(t,i,true);
    this.updateGeometry();
  }
  advance(t,dt){
    for(let i=0;i<this.count;i++){
      const x=this.positions[3*i],y=this.positions[3*i+1];
      this.remaining[i]-=dt;
      const [u,v]=t.velocity(x,y);
      const midX=x+u*dt/2, midY=y+v*dt/2;
      if(this.remaining[i]>0 && t.segmentIsFluid(x,y,midX,midY)){
        const [midU,midV]=t.velocity(midX,midY);
        const endX=Math.fround(x+midU*dt), endY=Math.fround(y+midV*dt);
        if(t.segmentIsFluid(x,y,endX,endY)){
          this.write(i,(this.head[i]+1)%HISTORY,endX,endY);
          this.samples[i]=Math.min(this.samples[i]+1,HISTORY);
          continue;
        }
      }
      this.spawn(t,i,false);
    }
  }
  updateGeometry(){
    const p=this.trailGeometry.attributes.position, c=this.trailGeometry.attributes.color;
    let vertices=0;
    for(let i=0;i<this.count;i++){
      let slot=this.head[i];
      for(let age=1;age<this.samples[i];age++){
        const previous=(slot+HISTORY-1)%HISTORY;
        const index=2*(i*HISTORY+slot), prevIndex=2*(i*HISTORY+previous);
        p.setXYZ(vertices,this.history[index],this.history[index+1],0);
        c.setXYZ(vertices++,...this.colors[age-1]);
        p.setXYZ(vertices,this.history[prevIndex],this.history[prevIndex+1],0);
        c.setXYZ(vertices++,...this.colors[age]);
        slot=previous;
      }
    }
    this.pointsGeometry.setDrawRange(0,this.count);
    this.trailGeometry.setDrawRange(0,vertices);
    for (const [attribute,count] of [[p,vertices],[c,vertices],[this.pointsGeometry.attributes.position,this.count]]) {
      if (!count) continue;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,count*3);
      attribute.needsUpdate=true;
    }
  }
}
