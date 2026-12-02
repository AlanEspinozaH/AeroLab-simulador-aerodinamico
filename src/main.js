import './style.css';
import {Tunnel} from './tunnel.js';
import {Particles} from './particles.js';
import {View} from './view.js';
const el=id=>document.getElementById(id);
let view;
try {view=new View(el('viewport'));}
catch(error){el('viewport').textContent='Se requiere WebGL 2. Activa la aceleración gráfica y recarga la página.';throw error;}
const markers=new Particles();
view.scene.add(markers.object);
let tunnel, paused=false, debt=0, frames=0, steps=0, last=performance.now(), report=last;
function reset(){
  tunnel=new Tunnel(el('kind').value,Number(el('speed').value));
  el('wind').textContent=tunnel.speed+' m/s';
  markers.reset(tunnel);
  view.model(tunnel,el('kind').value);
  debt=0;steps=0;frames=0;report=performance.now();el('rates').textContent='—';
  refresh();
}
function refresh(){
  view.update(tunnel);el('time').textContent=tunnel.time.toFixed(3)+' s';
}
function tick(){
  const dt=tunnel.step(.003);
  markers.advance(tunnel,dt);steps++;
}
function pause(value){
  paused=value;debt=0;
  el('pause').textContent=paused?'Continuar':'Pausar';
  el('status').textContent=paused?'En pausa':'En marcha';
  el('step').disabled=!paused;
}
function mode(){
  const n=Number(el('mode').value);
  view.material.uniforms.mode.value=n;
  markers.object.visible=n===0;
  const labels=[['Concentración relativa','0','1'],['Velocidad · m/s','0','8','≥16'],['Máscara física','Fluido','Sólido']];
  const colors=['#11212e,#b8fcf0','#1a2952,#1fa6ab,#fcde6b','#172936 50%,#c2ccd4 50%'];
  el('scale').textContent=labels[n][0];el('ramp').style.background='linear-gradient(90deg,'+colors[n]+')';
  el('ticks').replaceChildren(...labels[n].slice(1).map(s=>{const span=document.createElement('span');span.textContent=s;return span;}));
}
el('kind').onchange=el('speed').onchange=el('reset').onclick=reset;
el('speed').oninput=()=>{el('wind').textContent=el('speed').value+' m/s';};
el('camera').onchange=()=>{view.pose(el('camera').value); if(el('camera').value==='section'){el('showField').checked=true;view.plane.visible=true;} el('showField').disabled=el('camera').value==='section';};
el('showField').onchange=()=>{view.plane.visible=el('showField').checked;};
el('showField').disabled=true;
el('mode').onchange=mode;el('pause').onclick=()=>pause(!paused);
el('step').onclick=()=>{tick();refresh();};
document.addEventListener('visibilitychange',()=>{last=performance.now();debt=0;});
reset();mode();pause(false);
function frame(now){
  const elapsed=Math.max(0,(now-last)/1000);last=now;
  if(!paused){
    debt=Math.min(debt+elapsed,2/30);
    let changed=false;
    while(debt>=1/30){tick();debt-=1/30;changed=true;}
    if(changed)refresh();
  }
  view.draw();frames++;
  if(now-report>=1000){
    const seconds=(now-report)/1000;
    el('rates').textContent=Math.round(frames/seconds)+' FPS / '+Math.round(steps/seconds)+' Hz';
    frames=steps=0;report=now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
