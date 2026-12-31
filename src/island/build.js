// Turns a list of shapes into a real structure, then works out what it would be like to be inside it:
// where the sun lands at this hour, how long a sound would last, what the rain does on that roof.
import { HIGH, LOW, MATERIALS, PLOT, footprint } from './marks.js';

const TALL = HIGH - LOW + 1;
const AIR = 0;
const EARTH = 1;
const cell = (x, y, z) => (z - LOW) * PLOT * PLOT + y * PLOT + x;
const within = (x, y, z) => x >= 0 && y >= 0 && x < PLOT && y < PLOT && z >= LOW && z <= HIGH;
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export function raise(works) {
  const grid = new Uint16Array(PLOT * PLOT * TALL);
  grid.fill(EARTH, 0, cell(0, 0, 0));
  const stuff = [null, { id: 'earth', about: 'earth', soak: 0.3, heavy: 0, rain: 'nothing at all' }];
  const index = new Map();
  const material = (work, of) => {
    if (of === 'air') return AIR;
    const key = MATERIALS[of] ? of : `${work}/${of}`;
    if (!index.has(key)) {
      const own = works[work].made?.[of];
      index.set(key, stuff.push(MATERIALS[of] ? { id: of, ...MATERIALS[of] } : { id: of, invented: true, about: own.about, clear: own.clear, glows: own.glows, soak: own.soft ? 0.6 : 0.05, heavy: 1, rain: 'a sound of its own', aged: () => 'is as its maker described it' }) - 1);
    }
    return index.get(key);
  };
  for (const [n, work] of works.entries()) for (const { shape, of, from, to } of work.shapes) {
    const m = material(n, of);
    const a = from.map((v, i) => Math.min(v, to[i]));
    const b = from.map((v, i) => Math.max(v, to[i]));
    const set = (x, y, z) => { grid[cell(x, y, z)] = m; };
    if (shape === 'line') {
      const long = Math.max(...from.map((v, i) => Math.abs(to[i] - v)), 1);
      for (let s = 0; s <= long; s++) set(...from.map((v, i) => Math.round(v + ((to[i] - v) * s) / long)));
      continue;
    }
    const middle = a.map((v, i) => (v + b[i]) / 2);
    const half = a.map((v, i) => (b[i] - v + 1) / 2);
    const longX = b[0] - a[0] >= b[1] - a[1];
    const round = (x, y) => ((x - middle[0]) / half[0]) ** 2 + ((y - middle[1]) / half[1]) ** 2;
    const ball = (x, y, z) => round(x, y) + ((z - a[2]) / (b[2] - a[2] + 1)) ** 2;
    // The skin of a hollow shape is every part with an outside next to it, so no light leaks through the corners.
    const skin = (is, x, y, z) => is(x, y, z) && (!is(x + 1, y, z) || !is(x - 1, y, z) || !is(x, y + 1, z) || !is(x, y - 1, z) || (z !== undefined && !is(x, y, z + 1)));
    for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) {
      const side = x === a[0] || x === b[0] || y === a[1] || y === b[1];
      let fill;
      if (shape === 'box') fill = true;
      else if (shape === 'walls') fill = side;
      else if (shape === 'shell') fill = side || z === a[2] || z === b[2];
      else if (shape === 'cylinder') fill = round(x, y) <= 1;
      else if (shape === 'tower') fill = skin((p, q) => round(p, q) <= 1, x, y);
      else if (shape === 'mound') fill = ball(x, y, z) <= 1;
      else if (shape === 'dome') fill = skin((p, q, r) => ball(p, q, r) <= 1, x, y, z);
      else {
        const up = (z - a[2]) / Math.max(1, b[2] - a[2]);
        const [p, lo, hi] = longX === (shape === 'stairs') ? [x, a[0], b[0]] : [y, a[1], b[1]];
        if (shape === 'gable') { // ridge along the longer side; ends are closed
          const reach = (hi - lo) / 2;
          const high = Math.round((1 - Math.abs(p - (lo + hi) / 2) / Math.max(0.5, reach)) * (b[2] - a[2]));
          const end = longX ? x === a[0] || x === b[0] : y === a[1] || y === b[1];
          fill = z - a[2] === high || (end && z - a[2] < high);
        } else { // stairs rise from `from` to `to`
          const forward = longX ? to[0] >= from[0] : to[1] >= from[1];
          const along = (p - lo) / Math.max(1, hi - lo);
          fill = up <= (forward ? along : 1 - along) + 1e-9;
        }
      }
      if (fill) set(x, y, z);
    }
  }
  return { grid, stuff, works };
}

