import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {NX,NY,WIDTH,HEIGHT} from './tunnel.js';
import {buildChamber} from './chamber.js';
import {buildModel,disposeModel} from './models.js';
import {centerU,centerV,FLUID_COLOR,rgb,SMOKE_COLORS,SOLID_COLOR,SPEED_COLORS,SPEED_MAX} from './field.js';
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
uniform bool section;
uniform float speedMax;
uniform vec3 speedColors[5];
uniform vec3 smokeColors[2];
uniform vec3 solidColor;
uniform vec3 fluidColor;
varying vec2 fieldUV;
vec3 speedColor(float value){
 float t=4.*clamp(value/speedMax,0.,1.);
 for(int i=0;i<4;i++){
  if(t<=float(i+1))return mix(speedColors[i],speedColors[i+1],t-float(i));
 }
 return speedColors[4];
}
void main(){
 vec4 d=texture2D(field,fieldUV);
 vec3 c=speedColor(length(d.rg));
 if(mode==0)c=mix(smokeColors[0],smokeColors[1],clamp(d.b,0.,1.));
 if(mode==2)c=fluidColor;
 if(d.a<.5){if(!section)discard; c=solidColor;}
 gl_FragColor=vec4(c,opacity);
}`;
const shaderColor=hex=>new T.Vector3(...rgb(hex)).divideScalar(255);

export class View {
  constructor(host) {
    this.host=host;
    this.renderer=new T.WebGLRenderer({antialias:true});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    host.append(this.renderer.domElement);
    this.scene=new T.Scene();
    this.scene.background=new T.Color(0x101c2a);
    this.sectionCamera=new T.OrthographicCamera(-8.65,8.65,4.65,-4.65,.1,100);
    this.orbitCamera=new T.PerspectiveCamera(42,1,.1,100);
    this.camera=this.sectionCamera;
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.minZoom=.5; this.controls.maxZoom=6;
    this.modelGroup=new T.Group();
    const {frame,floor}=buildChamber();
    this.chamberFrame=frame;
    this.chamberFloor=floor;
    this.scene.add(this.modelGroup,frame,floor);
    this.scene.add(new T.HemisphereLight(0xc3e3ff,0x52747e,1.45));
    const key=new T.DirectionalLight(0xfff1df,2.05);
    key.position.set(-5,11,7);
    const fill=new T.DirectionalLight(0x8ecdff,1.4);
    fill.position.set(15,8,-8);
    this.scene.add(key,fill);
    this.data=new Float32Array(NX*NY*4);
    this.texture=new T.DataTexture(this.data,NX,NY,T.RGBAFormat,T.FloatType);
    this.material=new T.ShaderMaterial({
      uniforms:{
        field:{value:this.texture},mode:{value:1},opacity:{value:1},section:{value:true},
        speedMax:{value:SPEED_MAX},speedColors:{value:SPEED_COLORS.map(shaderColor)},
        smokeColors:{value:SMOKE_COLORS.map(shaderColor)},solidColor:{value:shaderColor(SOLID_COLOR)},
        fluidColor:{value:shaderColor(FLUID_COLOR)},
      },
      vertexShader:vert,fragmentShader:frag,side:T.DoubleSide,transparent:true,
      depthWrite:false,forceSinglePass:true,
    });
    this.plane=new T.Mesh(new T.PlaneGeometry(WIDTH,HEIGHT),this.material);
    this.plane.position.set(WIDTH/2,HEIGHT/2,0);
    this.plane.renderOrder=1;
    this.scene.add(this.plane);
    this.resizeObserver=new ResizeObserver(()=>this.resize());
    this.resizeObserver.observe(host);
    this.pose('section');
  }
  resize(){
    const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight);
    const half=Math.max(HEIGHT/2+.65,(WIDTH/2+.65)*h/w);
    Object.assign(this.sectionCamera,{left:-half*w/h,right:half*w/h,top:half,bottom:-half});
    this.orbitCamera.aspect=w/h;
    const fit=Math.max(1,1.45*h/w);
    this.orbitCamera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(21))*fit));
    this.sectionCamera.updateProjectionMatrix();this.orbitCamera.updateProjectionMatrix();this.renderer.setSize(w,h,false);
  }
  pose(mode){
    this.cameraMode=mode;
    const section=mode==='section';
    this.camera=section ? this.sectionCamera : this.orbitCamera;
    this.controls.object=this.camera;
    this.controls.enableRotate=!section;
    this.controls.maxPolarAngle=section ? Math.PI : Math.PI/2-.025;
    this.controls.minDistance=2.6;
    this.controls.maxDistance=55;
    this.controls.maxTargetRadius=8;
    this.modelGroup.visible=!section;
    this.chamberFrame.visible=mode==='orbit';
    this.chamberFloor.visible=!section;
    this.plane.visible=mode!=='inspect';
    this.material.uniforms.section.value=section;
    this.resetCamera();
  }
  resetCamera(){
    const target=this.controls.target;
    if(this.cameraMode==='inspect' && this.modelGroup.children.length) {
      const bounds=new T.Box3().setFromObject(this.modelGroup);
      bounds.getCenter(target);
      const span=bounds.getSize(new T.Vector3()).length();
      this.camera.position.copy(target).addScaledVector(new T.Vector3(-.7,.36,1),span*1.15);
    } else if(this.cameraMode==='section') {
      target.set(WIDTH/2,HEIGHT/2,0);
      this.camera.position.set(target.x,target.y,24);
    } else {
      target.set(WIDTH/2,HEIGHT*.375,0);
      this.camera.position.set(-1.8,8.85,16.8);
    }
    this.controls.cursor.copy(target);
    this.camera.zoom=1;
    this.controls.update();
    this.resize();
  }
  field(mode,opacity,shown){
    const section=this.cameraMode==='section';
    this.material.uniforms.mode.value=mode;
    this.material.uniforms.opacity.value=section ? 1 : opacity;
    this.plane.visible=section || (this.cameraMode==='orbit' && shown && opacity>0);
  }
  model(t,kind){
    disposeModel(this.modelGroup);
    buildModel(this.modelGroup,t.shapes,kind);
    if(this.cameraMode==='inspect') this.resetCamera();
  }
  update(t){
    const f=t.f;
    let clipped=0;
    for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){
      const k=(i+1)*f.numY+j+1, d=4*(j*NX+i);
      const u=centerU(f,k), v=centerV(f,k);
      this.data[d]=u;this.data[d+1]=v;
      this.data[d+2]=1-f.m[k];this.data[d+3]=f.s[k];
      if(f.s[k] && u*u+v*v>SPEED_MAX*SPEED_MAX) clipped++;
    }
    this.texture.needsUpdate=true;
    return clipped;
  }
  draw(){this.renderer.render(this.scene,this.camera);}
}
