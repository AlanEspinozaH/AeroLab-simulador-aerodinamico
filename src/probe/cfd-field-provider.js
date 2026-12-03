import {createGrid} from './field-coordinates.js';
import {FIELD_UNITS,queryField} from './flow-probe.js';

export const CFD_SCHEMA_VERSION=1;
export const CFD_VALIDITY=Object.freeze({NO_DATA:0,VALID:1,SOLID:2});
const VELOCITY_AXES=Object.freeze(['x','y','z']);

function nonEmptyString(value) {
  return typeof value==='string' && value.trim().length>0;
}

function readMetadata(metadata) {
  if (metadata?.schemaVersion!==CFD_SCHEMA_VERSION) throw new RangeError('Versión de CFD incompatible');
  const {coordinateSystem,source,units}=metadata;
  if (coordinateSystem?.horizontalAxis!=='x' || coordinateSystem.verticalAxis!=='z' ||
      coordinateSystem.normalAxis!=='y' || !Number.isFinite(coordinateSystem.planeOffset)) {
    throw new RangeError('El esquema CFD requiere un plano XZ con posición Y finita');
  }
  if (units?.position!==FIELD_UNITS.position || units.velocity!==FIELD_UNITS.velocity) {
    throw new RangeError('El esquema CFD requiere metros y m/s');
  }
  if (!['synthetic','cfd'].includes(source?.kind) || !nonEmptyString(source.id)) {
    throw new TypeError('Se requiere identificar la fuente del campo');
  }
  if (source.kind==='cfd') {
    const provenance=['dataset','revision','caseId','geometry','slice','array','license','resampling'];
    if (!provenance.every(key=>nonEmptyString(source[key])) || !['cell','point'].includes(source.association)) {
      throw new TypeError('Procedencia científica incompleta');
    }
  }
  if (source.referenceSpeed!==undefined && (!Number.isFinite(source.referenceSpeed) || source.referenceSpeed<=0)) {
    throw new RangeError('Velocidad de referencia inválida');
  }
  return Object.freeze({
    schemaVersion:CFD_SCHEMA_VERSION,
    grid:createGrid(metadata.grid),
    coordinateSystem:Object.freeze({...coordinateSystem}),
    source:Object.freeze({...source}),
    units:FIELD_UNITS,
    velocityAxes:VELOCITY_AXES,
  });
}

/** @implements {import('./flow-probe.js').FieldProvider} */
export class CFDFieldProvider {
  #metadata;
  #velocity;
  #validity;

  /**
   * @param {object} metadata Versioned metadata described in docs/flow-probe-core.md.
   * @param {Float32Array} velocity Interleaved Ux, Uy, Uz for every cell.
   * @param {Uint8Array} validity Mask on the same grid, with x varying fastest.
   */
  constructor(metadata,velocity,validity) {
    this.#metadata=readMetadata(metadata);
    const {columns,rows}=this.#metadata.grid;
    const cells=columns*rows;
    if (!(velocity instanceof Float32Array) || !(validity instanceof Uint8Array)) {
      throw new TypeError('Se requieren Float32Array para velocidades y Uint8Array para la máscara');
    }
    if (velocity.length!==3*cells || validity.length!==cells) throw new RangeError('Longitud de campo CFD inválida');
    this.#velocity=new Float32Array(velocity);
    this.#validity=new Uint8Array(validity);
    for (let k=0;k<cells;k++) {
      const flag=this.#validity[k];
      const offset=3*k;
      if (flag>CFD_VALIDITY.SOLID) throw new RangeError(`Indicador de validez inválido en la celda ${k}`);
      if (flag===CFD_VALIDITY.VALID && (!Number.isFinite(this.#velocity[offset]) ||
          !Number.isFinite(this.#velocity[offset+1]) || !Number.isFinite(this.#velocity[offset+2]))) {
        throw new RangeError(`Velocidad no finita en la celda válida ${k}`);
      }
    }
  }

  get metadata(){ return this.#metadata; }

  query(x,vertical) {
    return queryField(this.#metadata,x,vertical,({column,row})=>{
      const k=row*this.#metadata.grid.columns+column;
      const flag=this.#validity[k];
      if (flag===CFD_VALIDITY.NO_DATA) return 'no-data';
      if (flag===CFD_VALIDITY.SOLID) return 'solid';
      const offset=3*k;
      return {x:this.#velocity[offset],y:this.#velocity[offset+1],z:this.#velocity[offset+2]};
    });
  }
}
