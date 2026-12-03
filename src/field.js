export const SPEED_MAX=16;
export const SPEED_COLORS=['#440154','#3b528b','#21918c','#5ec962','#fde725'];
export const SOLID_COLOR='#d2e2e9';
export const SMOKE_COLORS=['#101e30','#9cded7'];
export const FLUID_COLOR='#152b3a';

export function rgb(hex) {
  return [1,3,5].map(offset=>Number.parseInt(hex.slice(offset,offset+2),16));
}

// Components at a cell center from the two adjacent faces of the MAC grid.
export function centerU(f,k) { return (f.u[k]+f.u[k+f.numY])/2; }
export function centerV(f,k) { return (f.v[k]+f.v[k+1])/2; }
