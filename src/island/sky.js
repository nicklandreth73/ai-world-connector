// The sky, the tide and the hour. These are the real ones for 45° N, 30° W, worked out from the date.
import * as A from 'astronomy-engine';
import { chance, noise } from './chance.js';

export const HERE = { latitude: 45, longitude: -30 };
const STARS = [ // name, right ascension (h), declination (°), magnitude, colour
  ['Sirius', 6.752, -16.72, -1.46, 'blue-white'], ['Arcturus', 14.261, 19.18, -0.05, 'orange'], ['Vega', 18.616, 38.78, 0.03, 'blue-white'],
  ['Capella', 5.278, 45.998, 0.08, 'yellow'], ['Rigel', 5.242, -8.2, 0.13, 'blue-white'], ['Procyon', 7.655, 5.22, 0.34, 'pale yellow'],
  ['Betelgeuse', 5.919, 7.41, 0.5, 'red-orange'], ['Altair', 19.846, 8.87, 0.76, 'white'], ['Aldebaran', 4.599, 16.51, 0.86, 'orange'],
  ['Spica', 13.42, -11.16, 0.97, 'blue'], ['Antares', 16.49, -26.43, 1.06, 'red'], ['Pollux', 7.755, 28.03, 1.14, 'orange'],
  ['Fomalhaut', 22.961, -29.62, 1.16, 'white'], ['Deneb', 20.69, 45.28, 1.25, 'blue-white'], ['Regulus', 10.139, 11.97, 1.4, 'blue-white'],
  ['Castor', 7.577, 31.89, 1.58, 'white'], ['Bellatrix', 5.418, 6.35, 1.64, 'blue-white'], ['Alioth', 12.9, 55.96, 1.77, 'white'],
  ['Mirfak', 3.405, 49.86, 1.8, 'yellow-white'], ['Dubhe', 11.062, 61.75, 1.8, 'orange'], ['Polaris', 2.53, 89.26, 1.98, 'pale yellow'],
  ['Mizar', 13.399, 54.93, 2.04, 'white'], ['Alpheratz', 0.14, 29.09, 2.06, 'blue-white'], ['Mirach', 1.162, 35.62, 2.05, 'red'],
  ['Algol', 3.136, 40.96, 2.12, 'blue-white, and dims every 2.87 days when its partner crosses it'], ['Denebola', 11.818, 14.57, 2.14, 'white'],
  ['the Andromeda galaxy', 0.712, 41.27, 3.44, 'a smudge. That light left 2.5 million years ago'], ['the Pleiades', 3.79, 24.12, 1.6, 'a small blue cluster'],
  ['the Orion nebula', 5.588, -5.39, 4, 'a green-grey mist where stars are forming'],
];
const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
const METEORS = [[1, 3, 'Quadrantid', 80], [4, 22, 'Lyrid', 18], [5, 6, 'Eta Aquariid', 50], [7, 30, 'Delta Aquariid', 20], [8, 12, 'Perseid', 100], [10, 21, 'Orionid', 20], [11, 17, 'Leonid', 15], [12, 14, 'Geminid', 120], [12, 22, 'Ursid', 10]];
const POINTS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
export const toward = (degrees) => POINTS[Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16];
const near = (degrees) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round((((degrees % 360) + 360) % 360) / 45) % 8];

const swell = noise('swell');

