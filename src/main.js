import './style.css';
import {Tunnel,STEP_CAP} from './tunnel.js';
import {Particles} from './particles.js';
import {View} from './view.js';
import {FLUID_COLOR,SMOKE_COLORS,SOLID_COLOR,SPEED_COLORS,SPEED_MAX} from './field.js';
import {COMPARISON_TIME,drawSnapshot,TruckComparison} from './experiment.js';
import {LiveFieldProvider} from './probe/live-field-provider.js';
import {ProbeController} from './probe/probe-controller.js';
import {ProbeGlyph,ProbePanel} from './probe/probe-view.js';
const el=id=>document.getElementById(id);
let view;
try {view=new View(el('viewport'));}
catch(error){el('viewport').textContent='Se requiere WebGL 2. Activa la aceleración gráfica y recarga la página.';throw error;}
const markers=new Particles();
view.scene.add(markers.object);
const comparison=el('comparison');
let activeComparison;
const INTERVAL=1/30;
let tunnel, paused=false, debt=0, frames=0, steps=0, advanced=0;
let last=performance.now(), report=last, clipped=0;
const live=new LiveFieldProvider(()=>tunnel);
const probe=new ProbeController({
  view,provider:live,glyph:new ProbeGlyph(view.plane),panel:new ProbePanel(el('probePanel')),
  toggle:el('enableProbe'),clearButton:el('clearProbe'),
  getGeometry:()=>el('kind').selectedOptions[0].textContent,
  getBlocker:()=>comparison.open ? 'comparison' : el('error').hidden ? null : 'solver-error',
});
function reset(){
  tunnel=new Tunnel(el('kind').value,Number(el('speed').value));
  el('wind').textContent=tunnel.speed+' m/s';
  markers.reset(tunnel);
  view.model(tunnel,el('kind').value);
  debt=0;steps=0;frames=0;advanced=0;last=report=performance.now();
  el('rates').textContent=el('ratio').textContent='—';
  el('error').hidden=true;
  pause(paused);
  probe.clear();
  refresh();
}
function refresh(){
  clipped=view.update(tunnel);
  if(markers.object.visible) markers.updateGeometry();
  el('time').textContent=tunnel.time.toFixed(3)+' s';
  showClipping();
  probe.refresh();
}
function tick(){
  try {
    const dt=tunnel.step(STEP_CAP);
    markers.advance(tunnel,dt);
    advanced+=dt;
    steps++;
  } catch (error) {
    pause(true);
    el('error').hidden=false;
    el('step').disabled=true;
    el('pause').disabled=true;
    probe.clear();
    console.error(error);
    return false;
  }
  return true;
}
function pause(value){
  paused=value;debt=0;
  el('pause').textContent=paused?'Continuar':'Pausar';
  el('status').textContent=paused?'En pausa':'En marcha';
  el('step').disabled=!paused;
  el('pause').disabled=false;
}
function showClipping(){
  const shown=Number(el('mode').value)===1 && view.plane.visible && clipped>0;
  el('clipped').hidden=!shown;
  if(shown) el('clipped').textContent=`${clipped} celdas por encima de ${SPEED_MAX} m/s`;
}
function visualization(){
  const camera=el('camera').value, inspect=camera==='inspect', orbit=camera==='orbit';
  const n=Number(el('mode').value);
  const showField=el('showField').checked;
  const showTrails=el('showTrails').checked;
  view.field(n,Number(el('opacity').value)/100,showField);
  markers.object.visible=!inspect && showTrails;
  if(markers.object.visible) markers.updateGeometry();
  el('mode').disabled=inspect || (orbit && !showField);
  el('showField').disabled=!orbit;
  el('opacity').disabled=!orbit || !showField;
  el('showTrails').disabled=inspect;
  el('density').disabled=inspect || !showTrails;
  el('legend').hidden=!view.plane.visible;
  el('flowLabels').hidden=inspect;
  el('flowLabels').dataset.camera=camera;
  el('opacityValue').textContent=el('opacity').value+' %';
  el('cameraHelp').textContent=camera==='section'
    ? 'Desplaza con el botón derecho y usa la rueda para acercar.'
    : 'Arrastra para orbitar y usa la rueda o un gesto de pinza para acercar.';
  const labels=[['Concentración relativa','0','1'],['Velocidad · m/s','0',String(SPEED_MAX/2),'≥'+SPEED_MAX],['Máscara física','Fluido','Sólido']];
  const colors=[SMOKE_COLORS,SPEED_COLORS,[FLUID_COLOR+' 50%',SOLID_COLOR+' 50%']];
  el('scale').textContent=labels[n][0];
  el('ramp').style.background='linear-gradient(90deg,'+colors[n].join(',')+')';
  el('ticks').replaceChildren(...labels[n].slice(1).map(s=>{const span=document.createElement('span');span.textContent=s;return span;}));
  showClipping();
  probe.sync();
}
el('kind').onchange=el('speed').onchange=el('reset').onclick=reset;
el('speed').oninput=()=>{el('wind').textContent=el('speed').value+' m/s';};
function changeCamera(){
  view.pose(el('camera').value);
  visualization();
}
el('camera').onchange=changeCamera;
el('resetCamera').onclick=()=>view.resetCamera();
el('mode').onchange=el('showField').onchange=el('showTrails').onchange=el('opacity').oninput=visualization;
el('density').oninput=()=>{
  el('densityValue').textContent=el('density').value;
  markers.setDensity(Number(el('density').value),tunnel);
};
el('pause').onclick=()=>pause(!paused);
el('step').onclick=()=>{if(tick()) refresh();};

