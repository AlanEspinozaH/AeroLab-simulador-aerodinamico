import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {DoubleSide,Mesh,MeshBasicMaterial,OrthographicCamera,PlaneGeometry} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {checkVehicleBounds} from '../src/cfd/cfd-scene-content.js';
import {decodeCase,decodeVelocity,fieldPixels,loadCfdCase} from '../src/cfd/cfd-case.js';
import {cfdPointToScene,cellCenter} from '../src/probe/field-coordinates.js';
import {raycastProbe} from '../src/probe/probe-raycast.js';

const binary=values=>{
  const buffer=new ArrayBuffer(values.length*4);
  const view=new DataView(buffer);
  values.forEach((value,i)=>view.setFloat32(i*4,value,true));
  return buffer;
};
const fixture={
  schemaVersion:1, grid:{columns:2,rows:2,xMin:-2,xMax:2,verticalMin:-1,verticalMax:1},
  coordinateSystem:{horizontalAxis:'x',verticalAxis:'z',normalAxis:'y',planeOffset:.25},
  units:{position:'m',velocity:'m/s'}, source:{kind:'synthetic',id:'fixture'},
};
const vectors=[3,-12,4,0,0,0,9,2,8,35,5,10];
const mask=new Uint8Array([1,1,2,0]);
const assetRoot=new URL('../public/cfd/drivaerml/run_1/',import.meta.url);

test('CFD binario decodifica Float32 little-endian y conserva el orden XYZ',()=>{
  assert.deepEqual([...decodeVelocity(binary(vectors),4)],vectors);
  assert.equal(decodeVelocity(Uint8Array.from([0,0,128,63,0,0,32,192,0,0,0,64]).buffer,1)[1],-2.5);
});

test('CFD binario rechaza tamaños inconsistentes, incluida la máscara',()=>{
  assert.throws(()=>decodeVelocity(new ArrayBuffer(11),1),/velocity/);
  assert.throws(()=>decodeCase(fixture,binary(vectors),new ArrayBuffer(3)),/validity/);
});

test('CFD textura conserva filas X contiguas, Z creciente y colores separados para inválidos',()=>{
  const texture=fieldPixels(vectors,mask,60);
  const texel=(column,row)=>[...texture.slice(4*(2*row+column),4*(2*row+column+1))];
  assert.notDeepEqual(texel(0,0),texel(1,0));
  assert.deepEqual(texel(0,1),[92,99,115,255]);
  assert.notDeepEqual(texel(0,1),texel(1,1));
  assert.deepEqual(fieldPixels([99,NaN,0],new Uint8Array([0]),60),fieldPixels([0,0,0],new Uint8Array([0]),60));
});

test('Raycast CFD selecciona celdas registradas, mantiene Uy y detecta máscaras',()=>{
  const {provider}=decodeCase(fixture,binary(vectors),mask.buffer);
  const {grid}=provider.metadata;
  const plane=new Mesh(new PlaneGeometry(grid.width,grid.height),new MeshBasicMaterial({side:DoubleSide}));
  plane.position.set(2,1,0);
  const camera=new OrthographicCamera(-2,2,1,-1,.01,20);
  camera.position.set(2,1,5);
  const rect={left:10,top:20,width:400,height:200};
  const read=(x,y)=>{
    const hit=raycastProbe(x,y,rect,{camera,plane,grid});
    assert.equal(hit.status,'hit');
    return provider.query(hit.x,hit.vertical);
  };
  assert.deepEqual(cfdPointToScene({x:-1,y:.25,z:-.5},provider.metadata),{x:1,y:.5,z:0});
  const fluid=read(110,170);
  assert.deepEqual(fluid.velocity,{x:3,y:-12,z:4});
  assert.equal(fluid.magnitude,13);
  assert.equal(fluid.projectedMagnitude,5);
  assert.equal(read(310,170).magnitude,0);
  assert.equal(read(110,70).status,'solid');
  assert.equal(read(310,70).status,'no-data');
});

test('La carga CFD comunica errores de red y manifiestos sin registro',async()=>{
  const url=new URL('https://example.invalid/cfd/');
  await assert.rejects(loadCfdCase(url,{request:async()=>new Response('',{status:404})}),/metadata.json \(HTTP 404\)/);
  await assert.rejects(loadCfdCase(url,{request:async()=>Response.json(fixture)}),/registro/);
});

test('DrivAerML real coincide con sus hashes, el proveedor y los límites GLB',async()=>{
  const request=async url=>new Response(await readFile(url));
  const data=await loadCfdCase(assetRoot,{request});
  const {grid,source}=data.provider.metadata;
  assert.equal(source.revision,'5d448b209bf654503c64ce7261c34fa125f46392');
  assert.equal(source.referenceSpeed,38.889);
  for (const [name,info] of Object.entries(data.metadata.artifacts)) {
    const body=await readFile(new URL(name,assetRoot));
    assert.equal(body.length,info.bytes);
    assert.equal(createHash('sha256').update(body).digest('hex'),info.sha256);
  }
  const gltf=await new GLTFLoader().parseAsync(data.vehicleBuffer,'');
  checkVehicleBounds(gltf.scene,data.metadata.transform.vehicleBoundsSceneM);
  const inflow=data.provider.query(grid.xMin+.4,2.5);
  assert.equal(inflow.status,'valid');
  assert(inflow.velocity.x>35 && inflow.velocity.x<42);
  for (const [flag,status] of [[0,'no-data'],[2,'solid']]) {
    const k=data.validity.indexOf(flag);
    assert(k>=0);
    const {x,vertical}=cellCenter(grid,k%grid.columns,Math.floor(k/grid.columns));
    assert.equal(data.provider.query(x,vertical).status,status);
  }
});
