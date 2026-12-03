import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  BoxGeometry,DoubleSide,Group,Mesh,MeshBasicMaterial,OrthographicCamera,PerspectiveCamera,
  PlaneGeometry,ShaderMaterial,Vector3,
} from 'three';
import {Tunnel} from '../src/tunnel.js';
import {LiveFieldProvider} from '../src/probe/live-field-provider.js';
import {CLICK_SLOP,ProbeController,ProbeGesture} from '../src/probe/probe-controller.js';
import {pointerToNdc,raycastProbe} from '../src/probe/probe-raycast.js';
import {ProbeGlyph,ProbePanel} from '../src/probe/probe-view.js';

const live=tunnel=>new LiveFieldProvider(()=>tunnel);
const grid=live(null).metadata.grid;
const rect={left:100,top:50,width:800,height:400};

function centerCamera(camera) {
  camera.position.set(8,4,20);
  camera.lookAt(8,4,0);
  return camera;
}

function section() {
  const plane=new Mesh(new PlaneGeometry(16,8),new MeshBasicMaterial({side:DoubleSide}));
  plane.position.set(8,4,0);
  return {plane,camera:centerCamera(new OrthographicCamera(-8,8,4,-4,.1,100)),grid};
}

function pick(scene,x=500,y=250,bounds=rect) {
  return raycastProbe(x,y,bounds,scene);
}

function box(z,material=new MeshBasicMaterial()) {
  const mesh=new Mesh(new BoxGeometry(2,2,2),material);
  mesh.position.set(8,4,z);
  return mesh;
}

function close(actual,expected) {
  assert(Math.abs(actual-expected)<1e-10,`Esperado ${expected}, obtenido ${actual}`);
}

test('NDC usa píxeles CSS de un canvas desplazado y rechaza coordenadas inválidas',()=>{
  assert.deepEqual(pointerToNdc(100,50,rect).toArray(),[-1,1]);
  assert.deepEqual(pointerToNdc(500,250,rect).toArray(),[0,0]);
  assert.deepEqual(pointerToNdc(700,150,rect).toArray(),[.5,.5]);
  assert.deepEqual(pointerToNdc(900,450,rect).toArray(),[1,-1]);
  assert.equal(pointerToNdc(99,250,rect),null);
  assert.equal(pointerToNdc(500,451,rect),null);
  assert.equal(pointerToNdc(NaN,250,rect),null);
  assert.equal(pointerToNdc(500,250,{...rect,width:0}),null);
});

test('el rayo ortográfico recupera una coordenada conocida en el plano MAC',()=>{
  assert.deepEqual(pick(section(),300,150),{status:'hit',x:4,vertical:6});
});

test('perspectiva conserva coordenadas físicas tras cambiar dimensiones, proporción y posición',()=>{
  const scene=section();
  scene.camera=centerCamera(new PerspectiveCamera(90,2,.1,100));
  scene.camera.position.z=8;
  const wide=pick(scene,600,200);
  assert.equal(wide.status,'hit');
  close(wide.x,12);
  close(wide.vertical,6);
  scene.camera.aspect=1;
  scene.camera.updateProjectionMatrix();
  const square={left:20,top:300,width:320,height:320};
  const resized=pick(scene,260,420,square);
  assert.equal(resized.status,'hit');
  close(resized.x,12);
  close(resized.vertical,6);
});

test('el rayo invierte traslación, rotación y escala del padre del plano',()=>{
  const scene=section();
  const parent=new Group();
  parent.add(scene.plane);
  scene.plane.position.set(2,-1,0);
  parent.position.set(10,4,6);
  parent.rotation.y=Math.PI/2;
  parent.scale.set(2,3,4);
  scene.camera.position.set(30,-2,-2);
  scene.camera.lookAt(10,-2,-2);
  const hit=pick(scene);
  assert.equal(hit.status,'hit');
  close(hit.x,10);
  close(hit.vertical,3);
});

test('los hits del borde inferior entran y el proveedor MAC excluye máximos exactos',()=>{
  const scene=section();
  const provider=live(new Tunnel('empty',4));
  const lower=pick(scene,100,450);
  const right=pick(scene,900,250);
  const top=pick(scene,500,50);
  assert.deepEqual(lower,{status:'hit',x:0,vertical:0});
  assert.equal(provider.query(lower.x,lower.vertical).status,'valid');
  assert.equal(provider.query(right.x,right.vertical).status,'outside-domain');
  assert.equal(provider.query(top.x,top.vertical).status,'outside-domain');
});

