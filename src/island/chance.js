// Repeatable chance: the same question always gets the same answer, so the island never forgets what it is.
export function hash(...parts) {
  const text = parts.join('|');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function chance(...parts) {
  let a = hash(...parts, 'a');
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.between = (low, high) => low + next() * (high - low);
  next.whole = (low, high) => Math.floor(next.between(low, high + 1));
  next.some = (list, n) => {
    const left = [...list];
    const out = [];
    while (left.length && out.length < n) out.push(left.splice(Math.floor(next() * left.length), 1)[0]);
    return out;
  };
  return next;
}

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export function noise(seed) {
  const s = hash(seed);
  const corner = (x, y) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ s;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(x - xi);
    const v = smooth(y - yi);
    const a = corner(xi, yi) * (1 - u) + corner(xi + 1, yi) * u;
    const b = corner(xi, yi + 1) * (1 - u) + corner(xi + 1, yi + 1) * u;
    return (a * (1 - v) + b * v) * 2 - 1;
  };
}
export function layered(seed, layers) {
  const each = Array.from({ length: layers }, (_, i) => noise(`${seed}/${i}`));
  return (x, y) => {
    let total = 0;
    let size = 0.5;
    let scale = 1;
    for (const one of each) { total += one(x * scale, y * scale) * size; size /= 2; scale *= 2.03; }
    return total;
  };
}
