// Coordinates in illustrative metres. z=0 is the physical section.
const box = (x,y,w,h) => [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
export function geometry(kind) {
  if (kind === 'empty') return [];
  if (kind === 'block') return [box(6,3,1.8,2)];
  if (kind === 'circle') return [Array.from({length:96}, (_,i) => {
    const a = i * Math.PI / 48;
    return [6.9+Math.cos(a),4+Math.sin(a)];
  })];
  if (kind === 'triangle') return [[[6,4],[7.8,3],[7.8,5]]];
  if (kind === 'wedge') return [[[5,3],[8.6,3],[8.6,5]]];
  if (kind === 'airfoil') {
    // NACA 0012: symmetric, cosine-spaced points, closed trailing edge.
    const upper = [], lower = [];
    for (let i=0;i<=64;i++) {
      const x=(1-Math.cos(Math.PI*i/64))/2;
      const y=5*.12*(.2969*Math.sqrt(x)-.1260*x-.3516*x*x+.2843*x**3-.1036*x**4);
      upper.push([4.8+5*x,4+5*y]);
      lower.push([4.8+5*x,4-5*y]);
    }
    return [[...upper,...lower.slice(1,-1).reverse()]];
  }
  if (kind === 'sports') return [[[4,.55],[4.05,.9],[4.45,1.06],[5.55,1.2],[6.4,1.85],[7.65,1.85],[8.55,1.23],[9.2,1.1],[9.3,.55]]];
  if (!['A','B','C'].includes(kind)) throw new RangeError('Geometría desconocida: '+kind);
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
