import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {Box3,BoxGeometry,DataTexture,Euler,Group,Mesh,MeshBasicMaterial,PerspectiveCamera,Quaternion,REVISION,Vector3} from 'three';
import {CameraSession,cameraErrorMessage,requestCamera} from '../src/ar/camera-session.js';
import {AR_PRESENTATION,mountArPresentation} from '../src/ar/ar-presentation.js';
import {installArSelection,pickArField} from '../src/ar/ar-selection.js';
import {decodeCase,loadCfdCase} from '../src/cfd/cfd-case.js';
import {CfdSceneContent,loadCfdSceneContent} from '../src/cfd/cfd-scene-content.js';
import {cellCenter,cfdPointToScene,scenePointToCfd} from '../src/probe/field-coordinates.js';

function fakeCamera() {
  // Test double for a MediaStreamTrack. It provides no media frames.
  const track=new EventTarget();
  track.stops=0;
  track.stop=()=>{track.stops++;};
  return {track,stream:{getTracks:()=>[track],getVideoTracks:()=>[track]}};
}

function fakeSession({camera=fakeCamera(),getMedia=async()=>camera.stream,begin=async()=>{}}={}) {
  const states=[], calls={create:0,start:0,dispose:0};
  let callbacks;
  const session=new CameraSession({
    getMedia,
    onState:(state,error)=>states.push({state,error}),
    createTracking:async events=>{
      callbacks=events;
      calls.create++;
      return {
        async start(stream){assert.equal(stream,camera.stream);calls.start++;await begin();},
        dispose(){calls.dispose++;},
      };
    },
  });
  return {session,calls,states,track:camera.track,callbacks:()=>callbacks};
}

const names=states=>states.map(entry=>entry.state);

test('la escena AR usa la única revisión Three.js r180 del proyecto',()=>{
  assert.equal(REVISION,'180');
});

test('un contexto inseguro se rechaza antes de solicitar la cámara',()=>{
  assert.throws(requestCamera,{name:'SecurityError'});
});

test('inicio, detección, pérdida, recuperación y reinicio con seguimiento simulado',async()=>{
  const {session,states,calls,track,callbacks}=fakeSession();
  const first=session.start();
  assert.equal(session.start(),first);
  await first;
  callbacks().onTracking(true);
  callbacks().onTracking(false);
  callbacks().onTracking(true);
  await session.stop();
  assert.deepEqual(names(states),['initializing','searching','found','lost','found','stopping','idle']);
  assert.deepEqual(calls,{create:1,start:1,dispose:1});
  assert.equal(track.stops,1);
  callbacks().onTracking(true);
  assert.equal(states.at(-1).state,'idle');
  await session.start();
  await session.stop();
  assert.deepEqual(calls,{create:2,start:2,dispose:2});
});

test('detener durante el permiso cierra la pista devuelta tarde sin iniciar el tracker',async()=>{
  const camera=fakeCamera(), permission=Promise.withResolvers();
  const {session,states,calls,track}=fakeSession({camera,getMedia:()=>permission.promise});
  const start=session.start();
  const stop=session.stop();
  assert.equal(session.start(),start);
  permission.resolve(camera.stream);
  await stop;
  assert.equal(track.stops,1);
  assert.deepEqual(calls,{create:0,start:0,dispose:0});
  assert.deepEqual(names(states),['initializing','stopping','idle']);
});

test('permiso denegado y cámara ausente se comunican sin inicializar el tracker',async()=>{
  for (const [error,text] of [['NotAllowedError',/denegado/],['NotFoundError',/no se encontró/i]]) {
    const {session,states,calls}=fakeSession({getMedia:async()=>{throw new DOMException('',error);}});
    await session.start();
    assert.equal(states.at(-1).state,'error');
    assert.match(cameraErrorMessage(states.at(-1).error),text);
    assert.equal(calls.create,0);
  }
});