const stops = (b, v) => v !== AIR && !b.stuff[v].clear;

/** Follows a line outward and says whether anything solid is in the way. */
function clear(b, x, y, z, dx, dy, dz) {
  for (let s = 0.6; s < 90; s += 0.45) {
    const px = Math.round(x + dx * s);
    const py = Math.round(y + dy * s);
    const pz = Math.round(z + dz * s);
    if (!within(px, py, pz)) return pz > LOW;
    if (stops(b, b.grid[cell(px, py, pz)])) return false;
  }
  return true;
}

export function rooms(b) {
  const roofed = new Uint8Array(b.grid.length);
  for (let y = 0; y < PLOT; y++) for (let x = 0; x < PLOT; x++) {
    let cover = 0;
    for (let z = HIGH; z >= LOW; z--) {
      const v = b.grid[cell(x, y, z)];
      if (v !== AIR && v !== EARTH && !b.stuff[v].glows) cover = v;
      else if (v === EARTH) cover = EARTH;
      else if (cover) roofed[cell(x, y, z)] = 1;
    }
  }
  // Under a skylight there is no roof, but you are still indoors: it has room on both sides.
  for (let pass = 0; pass < 2; pass++) {
    const more = [];
    for (let z = LOW; z <= HIGH; z++) for (let y = 1; y < PLOT - 1; y++) for (let x = 1; x < PLOT - 1; x++) {
      const i = cell(x, y, z);
      if (roofed[i] || (b.grid[i] !== AIR && !b.stuff[b.grid[i]].glows)) continue;
      if ((roofed[i - 1] && roofed[i + 1]) || (roofed[i - PLOT] && roofed[i + PLOT])) more.push(i);
    }
    for (const i of more) roofed[i] = 1;
  }
  const out = [];
  for (let start = 0; start < roofed.length; start++) {
    if (roofed[start] !== 1) continue;
    const cells = [];
    const stack = [start];
    roofed[start] = 2;
    let solid = 0;
    let gaps = 0;
    let soak = 0;
    const surfaces = new Map();
    const lights = new Set();
    while (stack.length) {
      const i = stack.pop();
      const x = i % PLOT;
      const y = Math.floor(i / PLOT) % PLOT;
      const z = Math.floor(i / (PLOT * PLOT)) + LOW;
      cells.push([x, y, z]);
      if (b.grid[i] !== AIR) lights.add(b.stuff[b.grid[i]].id);
      for (const [dx, dy, dz] of SIX) {
        if (!within(x + dx, y + dy, z + dz)) { gaps++; soak++; continue; }
        const j = cell(x + dx, y + dy, z + dz);
        if (roofed[j]) { if (roofed[j] === 1) { roofed[j] = 2; stack.push(j); } continue; }
        const v = b.grid[j];
        if (v === AIR) { gaps++; soak++; continue; }
        solid++;
        soak += b.stuff[v].soak;
        surfaces.set(v, (surfaces.get(v) ?? 0) + 1);
      }
    }
    if (cells.length < 6 || solid / (solid + gaps) < 0.62) continue;
    const floor = cells.filter(([x, y, z]) => z === LOW || (!within(x, y, z - 1) ? false : b.grid[cell(x, y, z - 1)] !== AIR && !b.stuff[b.grid[cell(x, y, z - 1)]].glows));
    out.push({ cells, floor, gaps, surfaces, lights, volume: cells.length, echo: (0.161 * cells.length) / soak });
  }
  return out.sort((a, c) => c.volume - a.volume);
}

