// Coordinates in illustrative metres. z=0 is the physical section.
const box = (x,y,w,h) => [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
export function geometry(kind) {
  if (kind === 'empty') return [];
  if (kind === 'block') return [box(6,3,1.8,2)];
  if (kind === 'circle') return [Array.from({length:96}, (_,i) => {
    const a = i * Math.PI / 48;
    return [6.9+Math.cos(a),4+Math.sin(a)];
  })];
  const shapes = [
    [[4,0.75],[5.8,0.75],[5.8,2.3],[4.56,2.3],[4,1.54]],
    box(4.45,.53,5.6,.22), box(5.8,.75,4.55,.22),
    box(4.9,2.96,1.4,.18) // transverse over-cab deck crossing the centre plane
  ];
  if (kind === 'B' || kind === 'C') shapes.push(box(6.3,.97,3.95,2.21));
  if (kind === 'C') shapes.push([[4.62,2.3],[5.8,2.3],[5.8,2.91]]);
  return shapes;
}
export function inside(poly,x,y) {
  let hit = false;
  for (let i=0,j=poly.length-1;i<poly.length;j=i++) {
    const [a,b]=poly[i], [c,d]=poly[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) hit=!hit;
  }
  return hit;
}
