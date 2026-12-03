import {
  Box3, DataTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {cfdPointToScene} from '../probe/field-coordinates.js';
import {isProbePlaneAvailable,raycastProbe} from '../probe/probe-raycast.js';
import {ProbeGlyph} from '../probe/probe-view.js';
import {fieldPixels,loadCfdCase} from './cfd-case.js';

function disposeGraph(root) {
  const geometries=new Set(), materials=new Set(), textures=new Set();
  root.traverse(object=>{
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const material of [object.material].flat()) materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}

export function checkVehicleBounds(vehicle,expected) {
  const actual=new Box3().setFromObject(vehicle);
  for (const key of ['min','max']) {
    if (!Array.isArray(expected?.[key]) || expected[key].length!==3 ||
        actual[key].toArray().some((value,i)=>!Number.isFinite(expected[key][i]) || Math.abs(value-expected[key][i])>.0001)) {
      throw new RangeError('La geometría GLB no coincide con el marco físico del caso');
    }
  }
  return actual;
}

function parseVehicle(buffer) {
  return new GLTFLoader().parseAsync(buffer,'').then(gltf=>gltf.scene);
}

export async function loadCfdSceneContent(base,{signal,request,loadVehicle=parseVehicle}={}) {
  const data=await loadCfdCase(base,{request,signal});
  signal?.throwIfAborted();
  const vehicle=await loadVehicle(data.vehicleBuffer);
  try {
    signal?.throwIfAborted();
    const bounds=checkVehicleBounds(vehicle,data.metadata.transform.vehicleBoundsSceneM);
    return new CfdSceneContent(data,vehicle,bounds);
  } catch (error) {
    disposeGraph(vehicle);
    throw error;
  }
}

export class CfdSceneContent {
  #disposed=false;

  constructor({provider,velocity,validity,metadata},vehicle,vehicleBounds) {
    const {grid,source,coordinateSystem}=provider.metadata;
    this.provider=provider;
    this.metadata=metadata;
    this.vehicle=vehicle;
    this.vehicleBounds=vehicleBounds;
    this.root=new Group();
    this.root.name='Contenido CFD registrado';
    const texture=new DataTexture(fieldPixels(velocity,validity,metadata.displayMaxSpeed),grid.columns,grid.rows);
    texture.colorSpace=SRGBColorSpace;
    texture.minFilter=texture.magFilter=NearestFilter;
    texture.needsUpdate=true;
    this.plane=new Mesh(
      new PlaneGeometry(grid.width,grid.height),
      new MeshBasicMaterial({map:texture,side:DoubleSide,transparent:true,depthWrite:false,opacity:.78}),
    );
    this.plane.position.copy(cfdPointToScene({
      x:grid.xMin+grid.width/2,y:coordinateSystem.planeOffset,z:grid.verticalMin+grid.height/2,
    },provider.metadata));
    this.glyph=new ProbeGlyph(this.plane,{lengthPerSpeed:.95/source.referenceSpeed,minLength:.24,maxLength:1.5});
    this.root.add(this.plane,vehicle);
  }

  get available(){return !this.#disposed && isProbePlaneAvailable(this.plane);}

  setVehicleVisible(visible) {
    this.vehicle.visible=visible;
    this.setReading(null);
  }

  setFieldVisible(visible) {
    this.plane.visible=visible;
    this.setReading(null);
  }

  setOpacity(opacity) {
    this.plane.material.opacity=opacity;
    if (!opacity) this.setReading(null);
  }

  setReading(reading) {
    this.glyph.update(reading);
    this.glyph.group.position.z=.003;
  }

  pick(clientX,clientY,rect,camera,{occlusion=true}={}) {
    if (!this.available) return {status:'plane-unavailable',reading:null};
    const {grid}=this.provider.metadata;
    const occluders=occlusion && this.vehicle.visible ? [this.vehicle] : [];
    const hit=raycastProbe(clientX,clientY,rect,{camera,plane:this.plane,grid,occluders});
    if (hit.status!=='hit') return {status:hit.status,reading:null};
    const reading=this.provider.query(hit.x,hit.vertical);
    return {status:reading.status,reading};
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed=true;
    this.root.removeFromParent();
    disposeGraph(this.root);
    this.root.clear();
  }
}