test('el plano fuera del cuadro o de la profundidad visible carece de hit',()=>{
  const scene=section();
  scene.plane.position.x+=9;
  assert.deepEqual(pick(scene),{status:'no-hit'});
  scene.plane.position.x=8;
  scene.camera.far=10;
  scene.camera.updateProjectionMatrix();
  assert.deepEqual(pick(scene),{status:'no-hit'});
});

test('el plano y sus ancestros deben ser visibles, incluso con la opacidad del shader',()=>{
  const scene=section();
  scene.plane.visible=false;
  assert.deepEqual(pick(scene),{status:'plane-unavailable'});
  scene.plane.visible=true;
  const parent=new Group();
  parent.add(scene.plane);
  parent.visible=false;
  assert.deepEqual(pick(scene),{status:'plane-unavailable'});
  parent.visible=true;
  scene.plane.material=new ShaderMaterial({uniforms:{opacity:{value:0}},side:DoubleSide});
  assert.deepEqual(pick(scene),{status:'plane-unavailable'});
  scene.plane.material.uniforms.opacity.value=.001;
  assert.equal(pick(scene).status,'hit');
});

test('una malla opaca delante del plano ocluye y una malla detrás permite el hit',()=>{
  const scene=section(), mesh=box(5), group=new Group();
  group.add(mesh);
  scene.occluders=[group];
  assert.deepEqual(pick(scene),{status:'occluded'});
  mesh.position.z=-5;
  assert.equal(pick(scene).status,'hit');
});

test('la oclusión ignora mallas invisibles, ancestros ocultos y materiales transparentes',()=>{
  const scene=section(), mesh=box(5), inner=new Group(), root=new Group();
  inner.add(mesh);
  root.add(inner);
  scene.occluders=[root];
  inner.visible=false;
  assert.equal(pick(scene).status,'hit');
  inner.visible=true;
  mesh.visible=false;
  assert.equal(pick(scene).status,'hit');
  mesh.visible=true;
  mesh.material.visible=false;
  assert.equal(pick(scene).status,'hit');
  mesh.material.visible=true;
  mesh.material.transparent=true;
  assert.equal(pick(scene).status,'hit');
});

test('el plano cercano de la cámara recorta un oclusor antes de consultar',()=>{
  const scene=section();
  scene.occluders=[box(8)];
  scene.camera.near=15;
  scene.camera.updateProjectionMatrix();
  assert.equal(pick(scene).status,'hit');
});

function pointer(overrides={}) {
  return {pointerId:1,isPrimary:true,button:0,clientX:500,clientY:250,...overrides};
}

test('el gesto admite un clic primario con deriva pequeña y descarta botón derecho',()=>{
  const gesture=new ProbeGesture();
  gesture.start(pointer());
  gesture.move(pointer({clientX:503}));
  assert(gesture.end(pointer({clientX:504})));
  gesture.start(pointer({button:2}));
  assert(!gesture.end(pointer({button:2})));
});

test('el arrastre y el movimiento coalescido de ida y regreso cancelan el clic',()=>{
  const gesture=new ProbeGesture();
  const far=pointer({clientX:500+CLICK_SLOP+1});
  gesture.start(pointer());
  gesture.move(far);
  gesture.move(pointer());
  assert(!gesture.end(pointer()));
  gesture.start(pointer());
  gesture.move(pointer({getCoalescedEvents:()=>[far,pointer()]}));
  assert(!gesture.end(pointer()));
  gesture.start(pointer());
  assert(!gesture.end(far));
});

test('dos contactos invalidan todo el gesto y la sonda acepta un toque posterior',()=>{
  const gesture=new ProbeGesture(), second=pointer({pointerId:2,isPrimary:false});
  gesture.start(pointer());
  gesture.start(second);
  assert(!gesture.end(second));
  assert(!gesture.end(pointer()));
  gesture.start(pointer());
  assert(gesture.end(pointer()));
});

test('cancelar un contacto o perder la captura impide completar su selección',()=>{
  const gesture=new ProbeGesture();
  gesture.start(pointer());
  gesture.cancel(pointer());
  assert(!gesture.end(pointer()));
  gesture.start(pointer());
  gesture.reset();
  assert(!gesture.end(pointer()));
});