export function skyAt(date, weather) {
  const observer = new A.Observer(HERE.latitude, HERE.longitude, 0);
  const time = A.MakeTime(date);
  const place = (body) => {
    const e = A.Equator(body, time, observer, true, true);
    const h = A.Horizon(time, observer, e.ra, e.dec, 'normal');
    return { altitude: h.altitude, azimuth: h.azimuth, ra: e.ra, dec: e.dec };
  };
  const next = (body, way) => A.SearchRiseSet(body, observer, way, time, 2)?.date ?? null;
  const sun = place('Sun');
  const moon = { ...place('Moon'), lit: A.Illumination('Moon', time).phase_fraction, phase: A.MoonPhase(time) };
  const localHour = (date.getUTCHours() + date.getUTCMinutes() / 60 + 22) % 24; // the sun's own time here is two hours behind UTC

  // Main lunar and solar tides, about the size they are in open ocean near these islands.
  const hours = date.getTime() / 3_600_000;
  const moonAngle = 2 * (((A.SiderealTime(time) + HERE.longitude / 15 - moon.ra) * 15 * Math.PI) / 180) - 1.2;
  const sunAngle = 2 * (((A.SiderealTime(time) + HERE.longitude / 15 - sun.ra) * 15 * Math.PI) / 180) - 1.2;
  const level = (a, b) => 0.52 * Math.cos(a) + 0.19 * Math.cos(b);
  const tide = level(moonAngle, sunAngle);
  const rising = level(moonAngle + 0.25, sunAngle + 0.26) > tide;

  // The sea: waves the local wind can raise, on top of swell from storms elsewhere.
  const season = Math.cos(((date.getUTCMonth() + date.getUTCDate() / 31 - 0.5) / 12) * 2 * Math.PI);
  const fromAfar = 1.9 + 0.8 * season + 0.7 * swell(hours / 40, 0);
  const local = Math.min(12, (0.21 * weather.sea.wind ** 2) / 9.81 * 0.8);
  const waveHeight = Math.hypot(fromAfar, local);
  const wavePeriod = Math.max(5, (fromAfar * (11 + season * 2) + local * Math.max(4, weather.sea.wind * 0.6)) / (fromAfar + local));

  const altitude = sun.altitude;
  const light = altitude > 25 ? 'day' : altitude > 6 ? 'low sun' : altitude > -0.8 ? 'golden' : altitude > -6 ? 'dusk' : altitude > -18 ? 'deep twilight' : 'night';
  return {
    date, sun, moon, light, tide, rising, waveHeight, wavePeriod, localHour, night: altitude < -6,
    morning: localHour < 12, observer, time,
    sunrise: () => next('Sun', +1), sunset: () => next('Sun', -1), moonrise: () => next('Moon', +1), moonset: () => next('Moon', -1),
    planets: () => PLANETS.map((name) => ({ name, ...place(name), magnitude: A.Illumination(name, time).mag, constellation: A.Constellation(place(name).ra, place(name).dec).name })).filter((p) => p.altitude > 3),
    stars: () => STARS.map(([name, ra, dec, magnitude, colour]) => ({ name, magnitude, colour, ...A.Horizon(time, observer, ra, dec, 'normal') })).filter((s) => s.altitude > 5),
  };
}

export const phaseName = (angle) => ['new', 'thin waxing crescent', 'first quarter', 'waxing gibbous', 'full', 'waning gibbous', 'last quarter', 'thin waning crescent'][Math.round(angle / 45) % 8];

export function lightLine(sky, w) {
  if (w.inCloud) return sky.night ? 'It is night inside a cloud. There is nothing to see further than a few steps.' : 'You are inside the cloud. The light has no direction.';
  const covered = w.cloud > 80 ? 'behind solid cloud' : w.cloud > 45 ? 'coming and going between clouds' : 'in an open sky';
  const where = `${Math.round(sky.sun.altitude)}° up in the ${near(sky.sun.azimuth)}`;
  switch (sky.light) {
    case 'day': return `The sun is ${where}, ${covered}.`;
    case 'low sun': return `The sun is low, ${where}, ${covered}${w.cloud < 60 ? ', and every small thing has a long shadow' : ''}.`;
    case 'golden': if (sky.sun.altitude > 1.5) return `The sun is ${Math.round(sky.sun.altitude)}° above the horizon in the ${near(sky.sun.azimuth)}, ${sky.morning ? 'coming up' : 'going down'}${w.cloud > 80 ? ', behind cloud. The grey has a little pink in it.' : ', and the light is orange and comes in sideways.'}`;
      return w.cloud > 80 ? `The sun is on the horizon, behind cloud. The grey has a little pink in it.` : `The sun is right on the horizon, ${sky.morning ? 'coming up' : 'going down'}, and the light is orange and comes in sideways.`;
    case 'dusk': return sky.morning ? 'The sun isn\'t up yet, but there is enough light to see colours by.' : 'The sun has gone, and the colours are going, reds first.';
    case 'deep twilight': return `${sky.morning ? 'The first grey is in the east' : 'The last blue is in the west'}${w.cloud < 50 ? ', and the brighter stars are out' : ''}.`;
    default: {
      if (w.cloud > 85) return 'It is night, and overcast. The dark is complete.';
      const moon = sky.moon.altitude > 2 ? `A ${phaseName(sky.moon.phase)} moon is ${Math.round(sky.moon.altitude)}° up in the ${near(sky.moon.azimuth)}${sky.moon.lit > 0.6 ? ', bright enough for shadows' : ''}.` : 'There is no moon up, and the stars go all the way down to the sea.';
      return `It is night${w.cloud > 45 ? ', with gaps in the cloud' : ' and clear'}. ${moon}`;
    }
  }
}

