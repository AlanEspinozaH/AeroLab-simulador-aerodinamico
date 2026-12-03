import {cellAt} from './field-coordinates.js';

/** @typedef {{x:number, y:number, z:number|null}} Velocity */
/** @typedef {'valid'|'solid'|'outside-domain'|'no-data'} QueryStatus */
/** @typedef {ReturnType<typeof import('./field-coordinates.js').createGrid>} FieldGrid */
/**
 * @typedef {object} FieldMetadata
 * @property {{kind:'live'|'cfd'|'synthetic', id:string}} source
 * @property {FieldGrid} grid
 * @property {{horizontalAxis:'x', verticalAxis:'y'|'z', normalAxis:'y'|'z', planeOffset:number}} coordinateSystem
 * @property {{position:'m', velocity:'m/s', angle:'rad', time:'s'}} units
 * @property {ReadonlyArray<'x'|'y'|'z'>} velocityAxes
 */
/**
 * @typedef {object} QueryLocation
 * @property {FieldMetadata} metadata
 * @property {{x:number, vertical:number}} position In the axes of the physical plane.
 * @property {{column:number, row:number}|null} cell Zero-based physical cell, null outside the grid.
 * @property {number|null} time Physical simulation time when available.
 */
/**
 * @typedef {QueryLocation & (
 *   {status:'valid', velocity:Velocity, projection:{horizontal:number,vertical:number},
 *    magnitude:number, projectedMagnitude:number, angle:number|null} |
 *   {status:'solid'|'outside-domain'|'no-data'}
 * )} FieldQuery
 */
/**
 * @typedef {object} FieldProvider
 * @property {FieldMetadata} metadata
 * @property {(x:number, vertical:number)=>FieldQuery} query
 */

export const FIELD_UNITS=Object.freeze({position:'m',velocity:'m/s',angle:'rad',time:'s'});

/**
 * Shared query for both storage layouts. A reader returns source-axis components
 * or a status for a cell where it cannot provide a velocity.
 * @param {FieldMetadata} metadata
 * @param {number} x
 * @param {number} vertical
 * @param {(cell:{column:number,row:number})=>Velocity|'solid'|'no-data'} readCell
 * @param {number|null} time
 * @returns {FieldQuery}
 */
export function queryField(metadata,x,vertical,readCell,time=null) {
  const cell=cellAt(metadata.grid,x,vertical);
  const location={metadata,position:{x,vertical},cell,time};
  if (!cell) return {...location,status:'outside-domain'};

  const velocity=readCell(cell);
  if (typeof velocity==='string') return {...location,status:velocity};
  const projection={horizontal:velocity.x,vertical:velocity[metadata.coordinateSystem.verticalAxis]};
  if (!Number.isFinite(velocity.x) || !Number.isFinite(velocity.y) ||
      (velocity.z!==null && !Number.isFinite(velocity.z)) || !Number.isFinite(projection.vertical)) {
    return {...location,status:'no-data'};
  }
  const magnitude=Math.hypot(velocity.x,velocity.y,velocity.z??0);
  if (!Number.isFinite(magnitude)) return {...location,status:'no-data'};
  const projectedMagnitude=Math.hypot(projection.horizontal,projection.vertical);
  const angle=projectedMagnitude===0 ? null : Math.atan2(projection.vertical,projection.horizontal);
  return {...location,status:'valid',velocity,projection,magnitude,projectedMagnitude,angle};
}
