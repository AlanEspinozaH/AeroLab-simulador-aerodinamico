import * as T from 'three';
import {NX,NY,H} from './tunnel.js';
// Passive markers, deterministic seeds, no influence on the MAC fields.
export class Particles {
  constructor() {
    this.positions=new Float32Array(700*3);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(this.positions,3));
    this.object=new T.Points(geo,new T.PointsMaterial({color:0xa7ffe5,size:.033}));
    this.object.frustumCulled=false;
  }
  random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }
  fluid(t,x,y){
    if(x<0||y<0||x>=NX*H||y>=NY*H)return false;
    return t.f.s[(1+Math.floor(x/H))*t.f.numY+1+Math.floor(y/H)]===1;
  }
  reset(t){
    this.seed=17;
    for(let k=0;k<this.positions.length;k+=3){
      let x,y;
      do {x=this.random()*NX*H;y=this.random()*NY*H;} while(!this.fluid(t,x,y));
      this.positions.set([x,y,.01],k);
    }
    this.object.geometry.attributes.position.needsUpdate=true;
  }
  advance(t,dt){
    for(let k=0;k<this.positions.length;k+=3){
      const x=this.positions[k],y=this.positions[k+1];
      const [u,v]=t.velocity(x,y);
      const xx=x+u*dt, yy=y+v*dt;
      if(this.fluid(t,xx,yy)&&this.fluid(t,(x+xx)/2,(y+yy)/2)){
        this.positions[k]=xx;this.positions[k+1]=yy;
      } else {
        this.positions[k]=.025;this.positions[k+1]=this.random()*NY*H;
      }
    }
    this.object.geometry.attributes.position.needsUpdate=true;
  }
}
