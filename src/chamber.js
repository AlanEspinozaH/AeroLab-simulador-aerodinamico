import * as T from 'three';
import {WIDTH,HEIGHT} from './tunnel.js';

export function buildChamber() {
  const frame=new T.Group(), floor=new T.Group();
  const steel=new T.MeshStandardMaterial({color:0x527188,roughness:.48,metalness:.32});
  const base=new T.MeshStandardMaterial({color:0x1b3446,roughness:.85});
  const platform=new T.MeshStandardMaterial({color:0x304d60,roughness:.72,polygonOffset:true,polygonOffsetFactor:1});
  const inlet=new T.MeshBasicMaterial({color:0x42b6bb});
  const outlet=new T.MeshBasicMaterial({color:0x839ab6});
  const depth=5.6;
  function box(group,material,w,h,d,x,y,z) {
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);
    group.add(mesh);
  }
  box(floor,base,WIDTH+.55,.36,depth+.65,WIDTH/2,-.23,0);
  box(floor,platform,WIDTH,.09,depth,WIDTH/2,-.05,0);
  box(floor,steel,8.4,.025,2.8,7.3,-.014,0);
  const grid=new T.GridHelper(WIDTH,32,0x7294a4,0x456274);
  grid.scale.z=depth/WIDTH;
  grid.position.set(WIDTH/2,.006,0);
  floor.add(grid);

  for (const x of [0,WIDTH]) {
    const marker=x===0 ? inlet : outlet;
    box(frame,steel,.17,.18,depth+.12,x,HEIGHT,0);
    box(frame,marker,.38,.027,depth,x,.016,0);
    for (const side of [-1,1]) {
      box(frame,steel,.15,HEIGHT,.15,x,HEIGHT/2,side*depth/2);
      box(frame,steel,.41,.20,.4,x,.1,side*depth/2);
      box(frame,marker,.164,.8,.164,x,HEIGHT-.5,side*depth/2);
    }
    const arrow=new T.Shape([
      [-.55,-.10],[.04,-.10],[.04,-.30],[.56,0],[.04,.30],[.04,.10],[-.55,.10],
    ].map(([a,b])=>new T.Vector2(a,b)));
    const chevron=new T.Mesh(new T.ShapeGeometry(arrow),marker);
    chevron.rotation.x=-Math.PI/2;
    chevron.position.set(x===0 ? 1.05 : WIDTH-1.05,.032,0);
    frame.add(chevron);
  }
  const glass=new T.MeshBasicMaterial({color:0x6baad7,transparent:true,opacity:.085,depthWrite:false});
  for (const side of [-1,1]) {
    const z=side*depth/2;
    box(frame,steel,WIDTH,.125,.15,WIDTH/2,HEIGHT,z);
    box(frame,steel,WIDTH,.13,.13,WIDTH/2,.04,z);
    // Inward normals keep the near wall open from either side of the chamber.
    const panel=new T.Mesh(new T.PlaneGeometry(WIDTH-.18,2.7),glass);
    panel.position.set(WIDTH/2,1.42,z);
    panel.rotation.y=side>0 ? Math.PI : 0;
    frame.add(panel);
  }
  return {frame,floor};
}
