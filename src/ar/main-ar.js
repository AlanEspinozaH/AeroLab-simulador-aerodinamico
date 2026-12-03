import './ar.css';
import {CameraSession,cameraErrorMessage} from './camera-session.js';
import {createCfdReadout,fillCfdLegend} from '../cfd/cfd-readout.js';

const get=id=>document.getElementById(`ar-${id}`);
const start=get('start'), stop=get('stop'), status=get('state');
const container=get('stage'), placeholder=get('placeholder');
const controls={vehicle:get('vehicle'),field:get('field'),opacity:get('opacity')};
const targetUrl=new URL(`${import.meta.env.BASE_URL}targets/target.mind`,location.href);
const caseUrl=new URL(`${import.meta.env.BASE_URL}cfd/drivaerml/run_1/`,location.href);
const onReading=createCfdReadout(get,{positionDigits:3,overrides:{
  'tracking-unavailable':'Apunta a la tarjeta para habilitar la sonda.',
  'plane-unavailable':'Muestra el plano y sube su opacidad para consultar.',
  occluded:'Punto ocluido por la carrocería. Ocúltala o cambia de ángulo.',
}});

const labels={
  idle:'Cámara detenida.',
  initializing:'Iniciando cámara y cargando el caso…',
  searching:'Buscando la imagen objetivo…',
  found:'Imagen detectada. Toca el plano.',
  lost:'Imagen perdida. Vuelve a apuntar a la tarjeta.',
  stopping:'Deteniendo cámara…',
};

const session=new CameraSession({
  async createTracking(events) {
    const {createMindARTracking}=await import('./ar-tracking.js');
    return createMindARTracking({container,targetUrl,caseUrl,controls,onReading,...events,
      onCaseReady(metadata) {
        const {coordinateSystem,source}=metadata;
        get('case').textContent=`${metadata.vehicleName} · DrivAerML ${source.caseId} · Y = ${coordinateSystem.planeOffset} m · U∞ ${source.referenceSpeed.toFixed(3)} m/s`;
        fillCfdLegend(get('ramp'),get('ticks'),metadata.displayMaxSpeed);
        get('legend').hidden=false;
      },
    });
  },
  onState(state,error) {
    const inactive=state==='idle' || state==='error';
    start.disabled=!inactive;
    stop.disabled=inactive || state==='stopping';
    for (const control of Object.values(controls)) {
      control.disabled=inactive || state==='initializing' || state==='stopping';
    }
    status.dataset.state=state;
    status.textContent=error ? cameraErrorMessage(error) : labels[state];
    placeholder.hidden=!inactive;
    if (state==='found') {
      onReading(controls.field.checked && Number(controls.opacity.value)>0 ? 'idle' : 'plane-unavailable',null);
    } else {
      onReading('tracking-unavailable',null);
    }
    if (error && !['SecurityError','NotAllowedError','NotFoundError','NotReadableError','NotSupportedError'].includes(error.name)) {
      console.error(error);
    }
  },
});

controls.opacity.addEventListener('input',()=>{get('opacity-value').value=`${controls.opacity.value} %`;});
start.addEventListener('click',()=>void session.start());
stop.addEventListener('click',()=>void session.stop());
window.addEventListener('pagehide',()=>void session.stop());
