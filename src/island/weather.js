// Real weather for the empty patch of ocean at 45° N, 30° W, bent by an island that isn't there:
// colder with height, wetter on the windward side, cloud where rising air cools enough to make it.
import { noise } from './chance.js';

const a = noise('front');
const b = noise('gust');

/** If the real weather can't be reached, the island imagines its own, and says so. */
function imagined(date) {
  const hours = date.getTime() / 3_600_000;
  const season = Math.cos(((date.getUTCMonth() + date.getUTCDate() / 31 - 1.4) / 12) * 2 * Math.PI);
  const front = a(hours / 37, 3);
  return {
    temp: 14.2 - 3.4 * season + 2 * a(hours / 60, 8), humidity: Math.min(100, 80 + 14 * front), cloud: Math.max(0, Math.min(100, 55 + 60 * front)),
    pressure: 1019 - 14 * front, wind: Math.max(0.4, 7 + 2 * season + 6 * front + 1.5 * b(hours / 3, 1)), windFrom: (250 + 80 * a(hours / 50, 20) + 360) % 360,
    rain: front > 0.32 ? (front - 0.32) * 6 : 0,
  };
}

export function seaWeather(date, outside) {
  const real = outside?.weather;
  return { ...(real ?? imagined(date)), real: Boolean(real) };
}

export function weatherAt(spot, sea) {
  const up = Math.max(0, spot.height);
  const dew = sea.temp - (100 - sea.humidity) / 5;
  const base = Math.max(120, 125 * (sea.temp - dew)); // height where rising air makes cloud
  const temp = sea.temp - (up < base ? 0.0098 * up : 0.0098 * base + 0.0055 * (up - base)) * 0.8;
  const inCloud = up > base && (sea.cloud > 25 || sea.wind > 4);
  const facing = Math.cos(((spot.faces - sea.windFrom) * Math.PI) / 180) * Math.min(1, spot.slope / 15); // 1: facing the wind
  const shelter = { 'laurel forest': 0.25, 'cloud forest': 0.35, streamside: 0.35, clearing: 0.5, lake: 0.6 }[spot.zone] ?? 1;
  const wind = sea.wind * shelter * (1 + 0.35 * facing) * (1 + up / 2600) * (spot.inCaldera ? 0.6 : 1);
  const rain = sea.rain * (1 + (up / 700) * (0.6 + 0.6 * facing));
  const drizzle = inCloud && sea.humidity > 75;
  return {
    temp, inCloud, wind, windFrom: sea.windFrom, rain, drizzle, cloud: sea.cloud, base, pressure: sea.pressure * Math.exp(-up / 8400), seaPressure: sea.pressure,
    humidity: inCloud ? 100 : Math.min(99, sea.humidity + (up / base) * (100 - sea.humidity)), snow: temp < 1 && (rain > 0 || drizzle),
    sees: inCloud ? 60 : rain > 2 ? 3000 : sea.humidity > 93 ? 5000 : 40_000, sea, real: sea.real,
  };
}

export function weatherLine(w, toward) {
  const t = `${Math.round(w.temp)} °C`;
  const breeze = w.wind < 0.5 ? 'and the air is not moving' : w.wind < 3.4 ? `with a light air from the ${toward(w.windFrom)}` : w.wind < 8 ? `with a breeze from the ${toward(w.windFrom)}` : w.wind < 14 ? `with a strong wind from the ${toward(w.windFrom)}` : `with a gale from the ${toward(w.windFrom)}`;
  const falling = w.snow ? ' Small dry snow is falling.' : w.rain > 2.5 ? ' It is raining hard.' : w.rain > 0.3 ? ' It is raining.' : w.rain > 0 ? ' There are a few drops of rain.' : w.drizzle ? ' The cloud is wetting everything without actually raining.' : '';
  return `${t}, ${breeze}.${falling}`;
}
