import {Raycaster,Vector2} from 'three';

export function pointerToNdc(clientX,clientY,{left,top,width,height}) {
  if (![clientX,clientY,left,top,width,height].every(Number.isFinite) || width<=0 || height<=0) return null;
  const x=(clientX-left)/width, y=(clientY-top)/height;
  if (x<0 || x>1 || y<0 || y>1) return null;
  return new Vector2(2*x-1,1-2*y);
}

function effectivelyVisible(object) {
  for (let node=object;node;node=node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

export function isProbePlaneAvailable(plane) {
  const {material}=plane;
  const opacity=material.uniforms?.opacity?.value??material.opacity;
  return effectivelyVisible(plane) && material.visible && opacity>0;
}

function inCameraDepth({point},camera) {
  const depth=-point.clone().applyMatrix4(camera.matrixWorldInverse).z;
  return depth>=camera.near && depth<=camera.far;
}

function isOpaqueMesh({object,face}) {
  if (!object.isMesh || !effectivelyVisible(object)) return false;
  const material=Array.isArray(object.material) ? object.material[face.materialIndex] : object.material;
  return material.visible && material.colorWrite && !material.transparent && material.opacity>0;
}

export function raycastProbe(clientX,clientY,rect,{camera,plane,grid,occluders=[]}) {
  if (!isProbePlaneAvailable(plane)) return {status:'plane-unavailable'};
  const ndc=pointerToNdc(clientX,clientY,rect);
  if (!ndc) return {status:'no-hit'};

  camera.updateWorldMatrix(true,false);
  plane.updateWorldMatrix(true,false);
  const raycaster=new Raycaster();
  raycaster.setFromCamera(ndc,camera);
  const hit=raycaster.intersectObject(plane,false).find(intersection=>inCameraDepth(intersection,camera));
  if (!hit) return {status:'no-hit'};

  for (const root of occluders) root.updateWorldMatrix(true,true);
  // The tolerance avoids treating a surface at the plane itself as in front of it.
  const blocked=raycaster.intersectObjects(occluders).some(intersection=>
    intersection.distance+1e-7<hit.distance && isOpaqueMesh(intersection) && inCameraDepth(intersection,camera),
  );
  if (blocked) return {status:'occluded'};

  const local=plane.worldToLocal(hit.point);
  return {status:'hit',x:grid.xMin+grid.width/2+local.x,vertical:grid.verticalMin+grid.height/2+local.y};
}
