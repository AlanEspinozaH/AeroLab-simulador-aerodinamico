import {ArrowHelper,CircleGeometry,DoubleSide,Group,MathUtils,Mesh,MeshBasicMaterial,RingGeometry,Vector3} from 'three';

const PROBE_COLORS={valid:0xffe276,solid:0xff917c,'no-data':0xb8cadc};
const LENGTH_PER_SPEED=.18, MAX_LENGTH=1.65;

function edgeDistance(position,direction,min,max) {
  if (direction===0) return Infinity;
  return ((direction>0 ? max : min)-position)/direction;
}

export class ProbeGlyph {
  constructor(plane,{lengthPerSpeed=LENGTH_PER_SPEED,minLength=0,maxLength=MAX_LENGTH}={}) {
    this.lengthPerSpeed=lengthPerSpeed;
    this.minLength=minLength;
    this.maxLength=maxLength;
    this.group=new Group();
    this.group.name='Sonda aerodinámica';
    this.group.renderOrder=4;
    this.group.visible=false;
    plane.add(this.group);
    const material=color=>new MeshBasicMaterial({color,side:DoubleSide,transparent:true,depthWrite:false});
    const halo=new Mesh(new CircleGeometry(.143,24),material(0x172330));
    this.ring=new Mesh(new RingGeometry(.072,.114,24),material(PROBE_COLORS.valid));
    this.ring.renderOrder=1;
    this.arrow=new ArrowHelper(undefined,undefined,1,PROBE_COLORS.valid);
    for (const part of [this.arrow.line,this.arrow.cone]) {
      part.material.transparent=true;
      part.material.depthWrite=false;
      part.renderOrder=2;
    }
    this.direction=new Vector3();
    this.group.add(halo,this.ring,this.arrow);
  }

  update(reading) {
    this.group.visible=Boolean(reading?.cell);
    this.arrow.visible=false;
    if (!this.group.visible) return;
    const {x,vertical}=reading.position;
    const {grid}=reading.metadata;
    this.group.position.set(x-grid.xMin-grid.width/2,vertical-grid.verticalMin-grid.height/2,0);
    this.ring.material.color.set(PROBE_COLORS[reading.status]);
    if (reading.status!=='valid' || reading.projectedMagnitude===0) return;

    const {horizontal,vertical:up}=reading.projection;
    const speed=reading.projectedMagnitude;
    // ArrowHelper expects a unit direction. The speed still comes from the provider.
    this.direction.set(horizontal/speed,up/speed,0);
    const length=Math.min(Math.max(speed*this.lengthPerSpeed,this.minLength),this.maxLength,
      edgeDistance(x,this.direction.x,grid.xMin,grid.xMax),
      edgeDistance(vertical,this.direction.y,grid.verticalMin,grid.verticalMax));
    if (length<=0) return;
    this.arrow.setDirection(this.direction);
    this.arrow.setLength(length,Math.min(.23,length*.36),Math.min(.16,length*.28));
    this.arrow.visible=true;
  }
}

const MESSAGES={
  ready:'Haz clic o toca el plano para tomar una lectura.',
  valid:'Lectura válida',
  solid:'Celda sólida',
  'no-data':'Celda sin datos',
  'outside-domain':'Fuera del dominio físico',
  'no-hit':'Sin intersección con el plano',
  'plane-unavailable':'Plano científico no disponible',
  occluded:'Punto ocluido. Usa el corte longitudinal.',
  comparison:'Sonda suspendida durante la comparación B/C.',
  'solver-error':'Campo no disponible. Reinicia el ensayo.',
};
const decimal=(value,digits)=>value?.toFixed(digits)??'—';

export class ProbePanel {
  constructor(element) {
    this.element=element;
    this.fields=Object.fromEntries([...element.querySelectorAll('[data-probe]')].map(node=>[node.dataset.probe,node]));
  }

  update({enabled,geometry,status,reading,metadata}) {
    this.element.hidden=!enabled;
    if (!enabled) return;
    const {units,source}=reading?.metadata??metadata;
    const {position,cell,time}=reading??{};
    const valid=reading?.status==='valid';
    const values={
      status:MESSAGES[status],
      source:source.id==='aerolab-mac' ? 'Solver MAC 2D de AeroLab' : source.id,
      geometry,
      position:position ? `${decimal(position.x,2)}, ${decimal(position.vertical,2)} ${units.position}` : '—',
      cell:cell ? `${cell.column}, ${cell.row}` : '—',
      velocity:valid ? `${decimal(reading.velocity.x,2)}, ${decimal(reading.velocity.y,2)} ${units.velocity}` : '—',
      magnitude:valid ? `${decimal(reading.magnitude,2)} ${units.velocity}` : '—',
      angle:valid ? reading.angle===null ? 'Indefinida' : `${decimal(MathUtils.radToDeg(reading.angle),1)}°` : '—',
      time:time!=null ? `${decimal(time,3)} ${units.time}` : '—',
    };
    for (const [key,value] of Object.entries(values)) {
      if (this.fields[key].textContent!==value) this.fields[key].textContent=value;
    }
    this.element.dataset.status=status;
  }
}
