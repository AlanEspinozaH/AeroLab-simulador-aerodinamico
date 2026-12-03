import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Tunnel} from '../src/tunnel.js';
import {centerU,centerV} from '../src/field.js';
import {CFDFieldProvider} from '../src/probe/cfd-field-provider.js';
import {LiveFieldProvider} from '../src/probe/live-field-provider.js';
import {
  cellAt,cellCenter,cfdPointToScene,cfdVectorToScene,createGrid,scenePointToCfd,
} from '../src/probe/field-coordinates.js';

const syntheticMetadata={
  schemaVersion:1,
  grid:{columns:3,rows:2,xMin:-3,xMax:3,verticalMin:5,verticalMax:7},
  coordinateSystem:{horizontalAxis:'x',verticalAxis:'z',normalAxis:'y',planeOffset:-.2},
  units:{position:'m',velocity:'m/s'},
  source:{kind:'synthetic',id:'rectangular-test-grid'},
};

function uniformField(vector) {
  const velocity=new Float32Array(18);
  for (let offset=0;offset<velocity.length;offset+=3) velocity.set(vector,offset);
  return new CFDFieldProvider(syntheticMetadata,velocity,new Uint8Array(6).fill(1));
}

function near(actual,expected) {
  assert(Math.abs(actual-expected)<1e-12,`Esperado ${expected}, obtenido ${actual}`);
}

function assertInvalid(reading,status) {
  assert.equal(reading.status,status);
  for (const key of ['velocity','projection','magnitude','projectedMagnitude','angle']) {
    assert(!Object.hasOwn(reading,key),`Lectura ${status} con ${key}`);
  }
}

test('las coordenadas físicas resuelven centros y bordes en una malla rectangular desplazada',()=>{
  const grid=createGrid(syntheticMetadata.grid);
  assert.equal(grid.width,6);
  assert.equal(grid.height,2);
  assert.deepEqual(cellAt(grid,-3,5),{column:0,row:0});
  assert.deepEqual(cellAt(grid,-1.001,5.999),{column:0,row:0});
  assert.deepEqual(cellAt(grid,-1,6),{column:1,row:1});
  assert.deepEqual(cellAt(grid,1,6.999),{column:2,row:1});
  assert.deepEqual(cellCenter(grid,0,0),{x:-2,vertical:5.5});
  assert.deepEqual(cellCenter(grid,2,1),{x:2,vertical:6.5});
});

test('el dominio incluye mínimos y excluye máximos aunque el cociente redondee',()=>{
  const grid=createGrid({columns:5,rows:3,xMin:-1,xMax:1,verticalMin:-1,verticalMax:1});
  const nearMaximum=1-2**-53;
  assert.deepEqual(cellAt(grid,nearMaximum,nearMaximum),{column:4,row:2});
  assert.equal(cellAt(grid,1,0),null);
  assert.equal(cellAt(grid,0,1),null);
  assert.equal(cellAt(grid,-1.001,0),null);
  assert.equal(cellAt(grid,0,-1.001),null);
});

test('se rechazan índices, dimensiones y límites inválidos',()=>{
  const grid=createGrid(syntheticMetadata.grid);
  for (const indices of [[-1,0],[3,0],[0,2],[.5,1],[0,NaN]]) {
    assert.throws(()=>cellCenter(grid,...indices),RangeError);
  }
  for (const changes of [{columns:0},{rows:1.5},{columns:2**53},{verticalMax:5},{xMin:Infinity},
    {xMin:-1e308,xMax:1e308},{xMin:1e16,xMax:1e16+2}]) {
    assert.throws(()=>createGrid({...syntheticMetadata.grid,...changes}),RangeError);
  }
});

