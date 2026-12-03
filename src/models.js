import * as T from 'three';

// The full polygon stays in the middle rings. The outer rings shape the sides.
function bodyGeometry(poly,width,taper) {
  const contour=poly.map(([x,y])=>new T.Vector2(x,y));
  if (T.ShapeUtils.isClockWise(contour)) contour.reverse();
  const bounds=new T.Box2().setFromPoints(contour);
  const center=bounds.getCenter(new T.Vector2());
  const sidePoint=([x,y])=>[T.MathUtils.lerp(x,center.x,taper),T.MathUtils.lerp(y,center.y,taper)];
  const rings=[[-width/2,true],[-width*.41,false],[width*.41,false],[width/2,true]];
  const positions=[];
  const point=(index,ring)=>{
    const {x,y}=contour[index];
    const [z,outer]=rings[ring];
    return [...(outer ? sidePoint([x,y]) : [x,y]),z];
  };
  for (let ring=0;ring<rings.length-1;ring++) {
    for (let i=0;i<contour.length;i++) {
      const next=(i+1)%contour.length;
      const a=point(i,ring), b=point(next,ring), c=point(next,ring+1), d=point(i,ring+1);
      positions.push(...a,...b,...c,...a,...c,...d);
    }
  }
  for (const [a,b,c] of T.ShapeUtils.triangulateShape(contour,[])) {
    positions.push(...point(a,0),...point(c,0),...point(b,0));
    positions.push(...point(a,3),...point(b,3),...point(c,3));
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.computeVertexNormals();
  return {geometry,sidePoint};
}

export function buildModel(group,shapes,kind) {
  const truck=['A','B','C'].includes(kind);
  const sports=kind==='sports';
  const materials=new Map();
  function add(geometry,color,x=0,y=0,z=0) {
    if (!materials.has(color)) {
      materials.set(color,new T.MeshStandardMaterial({color,roughness:.55,metalness:.13,side:T.DoubleSide}));
    }
    const mesh=new T.Mesh(geometry,materials.get(color));
    mesh.position.set(x,y,z);
    group.add(mesh);
    return mesh;
  }
  const box=(w,h,d,color,x,y,z)=>add(new T.BoxGeometry(w,h,d),color,x,y,z);
  const tube=(r,depth,color,x,y,z)=>{
    const mesh=add(new T.CylinderGeometry(r,r,depth,24),color,x,y,z);
    mesh.rotation.x=Math.PI/2;
    return mesh;
  };
  const body=shapes.map((poly,i)=>{
    const width=truck ? [1.94,1.52,1.91,1.95,1.73,1.78][i] : sports ? 2.03 : 1.75;
    const color=truck ? [0xe7e9e3,0x23313e,0x2d5d8e,0x2d609c,0xa9865d,0xc5d6df][i]
      : sports ? 0xbb293e : 0x98aebe;
    const shell=bodyGeometry(poly,width,sports ? .14 : truck && i===0 ? .045 : 0);
    add(shell.geometry,color);
    return shell;
  });
  if (!truck && !sports) return;

  const bodySide=truck ? .97 : 1.015;
  const wheelRadius=truck ? .48 : .44;
  const glass=0x213b50, rubber=0x151b23, rim=0xa2b0bf;
  const physical=shapes[0];
  function frontGlass(lower,upper,side,rear=false) {
    const [a,b]=[physical[lower],physical[upper]];
    const offset=rear ? .012 : -.012;
    const base=new T.Vector2(...a).lerp(new T.Vector2(...b),.08);
    const top=new T.Vector2(...a).lerp(new T.Vector2(...b),.92);
    const inner=.035*side, outer=bodySide*.8*side;
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute([
      base.x+offset,base.y,inner,base.x+offset,base.y,outer,top.x+offset,top.y,outer,
      top.x+offset,top.y,outer,top.x+offset,top.y,inner,base.x+offset,base.y,inner,
    ],3));
    geometry.computeVertexNormals();
    add(geometry,glass);
  }
  for (const side of [-1,1]) {
    const sideZ=side*(bodySide+.004);
    const window=truck ? [[4.23,1.55],[4.65,2.18],[5.58,2.18],[5.58,1.55]]
      : [[5.78,1.21],[6.44,1.77],[7.57,1.77],[8.37,1.21]];
    const pane=new T.Shape(window.map(p=>new T.Vector2(...body[0].sidePoint(p))));
    add(new T.ShapeGeometry(pane),glass,0,0,sideZ);
    frontGlass(truck ? 4 : 3,truck ? 3 : 4,side);
    if (sports) frontGlass(6,5,side,true);
    const wheelZ=side*(bodySide-.015);
    for (const x of truck ? [4.86,9.38] : [4.84,8.51]) {
      tube(wheelRadius,.33,rubber,x,wheelRadius,wheelZ);
      tube(wheelRadius*.66,.04,0x3c4854,x,wheelRadius,wheelZ+side*.17);
      tube(wheelRadius*.53,.045,rim,x,wheelRadius,wheelZ+side*.19);
      tube(wheelRadius*.21,.05,0x536373,x,wheelRadius,wheelZ+side*.212);
    }
    if (truck) {
      box(.3,.085,.035,0x384b56,5.42,1.42,sideZ);
      box(.11,.23,.14,0x263842,4.25,1.93,sideZ+side*.13);
      box(.07,.18,.32,0xe7ece5,3.982,1.12,side*.69);
      box(.06,.26,.54,0x303c47,3.986,1.09,side*.32);
      box(.07,.13,.86,0x536471,3.98,.87,side*.46);
      box(.055,.13,.23,0xb12935,10.37,.87,side*.78);
      const railZ=side*.95;
      for (const x of [5.91,7.37,8.83,10.28]) box(.105,2.17,.105,0x28609c,x,2.05,railZ);
      for (const y of [1.15,1.65,2.15,2.65,3.09]) box(4.45,.11,.085,0x3876b3,8.105,y,railZ);
      // These vertical supports and cargo seams sit outside the physical section.
      box(.115,.82,.115,0x2d609c,5.02,2.57,railZ);
      box(.115,.82,.115,0x2d609c,6.21,2.57,railZ);
      if (kind!=='A') {
        for (const x of [7.44,8.97]) box(.028,2.19,.013,0x785d41,x,2.08,side*.87);
        box(3.92,.028,.013,0x785d41,8.28,2.07,side*.87);
      }
    } else {
      box(.065,.10,.38,0xe4f4ed,4.006,.86,side*.53);
      box(.059,.10,.40,0xe34151,9.255,.86,side*.53);
      box(.23,.045,.027,0x642738,7.32,1.15,sideZ);
      box(2.45,.11,.055,0x6c2639,6.67,.66,side*(bodySide+.015));
    }
  }
}

export function disposeModel(group) {
  const materials=new Set();
  for (const mesh of group.children) {
    mesh.geometry.dispose();
    materials.add(mesh.material);
  }
  for (const material of materials) material.dispose();
  group.clear();
}
