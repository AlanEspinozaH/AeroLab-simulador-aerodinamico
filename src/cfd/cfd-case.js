import {CFDFieldProvider,CFD_VALIDITY} from '../probe/cfd-field-provider.js';
import {createGrid} from '../probe/field-coordinates.js';

const RAMP=[[13,32,67],[42,75,144],[22,132,174],[52,188,175],[207,229,108],[251,199,96],[234,104,76]];
const SOLID=[92,99,115], NO_DATA=[29,36,49];
export const CFD_RAMP_CSS=`linear-gradient(90deg,${RAMP.map(rgb=>`rgb(${rgb.join(' ')})`).join(',')})`;

export function decodeVelocity(buffer,cells) {
  if (buffer.byteLength!==12*cells) throw new RangeError('Tamaño incorrecto de velocity.bin');
  const view=new DataView(buffer);
  const field=new Float32Array(cells*3);
  for (let i=0;i<field.length;i++) field[i]=view.getFloat32(i*4,true);
  return field;
}

export function decodeCase(metadata,velocityBuffer,validityBuffer) {
  const {columns,rows}=createGrid(metadata.grid);
  const cells=columns*rows;
  const velocity=decodeVelocity(velocityBuffer,cells);
  if (validityBuffer.byteLength!==cells) throw new RangeError('Tamaño incorrecto de validity.bin');
  const validity=new Uint8Array(validityBuffer);
  return {metadata,velocity,validity,provider:new CFDFieldProvider(metadata,velocity,validity)};
}

async function resource(url,request,signal) {
  signal?.throwIfAborted();
  const response=await request(url,{signal});
  signal?.throwIfAborted();
  if (!response.ok) throw new Error(`${url.pathname.split('/').at(-1)} (HTTP ${response.status})`);
  return response;
}

export async function loadCfdCase(base,{request=fetch,signal}={}) {
  const get=name=>resource(new URL(name,base),request,signal);
  const metadata=await (await get('metadata.json')).json();
  signal?.throwIfAborted();
  if (metadata.source?.kind!=='cfd' || !Number.isFinite(metadata.displayMaxSpeed) ||
      !(metadata.displayMaxSpeed>0) || !(metadata.source.referenceSpeed>0) ||
      metadata.transform?.vehicleGlbFrame!=='scene' || !metadata.vehicleName) {
    throw new TypeError('El manifiesto carece de información científica o de registro del GLB');
  }
  const buffers=await Promise.all(['velocity.bin','validity.bin','vehicle.glb'].map(async name=>{
    const buffer=await (await get(name)).arrayBuffer();
    signal?.throwIfAborted();
    if (buffer.byteLength!==metadata.artifacts?.[name]?.bytes) throw new RangeError(`Tamaño incorrecto de ${name}`);
    return buffer;
  }));
  signal?.throwIfAborted();
  return {...decodeCase(metadata,buffers[0],buffers[1]),vehicleBuffer:buffers[2]};
}

// Row zero maps to v=0 (the ground edge). Invalid cells never read a velocity.
export function fieldPixels(velocity,validity,maxSpeed) {
  const pixels=new Uint8Array(4*validity.length);
  for (let i=0;i<validity.length;i++) {
    const offset=4*i;
    const flag=validity[i];
    if (flag===CFD_VALIDITY.VALID) {
      const speed=Math.hypot(velocity[3*i],velocity[3*i+1],velocity[3*i+2]);
      const level=Math.min(speed/maxSpeed,1)*(RAMP.length-1);
      const low=Math.min(Math.floor(level),RAMP.length-2);
      for (let channel=0;channel<3;channel++) {
        pixels[offset+channel]=Math.round(RAMP[low][channel]+(level-low)*(RAMP[low+1][channel]-RAMP[low][channel]));
      }
    } else if (flag===CFD_VALIDITY.SOLID) {
      pixels.set(SOLID,offset);
    } else {
      pixels.set(((i+Math.floor(i/7))%7<3) ? [40,48,63] : NO_DATA,offset);
    }
    pixels[offset+3]=255;
  }
  return pixels;
}
