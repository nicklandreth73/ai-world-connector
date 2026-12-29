// The island's body: a volcano that grew, was rained on for a very long time, and erupted again.
// Everything here follows from one seed, so anyone with the seed has the same island.
import { chance, layered, noise } from './chance.js';

export const SIZE = 256; // spots along each side
export const SPOT = 32; // metres across one spot
const N = SIZE;
export const at = (x, y) => y * N + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
const NEAR = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
export const DIRECTIONS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const step = (direction) => NEAR[DIRECTIONS.indexOf(direction)];

/**
 * Visits every spot from the sea upward, so each one knows which way its water leaves: down the steepest way, allowing for
 * diagonal neighbours being further off by a slightly different amount each time (Fairfield and Leymarie's Rho8). Without
 * that, every stream on an even slope runs dead straight along the grid.
 */
function drain(height, wander) {
  const filled = new Float64Array(height.length);
  const to = new Int32Array(height.length).fill(-1);
  const done = new Uint8Array(height.length);
  const order = new Int32Array(height.length);
  let count = 0;
  const heap = [];
  const less = (a, b) => filled[a] < filled[b];
  const push = (i) => {
    let c = heap.push(i) - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (!less(heap[c], heap[p])) break; [heap[c], heap[p]] = [heap[p], heap[c]]; c = p; }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        let k = 2 * c + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && less(heap[k + 1], heap[k])) k++;
        if (!less(heap[k], heap[c])) break;
        [heap[c], heap[k]] = [heap[k], heap[c]];
        c = k;
      }
    }
    return top;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (x && y && x < N - 1 && y < N - 1) continue;
    const i = at(x, y);
    filled[i] = height[i]; done[i] = 1; push(i);
  }
  while (heap.length) {
    const i = pop();
    order[count++] = i;
    const x = i % N;
    const y = (i - x) / N;
    for (const [dx, dy] of NEAR) {
      if (!inside(x + dx, y + dy)) continue;
      const j = at(x + dx, y + dy);
      if (done[j]) continue;
      done[j] = 1;
      filled[j] = Math.max(height[j], filled[i] + 0.001);
      to[j] = i;
      push(j);
    }
  }
  const rank = new Int32Array(height.length);
  for (let k = 0; k < count; k++) rank[order[k]] = k;
  for (let k = 0; k < count; k++) {
    const i = order[k];
    if (to[i] < 0) continue;
    const x = i % N;
    const y = (i - x) / N;
    let best = 0;
    for (const [dx, dy] of NEAR) {
      if (!inside(x + dx, y + dy)) continue;
      const j = at(x + dx, y + dy);
      if (rank[j] >= k) continue; // only ever toward somewhere the sea reached first, so water can't go in circles
      const fall = (filled[i] - filled[j]) / (dx && dy ? wander[i] : 1);
      if (fall > best) { best = fall; to[i] = j; }
    }
  }
  return { filled, to, order };
}

