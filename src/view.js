import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {NX,NY,H} from './tunnel.js';
const vert=`
varying vec2 fieldUV;
void main(){
 fieldUV=uv;
 gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);
}`;
const frag=`
uniform sampler2D field;
uniform int mode;
uniform float opacity;
varying vec2 fieldUV;
void main(){
 vec4 d=texture2D(field,fieldUV);
 vec3 low=vec3(.10,.16,.32), mid=vec3(.12,.65,.67), high=vec3(.99,.87,.42);
 float t=clamp(length(d.rg)/16.,0.,1.);
 vec3 c=t<.5?mix(low,mid,2.*t):mix(mid,high,2.*t-1.);
 if(mode==0)c=mix(vec3(.065,.13,.18),vec3(.72,.99,.94),d.b);
 if(mode==2)c=vec3(.09,.16,.21);
 if(d.a<.5){if(opacity<1.)discard; c=vec3(.76,.80,.83);}
 gl_FragColor=vec4(c,opacity);
}`;
export class View {
  constructor(host) {
    this.host=host;
    this.renderer=new T.WebGLRenderer({antialias:true});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    host.append(this.renderer.domElement);
    this.scene=new T.Scene();
    this.scene.background=new T.Color(0x142433);
    this.sectionCamera=new T.OrthographicCamera(-8.65,8.65,4.65,-4.65,.1,100);
    this.orbitCamera=new T.PerspectiveCamera(42,1,.1,100);
    this.camera=this.sectionCamera;
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.minZoom=.5; this.controls.maxZoom=6;
    this.truck=new T.Group();this.scene.add(this.truck);
    this.scene.add(new T.AmbientLight(0xffffff,1.45));
    const light=new T.DirectionalLight(0xffffff,2.1);
    light.position.set(-4,10,7);this.scene.add(light);
    const floor=new T.GridHelper(16,32,0x526b79,0x304351);
    floor.scale.z=2.8/16;
    floor.position.set(8,-.04,0);this.scene.add(floor);
    const frame=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(16,8,2.8)),new T.LineBasicMaterial({color:0x668698,transparent:true,opacity:.6}));
    frame.position.set(8,4,0);this.scene.add(frame);
    this.data=new Float32Array(NX*NY*4);
    this.texture=new T.DataTexture(this.data,NX,NY,T.RGBAFormat,T.FloatType);
    this.material=new T.ShaderMaterial({uniforms:{field:{value:this.texture},mode:{value:1},opacity:{value:1}},vertexShader:vert,fragmentShader:frag,side:T.DoubleSide});
    this.plane=new T.Mesh(new T.PlaneGeometry(16,8),this.material);
    this.plane.position.set(8,4,0);this.scene.add(this.plane);
    new ResizeObserver(()=>this.resize()).observe(host);
    this.pose('section');
  }
  resize(){
    const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight);
    const half=Math.max(4.65,8.65*h/w);
    Object.assign(this.sectionCamera,{left:-half*w/h,right:half*w/h,top:half,bottom:-half});
    this.orbitCamera.aspect=w/h;
    this.sectionCamera.updateProjectionMatrix();this.orbitCamera.updateProjectionMatrix();this.renderer.setSize(w,h,false);
  }
  pose(mode){
    const orbit=mode==='orbit';
    this.camera=orbit?this.orbitCamera:this.sectionCamera;
    this.controls.object=this.camera;
    this.controls.enableRotate=orbit;
    this.controls.minDistance=4;this.controls.maxDistance=60;
    this.controls.target.set(8,4,0);
    this.camera.position.set(...(orbit?[0,10,23]:[8,4,24]));
    this.camera.zoom=1;this.controls.update();this.resize();
    this.truck.visible=orbit;
    this.material.uniforms.opacity.value=orbit ? .52 : 1;
    this.material.transparent=orbit;this.material.depthWrite=!orbit;
    this.material.needsUpdate=true;
  }
  model(t,kind){
    for(const obj of [...this.truck.children]){
      this.truck.remove(obj);obj.geometry.dispose();obj.material.dispose();
    }
    const add=(g,color,x,y,z)=>{
      const m=new T.Mesh(g,new T.MeshLambertMaterial({color}));
      m.position.set(x,y,z);this.truck.add(m);return m;
    };
    const vehicle=['A','B','C'].includes(kind);
    t.shapes.forEach((poly,i)=>{
      const shape=new T.Shape(poly.map(([x,y])=>new T.Vector2(x,y)));
      const depth=1.7;
      add(new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}),vehicle?['#eef0ec','#434e55','#42638a','#285aa2','#ba996d','#a5c5d5'][i]:kind==='sports'?'#cb3346':'#a6b7c3',0,0,-depth/2);
    });
    if(kind==='sports'){
      for(const side of [-1,1]){
        const z=side*.88;
        const pane=new T.Shape([[5.68,1.21],[6.44,1.75],[7.58,1.75],[8.35,1.21]].map(([x,y])=>new T.Vector2(x,y)));
        const win=add(new T.ShapeGeometry(pane),'#24394a',0,0,z);win.material.side=T.DoubleSide;
        for(const x of [4.85,8.52]){
          const wheel=add(new T.CylinderGeometry(.44,.44,.30,32),'#222931',x,.44,z);
          wheel.rotation.x=Math.PI/2;
          add(new T.CylinderGeometry(.24,.24,.04,24),'#acbac1',x,.44,z+side*.16).rotation.x=Math.PI/2;
        }
      }
    }
    if(!vehicle)return;
    for(const side of [-1,1]){
      const z=side*.88;
      const pane=new T.Shape([new T.Vector2(4.17,1.55),new T.Vector2(4.61,2.18),new T.Vector2(5.55,2.18),new T.Vector2(5.55,1.55)]);
      const window=add(new T.ShapeGeometry(pane),'#345267',0,0,z);
      window.material.side=T.DoubleSide;
      for(const x of [5.91,7.37,8.83,10.28])
        add(new T.BoxGeometry(.10,2.22,.09),'#2f68af',x,2.05,z);
      for(const y of [1.15,1.65,2.15,2.65,3.09])
        add(new T.BoxGeometry(4.45,.12,.08),'#326ab2',8.11,y,z);
      for(const x of [4.85,9.45]){
        const wheel=add(new T.CylinderGeometry(.48,.48,.3,24),'#232a30',x,.48,z);
        wheel.rotation.x=Math.PI/2;
        add(new T.CylinderGeometry(.22,.22,.035,16),'#93a1a9',x,.48,z+side*.15).rotation.x=Math.PI/2;
      }
    }
  }
  update(t){
    const f=t.f;
    for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){
      const k=(i+1)*f.numY+j+1, d=4*(j*NX+i);
      this.data[d]=(f.u[k]+f.u[k+f.numY])/2;
      this.data[d+1]=(f.v[k]+f.v[k+1])/2;
      this.data[d+2]=1-f.m[k];this.data[d+3]=f.s[k];
    }
    this.texture.needsUpdate=true;
  }
  draw(){this.renderer.render(this.scene,this.camera);}
}
