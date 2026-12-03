import {AxesHelper,BoxGeometry,DirectionalLight,HemisphereLight,Mesh,MeshStandardMaterial} from 'three';
import {installCubeSelection} from './ar-selection.js';
import {MindARThree,trackingTensorFlow} from './vendor/mindar-image-three.prod.js';

export function createMindARTracking({container,targetUrl,orient,signal,onTracking,onPick,onError}) {
  signal.throwIfAborted();
  const mindar=new MindARThree({container,maxTrack:1,uiLoading:'no',uiScanning:'no',uiError:'no'});
  const {renderer,scene,camera}=mindar;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  mindar.cssRenderer.domElement.remove();
  const canvas=renderer.domElement;
  canvas.className='ar-canvas';
  const anchor=mindar.addAnchor(0);
  const cube=new Mesh(new BoxGeometry(.26,.26,.26),new MeshStandardMaterial({color:0x49d9cb,roughness:.65}));
  cube.position.z=.15;
  const axes=new AxesHelper(.36);
  axes.visible=orient.checked;
  anchor.group.add(cube,axes);
  const light=new DirectionalLight(0xffead9,2);
  light.position.set(-1,2,3);
  scene.add(new HemisphereLight(0xddeaff,0x446579,1.45),light);

  const selection=installCubeSelection(canvas,{camera,anchor,cube},point=>{
    cube.material.color.set(point ? 0xffd373 : 0x49d9cb);
    onPick(point);
  },signal);
  anchor.onTargetFound=()=>onTracking(true);
  anchor.onTargetLost=()=>{
    selection.clear();
    onTracking(false);
  };
  orient.addEventListener('change',()=>{axes.visible=orient.checked;},{signal});

  const video=document.createElement('video');
  video.className='ar-video';
  video.muted=true;
  video.playsInline=true;
  // MindAR's resize calibration aligns a centered video crop with its camera.
  mindar.video=video;
  container.prepend(video);
  const resize=()=>{
    if (mindar.controller && video.videoWidth && container.clientWidth && container.clientHeight) mindar.resize();
  };
  const observer=new ResizeObserver(resize);
  observer.observe(container);
  video.addEventListener('resize',resize,{signal});
  let controller;
  signal.addEventListener('abort',()=>{
    renderer.setAnimationLoop(null);
    (controller??mindar.controller)?.stopProcessVideo();
    video.pause();
    video.srcObject=null;
    observer.disconnect();
    selection.clear();
  },{once:true});

  return {
    async start(stream) {
      video.srcObject=stream;
      await video.play();
      signal.throwIfAborted();
      if (!video.videoWidth || !video.videoHeight) throw new DOMException('Vídeo sin dimensiones','NotReadableError');
      const response=await fetch(targetUrl,{signal});
      if (!response.ok) throw new Error(`No se pudo leer el target (${response.status})`);
      await mindar.startFromTargetBuffer(await response.arrayBuffer(),signal);
      signal.throwIfAborted();
      controller=mindar.controller;
      controller.worker.addEventListener('error',onError,{signal});
      controller.processVideo(video).catch(onError);
      renderer.setAnimationLoop(()=>renderer.render(scene,camera));
    },
    async dispose() {
      controller??=mindar.controller;
      if (controller) {
        controller.stopProcessVideo();
        controller.worker.terminate();
        // Unblock a frame awaiting a reply that will no longer arrive.
        controller.workerMatchDone?.({targetIndex:-1,modelViewTransform:null});
        controller.workerTrackDone?.({modelViewTransform:null});
      }
      renderer.setAnimationLoop(null);
      observer.disconnect();
      cube.geometry.dispose();
      cube.material.dispose();
      axes.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      video.remove();
      if (controller) {
        await controller.processingTask?.catch(()=>{});
        // This page has one TensorFlow consumer. Drop its tensors and backend
        // only after the previous loop can no longer use them.
        trackingTensorFlow.engine().reset();
      }
    },
  };
}