export function makeTerrain(seed) {
  const r = chance(seed, 'shape');
  const rough = layered(`${seed}/rough`, 6);
  const warpX = layered(`${seed}/wx`, 3);
  const warpY = layered(`${seed}/wy`, 3);
  const coast = noise(`${seed}/coast`);
  const height = new Float64Array(N * N);
  const w = chance(seed, 'wander');
  const wander = Float64Array.from({ length: N * N }, () => 2 - w());
  const rockAge = new Float64Array(N * N);

  const main = { x: 128 + r.between(-10, 10), y: 128 + r.between(-10, 10), reach: 96, top: r.between(1250, 1480) };
  const turn = r.between(0, Math.PI * 2);
  const old = { x: main.x + Math.cos(turn) * 52, y: main.y + Math.sin(turn) * 52, reach: 62, top: r.between(560, 720) };
  const cones = Array.from({ length: 9 }, () => {
    const angle = r.between(0, Math.PI * 2);
    const far = r.between(28, 80);
    return { x: main.x + Math.cos(angle) * far, y: main.y + Math.sin(angle) * far, reach: r.between(3, 6), top: r.between(50, 130) };
  });
  const caldera = { reach: r.between(13, 16), deep: r.between(250, 330) };

  const flank = (d) => (d >= 1 ? -(d - 1) * 1.4 : (1 - d) ** 1.75);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wx = x + warpX(x / 40, y / 40) * 12;
    const wy = y + warpY(x / 40, y / 40) * 12;
    const dm = Math.hypot(wx - main.x, wy - main.y);
    const a = Math.atan2(wy - main.y, wx - main.x);
    const reach = main.reach * (1 + 0.16 * coast(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9));
    const one = main.top * flank(dm / reach);
    const two = old.top * flank(Math.hypot(wx - old.x, wy - old.y) / old.reach);
    let h = Math.max(one, two) + Math.max(0, Math.min(one, two)) * 0.25;
    rockAge[at(x, y)] = two > one ? 1_150_000 : 290_000;
    h += rough(x / 26, y / 26) * (30 + Math.max(0, h) * 0.22);
    const edge = Math.min(x, y, N - 1 - x, N - 1 - y);
    if (edge < 14) h = Math.min(h, -8 - (14 - edge) * 9);
    height[at(x, y)] = h;
  }

  // A very long time of rain.
  for (let age = 0; age < 26; age++) {
    const { filled, to, order } = drain(height, wander);
    const area = new Float64Array(N * N).fill(1);
    for (let k = order.length - 1; k >= 0; k--) if (to[order[k]] >= 0) area[to[order[k]]] += area[order[k]];
    for (const i of order) {
      if (to[i] < 0 || height[i] <= 0) continue;
      const fall = Math.max(0, filled[i] - filled[to[i]]);
      height[i] -= Math.min(fall * 0.45, 0.085 * Math.sqrt(area[i]) * Math.min(fall, 25) * 0.35);
    }
  }

  // Slopes too steep to stand slide down until they can.
  for (let pass = 0; pass < 60; pass++) {
    let slid = 0;
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const i = at(x, y);
      if (height[i] <= 0) continue;
      const stands = 17 + 13 * (rough(x / 11 + 50, y / 11) + 0.5); // some rock holds better than other rock
      for (const [dx, dy] of NEAR) {
        const j = at(x + dx, y + dy);
        const over = height[i] - height[j] - stands * Math.hypot(dx, dy);
        if (over > 0.5) { height[i] -= over * 0.24; height[j] += over * 0.24; slid++; }
      }
    }
    if (!slid) break;
  }

  // The summit collapsed, and smaller vents opened on its sides.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = at(x, y);
    const d = Math.hypot(x - main.x, y - main.y) / caldera.reach;
    const floor = main.top * 0.62 - caldera.deep * 0.55 + rough(x / 9, y / 9) * 14;
    if (d < 1) height[i] = Math.min(height[i], floor + Math.max(0, d - 0.72) ** 1.4 * caldera.deep * 5.5);
    for (const cone of cones) {
      const c = Math.hypot(x - cone.x, y - cone.y) / cone.reach;
      if (c < 1 && height[i] > 5) { height[i] += cone.top * (c < 0.28 ? 0.62 + c : 1 - c) * 0.9; rockAge[i] = 9000; }
    }
  }

  // Lava, running downhill from four of those vents at four different times.
  const flows = [];
  for (const [n, years] of [21_800, 4_350, 1_120, 318].entries()) {
    const vent = cones[n];
    let x = Math.round(vent.x);
    let y = Math.round(vent.y);
    const path = [];
    const been = new Set();
    for (let s = 0; s < 170 && inside(x, y) && height[at(x, y)] > -12; s++) {
      path.push([x, y]);
      been.add(at(x, y));
      const wide = 1.2 + s / 40;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        if (!inside(x + dx, y + dy) || Math.hypot(dx, dy) > wide + rough((x + dx) / 3, (y + dy) / 3)) continue;
        const j = at(x + dx, y + dy);
        if (rockAge[j] > years) rockAge[j] = years;
      }
      let best = null;
      for (const [dx, dy] of NEAR) {
        if (!inside(x + dx, y + dy) || been.has(at(x + dx, y + dy))) continue;
        const h = height[at(x + dx, y + dy)] + r.between(0, 2);
        if (!best || h < best.h) best = { h, x: x + dx, y: y + dy };
      }
      if (!best) break;
      ({ x, y } = best);
    }
    flows.push({ years, path });
  }

  // Where the water is now.
  const { filled, to, order } = drain(height, wander);
  const flow = new Float64Array(N * N);
  for (let i = 0; i < flow.length; i++) flow[i] = height[i] > 0 ? 1 + height[i] / 500 : 0; // more rain higher up
  for (let k = order.length - 1; k >= 0; k--) if (to[order[k]] >= 0) flow[to[order[k]]] += flow[order[k]];
  const lake = new Float64Array(N * N);
  for (let i = 0; i < lake.length; i++) if (height[i] > 0 && filled[i] - height[i] > 1.2) lake[i] = filled[i] - height[i];

  return { seed, height, rockAge, filled, to, flow, lake, main, old, cones, caldera, flows };
}

