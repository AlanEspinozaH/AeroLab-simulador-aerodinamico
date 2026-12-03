import {isProbePlaneAvailable,raycastProbe} from './probe-raycast.js';

export const CLICK_SLOP=6;

export class ProbeGesture {
  #pointers=new Set();
  #candidate=null;

  start({pointerId,isPrimary,button,clientX,clientY}) {
    this.#pointers.add(pointerId);
    this.#candidate=this.#pointers.size===1 && isPrimary && button===0
      ? {pointerId,x:clientX,y:clientY} : null;
  }

  move(event) {
    const initial=this.#candidate;
    if (event.pointerId!==initial?.pointerId) return;
    const beyondSlop=({clientX,clientY})=>Math.hypot(clientX-initial.x,clientY-initial.y)>CLICK_SLOP;
    if (beyondSlop(event) || event.getCoalescedEvents?.().some(beyondSlop)) this.#candidate=null;
  }

  end(event) {
    this.move(event);
    const click=event.pointerId===this.#candidate?.pointerId && event.button===0;
    this.cancel(event);
    return click;
  }

  cancel({pointerId}) {
    this.#pointers.delete(pointerId);
    if (this.#candidate?.pointerId===pointerId) this.#candidate=null;
  }

  reset() {
    this.#candidate=null;
    this.#pointers.clear();
  }
}

export class ProbeController {
  constructor({view,provider,glyph,panel,toggle,clearButton,getGeometry,getBlocker}) {
    this.view=view;
    this.provider=provider;
    this.glyph=glyph;
    this.panel=panel;
    this.toggle=toggle;
    this.clearButton=clearButton;
    this.getGeometry=getGeometry;
    this.getBlocker=getBlocker;
    this.selection=null;
    this.notice=null;
    this.gesture=new ProbeGesture();
    const canvas=view.renderer.domElement;
    // Observe at the target before OrbitControls releases its pointer capture on pointerup.
    canvas.addEventListener('pointerdown',event=>{
      if (this.toggle.checked && !this.getBlocker()) this.gesture.start(event);
    },true);
    canvas.addEventListener('pointermove',event=>this.gesture.move(event),true);
    canvas.addEventListener('pointerup',event=>{
      if (this.gesture.end(event) && this.toggle.checked && !this.getBlocker()) {
        this.pick(event,canvas.getBoundingClientRect());
      }
    },true);
    for (const name of ['pointercancel','lostpointercapture']) {
      canvas.addEventListener(name,event=>this.gesture.cancel(event),true);
    }
    toggle.addEventListener('change',()=>this.clear());
    clearButton.addEventListener('click',()=>this.clear());
  }

  pick(event,rect) {
    const {cameraMode,camera,plane,modelGroup,chamberFrame,chamberFloor}=this.view;
    const occluders=cameraMode==='orbit' ? [modelGroup,chamberFrame,chamberFloor] : [];
    const hit=raycastProbe(event.clientX,event.clientY,rect,{camera,plane,grid:this.provider.metadata.grid,occluders});
    this.selection=hit.status==='hit' ? {x:hit.x,vertical:hit.vertical} : null;
    this.notice=hit.status==='hit' || hit.status==='plane-unavailable' ? null : hit.status;
    this.refresh();
  }

  clear() {
    this.selection=null;
    this.notice=null;
    this.sync();
  }

  sync() {
    this.gesture.reset();
    this.refresh();
  }

  refresh() {
    const enabled=this.toggle.checked;
    const blocker=this.getBlocker()??(isProbePlaneAvailable(this.view.plane) ? null : 'plane-unavailable');
    const reading=enabled && !blocker && this.selection
      ? this.provider.query(this.selection.x,this.selection.vertical) : null;
    this.glyph.update(reading);
    this.panel.update({enabled,geometry:this.getGeometry(),status:blocker??reading?.status??this.notice??'ready',
      reading,metadata:this.provider.metadata});
    this.clearButton.hidden=!enabled;
    this.clearButton.disabled=!(this.selection || this.notice);
    this.view.renderer.domElement.classList.toggle('probe-aim',enabled && !blocker);
  }
}