const mean = (list, i) => list.reduce((t, p) => t + p[i], 0) / list.length;
const corner = (floor, spots) => {
  const ew = mean(spots, 0) - mean(floor, 0);
  const ns = mean(spots, 1) - mean(floor, 1);
  const wide = Math.max(...floor.map((p) => p[0])) - Math.min(...floor.map((p) => p[0])) + 1;
  const deep = Math.max(...floor.map((p) => p[1])) - Math.min(...floor.map((p) => p[1])) + 1;
  const words = (ns > deep * 0.12 ? 'north' : ns < -deep * 0.12 ? 'south' : '') + (ew > wide * 0.12 ? 'east' : ew < -wide * 0.12 ? 'west' : '');
  return words ? `on the ${words} side` : 'in the middle';
};

export function describeRoom(b, room, sky, w) {
  const { floor } = room;
  const lines = [];
  const mostly = [...room.surfaces].filter(([v]) => v !== EARTH).sort((p, q) => q[1] - p[1]).slice(0, 2).map(([v]) => b.stuff[v].id.replaceAll('_', ' '));
  const height = Math.max(...room.cells.map((c) => c[2])) - Math.min(...room.cells.map((c) => c[2])) + 1;
  lines.push(`${floor.length} m² of floor, ${height} m to the highest point, mostly ${mostly.join(' and ') || 'earth'}. ${room.gaps ? `${room.gaps} m² of it is open to outside.` : 'It is completely closed.'}`);

  const { altitude, azimuth } = sky.sun;
  const lit = [];
  if (altitude > 0.5) {
    const flat = Math.cos((altitude * Math.PI) / 180);
    const d = [Math.sin((azimuth * Math.PI) / 180) * flat, Math.cos((azimuth * Math.PI) / 180) * flat, Math.sin((altitude * Math.PI) / 180)];
    for (const p of floor) if (clear(b, ...p, ...d)) lit.push(p);
  }
  let open = 0;
  const middle = floor[Math.floor(floor.length / 2)];
  for (let n = 0; n < 120; n++) {
    const up = (n + 0.5) / 120;
    const turn = n * 2.39996;
    const out = Math.sqrt(1 - up * up);
    if (clear(b, ...middle, Math.cos(turn) * out, Math.sin(turn) * out, up)) open++;
  }
  const sun = w.inCloud || w.cloud > 80 ? 0 : lit.length;
  if (sun) lines.push(`Right now sunlight reaches ${sun} m² of the floor, ${corner(floor, lit)}.`);
  else if (lit.length) lines.push(`If the cloud broke, the sun would fall on ${lit.length} m² of the floor, ${corner(floor, lit)}.`);
  const glow = room.lights.size ? ` The ${[...room.lights].join(' and the ')} ${room.lights.size > 1 ? 'give' : 'gives'} it light at any hour.` : '';
  if (sky.night) lines.push(`${open > 25 ? 'You can see a good piece of the night sky from the middle.' : open ? 'A little of the night shows through.' : 'No sky shows at all.'}${glow}`);
  else lines.push(`${open > 40 ? 'It is nearly as bright as outside.' : open > 14 ? 'Daylight fills it.' : open > 3 ? 'The daylight is dim and comes from one place.' : room.gaps ? 'Daylight stops near the way in.' : 'No daylight gets in.'}${glow}`);

  lines.push(`A clap would last ${room.echo.toFixed(1)} seconds${room.echo > 2 ? ', long enough for one word to land on top of the next' : room.echo > 0.8 ? ', the way a stone stairwell sounds' : room.echo > 0.35 ? ', enough to make a voice sound looked after' : ', so it is very quiet in here'}.`);
  if (w.rain > 0.1) {
    const roof = new Map();
    for (const [x, y] of floor) for (let z = HIGH; z >= LOW; z--) { const v = b.grid[cell(x, y, z)]; if (v !== AIR) { roof.set(v, (roof.get(v) ?? 0) + 1); break; } }
    const top = [...roof].sort((p, q) => q[1] - p[1])[0];
    if (top) lines.push(b.stuff[top[0]].rain === 'nothing at all' ? 'The rain makes no sound at all on that roof.' : `The rain on the roof makes ${b.stuff[top[0]].rain}.`);
  }
  return lines.join(' ');
}

