import {ProbeGesture} from '../probe/probe-controller.js';

function tracked(anchor) {
  return anchor.visible && anchor.group.visible;
}

export function pickArField(clientX,clientY,rect,visibleRect,{camera,anchor,content}) {
  if (!tracked(anchor)) return {status:'tracking-unavailable',reading:null};
  const {left,top,right,bottom}=visibleRect;
  if (clientX<left || clientX>=right || clientY<top || clientY>=bottom) {
    return {status:'no-hit',reading:null};
  }
  return content.pick(clientX,clientY,rect,camera);
}

export function installArSelection(canvas,stage,objects,onReading,signal) {
  const gesture=new ProbeGesture();
  const {anchor,content}=objects;
  const clear=(status='tracking-unavailable')=>{
    gesture.reset();
    content.setReading(null);
    onReading(status,null);
  };
  const listeners={signal};
  canvas.addEventListener('pointerdown',event=>{
    if (!tracked(anchor) || !content.available) return;
    gesture.start(event);
    canvas.setPointerCapture(event.pointerId);
  },listeners);
  canvas.addEventListener('pointermove',event=>gesture.move(event),listeners);
  canvas.addEventListener('pointerup',event=>{
    if (!gesture.end(event) || !tracked(anchor) || !content.available) return;
    const {status,reading}=pickArField(event.clientX,event.clientY,canvas.getBoundingClientRect(),
      stage.getBoundingClientRect(),objects);
    content.setReading(reading);
    onReading(status,reading);
  },listeners);
  for (const name of ['pointercancel','lostpointercapture']) {
    canvas.addEventListener(name,event=>gesture.cancel(event),listeners);
  }
  return {clear};
}