export function readSpot(t, x, y) {
  const i = at(x, y);
  const h = t.height[i];
  const get = (dx, dy) => (inside(x + dx, y + dy) ? Math.max(t.height[at(x + dx, y + dy)], 0) : 0);
  const gx = (get(1, 0) - get(-1, 0)) / (2 * SPOT);
  const gy = (get(0, 1) - get(0, -1)) / (2 * SPOT);
  const slope = Math.atan(Math.hypot(gx, gy)) * 180 / Math.PI;
  const faces = ((Math.atan2(-gx, -gy) * 180 / Math.PI) + 360) % 360;
  let seaNear = 9;
  for (let d = 1; d <= 6 && seaNear === 9; d++) for (const [dx, dy] of NEAR) {
    if (inside(x + dx * d, y + dy * d) && t.height[at(x + dx * d, y + dy * d)] <= 0) { seaNear = d; break; }
  }
  const age = t.rockAge[i];
  const flow = t.flow[i];
  const spotSeed = `${t.seed}/${x},${y}`;
  const fromSummit = Math.hypot(x - t.main.x, y - t.main.y);
  const vent = t.cones.reduce((best, cone) => Math.min(best, Math.hypot(x - cone.x, y - cone.y) / cone.reach), 9);
  const out = t.to[i];
  const spot = {
    x, y, height: h, slope, faces, age, seaNear, lakeDeep: t.lake[i], seed: spotSeed,
    stream: h > 0 && !t.lake[i] && flow > 75 ? flow * SPOT * SPOT * 1.1 / 31_557_600 * 1000 * 0.9 : 0, // litres a second
    streamTo: out >= 0 ? NEAR.findIndex(([dx, dy]) => at(x + dx, y + dy) === out) : -1,
    inCaldera: fromSummit < t.caldera.reach, onRim: Math.abs(fromSummit - t.caldera.reach) < 1.2, vent,
  };
  spot.zone = zoneOf(spot, chance(spotSeed, 'zone'));
  return spot;
}

function zoneOf(s, r) {
  if (s.height <= -25) return 'deep sea';
  if (s.height <= 0) return 'shallows';
  if (s.lakeDeep) return 'lake';
  if (s.seaNear === 1) {
    if (s.height > 17 || s.slope > 21) return 'sea cliff';
    if (s.age < 25_000) return 'lava shelf';
    if (s.stream > 60 || s.slope < 5.5) return 'black sand cove';
    return 'boulder beach';
  }
  if (s.age < 1500) return 'young lava';
  if (s.vent < 0.45 && r() < 0.7) return 'steaming ground';
  if (s.slope > 42) return 'crag';
  if (s.height > 930) return 'summit moss';
  if (s.height > 690) return s.slope < 17 ? 'bog' : 'high heath';
  if (s.stream) return 'streamside';
  if (s.height > 380) return 'cloud forest';
  if (s.seaNear < 5 && s.height < 90) return 'coastal heath';
  return s.slope < 7 && r() < 0.35 ? 'clearing' : 'laurel forest';
}

/** Where everyone first comes ashore: the gentlest cove with a stream running into it. */
export function landing(t) {
  let best = null;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (t.height[at(x, y)] <= 0 || t.height[at(x, y)] > 28) continue;
    const s = readSpot(t, x, y);
    if (s.zone !== 'black sand cove') continue;
    const score = Math.min(s.stream, 60) - s.slope * 3 + (y < N / 2 ? 6 : 0);
    if (!best || score > best.score) best = { score, x, y };
  }
  return best ?? { x: 128, y: 128 };
}
