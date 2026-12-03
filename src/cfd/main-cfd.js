import './cfd.css';
import {loadCfdSceneContent} from './cfd-scene-content.js';
import {createCfdReadout,fillCfdLegend} from './cfd-readout.js';
import {CfdView} from './cfd-view.js';

const get=id=>document.getElementById(`cfd-${id}`);
const showReading=createCfdReadout(get);

async function openCfd() {
  const url=new URL(`${import.meta.env.BASE_URL}cfd/drivaerml/run_1/`,location.href);
  const content=await loadCfdSceneContent(url);
  const {grid,source,coordinateSystem}=content.provider.metadata;
  let view;
  try {
    view=new CfdView(get('viewport'),content,showReading);
  } catch (error) {
    content.dispose();
    throw error;
  }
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
  toggle.addEventListener('change',()=>view.setVehicleVisible(toggle.checked));
  for (const control of [orbit,section,reset,opacity,toggle]) control.disabled=false;
  get('case').textContent=`${content.metadata.vehicleName} · DrivAerML ${source.caseId} · plano Y = ${coordinateSystem.planeOffset} m`;
  get('reference').textContent=`U∞ ${source.referenceSpeed.toFixed(3)} m/s`;
  get('reference').hidden=false;
  get('grid').textContent=`${source.array} · CellData · malla ${grid.columns} × ${grid.rows} · X longitudinal, Y transversal, Z vertical`;
  fillCfdLegend(document.querySelector('.cfd-ramp'),get('ticks'),content.metadata.displayMaxSpeed);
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