test('un fallo de inicialización libera cámara y tracker simulado',async()=>{
  const failure=new Error('Fallo simulado durante la inicialización del tracker');
  const {session,states,track,calls}=fakeSession({begin:async()=>{throw failure;}});
  await session.start();
  assert.equal(states.at(-1).error,failure);
  assert.equal(track.stops,1);
  assert.equal(calls.dispose,1);
});

test('una pista desconectada deja la sesión en error después del cierre',async()=>{
  const {session,states,track,calls}=fakeSession();
  await session.start();
  track.dispatchEvent(new Event('ended'));
  await session.stop();
  assert.equal(states.at(-1).error.name,'NotReadableError');
  assert.equal(calls.dispose,1);
});

const rect={left:200,top:100,width:700,height:350,right:900,bottom:450};
const assetRoot=new URL('../public/cfd/drivaerml/run_1/',import.meta.url);
const localRequest=async url=>new Response(await readFile(url));

// Synthetic field for exact raycasting and state assertions.
function syntheticContent() {
  const data=decodeCase({
    schemaVersion:1, grid:{columns:3,rows:2,xMin:-2,xMax:4,verticalMin:0,verticalMax:2},
    coordinateSystem:{horizontalAxis:'x',verticalAxis:'z',normalAxis:'y',planeOffset:.25},
    units:{position:'m',velocity:'m/s'},source:{kind:'synthetic',id:'ar-fixture',referenceSpeed:38.889},
    displayMaxSpeed:60,
  },new Float32Array([3,-12,4, 0,0,0, 0,9,0, 0,0,0, 0,0,0, 3,1,4]).buffer,
  new Uint8Array([1,1,1,2,0,1]).buffer);
  const vehicle=new Mesh(new BoxGeometry(.5,.5,.5),new MeshBasicMaterial());
  vehicle.position.set(1,.5,.4);
  return new CfdSceneContent(data,vehicle,new Box3().setFromObject(vehicle));
}

function fixture(content=syntheticContent(),pose=0) {
  const group=new Group();
  group.matrixAutoUpdate=false;
  group.matrix.compose(new Vector3(2+pose,-1,3-pose),
    new Quaternion().setFromEuler(new Euler(.42+pose,-.3,.5-pose)),new Vector3(2,2,2));
  const anchor={group,visible:true};
  const presentation=mountArPresentation(content,anchor);
  const camera=new PerspectiveCamera(42,2,.1,50);
  const {width,height}=content.provider.metadata.grid;
  camera.position.copy(presentation.localToWorld(new Vector3(width/2+pose,height/2+pose,Math.max(width,height)*1.9)));
  camera.lookAt(presentation.localToWorld(new Vector3(width/2,height/2,0)));
  return {camera,anchor,content,presentation};
}

function screenPoint({presentation,content,camera},x,vertical) {
  const metadata=content.provider.metadata;
  const local=cfdPointToScene({x,y:metadata.coordinateSystem.planeOffset,z:vertical},metadata);
  camera.updateWorldMatrix(true,false);
  const point=presentation.localToWorld(new Vector3().copy(local)).project(camera);
  return {x:rect.left+(point.x+1)*rect.width/2,y:rect.top+(1-point.y)*rect.height/2};
}

function readAt(objects,x,vertical) {
  const screen=screenPoint(objects,x,vertical);
  return pickArField(screen.x,screen.y,rect,rect,objects);
}

