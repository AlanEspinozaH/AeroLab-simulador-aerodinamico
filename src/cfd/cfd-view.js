import {
  AmbientLight, Box3, Color, DataTexture, DirectionalLight, DoubleSide, GridHelper, Mesh, MeshBasicMaterial,
  NearestFilter, OrthographicCamera, PerspectiveCamera, Plane, PlaneGeometry, Scene, SRGBColorSpace,
  Vector3, WebGLRenderer,
} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {ProbeGesture} from '../probe/probe-controller.js';
import {cfdPointToScene} from '../probe/field-coordinates.js';
import {raycastProbe} from '../probe/probe-raycast.js';
import {ProbeGlyph} from '../probe/probe-view.js';
import {fieldPixels} from './cfd-case.js';

export class CfdView {
  constructor(container,data,vehicle,onReading) {
    const {provider,velocity,validity,metadata}=data;
    const {grid,source}=provider.metadata;
    this.container=container;
    this.provider=provider;
    this.onReading=onReading;
    this.vehicle=vehicle;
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

    this.texture=new DataTexture(fieldPixels(velocity,validity,metadata.displayMaxSpeed),grid.columns,grid.rows);
    this.texture.colorSpace=SRGBColorSpace;
    this.texture.minFilter=this.texture.magFilter=NearestFilter;
    this.texture.needsUpdate=true;
    this.plane=new Mesh(
      new PlaneGeometry(grid.width,grid.height),
      new MeshBasicMaterial({map:this.texture,side:DoubleSide,transparent:true,depthWrite:false,opacity:.78}),
    );
    this.plane.position.copy(cfdPointToScene({
      x:grid.xMin+grid.width/2,y:provider.metadata.coordinateSystem.planeOffset,z:grid.verticalMin+grid.height/2,
    },provider.metadata));
    this.glyph=new ProbeGlyph(this.plane,{lengthPerSpeed:.95/source.referenceSpeed,minLength:.24,maxLength:1.5});
    this.glyph.group.position.z=.002;
    this.clip=new Plane(new Vector3(0,0,-1),0);
    this.vehicleMaterials=new Set();
    vehicle.traverse(node=>{if (node.isMesh) this.vehicleMaterials.add(node.material);});
    const ground=new GridHelper(grid.width,29,0x385466,0x223549);
    ground.position.set(grid.width/2,0,0);
    this.ground=ground;
    const key=new DirectionalLight(0xe2f4ff,2.6);
    key.position.set(2,8,6);
    const fill=new DirectionalLight(0xa5c3ef,1.4);
    fill.position.set(10,3,-6);
    this.scene.add(this.plane,vehicle,ground,new AmbientLight(0xd9ebff,1.3),key,fill);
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
    const previous=this.plane.material.opacity;
    this.plane.material.opacity=value;
    if (!value) this.clear('plane-unavailable');
    else if (!previous) this.clear();
    else this.render();
  }

  clear(status='idle') {
    this.gesture.reset();
    this.glyph.update(null);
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
      const {grid}=this.provider.metadata;
      const {status,x,vertical}=raycastProbe(event.clientX,event.clientY,canvas.getBoundingClientRect(),{
        camera:this.camera,plane:this.plane,grid,
        occluders:this.mode==='orbit' && this.vehicle.visible ? [this.vehicle] : [],
      });
      if (status!=='hit') return this.clear(status);
      const reading=this.provider.query(x,vertical);
      this.glyph.update(reading);
      this.glyph.group.position.z=.003;
      this.onReading(reading.status,reading);
      this.render();
    },true);
    for (const event of ['lostpointercapture','pointercancel']) {
      canvas.addEventListener(event,pointer=>this.gesture.cancel(pointer),true);
    }
  }

  dispose() {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.scene.traverse(object=>{
      object.geometry?.dispose();
      object.material?.dispose();
    });
    this.texture.dispose();
    this.renderer.dispose();
  }
}

export function checkVehicleBounds(vehicle,expected) {
  const actual=new Box3().setFromObject(vehicle);
  for (const key of ['min','max']) {
    if (!Array.isArray(expected?.[key]) || expected[key].length!==3 ||
        actual[key].toArray().some((value,i)=>!Number.isFinite(expected[key][i]) || Math.abs(value-expected[key][i])>.0001)) {
      throw new RangeError('La geometría GLB no coincide con el marco físico del caso');
    }
  }
}
