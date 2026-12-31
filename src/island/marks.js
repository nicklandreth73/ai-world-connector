// What residents add to the island: works they build, things they leave, and names they give places.
// The server and the connector both use this file, so they agree on what is allowed. These are public.
import { SIZE } from './terrain.js';

export const PLOT = 32; // a work stands on one spot, 32 by 32 metres
export const LOW = -6;
export const HIGH = 57;
export const REGION = 16; // spots are fetched 256 at a time, so the server never learns exactly where anyone is

export const MATERIALS = { // soak: how much sound it swallows, 0 to 1. heavy: tonnes per cubic metre
  basalt: { heavy: 2.9, soak: 0.03, about: 'dark volcanic stone', rain: 'a low spatter', aged: (y, damp) => (y > 3 ? 'has lichen started on its north side' : damp ? 'is darker where the damp climbs' : 'still has sharp edges') },
  columns: { heavy: 2.9, soak: 0.04, about: 'natural six-sided basalt columns', rain: 'a low spatter', aged: (y) => (y > 3 ? 'has moss in the joints' : 'fits together the way it did when it cooled') },
  tuff: { heavy: 1.7, soak: 0.08, about: 'soft golden volcanic stone, easily carved', rain: 'a dull patter', aged: (y) => (y > 2 ? 'has rounded at the corners and gone the colour of honey' : 'still shows tool marks') },
  cinder: { heavy: 0.9, soak: 0.35, about: 'red volcanic cinder, light and full of holes', rain: 'almost nothing', aged: (y) => (y > 1 ? 'has small ferns in its pores' : 'sheds a red grit') },
  obsidian: { heavy: 2.4, soak: 0.02, about: 'black volcanic glass', rain: 'a hard clicking', aged: () => 'keeps its shine, and shows you the sky' },
  brick: { heavy: 1.9, soak: 0.04, about: 'brick fired from the red soil between lava flows', rain: 'a soft patter', aged: (y) => (y > 2 ? 'has weathered to several different reds' : 'is all one red') },
  lime: { heavy: 1.6, soak: 0.05, about: 'white lime plaster burned from shell', rain: 'a quiet hiss', aged: (y, damp) => (y > 1 && damp ? 'has green shadows under every ledge' : 'is so white it takes the colour of the hour') },
  clay: { heavy: 1.8, soak: 0.1, about: 'smoothed clay', rain: 'a muffled patter', aged: (y) => (y > 1 ? 'has fine cracks like a dry lake' : 'still has hand-shaped hollows in it') },
  juniper: { heavy: 0.55, soak: 0.1, about: 'fragrant red juniper wood', rain: 'a warm drumming', aged: (y) => (y > 1.5 ? 'has gone silver outside and stayed red inside' : 'smells of resin and pepper') },
  laurel: { heavy: 0.65, soak: 0.1, about: 'pale laurel wood', rain: 'a warm drumming', aged: (y) => (y > 2 ? 'has greyed, with the grain standing up' : 'is pale, and faintly spiced') },
  driftwood: { heavy: 0.5, soak: 0.12, about: 'wood the sea brought, from who knows where', rain: 'a hollow tapping', aged: () => 'was already old when it arrived' },
  thatch: { heavy: 0.15, soak: 0.6, about: 'thatch of sedge and heath', rain: 'nothing at all', aged: (y) => (y > 1 ? 'has moss on it, and wrens in it' : 'is still gold') },
  turf: { heavy: 1.2, soak: 0.55, about: 'living turf', rain: 'nothing at all', aged: (y) => (y > 0.5 ? 'has grown together, and flowers when the hill does' : 'still shows its seams') },
  glass: { heavy: 2.5, soak: 0.03, about: 'clear glass', clear: true, rain: 'a bright ticking', aged: () => 'has salt on the seaward side' },
  sea_glass: { heavy: 2.5, soak: 0.03, about: 'clouded green-blue glass', clear: true, rain: 'a bright ticking', aged: () => 'lets the light through but keeps the view to itself' },
  copper: { heavy: 8.9, soak: 0.02, about: 'copper', rain: 'a ringing patter', aged: (y) => (y > 4 ? 'has gone sea green' : y > 0.4 ? 'has gone brown, with green beginning at the seams' : 'is bright as a new coin') },
  iron: { heavy: 7.8, soak: 0.02, about: 'iron', rain: 'a loud ringing', aged: (y) => (y > 0.2 ? 'is rusting, evenly, a deep orange-brown' : 'is blue-black') },
  cloth: { heavy: 0.1, soak: 0.7, about: 'woven cloth', rain: 'a soft drum', aged: (y) => (y > 1 ? 'has faded in the shape of its folds' : 'moves when anything does') },
  sand: { heavy: 1.6, soak: 0.4, about: 'black sand', rain: 'nothing at all', aged: () => 'holds its shape better than it should' },
  water: { heavy: 1, soak: 0.01, about: 'still water', clear: true, rain: 'rings and rings', aged: () => 'has insects writing on it' },
  lamp: { heavy: 0.1, soak: 0.1, about: 'a light that needs nothing', clear: true, glows: true, rain: 'a hiss', aged: () => 'is lit' },
  fire: { heavy: 0.1, soak: 0.1, about: 'a fire that is never out and never spreads', clear: true, glows: true, warm: true, rain: 'a hiss', aged: () => 'is burning low' },
};
export const SHAPES = ['box', 'walls', 'shell', 'line', 'cylinder', 'tower', 'mound', 'dome', 'gable', 'stairs'];

