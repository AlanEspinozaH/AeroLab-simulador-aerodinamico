import {
  AmbientLight, Color, DirectionalLight, GridHelper, OrthographicCamera, PerspectiveCamera, Plane, Scene,
  Vector3, WebGLRenderer,
} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {ProbeGesture} from '../probe/probe-controller.js';

export class CfdView {
  constructor(container,content,onReading) {
    const {provider,vehicle}=content;
    const {grid}=provider.metadata;
    this.container=container;
    this.provider=provider;
    this.onReading=onReading;
    this.content=content;
    this.mode='orbit';
    this.scene=new Scene();
    this.scene.background=new Color('#101d2b');
    this.perspective=new PerspectiveCamera(37,1,.025,180);
    this.section=new OrthographicCamera(-1,1,1,-1,.025,180);
    this.renderer=new WebGLRenderer({antialias:true});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    this.renderer.localClippingEnabled=true;
    const canvas=this.renderer.domElement;
    canvas.setAttribute('aria-label','Plano longitudinal y vehículo DrivAerML');
    container.prepend(canvas);
    this.controls=new OrbitControls(this.perspective,canvas);
    this.controls.minDistance=2;
    this.controls.maxDistance=70;
    this.controls.maxPolarAngle=Math.PI*.5;
    this.controls.addEventListener('change',()=>this.render());

    this.clip=new Plane(new Vector3(0,0,-1),0);
    this.vehicleMaterials=new Set();
    vehicle.traverse(node=>{if (node.isMesh) for (const material of [node.material].flat()) this.vehicleMaterials.add(material);});
    const ground=new GridHelper(grid.width,29,0x385466,0x223549);
    ground.position.set(grid.width/2,0,0);
    this.ground=ground;
    const key=new DirectionalLight(0xe2f4ff,2.6);
    key.position.set(2,8,6);
    const fill=new DirectionalLight(0xa5c3ef,1.4);
    fill.position.set(10,3,-6);
    this.scene.add(content.root,ground,new AmbientLight(0xd9ebff,1.3),key,fill);
    this.resizeObserver=new ResizeObserver(()=>this.resize());
    this.resizeObserver.observe(container);
    this.gesture=new ProbeGesture();
    this.installPointer(canvas);
    this.reset();
  }

  get camera(){return this.mode==='section' ? this.section : this.perspective;}

  resize() {
    const {clientWidth:width,clientHeight:height}=this.container;
    if (!width || !height) return;
    const aspect=width/height;
    const {grid}=this.provider.metadata;
    const halfHeight=Math.max(grid.height*.64,grid.width*.54/aspect);
    this.section.left=-halfHeight*aspect;
    this.section.right=halfHeight*aspect;
    this.section.top=halfHeight;
    this.section.bottom=-halfHeight;
    this.section.updateProjectionMatrix();
    this.perspective.aspect=aspect;
    this.perspective.updateProjectionMatrix();
    this.renderer.setSize(width,height);
    this.render();
  }

  render(){this.renderer.render(this.scene,this.camera);}

  reset() {
    const {width,height}=this.provider.metadata.grid;
    const aspect=this.container.clientWidth/Math.max(1,this.container.clientHeight);
    const distance=Math.max(width*.98,width/Math.max(.78,aspect));
    this.controls.target.set(width*.48,height*.37,0);
    this.perspective.position.copy(this.controls.target).add(new Vector3(-.32,.27,1).multiplyScalar(distance));
    this.controls.update();
    this.section.position.set(width/2,height/2,25);
    this.section.lookAt(width/2,height/2,0);
    this.resize();
  }

  setMode(mode) {
    this.mode=mode;
    const section=mode==='section';
    this.controls.enabled=!section;
    this.ground.visible=!section;
    for (const material of this.vehicleMaterials) {
      material.clippingPlanes=section ? [this.clip] : [];
      material.needsUpdate=true;
    }
    this.clear();
    this.resize();
  }

  setOpacity(value) {
    const previous=this.content.available;
    this.content.setOpacity(value);
    if (!value) this.clear('plane-unavailable');
    else if (!previous) this.clear();
    else this.render();
  }

  setVehicleVisible(visible) {
    this.content.setVehicleVisible(visible);
    this.clear();
  }

  clear(status='idle') {
    this.gesture.reset();
    this.content.setReading(null);
    this.onReading(status,null);
    this.render();
  }

  installPointer(canvas) {
    canvas.addEventListener('pointerdown',event=>{
      this.gesture.start(event);
      if (this.mode==='section') canvas.setPointerCapture(event.pointerId);
    },true);
    canvas.addEventListener('pointermove',event=>this.gesture.move(event),true);
    canvas.addEventListener('pointerup',event=>{
      if (!this.gesture.end(event)) return;
      const {status,reading}=this.content.pick(event.clientX,event.clientY,canvas.getBoundingClientRect(),this.camera,
        {occlusion:this.mode==='orbit'});
      if (!reading) return this.clear(status);
      this.content.setReading(reading);
      this.onReading(status,reading);
      this.render();
    },true);
    for (const event of ['lostpointercapture','pointercancel']) {
      canvas.addEventListener(event,pointer=>this.gesture.cancel(pointer),true);
    }
  }

  dispose() {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.content.dispose();
    this.ground.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
