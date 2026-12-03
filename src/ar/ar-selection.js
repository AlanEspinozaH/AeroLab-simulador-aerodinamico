import {Raycaster} from 'three';
import {ProbeGesture} from '../probe/probe-controller.js';
import {pointerToNdc} from '../probe/probe-raycast.js';

export function pickAnchoredCube(clientX,clientY,rect,{camera,anchor,cube}) {
  if (!anchor.visible || !anchor.group.visible || !cube.visible) return null;
  const ndc=pointerToNdc(clientX,clientY,rect);
  if (!ndc) return null;
  camera.updateWorldMatrix(true,false);
  anchor.group.updateWorldMatrix(true,true);
  const ray=new Raycaster();
  ray.setFromCamera(ndc,camera);
  const hit=ray.intersectObject(cube,false)[0];
  return hit ? anchor.group.worldToLocal(hit.point) : null;
}

export function installCubeSelection(canvas,objects,onPick,signal) {
  const gesture=new ProbeGesture();
  const listeners={signal};
  canvas.addEventListener('pointerdown',event=>{
    if (!objects.anchor.visible) return;
    gesture.start(event);
    canvas.setPointerCapture(event.pointerId);
  },listeners);
  canvas.addEventListener('pointermove',event=>gesture.move(event),listeners);
  canvas.addEventListener('pointerup',event=>{
    if (!gesture.end(event) || !objects.anchor.visible) return;
    onPick(pickAnchoredCube(event.clientX,event.clientY,canvas.getBoundingClientRect(),objects));
  },listeners);
  for (const name of ['pointercancel','lostpointercapture']) {
    canvas.addEventListener(name,event=>gesture.cancel(event),listeners);
  }
  return {clear(){gesture.reset();onPick(null);}};
}