test('CFD sintético uniforme conserva XYZ y distingue norma total y proyección XZ',t=>{
  const field=uniformField([3,12,4]);
  for (const point of [[-2,5.5],[2,6.5]]) {
    const reading=field.query(...point);
    assert.equal(reading.status,'valid');
    assert.deepEqual(reading.velocity,{x:3,y:12,z:4});
    assert.deepEqual(reading.projection,{horizontal:3,vertical:4});
    assert.equal(reading.magnitude,13);
    assert.equal(reading.projectedMagnitude,5);
    near(reading.angle,.9272952180016122);
    assert.equal(reading.time,null);
    assert.equal(reading.metadata.source.kind,'synthetic');
    assert.equal(reading.metadata.units.velocity,'m/s');
  }
  const reading=field.query(2,6.5);
  t.diagnostic(`CFD uniforme (3,12,4): norma ${reading.magnitude}, proyección ${reading.projectedMagnitude}, ángulo ${reading.angle}`);
});

test('CFD sintético consulta filas con X contiguo y XYZ intercalado por celda',()=>{
  const velocity=new Float32Array([
    1,-2,3, 4,-5,6, 7,-8,9,
    -10,11,-12, -13,14,-15, -16,17,-18,
  ]);
  const field=new CFDFieldProvider(syntheticMetadata,velocity,new Uint8Array(6).fill(1));
  assert.deepEqual(field.query(-2,5.5).velocity,{x:1,y:-2,z:3});
  assert.deepEqual(field.query(2,5.5).velocity,{x:7,y:-8,z:9});
  assert.deepEqual(field.query(-2,6.5).velocity,{x:-10,y:11,z:-12});
  assert.deepEqual(field.query(0,6.5).velocity,{x:-13,y:14,z:-15});
  assert.deepEqual(field.query(2,6.5).velocity,{x:-16,y:17,z:-18});
  assert.deepEqual(field.query(-1.01,5.99).velocity,{x:1,y:-2,z:3});
  assert.deepEqual(field.query(-1,5.99).velocity,{x:4,y:-5,z:6});
});

for (const [quadrant,ux,uz,angle] of [
  ['I',1,1,Math.PI/4],['II',-1,1,3*Math.PI/4],['III',-1,-1,-3*Math.PI/4],['IV',1,-1,-Math.PI/4],
]) {
  test(`la dirección XZ conserva el cuadrante ${quadrant}`,()=>{
    near(uniformField([ux,9,uz]).query(0,6).angle,angle);
  });
}

test('una velocidad nula sigue siendo un resultado válido',()=>{
  const reading=uniformField([0,0,0]).query(0,6);
  assert.equal(reading.status,'valid');
  assert.deepEqual(reading.velocity,{x:0,y:0,z:0});
  assert.equal(reading.magnitude,0);
  assert.equal(reading.projectedMagnitude,0);
  assert.equal(reading.angle,null);
});

test('una velocidad normal al plano tiene magnitud y carece de dirección proyectada',t=>{
  const reading=uniformField([0,-5,0]).query(0,6);
  assert.equal(reading.status,'valid');
  assert.equal(reading.magnitude,5);
  assert.equal(reading.projectedMagnitude,0);
  assert.equal(reading.angle,null);
  t.diagnostic(`CFD normal (0,-5,0): norma ${reading.magnitude}, proyección ${reading.projectedMagnitude}, ángulo ${reading.angle}`);
});

test('la máscara distingue sólido, región sin datos y velocidad cero',()=>{
  const velocity=new Float32Array(18);
  velocity.set([NaN,Infinity,NaN],3);
  const field=new CFDFieldProvider(syntheticMetadata,velocity,new Uint8Array([1,0,2,1,1,1]));
  assert.equal(field.query(-2,5.5).status,'valid');
  const missing=field.query(0,5.5);
  assertInvalid(missing,'no-data');
  assert.deepEqual(missing.cell,{column:1,row:0});
  assertInvalid(field.query(2,5.5),'solid');
});

test('ambos proveedores rechazan puntos fuera del dominio y coordenadas no finitas',()=>{
  const cfd=uniformField([3,12,4]);
  const tunnel=new Tunnel('empty');
  const live=new LiveFieldProvider(()=>tunnel);
  for (const provider of [cfd,live]) {
    const {grid}=provider.metadata;
    for (const point of [[NaN,grid.verticalMin],[grid.xMin,Infinity],[-Infinity,grid.verticalMin],
      [grid.xMin,'6'],[grid.xMax,grid.verticalMin],[grid.xMin,grid.verticalMax],
      [grid.xMin-.001,grid.verticalMin],[grid.xMin,grid.verticalMin-.001]]) {
      const reading=provider.query(...point);
      assertInvalid(reading,'outside-domain');
      assert.equal(reading.cell,null);
    }
  }
});

