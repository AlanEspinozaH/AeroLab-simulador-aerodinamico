import {DirectionalLight,HemisphereLight} from 'three';
import {loadCfdSceneContent} from '../cfd/cfd-scene-content.js';
import {mountArPresentation} from './ar-presentation.js';
import {installArSelection} from './ar-selection.js';
import {MindARThree,trackingTensorFlow} from './vendor/mindar-image-three.prod.js';

export function createMindARTracking({
  container,targetUrl,caseUrl,controls,signal,onTracking,onReading,onCaseReady,onError,
}) {
  signal.throwIfAborted();
  const mindar=new MindARThree({container,maxTrack:1,uiLoading:'no',uiScanning:'no',uiError:'no'});
  const {renderer,scene,camera}=mindar;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  mindar.cssRenderer.domElement.remove();
  const canvas=renderer.domElement;
  canvas.className='ar-canvas';
  canvas.setAttribute('aria-label','DrivAerML y plano científico anclados a la tarjeta');
  const anchor=mindar.addAnchor(0);
  const light=new DirectionalLight(0xedf6ff,2.5);
  light.position.set(-1,2,3);
  scene.add(new HemisphereLight(0xe6efff,0x526b83,1.9),light);

  anchor.onTargetFound=()=>onTracking(true);
  anchor.onTargetLost=()=>{
    selection?.clear();
    onTracking(false);
  };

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
  let controller, content, presentation, selection;
  signal.addEventListener('abort',()=>{
    renderer.setAnimationLoop(null);
    (controller??mindar.controller)?.stopProcessVideo();
    video.pause();
    video.srcObject=null;
    observer.disconnect();
    selection?.clear();
  },{once:true});

  function bindControls() {
    const {vehicle,field,opacity}=controls;
    content.setVehicleVisible(vehicle.checked);
    content.setFieldVisible(field.checked);
    content.setOpacity(Number(opacity.value)/100);
    const resetReading=()=>selection.clear(anchor.visible
      ? content.available ? 'idle' : 'plane-unavailable'
      : 'tracking-unavailable');
    vehicle.addEventListener('change',()=>{
      content.setVehicleVisible(vehicle.checked);
      resetReading();
    },{signal});
    field.addEventListener('change',()=>{
      content.setFieldVisible(field.checked);
      resetReading();
    },{signal});
    opacity.addEventListener('input',()=>{
      const available=content.available;
      content.setOpacity(Number(opacity.value)/100);
      if (content.available!==available) resetReading();
    },{signal});
  }

  return {
    async start(stream) {
      video.srcObject=stream;
      await video.play();
      signal.throwIfAborted();
      if (!video.videoWidth || !video.videoHeight) throw new DOMException('Vídeo sin dimensiones','NotReadableError');
      try {
        content=await loadCfdSceneContent(caseUrl,{signal});
      } catch (error) {
        signal.throwIfAborted();
        const failure=new Error(error.message,{cause:error});
        failure.name='CfdCaseError';
        throw failure;
      }
      signal.throwIfAborted();
      presentation=mountArPresentation(content,anchor);
      selection=installArSelection(canvas,container,{camera,anchor,content},onReading,signal);
      bindControls();
      onCaseReady(content.metadata);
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
      content?.dispose();
      presentation?.removeFromParent();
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