test('el hit del canal vacío alimenta la flecha a 4 m/s y un sólido deja solo el marcador',()=>{
  const scene=section(), glyph=new ProbeGlyph(scene.plane);
  const hit=pick(scene,410,250);
  assert.equal(hit.status,'hit');
  const uniform=live(new Tunnel('empty',4)).query(hit.x,hit.vertical);
  glyph.update(uniform);
  assert.equal(uniform.magnitude,4);
  assert.equal(uniform.angle,0);
  assert(glyph.group.visible && glyph.arrow.visible);
  close(glyph.arrow.cone.position.y,.72);
  close(new Vector3(0,1,0).applyQuaternion(glyph.arrow.quaternion).x,1);
  const blocked=live(new Tunnel('block',4)).query(hit.x,hit.vertical);
  glyph.update(blocked);
  assert.equal(blocked.status,'solid');
  assert(glyph.group.visible && !glyph.arrow.visible);
  close(glyph.group.position.x,-1.8);
});

test('la proyección nula deja un marcador y el límite visual conserva la magnitud física',()=>{
  const scene=section(), glyph=new ProbeGlyph(scene.plane);
  const still=live(new Tunnel('empty',0)).query(3,4);
  glyph.update(still);
  assert.equal(still.projectedMagnitude,0);
  assert(still.status==='valid' && glyph.group.visible && !glyph.arrow.visible);
  const fast=live(new Tunnel('empty',32));
  glyph.update(fast.query(8,4));
  close(glyph.arrow.cone.position.y,1.65);
  const edge=fast.query(15.9,4);
  glyph.update(edge);
  close(glyph.arrow.cone.position.y,.1);
  assert.equal(edge.projectedMagnitude,32);
});

function harness(tunnel) {
  const state=section(), canvas=new EventTarget(), toggle=new EventTarget(), clearButton=new EventTarget();
  canvas.classList={toggle:()=>{}};
  canvas.getBoundingClientRect=()=>rect;
  const view={...state,renderer:{domElement:canvas},cameraMode:'section',modelGroup:new Group(),chamberFrame:new Group(),chamberFloor:new Group()};
  const panelFields=Object.fromEntries(['status','source','geometry','position','cell','velocity','magnitude','angle','time']
    .map(key=>[key,{dataset:{probe:key},textContent:''}]));
  const panel=new ProbePanel({querySelectorAll:()=>Object.values(panelFields),dataset:{}});
  const glyph=new ProbeGlyph(view.plane);
  const fixture={view,canvas,toggle,clearButton,panel,panelFields,glyph,blocked:null};
  fixture.controller=new ProbeController({view,provider:live(tunnel),glyph,panel,toggle,clearButton,
    getBlocker:()=>fixture.blocked,getGeometry:()=> 'Geometría de prueba'});
  fixture.click=(clientX,clientY)=>{
    for (const type of ['pointerdown','pointerup']) canvas.dispatchEvent(Object.assign(new Event(type),pointer({clientX,clientY})));
  };
  return fixture;
}

test('el controlador refresca el tiempo en la misma posición y limpia los datos rechazados',()=>{
  const tunnel=new Tunnel('block',4), h=harness(tunnel);
  h.click(300,250);
  assert.equal(h.controller.selection,null);
  h.toggle.checked=true;
  h.click(395,250);
  const previous=h.controller.selection;
  assert(previous && h.glyph.arrow.visible);
  assert.equal(h.panelFields.time.textContent,'0.000 s');
  tunnel.step(.003);
  h.controller.refresh();
  assert.deepEqual(h.controller.selection,previous);
  assert.equal(h.panelFields.time.textContent,'0.003 s');
  h.view.cameraMode='orbit';
  h.view.modelGroup.add(box(5));
  h.click(500,250);
  assert.equal(h.controller.selection,null);
  assert.match(h.panelFields.status.textContent,/ocluido/i);
  assert.equal(h.panelFields.magnitude.textContent,'—');
  assert(!h.glyph.group.visible);
});

test('ocultar el plano, comparar y fallar el solver suspenden las lecturas',()=>{
  const h=harness(new Tunnel('empty',4));
  h.toggle.checked=true;
  h.click(500,250);
  h.view.plane.visible=false;
  h.controller.sync();
  assert.equal(h.panelFields.magnitude.textContent,'—');
  assert.match(h.panelFields.status.textContent,/plano científico no disponible/i);
  h.view.plane.visible=true;
  h.blocked='comparison';
  h.controller.sync();
  h.click(300,250);
  assert.equal(h.panelFields.magnitude.textContent,'—');
  assert.match(h.panelFields.status.textContent,/comparación/i);
  h.blocked=null;
  h.controller.sync();
  assert.deepEqual(h.controller.selection,{x:8,vertical:4});
  assert.equal(h.panelFields.magnitude.textContent,'4.00 m/s');
  h.blocked='solver-error';
  h.controller.clear();
  assert.equal(h.panelFields.time.textContent,'—');
  assert(!h.glyph.group.visible);
});
