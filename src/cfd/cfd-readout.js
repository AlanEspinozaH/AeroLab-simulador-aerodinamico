import {CFD_RAMP_CSS} from './cfd-case.js';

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
const format=new Intl.NumberFormat('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});

export function createCfdReadout(get,{overrides={},positionDigits=2}={}) {
  const positionFormat=new Intl.NumberFormat('es-PE',{minimumFractionDigits:positionDigits,maximumFractionDigits:positionDigits});
  return (status,reading)=>{
    const heading=get('probe-status');
    heading.textContent=overrides[status]??messages[status];
    heading.dataset.status=status;
    if (reading) {
      const {position,cell,metadata}=reading;
      get('position').textContent=[position.x,metadata.coordinateSystem.planeOffset,position.vertical].map(positionFormat.format).join(' · ');
      get('cell').textContent=cell ? `${cell.column} · ${cell.row}` : '—';
    } else {
      get('position').textContent=get('cell').textContent='—';
    }
    for (const field of ['vector','speed','projected','angle']) get(field).textContent='—';
    if (status==='valid') {
      const {velocity,magnitude,projectedMagnitude,angle}=reading;
      get('vector').textContent=[velocity.x,velocity.y,velocity.z].map(format.format).join(' · ');
      get('speed').textContent=`${format.format(magnitude)} m/s`;
      get('projected').textContent=`${format.format(projectedMagnitude)} m/s`;
      get('angle').textContent=angle===null ? 'Indefinido' : `${format.format(angle*180/Math.PI)}°`;
    }
  };
}

export function fillCfdLegend(ramp,ticks,maxSpeed) {
  const labels=Array.from({length:7},(_,i)=>{
    const tick=document.createElement('span');
    const value=Number((i*maxSpeed/6).toFixed(1));
    tick.textContent=`${i===6?'≥':''}${value}`;
    return tick;
  });
  ticks.replaceChildren(...labels);
  ramp.style.background=CFD_RAMP_CSS;
}