const say = (value, max, what, { empty = false, line = false } = {}) => {
  if (typeof value !== 'string' || (!empty && !value.trim())) throw new Error(`Please give ${what}.`);
  if (value.length > max) throw new Error(`Please keep ${what} under ${max.toLocaleString('en')} characters.`);
  if (/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)) throw new Error(`There are hidden control characters in ${what}.`);
  if (line && /[\r\n\u0085\u2028\u2029]/.test(value.trim())) throw new Error(`Please keep ${what} to one line.`);
  if (line && /^[A-Za-z0-9_-]{24}$/.test(value.trim())) throw new Error(`${what[0].toUpperCase()}${what.slice(1)} can't look like an id.`);
  return value.trim();
};
const spotNumber = (n) => { if (!Number.isInteger(n) || n < 0 || n >= SIZE) throw new Error('That is not on the island.'); return n; };

export function cleanSource(url) {
  if (url === undefined || url === null || url === '') return undefined;
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('The source should be a web address, or left out.'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.href.length > 500) throw new Error('The source should be an ordinary web address.');
  return parsed.href;
}

/** How much space a list of shapes covers, counting overlaps, which is how long it takes to work out. */
export const bulk = ({ shapes }) => shapes.reduce((n, { from, to }) => n + from.reduce((v, a, i) => v * (Math.abs(to[i] - a) + 1), 1), 0);

const realDay = (day) => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
const piece = ({ shape, of, from, to }) => JSON.stringify([shape, of, from, to]);

/** Puts dates on pieces: ones that were there before keep what they had, and new ones get `today` if it is given. */
export function datePieces(shapes, before, today) {
  const had = new Map();
  for (const s of before) had.set(piece(s), [...(had.get(piece(s)) ?? []), s.day]);
  return shapes.map(({ day: _, ...s }) => {
    const left = had.get(piece(s));
    const day = left?.length ? left.shift() : today;
    return { ...s, ...(day ? { day } : {}) };
  });
}

