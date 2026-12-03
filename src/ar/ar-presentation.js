import {Group,MathUtils} from 'three';

export const AR_PRESENTATION=Object.freeze({targetWidths:1.5,tilt:MathUtils.degToRad(60),clearance:.025});

/** The child stays in metres. Position and scale belong to this parent only. */
export function mountArPresentation(content,anchor,options=AR_PRESENTATION) {
  const {width,height}=content.provider.metadata.grid;
  const {min,max}=content.vehicleBounds;
  const {targetWidths,tilt,clearance}=options;
  const scale=targetWidths/width;
  const sin=Math.sin(tilt), cos=Math.cos(tilt);
  const lowest=Math.min(sin*Math.min(min.y,0),sin*Math.max(max.y,height))+
    Math.min(cos*Math.min(min.z,0),cos*Math.max(max.z,0));
  const presentation=new Group();
  presentation.name='Presentación de DrivAerML en el ancla';
  presentation.scale.setScalar(scale);
  presentation.rotation.x=tilt;
  presentation.position.set(-targetWidths/2,-height*scale*cos/2,clearance-lowest*scale);
  presentation.add(content.root);
  anchor.group.add(presentation);
  return presentation;
}