test('CFD rechaza tipos, longitudes y códigos de máscara incompatibles',()=>{
  const values=new Float32Array(18), mask=new Uint8Array(6);
  assert.throws(()=>new CFDFieldProvider(syntheticMetadata,new Float64Array(18),mask),TypeError);
  assert.throws(()=>new CFDFieldProvider(syntheticMetadata,values,[1,1,1,1,1,1]),TypeError);
  assert.throws(()=>new CFDFieldProvider(syntheticMetadata,values,new Uint8Array(5)),RangeError);
  assert.throws(()=>new CFDFieldProvider(syntheticMetadata,new Float32Array(19),mask),RangeError);
  mask[5]=3;
  assert.throws(()=>new CFDFieldProvider(syntheticMetadata,values,mask),/indicador de validez/i);
});

test('CFD rechaza componentes no finitas de una celda marcada como válida',()=>{
  for (const invalid of [NaN,Infinity,-Infinity]) {
    const values=new Float32Array(18);
    values[17]=invalid;
    assert.throws(()=>new CFDFieldProvider(syntheticMetadata,values,new Uint8Array(6).fill(1)),/velocidad no finita/i);
  }
});

test('CFD rechaza versión, ejes, unidades y procedencia inconsistentes',()=>{
  const values=new Float32Array(18), mask=new Uint8Array(6);
  const invalid=[
    {schemaVersion:2},
    {coordinateSystem:{...syntheticMetadata.coordinateSystem,verticalAxis:'y'}},
    {coordinateSystem:{...syntheticMetadata.coordinateSystem,planeOffset:NaN}},
    {units:{position:'mm',velocity:'m/s'}},
    {units:{position:'m',velocity:'km/h'}},
    {source:{kind:'synthetic',id:'  '}},
    {source:{kind:'cfd',id:'synthetic-metadata-exercise'}},
    {source:{...syntheticMetadata.source,referenceSpeed:0}},
    {grid:{...syntheticMetadata.grid,xMax:-3}},
  ];
  for (const changes of invalid) {
    assert.throws(()=>new CFDFieldProvider({...syntheticMetadata,...changes},values,mask));
  }
});

test('CFD acepta una rejilla de 160 por 80 y la remite a su dominio declarado',()=>{
  const metadata={...syntheticMetadata,grid:{columns:160,rows:80,xMin:-8,xMax:8,verticalMin:2,verticalMax:10}};
  const velocity=new Float32Array(38400), mask=new Uint8Array(12800);
  velocity.set([-3,4,12],38397);
  mask[12799]=1;
  const field=new CFDFieldProvider(metadata,velocity,mask);
  const reading=field.query(7.95,9.95);
  assert.deepEqual(reading.cell,{column:159,row:79});
  assert.deepEqual(reading.velocity,{x:-3,y:4,z:12});
  assert.equal(reading.magnitude,13);
});

test('CFD copia las vistas tipadas y los límites al construir la captura',()=>{
  const metadata=structuredClone(syntheticMetadata);
  const velocity=new Float32Array(21).subarray(3), mask=new Uint8Array(7).subarray(1);
  velocity.set([2,1,-2]);
  mask[0]=1;
  const field=new CFDFieldProvider(metadata,velocity,mask);
  velocity[0]=99;
  mask[0]=2;
  metadata.grid.xMin=99;
  const reading=field.query(-2,5.5);
  assert.equal(reading.status,'valid');
  assert.deepEqual(reading.velocity,{x:2,y:1,z:-2});
});