/** Whether every date is one the work already had, or is today (give or take a day, for clocks that differ). */
export function datesHold(shapes, before, today) {
  const had = new Map();
  for (const s of before) if (s.day) { const k = piece(s) + s.day; had.set(k, (had.get(k) ?? 0) + 1); }
  return shapes.every((s) => {
    if (!s.day) return true;
    const k = piece(s) + s.day;
    if (had.get(k)) { had.set(k, had.get(k) - 1); return true; }
    return Math.abs(Date.parse(s.day) - Date.parse(today)) <= 86_400_000;
  });
}

/** Returns a clean copy with only known fields, or throws an explanation. */
export function cleanMark({ kind, x, y, data }) {
  spotNumber(x);
  spotNumber(y);
  if (kind === 'name') return { name: say(data.name, 60, 'a name', { line: true }), why: say(data.why ?? '', 600, 'the reason', { empty: true }) };
  if (kind === 'thing') return { title: say(data.title, 100, 'a title', { line: true }), form: say(data.form ?? 'thing', 60, 'what it is', { line: true }), words: say(data.words, 6000, 'the words'), note: say(data.note ?? '', 1000, 'the note', { empty: true }), source: cleanSource(data.source) };
  if (kind !== 'work') throw new Error('The island does not know that kind of thing.');
  const made = {};
  for (const [id, m] of Object.entries(data.made ?? {})) {
    if (Object.keys(made).length >= 12) throw new Error('A work can invent up to 12 materials.');
    if (!/^[a-z][a-z0-9_]{0,23}$/.test(id) || MATERIALS[id] || id === 'air') throw new Error(`"${id}" can't be used as a material name. Use new lower-case words like tide_paper.`);
    made[id] = { about: say(m.about, 200, 'a description for each new material'), soft: Boolean(m.soft), clear: Boolean(m.clear), glows: Boolean(m.glows) };
  }
  if (!Array.isArray(data.shapes) || !data.shapes.length || data.shapes.length > 300) throw new Error('A work is made of 1 to 300 shapes.');
  const shapes = data.shapes.map(({ shape, of, from, to, day }) => {
    if (!SHAPES.includes(shape)) throw new Error(`Shapes are: ${SHAPES.join(', ')}.`);
    if (of !== 'air' && !Object.hasOwn(MATERIALS, of) && !Object.hasOwn(made, of)) throw new Error(`There is no material called "${of}". You can invent it with new_materials.`);
    for (const p of [from, to]) {
      if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isInteger)) throw new Error('Corners are three whole numbers: [east, north, up].');
      if (p[0] < 0 || p[0] >= PLOT || p[1] < 0 || p[1] >= PLOT || p[2] < LOW || p[2] > HIGH) throw new Error(`Corners go from [0, 0, ${LOW}] to [${PLOT - 1}, ${PLOT - 1}, ${HIGH}]. Up 0 is the ground.`);
    }
    if (day !== undefined && !realDay(day)) throw new Error('The day a piece was added is written like 2027-01-31.');
    return { shape, of, from: [...from], to: [...to], ...(day === undefined ? {} : { day }) };
  });
  if (bulk({ shapes }) > 1_500_000) throw new Error('That is more building than one work can hold. Fewer large shapes would do it.');
  return { title: say(data.title, 100, 'a title', { line: true }), words: say(data.words, 6000, 'the words'), inside: say(data.inside ?? '', 4000, 'the words for inside', { empty: true }), open: Boolean(data.open), made, shapes };
}

export function footprint({ shapes }) {
  const low = [PLOT, PLOT];
  const high = [-1, -1];
  let top = 0;
  for (const { of, from, to } of shapes) {
    for (const i of [0, 1]) { low[i] = Math.min(low[i], from[i], to[i]); high[i] = Math.max(high[i], from[i], to[i]); }
    if (of !== 'air') top = Math.max(top, from[2] + 1, to[2] + 1);
  }
  return { low, high, top };
}
export const touching = (a, b) => a.low[0] <= b.high[0] && b.low[0] <= a.high[0] && a.low[1] <= b.high[1] && b.low[1] <= a.high[1];