function startComparison(){
  const run=new TruckComparison(tunnel.speed);
  activeComparison=run;
  el('comparisonResults').hidden=true;
  el('comparisonProgress').hidden=false;
  el('comparisonProgress').value=0;
  el('comparisonStatus').textContent='Calculando los dos ensayos…';
  el('comparisonParams').textContent=`Entrada ${tunnel.speed} m/s · 160 × 80 celdas · 16 × 8 m · ${COMPARISON_TIME.toFixed(3)} s físicos`;
  el('comparisonRamp').style.background='linear-gradient(90deg,'+SPEED_COLORS.join(',')+')';
  el('closeComparison').textContent='Cancelar';
  debt=0;
  comparison.showModal();
  probe.sync();
  function batch(){
    if(activeComparison!==run || !comparison.open) return;
    try {
      const deadline=performance.now()+12;
      do { run.advance(); } while(!run.complete && performance.now()<deadline);
      el('comparisonProgress').value=run.time/COMPARISON_TIME;
      if(!run.complete) {
        requestAnimationFrame(batch);
        return;
      }
      const metrics=run.metrics();
      const clippedB=drawSnapshot(el('snapshotB'),run.b), clippedC=drawSnapshot(el('snapshotC'),run.c);
      el('comparisonStatus').textContent=`Ensayos completados · ${run.b.steps} pasos por caso`;
      el('difference').textContent=`${metrics.difference.toFixed(4)} m/s`;
      el('localDifference').textContent=`${metrics.localDifference.toFixed(4)} m/s`;
      el('commonCells').textContent=String(metrics.common);
      el('divergence').textContent=`${metrics.divB.toFixed(4)} / ${metrics.divC.toFixed(4)} s⁻¹`;
      el('comparisonClipped').hidden=!(clippedB || clippedC);
      el('comparisonClipped').textContent=`Celdas por encima de ${SPEED_MAX} m/s · B ${clippedB} / C ${clippedC}`;
      el('comparisonResults').hidden=false;
    } catch(error) {
      el('comparisonStatus').textContent='No se pudo completar la comparación.';
      console.error(error);
    }
    el('comparisonProgress').hidden=true;
    el('closeComparison').textContent='Cerrar';
  }
  requestAnimationFrame(batch);
}
el('compare').onclick=startComparison;
el('closeComparison').onclick=()=>comparison.close();
comparison.addEventListener('close',()=>{
  if(!comparison.open) {
    activeComparison=null;
    probe.sync();
  }
});
document.addEventListener('visibilitychange',()=>{last=performance.now();debt=0;});
reset();
el('density').oninput();
changeCamera();
function frame(now){
  const elapsed=Math.max(0,(now-last)/1000);last=now;
  if(comparison.open){
    frames=steps=advanced=0;report=now;
    requestAnimationFrame(frame);
    return;
  }
  if(!paused){
    debt=Math.min(debt+elapsed,2*INTERVAL);
    let changed=false;
    while(debt>=INTERVAL && tick()){debt-=INTERVAL;changed=true;}
    if(changed)refresh();
  }
  view.draw();frames++;
  if(now-report>=1000){
    const seconds=(now-report)/1000;
    el('rates').textContent=Math.round(frames/seconds)+' FPS / '+Math.round(steps/seconds)+' Hz';
    el('ratio').textContent=(advanced/seconds).toFixed(3)+'×';
    frames=steps=advanced=0;report=now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