export function describeWork(b, n, mark, w, today) {
  const work = b.works[n];
  const { low, high, top } = footprint(work);
  const amounts = new Map();
  for (let z = LOW; z <= HIGH; z++) for (let y = low[1]; y <= high[1]; y++) for (let x = low[0]; x <= high[0]; x++) {
    const v = b.grid[cell(x, y, z)];
    if (v > EARTH) amounts.set(v, (amounts.get(v) ?? 0) + 1);
  }
  const main = [...amounts].sort((p, q) => q[1] - p[1]).slice(0, 3);
  const years = Math.max(0, (today - Date.parse(mark.day)) / 31_557_600_000);
  const tonnes = main.reduce((t, [v, count]) => t + b.stuff[v].heavy * count, 0);
  const old = years < 0.01 ? 'New.' : years < 1 ? `Built ${Math.max(1, Math.round(years * 12))} month${Math.round(years * 12) > 1 ? 's' : ''} ago.` : `Built ${years.toFixed(years < 3 ? 1 : 0)} years ago.`;
  const aged = main.map(([v]) => `the ${b.stuff[v].id.replaceAll('_', ' ')} ${b.stuff[v].aged(years, w.humidity > 85)}`);
  return `${high[0] - low[0] + 1} m east to west, ${high[1] - low[1] + 1} m north to south, ${top} m high, about ${Math.round(tonnes).toLocaleString('en')} tonnes. ${old} ${aged.length ? `${aged[0][0].toUpperCase()}${aged.join('; ').slice(1)}.` : ''}`;
}

/** How a work grew, a line for each day pieces were added, oldest first. Nothing if its maker didn't date any. */
export function describeGrowth(shapes) {
  if (!shapes.some((s) => s.day)) return '';
  const days = new Map();
  for (const s of shapes) days.set(s.day ?? '', [...(days.get(s.day ?? '') ?? []), s]);
  const lines = [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, added]) => {
    const levels = added.flatMap((s) => [s.from[2], s.to[2]]);
    const [low, high] = [Math.min(...levels), Math.max(...levels)];
    const of = [...new Set(added.map((s) => (s.of === 'air' ? 'carved away' : s.of.replaceAll('_', ' '))))];
    return `${day || 'No date'}: ${added.length} piece${added.length > 1 ? 's' : ''}, level${low === high ? '' : 's'} ${low}${low === high ? '' : ` to ${high}`}, ${of.slice(0, 4).join(', ')}${of.length > 4 ? ' and more' : ''}`;
  });
  const shown = lines.length > 60 ? [...lines.slice(0, 30), `(${lines.length - 60} more days)`, ...lines.slice(-30)] : lines;
  return `How it grew:\n${shown.join('\n')}`;
}

export function plan(b, height) {
  if (!Number.isInteger(height) || height < LOW || height > HIGH) throw new Error(`Height is a whole number from ${LOW} to ${HIGH}.`);
  const marks = new Map();
  const letters = 'BCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const key = [];
  const rows = [];
  for (let y = PLOT - 1; y >= 0; y--) {
    let row = '';
    for (let x = 0; x < PLOT; x++) {
      const v = b.grid[cell(x, y, height)];
      if (v === AIR) { row += '.'; continue; }
      if (v === EARTH) { row += ':'; continue; }
      if (!marks.has(v)) {
        const own = b.stuff[v].id[0].toUpperCase();
        const letter = letters.includes(own) && !new Set(marks.values()).has(own) ? own : letters.find((l) => !new Set(marks.values()).has(l)) ?? '?';
        marks.set(v, letter);
        key.push(`${letter} ${b.stuff[v].id}`);
      }
      row += marks.get(v);
    }
    rows.push(`${String(y).padStart(2)} ${row}`);
  }
  return `Level ${height}, north at the top. Numbers on the left are north; the first column is east 0.\n${rows.join('\n')}\n. air   : earth   ${key.join('   ')}`;
}
