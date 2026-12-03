import {HEIGHT,NX,NY,WIDTH} from '../tunnel.js';
import {createGrid} from './field-coordinates.js';
import {FIELD_UNITS,queryField} from './flow-probe.js';

const metadata=Object.freeze({
  source:Object.freeze({kind:'live',id:'aerolab-mac'}),
  grid:createGrid({columns:NX,rows:NY,xMin:0,xMax:WIDTH,verticalMin:0,verticalMax:HEIGHT}),
  coordinateSystem:Object.freeze({horizontalAxis:'x',verticalAxis:'y',normalAxis:'z',planeOffset:0}),
  velocityAxes:Object.freeze(['x','y']),
  units:FIELD_UNITS,
});

/** @implements {import('./flow-probe.js').FieldProvider} */
export class LiveFieldProvider {
  #getTunnel;

  /** @param {()=>import('../tunnel.js').Tunnel|null|undefined} getTunnel */
  constructor(getTunnel) {
    if (typeof getTunnel!=='function') throw new TypeError('Se requiere un acceso al túnel activo');
    this.#getTunnel=getTunnel;
  }

  get metadata(){ return metadata; }

  query(x,vertical) {
    const tunnel=this.#getTunnel();
    return queryField(metadata,x,vertical,()=>{
      if (!tunnel) return 'no-data';
      if (!tunnel.isFluid(x,vertical)) return 'solid';
      const [u,v]=tunnel.velocity(x,vertical);
      return {x:u,y:v,z:null};
    },tunnel?.time??null);
  }
}
