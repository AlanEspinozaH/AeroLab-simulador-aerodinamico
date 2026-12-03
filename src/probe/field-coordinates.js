/** Grid bounds are half-open. Columns increase along x and rows along the vertical axis. */
export function createGrid({columns,rows,xMin,xMax,verticalMin,verticalMax}) {
  if (!Number.isSafeInteger(columns) || columns<1 ||
      !Number.isSafeInteger(rows) || rows<1 || !Number.isSafeInteger(columns*rows)) {
    throw new RangeError('Dimensiones de malla inválidas');
  }
  const width=xMax-xMin, height=verticalMax-verticalMin;
  const stepX=width/columns, stepVertical=height/rows;
  if (![xMin,xMax,verticalMin,verticalMax,width,height].every(Number.isFinite) ||
      !(xMin+stepX/2>xMin && xMax-stepX/2<xMax &&
        verticalMin+stepVertical/2>verticalMin && verticalMax-stepVertical/2<verticalMax)) {
    throw new RangeError('Límites inválidos o centros de celda irrepresentables');
  }
  return Object.freeze({columns,rows,xMin,xMax,verticalMin,verticalMax,width,height,stepX,stepVertical});
}

export function cellAt(grid,x,vertical) {
  if (!Number.isFinite(x) || !Number.isFinite(vertical) ||
      x<grid.xMin || x>=grid.xMax || vertical<grid.verticalMin || vertical>=grid.verticalMax) return null;
  return {
    // A point just inside a maximum can round up to the number of cells.
    column:Math.min(grid.columns-1,Math.floor((x-grid.xMin)/grid.stepX)),
    row:Math.min(grid.rows-1,Math.floor((vertical-grid.verticalMin)/grid.stepVertical)),
  };
}

export function cellCenter(grid,column,row) {
  if (!Number.isInteger(column) || !Number.isInteger(row) ||
      column<0 || column>=grid.columns || row<0 || row>=grid.rows) {
    throw new RangeError('Índices de celda fuera de la malla');
  }
  return {
    x:grid.xMin+(column+.5)*grid.stepX,
    vertical:grid.verticalMin+(row+.5)*grid.stepVertical,
  };
}

/** CFD XZ to a scene XY plane with its origin at the lower-left corner of the grid. */
export function cfdPointToScene({x,y,z},{grid,coordinateSystem}) {
  return {x:x-grid.xMin,y:z-grid.verticalMin,z:coordinateSystem.planeOffset-y};
}

export function scenePointToCfd({x,y,z},{grid,coordinateSystem}) {
  return {x:x+grid.xMin,y:coordinateSystem.planeOffset-z,z:y+grid.verticalMin};
}

/** The same axis rotation applies to a vector. Its components keep their original units. */
export function cfdVectorToScene({x,y,z}) {
  return {x,y:z,z:-y};
}