const clock = (date, from) => {
  if (!date) return 'not in the next two days';
  const minutes = Math.round((date - from) / 60000);
  return minutes < 60 ? `in ${minutes} minutes` : `in ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/** Everything overhead, whether or not cloud is in the way. */
export function lookUp(sky, w, outside) {
  const out = [lightLine(sky, w)];
  const blocked = w.inCloud || w.cloud > 85;
  out.push(`${sky.sun.altitude > -0.8 ? `Sunset is ${clock(sky.sunset(), sky.date)}.` : `Sunrise is ${clock(sky.sunrise(), sky.date)}.`} The moon is ${phaseName(sky.moon.phase)}, ${Math.round(sky.moon.lit * 100)}% lit, and ${sky.moon.altitude > 0 ? `sets ${clock(sky.moonset(), sky.date)}` : `rises ${clock(sky.moonrise(), sky.date)}`}.`);
  if (sky.sun.altitude < -5) {
    if (blocked) out.push('Cloud is in the way. Above it, right now:');
    const dark = sky.sun.altitude < -12;
    for (const p of sky.planets().filter((one) => one.magnitude < 2.5)) out.push(`- ${p.name} in ${p.constellation}, ${Math.round(p.altitude)}° up in the ${toward(p.azimuth)}, magnitude ${p.magnitude.toFixed(1)}. Its light is steady where the stars flicker.`);
    const stars = sky.stars().filter((s) => dark || s.magnitude < 1);
    if (stars.length) out.push(`- ${stars.slice(0, 9).map((s) => `${s.name} (${s.colour}; ${Math.round(s.altitude)}° ${toward(s.azimuth)})`).join(', ')}.`);
    if (dark && sky.moon.altitude < 0) out.push('- No town within a thousand kilometres. The Milky Way has structure in it, dark lanes and knots, and throws a faint light on pale things.');
    const day = sky.date.getUTCDate() + sky.date.getUTCMonth() * 31;
    const shower = METEORS.find(([m, d]) => Math.abs((m - 1) * 31 + d - day) <= 2);
    if (shower && dark) out.push(`- The ${shower[2]} meteors are near their peak, up to about ${shower[3]} an hour in a perfect sky. Each is a grain of dust hitting the air.`);
    const kp = outside?.space?.kp;
    if (kp >= 5 && dark) out.push(kp >= 7 ? `- Aurora. The planetary index is ${kp}: green low in the north, with red above it that you see best by looking slightly away.` : `- The planetary magnetic index is ${kp}. There is a glow low in the north that could be aurora or could be imagination. A long look says aurora.`);
  } else out.push('It is too light for stars. They are all there.');
  const solar = A.SearchLocalSolarEclipse(sky.time, sky.observer);
  const lunar = A.SearchLunarEclipse(sky.time);
  out.push(`The next solar eclipse visible from exactly here is on ${solar.peak.time.date.toISOString().slice(0, 10)} (${Math.round(solar.obscuration * 100)}% covered). The next lunar eclipse anywhere is on ${lunar.peak.date.toISOString().slice(0, 10)}.`);
  return out.join('\n');
}