test('la conversión métrica al ancla y su inversa aplican una sola escala uniforme',()=>{
  const {content,presentation}=fixture();
  const {grid}=content.provider.metadata;
  assert.equal(presentation.scale.x,AR_PRESENTATION.targetWidths/grid.width);
  assert.deepEqual(presentation.scale.toArray(),[.25,.25,.25]);
  assert.deepEqual(content.root.scale.toArray(),[1,1,1]);
  presentation.updateMatrix();
  const a=new Vector3(0,0,0).applyMatrix4(presentation.matrix);
  const b=new Vector3(grid.width,0,0).applyMatrix4(presentation.matrix);
  assert(Math.abs(a.distanceTo(b)-AR_PRESENTATION.targetWidths)<1e-10);
  const physical={x:.3,y:.25,z:1.1};
  const metric=new Vector3().copy(cfdPointToScene(physical,content.provider.metadata));
  const metricAgain=presentation.worldToLocal(presentation.localToWorld(metric.clone()));
  assert(metric.distanceTo(metricAgain)<1e-10);
  const restored=scenePointToCfd(metricAgain,content.provider.metadata);
  assert(new Vector3().copy(physical).distanceTo(restored)<1e-10);
  const vehicleBottomNear=new Vector3(0,content.vehicleBounds.min.y,content.vehicleBounds.min.z);
  assert(vehicleBottomNear.applyMatrix4(presentation.matrix).z>=AR_PRESENTATION.clearance-1e-10);
  content.dispose();
});

test('el raycast recupera posiciones físicas conocidas desde poses diferentes del ancla',()=>{
  for (const pose of [-.6,0,.8]) {
    const objects=fixture(undefined,pose);
    objects.content.setVehicleVisible(false);
    const {reading}=readAt(objects,-1,.52);
    assert(Math.abs(reading.position.x+1)<1e-8);
    assert(Math.abs(reading.position.vertical-.52)<1e-8);
    assert.deepEqual(reading.velocity,{x:3,y:-12,z:4});
    assert.equal(reading.magnitude,13);
    assert.equal(reading.projectedMagnitude,5);
    assert.equal(reading.angle,Math.atan2(4,3));
    objects.content.dispose();
  }
});

test('el raycast bloquea anclas sin seguimiento y puntos fuera del canvas o del recorte CSS',()=>{
  const objects=fixture();
  objects.anchor.visible=false;
  assert.equal(pickArField(550,275,rect,rect,objects).status,'tracking-unavailable');
  objects.anchor.visible=true;
  objects.anchor.group.visible=false;
  assert.equal(pickArField(550,275,rect,rect,objects).status,'tracking-unavailable');
  objects.anchor.group.visible=true;
  assert.equal(pickArField(190,275,rect,rect,objects).status,'no-hit');
  assert.equal(pickArField(550,275,rect,{...rect,bottom:255},objects).status,'no-hit');
  objects.content.dispose();
});

test('la sonda AR distingue sólido, sin datos, velocidad cero y proyección sin dirección',()=>{
  const objects=fixture();
  objects.content.setVehicleVisible(false);
  assert.equal(readAt(objects,-1,1.5).status,'solid');
  assert.equal(readAt(objects,1,1.5).status,'no-data');
  for (const [x,magnitude] of [[1,0],[3,9]]) {
    const {status,reading}=readAt(objects,x,.5);
    assert.equal(status,'valid');
    assert.equal(reading.magnitude,magnitude);
    assert.equal(reading.angle,null);
    objects.content.setReading(reading);
    assert.equal(objects.content.glyph.group.visible,true);
    assert.equal(objects.content.glyph.arrow.visible,false);
  }
  objects.content.dispose();
});

test('la carrocería ocluye y ocultar el plano o volverlo transparente borra e impide la lectura',()=>{
  const objects=fixture();
  const {content,camera,presentation}=objects;
  camera.position.copy(presentation.localToWorld(new Vector3(1,.5,9)));
  camera.lookAt(presentation.localToWorld(new Vector3(1,.5,0)));
  assert.equal(readAt(objects,-1,.5).status,'occluded');
  content.setVehicleVisible(false);
  const hit=readAt(objects,-1,.5);
  assert.equal(hit.status,'valid');
  content.setReading(hit.reading);
  content.setFieldVisible(false);
  assert.equal(content.glyph.group.visible,false);
  assert.equal(readAt(objects,-1,.5).status,'plane-unavailable');
  content.setFieldVisible(true);
  content.setOpacity(0);
  assert.equal(readAt(objects,-1,.5).status,'plane-unavailable');
  content.setOpacity(.78);
  assert.equal(readAt(objects,-1,.5).status,'valid');
  content.dispose();
});