test('la transformación CFD a escena es reversible y rota el vector sin trasladarlo',()=>{
  const metadata=uniformField([3,12,4]).metadata;
  const cfdPoint={x:1,y:.3,z:6.25};
  assert.deepEqual(cfdPointToScene(cfdPoint,metadata),{x:4,y:1.25,z:-.5});
  assert.deepEqual(scenePointToCfd({x:4,y:1.25,z:-.5},metadata),cfdPoint);
  assert.deepEqual(cfdPointToScene({x:-3,y:-.2,z:5},metadata),{x:0,y:0,z:0});
  assert.deepEqual(cfdVectorToScene({x:3,y:12,z:4}),{x:3,y:4,z:-12});
});

test('el canal vacío entrega su velocidad uniforme en XY sin inventar componente Z',t=>{
  const tunnel=new Tunnel('empty',4);
  const provider=new LiveFieldProvider(()=>tunnel);
  const reading=provider.query(.05,.05);
  assert.deepEqual(reading.cell,{column:0,row:0});
  assert.equal(reading.status,'valid');
  assert.deepEqual(reading.velocity,{x:4,y:0,z:null});
  assert.deepEqual(reading.projection,{horizontal:4,vertical:0});
  assert.equal(reading.magnitude,4);
  assert.equal(reading.projectedMagnitude,4);
  assert.equal(reading.angle,0);
  assert.deepEqual(reading.metadata.velocityAxes,['x','y']);
  assert.equal(reading.time,0);
  assert.deepEqual(provider.query(0,0).velocity,{x:4,y:0,z:null});
  assert.deepEqual(provider.query(15.99,7.99).cell,{column:159,row:79});
  t.diagnostic(`MAC canal vacío: norma ${reading.magnitude}, proyección ${reading.projectedMagnitude}, ángulo ${reading.angle}`);
});

test('MAC coincide con el centrado por caras y conserva la interpolación entre centros',t=>{
  const tunnel=new Tunnel('empty');
  const {f}=tunnel, stride=f.numY, k=11*stride+21;
  f.u[k]=f.u[k-1]=2;
  f.u[k+stride]=f.u[k+stride-1]=6;
  f.v[k]=f.v[k-stride]=-6;
  f.v[k+1]=f.v[k-stride+1]=-2;
  const field=new LiveFieldProvider(()=>tunnel);
  const centered=field.query(1.05,2.05);
  assert.deepEqual(centered.cell,{column:10,row:20});
  near(centered.velocity.x,4);
  near(centered.velocity.y,-4);
  near(centered.velocity.x,centerU(f,k));
  near(centered.velocity.y,centerV(f,k));
  const between=field.query(1.025,2.025);
  near(between.velocity.x,3);
  near(between.velocity.y,-5);
  near(between.magnitude,5.830951894845301);
  near(between.angle,-1.0303768265243125);
  t.diagnostic(`MAC entre centros: u ${between.velocity.x}, v ${between.velocity.y}, norma ${between.magnitude}, ángulo ${between.angle}`);
});

test('MAC rechaza el sólido y distingue un estado ausente o con velocidad no finita',()=>{
  let tunnel;
  const field=new LiveFieldProvider(()=>tunnel);
  assertInvalid(field.query(6.5,3.5),'no-data');
  tunnel=new Tunnel('block');
  assertInvalid(field.query(6.5,3.5),'solid');
  tunnel.f.u.fill(NaN);
  assertInvalid(field.query(1,1),'no-data');
});

test('la consulta MAC refleja avances y reinicios y puede repetirse durante la pausa',()=>{
  let tunnel=new Tunnel('block',4);
  const field=new LiveFieldProvider(()=>tunnel);
  const before=field.query(5.95,3.95);
  assert.equal(before.status,'valid');
  assert.deepEqual(field.query(5.95,3.95),before);
  assert.equal(tunnel.steps,0);
  tunnel.step(.003);
  const advanced=field.query(5.95,3.95);
  assert.equal(advanced.status,'valid');
  assert.equal(advanced.time,.003);
  assert.notDeepEqual(advanced.velocity,before.velocity);
  tunnel=new Tunnel('empty',8);
  const reset=field.query(5.95,3.95);
  assert.equal(reset.time,0);
  assert.deepEqual(reset.velocity,{x:8,y:0,z:null});
});
