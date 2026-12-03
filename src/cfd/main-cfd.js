import './cfd.css';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CFD_RAMP_CSS,loadCfdCase} from './cfd-case.js';
import {CfdView,checkVehicleBounds} from './cfd-view.js';

const get=id=>document.getElementById(`cfd-${id}`);
const number=new Intl.NumberFormat('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
const format=value=>number.format(value);
const messages={
  idle:'Selecciona un punto del campo.',
  valid:'Velocidad media · celda válida',
  solid:'Sólido verificado',
  'no-data':'Sin datos en esta celda',
  'outside-domain':'Fuera del recorte',
  'no-hit':'El toque quedó fuera del plano.',
  occluded:'La carrocería oculta este punto. Usa el corte longitudinal.',
  'plane-unavailable':'Sube la opacidad para consultar el plano.',
};

function showReading(status,reading) {
  const heading=get('probe-status');
  heading.textContent=messages[status];
  heading.dataset.status=status;
  if (reading) {
    const {position,cell,metadata}=reading;
    get('position').textContent=[position.x,metadata.coordinateSystem.planeOffset,position.vertical].map(format).join(' · ');
    get('cell').textContent=cell ? `${cell.column} · ${cell.row}` : '—';
  } else {
    get('position').textContent=get('cell').textContent='—';
  }
  for (const field of ['vector','speed','projected','angle']) get(field).textContent='—';
  if (status==='valid') {
    const {velocity,magnitude,projectedMagnitude,angle}=reading;
    get('vector').textContent=[velocity.x,velocity.y,velocity.z].map(format).join(' · ');
    get('speed').textContent=`${format(magnitude)} m/s`;
    get('projected').textContent=`${format(projectedMagnitude)} m/s`;
    get('angle').textContent=angle===null ? 'Indefinido' : `${format(angle*180/Math.PI)}°`;
  }
}

async function openCfd() {
  const url=new URL(`${import.meta.env.BASE_URL}cfd/drivaerml/run_1/`,location.href);
  const data=await loadCfdCase(url);
  const {grid,source,coordinateSystem}=data.provider.metadata;
  const vehicle=(await new GLTFLoader().parseAsync(data.vehicleBuffer,'')).scene;
  checkVehicleBounds(vehicle,data.metadata.transform.vehicleBoundsSceneM);
  const view=new CfdView(get('viewport'),data,vehicle,showReading);
  const orbit=get('orbit'), section=get('section'), reset=get('reset'), opacity=get('opacity'), toggle=get('vehicle');
  const select=mode=>{
    orbit.setAttribute('aria-pressed',String(mode==='orbit'));
    section.setAttribute('aria-pressed',String(mode==='section'));
    get('viewport').dataset.camera=mode;
    view.setMode(mode);
  };
  orbit.addEventListener('click',()=>select('orbit'));
  section.addEventListener('click',()=>select('section'));
  reset.addEventListener('click',()=>view.reset());
  opacity.addEventListener('input',()=>{
    get('opacity-value').value=`${opacity.value} %`;
    view.setOpacity(Number(opacity.value)/100);
  });
  toggle.addEventListener('change',()=>{
    vehicle.visible=toggle.checked;
    view.clear();
  });
  for (const control of [orbit,section,reset,opacity,toggle]) control.disabled=false;
  get('case').textContent=`${data.metadata.vehicleName} · DrivAerML ${source.caseId} · plano Y = ${coordinateSystem.planeOffset} m`;
  get('reference').textContent=`U∞ ${source.referenceSpeed.toFixed(3)} m/s`;
  get('reference').hidden=false;
  get('grid').textContent=`${source.array} · CellData · malla ${grid.columns} × ${grid.rows} · X longitudinal, Y transversal, Z vertical`;
  const ticks=get('ticks');
  for (let i=0;i<=6;i++) {
    const tick=document.createElement('span');
    const value=Number((i*data.metadata.displayMaxSpeed/6).toFixed(1));
    tick.textContent=`${i===6?'≥':''}${value}`;
    ticks.append(tick);
  }
  document.querySelector('.cfd-ramp').style.background=CFD_RAMP_CSS;
  get('viewport').dataset.camera='orbit';
  get('viewport').dataset.ready='true';
  get('legend').hidden=false;
  get('loading').hidden=true;
  window.addEventListener('pagehide',event=>{if (!event.persisted) view.dispose();});
}

openCfd().catch(error=>{
  const loading=get('loading');
  loading.setAttribute('role','alert');
  loading.textContent=`El caso científico no se pudo cargar. ${error.message}`;
  console.error(error);
});