test('la pérdida durante el toque invalida la selección aunque vuelva el seguimiento',()=>{
  const canvas=new EventTarget(), attempts=[], abort=new AbortController(), objects=fixture();
  objects.content.setVehicleVisible(false);
  canvas.setPointerCapture=()=>{};
  canvas.getBoundingClientRect=()=>rect;
  const selection=installArSelection(canvas,canvas,objects,(status,reading)=>attempts.push({status,reading}),abort.signal);
  const point=screenPoint(objects,-1,.5);
  const emit=type=>canvas.dispatchEvent(Object.assign(new Event(type),{
    pointerId:1,isPrimary:true,button:0,clientX:point.x,clientY:point.y,
  }));
  emit('pointerdown');
  objects.anchor.visible=false;
  selection.clear();
  objects.anchor.visible=true;
  emit('pointerup');
  assert.deepEqual(attempts,[{status:'tracking-unavailable',reading:null}]);
  emit('pointerdown');
  emit('pointerup');
  assert.equal(attempts[1].status,'valid');
  abort.abort();
  emit('pointerdown');
  emit('pointerup');
  assert.equal(attempts.length,2);
  objects.content.dispose();
});

test('AR consulta las mismas celdas y componentes del caso real que el visor CFD',async()=>{
  const content=await loadCfdSceneContent(assetRoot,{request:localRequest});
  const objects=fixture(content,.6);
  const {provider,validity}=await loadCfdCase(assetRoot,{request:localRequest});
  content.setVehicleVisible(false);
  for (const flag of [1,2,0]) {
    const k=validity.indexOf(flag);
    const {grid}=provider.metadata;
    const {x,vertical}=cellCenter(grid,k%grid.columns,Math.floor(k/grid.columns));
    const actual=readAt(objects,x,vertical).reading;
    const expected=provider.query(x,vertical);
    assert.deepEqual(actual.cell,expected.cell);
    assert.equal(actual.status,expected.status);
    assert.deepEqual(actual.velocity,expected.velocity);
    assert.equal(actual.magnitude,expected.magnitude);
  }
  const released=[];
  content.plane.material.map.addEventListener('dispose',()=>released.push('texture'));
  content.plane.geometry.addEventListener('dispose',()=>released.push('geometry'));
  content.plane.material.addEventListener('dispose',()=>released.push('material'));
  content.dispose();
  content.dispose();
  assert.deepEqual(released.sort(),['geometry','material','texture']);
  assert.equal(objects.presentation.children.length,0);
});

test('cancelar la descarga CFD impide seguir a la lectura o al parseo del GLB',async()=>{
  const abort=new AbortController(), response=Promise.withResolvers();
  let requested=0;
  const loading=loadCfdSceneContent(assetRoot,{
    signal:abort.signal,
    request(url,{signal}) {
      assert.equal(signal,abort.signal);
      assert(url.pathname.endsWith('/metadata.json'));
      requested++;
      return response.promise;
    },
    loadVehicle:()=>assert.fail('El GLB no debe parsearse'),
  });
  abort.abort();
  response.resolve(await localRequest(new URL('metadata.json',assetRoot)));
  await assert.rejects(loading,{name:'AbortError'});
  assert.equal(requested,1);
});

test('si el parseo CFD termina después de cancelar, libera sus recursos gráficos',async()=>{
  const abort=new AbortController(), parsing=Promise.withResolvers(), vehicle=Promise.withResolvers();
  const mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial({map:new DataTexture()}));
  const disposed=[];
  for (const resource of [mesh.geometry,mesh.material,mesh.material.map]) {
    resource.addEventListener('dispose',()=>disposed.push(resource));
  }
  const loading=loadCfdSceneContent(assetRoot,{
    signal:abort.signal,request:localRequest,
    loadVehicle(){parsing.resolve(); return vehicle.promise;},
  });
  await parsing.promise;
  abort.abort();
  vehicle.resolve(mesh);
  await assert.rejects(loading,{name:'AbortError'});
  assert.equal(disposed.length,3);
});
