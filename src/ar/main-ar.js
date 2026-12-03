import './ar.css';
import {CameraSession,cameraErrorMessage} from './camera-session.js';

const get=id=>document.getElementById(id);
const start=get('ar-start'), stop=get('ar-stop'), status=get('ar-state');
const container=get('ar-stage'), orient=get('ar-axes'), output=get('ar-coordinates');
const placeholder=get('ar-placeholder');
const targetUrl=new URL(`${import.meta.env.BASE_URL}targets/target.mind`,location.href);

const labels={
  idle:'Cámara detenida.',
  initializing:'Inicializando cámara y seguimiento…',
  searching:'Buscando la imagen objetivo…',
  found:'Imagen detectada. Toca el cubo para seleccionarlo.',
  lost:'Imagen perdida. Vuelve a apuntar a la tarjeta.',
  stopping:'Deteniendo cámara…',
};

const session=new CameraSession({
  async createTracking(events) {
    const {createMindARTracking}=await import('./ar-tracking.js');
    return createMindARTracking({container,targetUrl,orient,...events,onPick:point=>{
      output.value=point ? point.toArray().map((value,index)=>`${'XYZ'[index]} ${value.toFixed(3)}`).join(' · ') : '—';
    }});
  },
  onState(state,error) {
    const inactive=state==='idle' || state==='error';
    start.disabled=!inactive;
    stop.disabled=inactive || state==='stopping';
    status.dataset.state=state;
    status.textContent=error ? cameraErrorMessage(error) : labels[state];
    placeholder.hidden=!(inactive || state==='initializing');
    if (state!=='found') output.value='—';
    if (error && !['SecurityError','NotAllowedError','NotFoundError','NotReadableError','NotSupportedError'].includes(error.name)) {
      console.error(error);
    }
  },
});

start.addEventListener('click',()=>void session.start());
stop.addEventListener('click',()=>void session.stop());
window.addEventListener('pagehide',()=>void session.stop());
