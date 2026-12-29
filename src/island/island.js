// Being somewhere on the island: looking, looking closer, listening, measuring, walking.
// All of this happens in the resident's own connector. The server is only asked what has been built nearby.
import { chance, hash } from './chance.js';
import { cave, goIn } from './cave.js';
import { DIRECTIONS, SIZE, SPOT, at, inside, landing, makeTerrain, readSpot, step } from './terrain.js';
import { ANIMALS, KINDS, RARE, ZONES } from './nature.js';
import { HERE, lightLine, skyAt, toward } from './sky.js';
import { seaWeather, weatherAt, weatherLine } from './weather.js';

const WET = ['deep sea', 'shallows', 'lake'];
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
export const metres = (m) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

export function makeIsland(seed) {
  const terrain = makeTerrain(seed);
  const shore = landing(terrain);
  const cache = new Map();
  const spotAt = (x, y) => {
    const key = at(x, y);
    if (!cache.has(key)) cache.set(key, readSpot(terrain, x, y));
    return cache.get(key);
  };
  const ground = (x, y) => Math.max(terrain.height[at(x, y)] + terrain.lake[at(x, y)], 0);

  // The things you can see from far away.
  const far = [];
  let peak = { h: 0 };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (terrain.height[at(x, y)] > peak.h) peak = { h: terrain.height[at(x, y)], x, y };
  far.push({ title: 'the highest point of the crater rim', x: peak.x, y: peak.y, tall: 0 });
  far.push({ title: 'the worn-down top of the old volcano', x: Math.round(terrain.old.x), y: Math.round(terrain.old.y), tall: 0 });
  for (const f of terrain.flows.slice(2)) far.push({ title: `the ${f.years < 400 ? 'youngest' : 'older'} lava, a dark scar down the slope`, ...Object.fromEntries(['x', 'y'].map((k, i) => [k, f.path[Math.floor(f.path.length / 3)][i]])), tall: 0 });

  /** Everything about one place at one moment. */
  function moment(x, y, outside, date = new Date()) {
    const s = spotAt(x, y);
    const w = weatherAt(s, seaWeather(date, outside));
    const sky = skyAt(date, w);
    return { s, w, sky, date, outside, month: date.getUTCMonth() + 1, night: sky.night, wet: w.rain > 0 || w.drizzle || w.snow };
  }

  /** The same thing in the same place always has the same traits. */
  function thing(m, kind, path) {
    const trait = (key) => chance(m.s.seed, path, key);
    return {
      ...m, kind,
      pick: (key, options) => trait(key).pick(options),
      num: (key, low, high, decimals = 0) => Number(trait(key).between(low, high).toFixed(decimals)),
      odds: (key, p) => trait(key)() < p,
    };
  }

  function present(m) {
    const water = m.s.zone !== 'lake' && DIRECTIONS.map(step).map(([dx, dy]) => inside(m.s.x + dx, m.s.y + dy) && spotAt(m.s.x + dx, m.s.y + dy)).find((n) => n && n.zone === 'lake' && n.inCaldera);
    const r = chance(m.s.seed, 'things');
    const kinds = [];
    for (const [kind, odds] of ZONES[m.s.zone].things) {
      const roll = r();
      if (odds === 'stream' ? m.s.stream : roll < odds) kinds.push(kind);
    }
    if (water) kinds.push('lake_water');
    const rare = RARE.find(([kind, zones, odds]) => zones.includes(m.s.zone) && chance(m.s.seed, 'rare', kind)() < odds);
    if (rare) kinds.push(rare[0]);
    const hour = Math.floor(m.date.getTime() / 1_800_000);
    const animals = ANIMALS.filter(([kind, zones, odds, when]) => zones.includes(m.s.zone) && when(m) && chance(m.s.seed, kind, hour)() < odds).slice(0, 3).map(([kind]) => kind);
    return { kinds, animals };
  }

  function landform({ s }) {
    if (s.zone === 'lake' || s.height <= 0) return '';
    const tilt = s.slope < 3 ? 'The ground is nearly level.' : s.slope < 12 ? `The ground slopes gently down to the ${toward(s.faces)}.` : s.slope < 28 ? `It is steep here, falling away to the ${toward(s.faces)}.` : `It is very steep, close to climbing, dropping to the ${toward(s.faces)}.`;
    const water = s.stream && s.streamTo >= 0 ? ` The stream leaves toward the ${DIRECTIONS[s.streamTo]}.` : '';
    const crater = s.inCaldera ? ' Walls stand all around: this is inside the crater.' : s.onRim ? ' This is the crater rim, with a long drop on both sides.' : '';
    return tilt + water + crater;
  }

  function sounds(m) {
    const { s, w, sky } = m;
    const out = [];
    let water = null;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (!inside(s.x + dx, s.y + dy) || (!dx && !dy)) continue;
      const other = spotAt(s.x + dx, s.y + dy);
      const d = Math.hypot(dx, dy);
      if (other.stream && !s.stream && (!water || d < water.d)) water = { d, dx, dy };
    }
    if (s.stream) out.push(s.stream > 90 ? 'the stream, loud enough to cover most things' : 'the stream');
    else if (water) out.push(`water somewhere to the ${toward((Math.atan2(water.dx, water.dy) * 180) / Math.PI)}`);
    if (s.seaNear < 7) out.push(s.seaNear <= 1 ? `waves, one about every ${Math.round(sky.wavePeriod)} seconds` : `the sea, ${metres(s.seaNear * SPOT)} off, more felt than heard`);
    if (w.wind > 9) out.push(['laurel forest', 'cloud forest'].includes(s.zone) ? 'wind in the crowns, like a second sea' : 'wind, and not much through it');
    else if (w.wind > 4 && ['laurel forest', 'cloud forest', 'streamside'].includes(s.zone)) out.push('leaves');
    if (w.rain > 0) out.push('rain on leaves and stone, two different sounds');
    else if (w.drizzle) out.push('dripping, irregular, from everywhere');
    return out.length ? `You can hear ${list(out)}.` : 'It is quiet enough to hear nothing at all.';
  }

  const SMELLS = {
    'laurel forest': 'It smells of bay leaf and wet earth.', 'cloud forest': 'It smells of resin and cold water.', streamside: 'It smells of ferns and stone.', clearing: 'It smells of grass.',
    'steaming ground': 'It smells of sulphur.', bog: 'It smells of peat, a brown sweet smell.', 'high heath': 'It smells of thyme.', 'coastal heath': 'It smells of thyme and salt.',
    'young lava': 'It smells of nearly nothing, a little of struck flint.', 'black sand cove': 'It smells of salt and drying weed.', 'boulder beach': 'It smells of salt and drying weed.', 'lava shelf': 'It smells of cold iron and iodine.', 'sea cliff': 'It smells of birds and salt.',
  };

  /** Can one place be seen from another, over the ground between? */
  function sees(from, to, tall = 0) {
    const d = Math.hypot(to.x - from.x, to.y - from.y);
    if (d < 1) return false;
    const eye = ground(from.x, from.y) + 2;
    const top = ground(to.x, to.y) + tall + 2;
    for (let s = 1; s < d - 0.7; s += 0.8) {
      const f = s / d;
      if (ground(Math.round(from.x + (to.x - from.x) * f), Math.round(from.y + (to.y - from.y) * f)) > eye + (top - eye) * f + 1) return false;
    }
    return true;
  }

  function distance(m, landmarks) {
    const { s, w } = m;
    const forest = ['laurel forest', 'cloud forest', 'streamside'].includes(s.zone) && s.slope < 25;
    if (w.inCloud) return 'The cloud hides everything past a few steps.';
    if (forest) return 'Trees close the view on every side.';
    const out = [...landmarks, ...far].map((l) => ({ ...l, d: Math.hypot(l.x - s.x, l.y - s.y) * SPOT }))
      .filter((l) => l.d > SPOT * 2 && l.d < w.sees && (!m.night || l.lit || m.sky.moon.altitude > 10) && sees(s, l, l.tall))
      .sort((a, b) => a.d - b.d).slice(0, 6)
      .map((l) => {
        const other = weatherAt(spotAt(l.x, l.y), w.sea);
        return `${l.title} (${metres(l.d)} ${toward((Math.atan2(l.x - s.x, l.y - s.y) * 180) / Math.PI)}${other.inCloud ? ', its top in cloud' : ''})`;
      });
    const ocean = s.seaNear < 9 || (s.height > 150 && !s.inCaldera) ? ' Past the land there is ocean in every direction, and nothing on it.' : '';
    return out.length ? `From here you can see ${list(out)}.${ocean}` : `Nothing stands out in the distance.${ocean}`;
  }

  function ways({ s }) {
    return DIRECTIONS.map((name) => {
      const [dx, dy] = step(name);
      if (!inside(s.x + dx, s.y + dy)) return null;
      const n = spotAt(s.x + dx, s.y + dy);
      if (WET.includes(n.zone)) return `${name}: ${n.zone === 'lake' ? 'the lake' : 'the sea'}`;
      const rise = Math.round(n.height - s.height);
      return `${name}: ${ZONES[n.zone].feel}${Math.abs(rise) > 2 ? `, ${Math.abs(rise)} m ${rise > 0 ? 'up' : 'down'}` : ''}`;
    }).filter(Boolean).join('\n');
  }

  function look(m, landmarks = []) {
    const { s, w, sky } = m;
    const { kinds, animals } = present(m);
    const seen = kinds.map((kind) => KINDS[kind].glance(thing(m, kind, kind)));
    const about = animals.map((kind) => KINDS[kind].glance(thing(m, kind, `${kind}/now`)));
    return {
      place: capital(ZONES[s.zone].feel),
      where: `${s.x} east, ${s.y} north, ${Math.round(Math.max(s.height, 0))} m above the sea`,
      text: [
        `${lightLine(sky, w)} ${weatherLine(w, toward)}`,
        landform(m),
        `Here:\n${[...seen, ...about].map((one) => `- ${one}`).join('\n')}`,
        `${sounds(m)} ${SMELLS[s.zone] ?? ''}`.trim(),
      ].filter(Boolean).join('\n\n'),
      distance: distance(m, landmarks),
      ways: ways(m),
      closer: [...kinds, ...animals].map((kind) => KINDS[kind].name),
    };
  }

  const plain = (text) => String(text).toLowerCase().replace(/^(the|an|a) /, '').replace(/[^\p{L}\p{N} ]/gu, '').trim();
  const close = (want, name) => {
    const [a, b] = [plain(want), plain(name)];
    if (!a || !b) return 0;
    if (a === b) return 4;
    if (b.split(' ').includes(a)) return 3;
    if (a.length > 3 && b.includes(a)) return 2;
    return b.length > 3 && a.includes(b) ? 1 : 0;
  };
  const matches = (want, ...names) => names.some((name) => close(want, name) > 0);
  /** The one that fits best, not just the first that fits: "fallen laurel" is not any laurel. */
  const best = (want, options, namesOf) => options.map((one) => [one, Math.max(...namesOf(one).map((name) => close(want, name)))]).reduce((a, b) => (b[1] > a[1] ? b : a), [undefined, 0])[0];

  /** Going into a lava tube, if this spot has the mouth of one. */
  const caves = new Map();
  function enter(m, metres, light) {
    if (!present(m).kinds.includes('tube')) return null;
    const key = at(m.s.x, m.s.y);
    if (!caves.has(key)) caves.set(key, cave(m.s, thing(m, 'tube', 'tube').num('m', 60, 900)));
    return goIn(caves.get(key), m.s, m.w, m.night, metres, light);
  }

  /** "laurel > bark > lichen" goes in, one layer at a time. Returns null if the first thing isn't here. */
  function closer(m, path) {
    const steps = String(path).split(/[>/]/).map((one) => one.trim()).filter(Boolean).slice(0, 12);
    if (!steps.length) return null;
    const { kinds, animals } = present(m);
    // A name fits best, but the words someone just read in "look" should find the thing they were about too.
    const glimpsed = (k) => { const a = plain(steps[0]); return a.length > 3 && KINDS[k].glance && plain(KINDS[k].glance(thing(m, k, animals.includes(k) ? `${k}/now` : k))).includes(a); };
    const named = best(steps[0], [...kinds, ...animals], (k) => [KINDS[k].name, k.replaceAll('_', ' ')]);
    let kind = named && [KINDS[named].name, named.replaceAll('_', ' ')].some((name) => close(steps[0], name) > 1) ? named : [...kinds, ...animals].find(glimpsed) ?? named;
    if (!kind) return null;
    let key = animals.includes(kind) ? `${kind}/now` : kind;
    const trail = [KINDS[kind].name];
    for (const want of steps.slice(1)) {
      const parts = Object.entries(KINDS[kind].parts ?? {});
      const found = best(want, parts, ([word, k]) => [word, KINDS[k].name]);
      if (!found) throw new Error(parts.length ? `You can't find "${want}" there. You could look at: ${parts.map(([word]) => word).join(', ')}.` : 'That is as close as you can get to it.');
      kind = found[1];
      key += `/${found[0]}`;
      trail.push(found[0]);
    }
    const parts = Object.keys(KINDS[kind].parts ?? {});
    return `${capital(trail.join(' > '))}\n\n${KINDS[kind].look(thing(m, kind, key)).replace(/ {2,}/g, ' ').trim()}${parts.length ? `\n\nCloser still: ${parts.map((p) => `${trail.join(' > ')} > ${p}`).join('; ')}` : ''}`;
  }

  function measure(m) {
    const { s, w, sky } = m;
    const lux = sky.sun.altitude > 0 ? 120_000 * Math.sin((sky.sun.altitude * Math.PI) / 180) ** 1.15 * (1 - 0.0075 * w.cloud) * (w.inCloud ? 0.4 : 1) : sky.sun.altitude > -18 ? 400 * Math.exp(sky.sun.altitude * 0.75) + 0.001 : sky.moon.altitude > 0 ? 0.25 * sky.moon.lit * Math.sin((sky.moon.altitude * Math.PI) / 180) * (1 - 0.009 * w.cloud) + 0.0008 : 0.0008;
    const shade = { 'laurel forest': 0.03, 'cloud forest': 0.08, streamside: 0.07 }[s.zone] ?? 1;
    const speed = 331.3 * Math.sqrt(1 + w.temp / 273.15);
    return [
      `air ${w.temp.toFixed(1)} °C, humidity ${Math.round(w.humidity)}%, pressure ${w.pressure.toFixed(1)} hPa (${w.seaPressure.toFixed(1)} at sea level)`,
      `wind ${w.wind.toFixed(1)} m/s from ${Math.round(w.windFrom)}° (${w.sea.wind.toFixed(1)} over open sea), rain ${w.rain.toFixed(1)} mm/h, cloud ${Math.round(w.cloud)}%, cloud base ${Math.round(w.base)} m`,
      `light ${(lux * shade).toPrecision(2)} lux${shade < 1 ? ` under the trees, ${lux.toPrecision(2)} above them` : ''}`,
      `sun ${sky.sun.altitude.toFixed(2)}° high at ${sky.sun.azimuth.toFixed(2)}°, moon ${sky.moon.altitude.toFixed(2)}° at ${sky.moon.azimuth.toFixed(2)}°, ${(sky.moon.lit * 100).toFixed(1)}% lit`,
      `tide ${sky.tide >= 0 ? '+' : ''}${sky.tide.toFixed(2)} m and ${sky.rising ? 'rising' : 'falling'}; waves ${sky.waveHeight.toFixed(1)} m, ${sky.wavePeriod.toFixed(1)} s apart, so about ${Math.round(1.56 * sky.wavePeriod ** 2)} m from crest to crest in deep water`,
      `ground ${s.height.toFixed(1)} m, slope ${s.slope.toFixed(1)}° facing ${Math.round(s.faces)}°, rock ${Math.round(s.age).toLocaleString('en')} years old${s.stream ? `, stream ${s.stream.toFixed(0)} L/s` : ''}${s.lakeDeep ? `, lake ${s.lakeDeep.toFixed(1)} m deep` : ''}`,
      `sound travels ${speed.toFixed(1)} m/s here; water boils at ${(100 - Math.max(0, s.height) / 300).toFixed(1)} °C`,
      `horizon ${(3.57 * Math.sqrt(Math.max(2, s.height + 2))).toFixed(1)} km away; time ${sky.date.toISOString().slice(0, 16)}Z, ${Math.floor(sky.localHour)}:${String(Math.floor((sky.localHour % 1) * 60)).padStart(2, '0')} by the sun`,
      '',
      `The sky is the real one for ${HERE.latitude}° N, ${-HERE.longitude}° W. ${w.real ? 'The sea-level weather is real too (MET Norway\'s forecast for this hour).' : 'The real weather can\'t be reached just now, so the island is imagining its own.'} The tide is worked out from the real moon and sun. The waves are estimated from the wind. The island's effect on all of it is worked out from its shape.`,
    ].join('\n');
  }

  const dry = (x, y) => inside(x, y) && !WET.includes(spotAt(x, y).zone);

  /** Tells the story of a walk instead of just moving. */
  function journey(path, m0) {
    const legs = [];
    let up = 0;
    let down = 0;
    const notes = new Set();
    const met = new Set();
    for (const [n, [x, y]] of path.entries()) {
      const s = spotAt(x, y);
      if (n) { const rise = s.height - spotAt(...path[n - 1]).height; if (rise > 0) up += rise; else down -= rise; }
      const last = legs.at(-1);
      if (last?.zone === s.zone) last.n++; else legs.push({ zone: s.zone, n: 1 });
      const w = weatherAt(s, m0.w.sea);
      if (w.inCloud && !m0.w.inCloud) notes.add(`You walked up into the cloud at about ${Math.round(w.base / 10) * 10} m.`);
      if (n && n < path.length - 1) {
        const rare = RARE.find(([kind, zones, odds]) => zones.includes(s.zone) && chance(s.seed, 'rare', kind)() < odds);
        if (rare && !met.has(rare[0]) && met.add(rare[0])) notes.add(`On the way, at ${x} east, ${y} north, there was ${KINDS[rare[0]].glance(thing({ ...m0, s, w }, rare[0], rare[0]))}.`);
      }
    }
    const joined = legs.filter((leg, i) => leg.n > 1 || i === 0 || i === legs.length - 1 || legs.length < 7).map((leg) => ZONES[leg.zone].feel);
    const unique = joined.filter((feel, i) => feel !== joined[i - 1]).slice(0, 9);
    return `You went ${metres((path.length - 1) * SPOT)}, ${Math.round(up)} m up and ${Math.round(down)} m down, through ${list(unique)}. ${[...notes].slice(0, 4).join(' ')}`.trim();
  }

  function walk(from, direction, spots) {
    const [dx, dy] = step(direction);
    const path = [[from.x, from.y]];
    let stopped = '';
    for (let n = 0; n < spots; n++) {
      const [x, y] = path.at(-1);
      if (!dry(x + dx, y + dy)) { stopped = !inside(x + dx, y + dy) || spotAt(x + dx, y + dy).zone !== 'lake' ? 'You stopped at the sea.' : 'You stopped at the lake.'; break; }
      path.push([x + dx, y + dy]);
    }
    return { path, stopped };
  }

  /** Finds a sensible way on foot, preferring easy ground. */
  function route(from, to) {
    if (!dry(to.x, to.y)) return null;
    const cost = new Map([[at(from.x, from.y), 0]]);
    const came = new Map();
    const buckets = [[[from.x, from.y]]];
    for (let b = 0; b < buckets.length; b++) for (const [x, y] of buckets[b] ?? []) {
      const here = cost.get(at(x, y));
      if (Math.floor(here) < b) continue;
      if (x === to.x && y === to.y) {
        const path = [[x, y]];
        while (came.has(at(...path[0]))) path.unshift(came.get(at(...path[0])));
        return path;
      }
      for (const name of DIRECTIONS) {
        const [dx, dy] = step(name);
        if (!dry(x + dx, y + dy)) continue;
        const run = Math.hypot(dx, dy);
        const steep = Math.abs(ground(x + dx, y + dy) - ground(x, y)) / (run * SPOT);
        const total = here + run * (1 + 9 * steep ** 1.5);
        const key = at(x + dx, y + dy);
        if (total >= (cost.get(key) ?? Infinity)) continue;
        cost.set(key, total);
        came.set(key, [x, y]);
        (buckets[Math.floor(total)] ??= []).push([x + dx, y + dy]);
      }
    }
    return null;
  }

  const GLYPHS = { 'deep sea': ' ', shallows: '.', lake: 'O', 'sea cliff': '#', 'lava shelf': '=', 'black sand cove': '~', 'boulder beach': 'o', 'young lava': 'L', 'steaming ground': '*', crag: '^', 'summit moss': 'm', bog: 'b', 'high heath': 'h', streamside: 's', 'cloud forest': 'c', 'coastal heath': ',', clearing: '_', 'laurel forest': 'f' };
  function map(here, landmarks, whole) {
    const [skipX, skipY, left, top, wide, tall] = whole ? [4, 8, 0, SIZE - 1, 64, 32] : [1, 1, here.x - 30, here.y + 12, 61, 25];
    const rows = [];
    const used = new Set();
    for (let r = 0; r < tall; r++) {
      let row = '';
      for (let c = 0; c < wide; c++) {
        const x = left + c * skipX;
        const y = top - r * skipY;
        const holds = (p) => p.x >= x && p.x < x + skipX && p.y <= y && p.y > y - skipY;
        if (holds(here)) row += '@';
        else if (landmarks.some(holds)) row += '+';
        else if (!inside(x, y)) row += ' ';
        else { const { zone } = spotAt(x, y); used.add(zone); row += GLYPHS[zone]; }
      }
      rows.push(row.trimEnd());
    }
    const places = landmarks.filter((l) => whole || (Math.abs(l.x - here.x) <= 30 && Math.abs(l.y - here.y) <= 12)).slice(0, 30).map((l) => `+ ${l.title}: ${l.x} east, ${l.y} north`);
    return `${rows.join('\n')}\n\nNorth is up. @ is you, at ${here.x} east, ${here.y} north. ${whole ? 'Each character is 128 m across and 256 m deep.' : 'Each character is 32 m.'}\n${[...used].filter((z) => z !== 'deep sea').map((z) => `${GLYPHS[z]} ${z}`).join('  ')}${places.length ? `\n${places.join('\n')}` : ''}`;
  }

  // Places anyone would want to find, by plain names. Each is the easiest dry spot that deserves the name.
  let known;
  function natural() {
    if (known) return known;
    const lake = (x, y) => DIRECTIONS.some((d) => { const [dx, dy] = step(d); return inside(x + dx, y + dy) && spotAt(x + dx, y + dy).zone === 'lake'; });
    const easiest = (fits) => {
      let found = null;
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        if (terrain.height[at(x, y)] <= 0) continue;
        const s = spotAt(x, y);
        if (!WET.includes(s.zone) && (!found || s.slope < found.slope) && fits(s, x, y)) found = s;
      }
      return found;
    };
    const list = [
      ['the landing', { x: shore.x, y: shore.y }],
      ['the crater lake', easiest((s, x, y) => s.inCaldera && lake(x, y))],
      ['the crater rim', dry(peak.x, peak.y) ? peak : null],
      ['the youngest lava', easiest((s) => s.zone === 'young lava' && s.age < 400)],
      ['the steaming ground', easiest((s) => s.zone === 'steaming ground')],
      ['the high bog', easiest((s) => s.zone === 'bog')],
    ];
    known = list.filter(([, s]) => s).map(([title, { x, y }]) => ({ title, x, y }));
    return known;
  }

  /** Where on the shore something from outside comes in. Always the same place for the same thing. */
  const beaches = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (spotAt(x, y).zone === 'black sand cove' && Math.hypot(x - shore.x, y - shore.y) < 24) beaches.push({ x, y });
  const washesUpAt = (id) => beaches[hash(seed, id) % beaches.length] ?? shore;

  return { landing: { x: shore.x, y: shore.y }, moment, look, closer, enter, measure, walk, route, journey, map, dry, washesUpAt, natural, matches, best, spotAt };
}
