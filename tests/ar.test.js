import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BoxGeometry,Euler,Group,Mesh,MeshBasicMaterial,PerspectiveCamera,Quaternion,REVISION,Vector3} from 'three';
import {CameraSession,cameraErrorMessage,requestCamera} from '../src/ar/camera-session.js';
import {installCubeSelection,pickAnchoredCube} from '../src/ar/ar-selection.js';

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

function fixture() {
  const group=new Group();
  group.matrixAutoUpdate=false;
  group.matrix.compose(new Vector3(2,-1,3),new Quaternion().setFromEuler(new Euler(.42,-.3,.5)),new Vector3(2,2,2));
  const cube=new Mesh(new BoxGeometry(.4,.4,.4),new MeshBasicMaterial());
  cube.position.z=.1;
  group.add(cube);
  const camera=new PerspectiveCamera(42,2,.1,50);
  camera.position.copy(new Vector3(0,0,5).applyMatrix4(group.matrix));
  camera.lookAt(new Vector3(0,0,.1).applyMatrix4(group.matrix));
  return {camera,anchor:{group,visible:true},cube};
}

const rect={left:200,top:100,width:700,height:350};

test('el raycast recupera la cara del cubo en coordenadas del ancla transformada',()=>{
  const point=pickAnchoredCube(550,275,rect,fixture());
  assert(point);
  assert(point.distanceTo(new Vector3(0,0,.3))<1e-8);
});

test('un ancla sin seguimiento válido o un toque fuera del canvas no devuelve coordenadas',()=>{
  const objects=fixture();
  objects.anchor.visible=false;
  assert.equal(pickAnchoredCube(550,275,rect,objects),null);
  objects.anchor.visible=true;
  objects.anchor.group.visible=false;
  assert.equal(pickAnchoredCube(550,275,rect,objects),null);
  objects.anchor.group.visible=true;
  assert.equal(pickAnchoredCube(190,275,rect,objects),null);
});

test('la pérdida durante el toque invalida la selección aunque vuelva el seguimiento',()=>{
  const canvas=new EventTarget(), attempts=[], abort=new AbortController(), objects=fixture();
  canvas.setPointerCapture=()=>{};
  canvas.getBoundingClientRect=()=>rect;
  const selection=installCubeSelection(canvas,objects,point=>attempts.push(point),abort.signal);
  const emit=type=>canvas.dispatchEvent(Object.assign(new Event(type),{
    pointerId:1,isPrimary:true,button:0,clientX:550,clientY:275,
  }));
  emit('pointerdown');
  objects.anchor.visible=false;
  selection.clear();
  objects.anchor.visible=true;
  emit('pointerup');
  assert.deepEqual(attempts,[null]);
  emit('pointerdown');
  emit('pointerup');
  assert(attempts[1]?.isVector3);
  abort.abort();
  emit('pointerdown');
  emit('pointerup');
  assert.equal(attempts.length,2);
});
