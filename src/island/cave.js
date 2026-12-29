// Inside the lava tubes. Each one is a single long passage, always the same one, made only from where its mouth is.
import { chance } from './chance.js';

/** Deep rock keeps the year's average, whatever the day is doing. */
export const caveTemp = (height) => 14.4 - 0.0065 * Math.max(0, height);
const near = (n) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
const DAYLIGHT = 24; // paces of it, more or less

// What can be met on the way in. `sound` and `touch` are what is left of it without a light.
const FINDS = [
  { name: 'a lavafall', see: (r) => `The floor drops ${r.whole(2, 6)} m in one frozen pour. It went over the edge as liquid and stopped partway through doing so. There are footholds at the left side.`, touch: 'The floor ends. Your foot finds the edge, smooth and rounded like a lip.' },
  { name: 'lava stalactites', see: (r) => `The roof is hung with ${r.pick(['shark\'s teeth of glazed rock', 'thin black straws, each with a bead at its tip', 'drips a finger long, all leaning the same way'])}. They took hours to form, not centuries: hot gas melted the skin of the roof and it ran.`, touch: 'Something hard and small brushes the top of your head, then another.' },
  { name: 'tide lines', see: (r) => `${r.whole(3, 9)} ledges run along both walls, as level as shelves. Each is a height where the river of lava held steady for a while. The widest is broad enough to sleep on.`, touch: 'Your hand finds a ledge on the wall and can follow it as far as you care to walk.' },
  { name: 'ropes', see: () => 'The floor is ropes and folds, like cloth pushed along a table. The curves all point the way the last of it was flowing: out, toward the sea.', touch: 'The floor is ridged underfoot, in curves you can count.' },
  { name: 'a stranded block', see: (r) => `A block the size of a ${r.pick(['cow', 'small car', 'piano'])} sits in the middle of the passage, rounded and coated in a skin of lava. It fell from the roof upstream and was carried here like a stone in porridge.`, touch: 'Something large is in the way. It is as smooth as a boulder in a river, and you can walk around it.' },
  { name: 'gold on the wall', see: () => 'Where the wall is damp it is covered in pale colonies of bacteria, each about a centimetre across. Water stands on them in beads, and your light comes back out of the beads as gold. Move the light and the gold moves too.', touch: 'The wall here is wet and slightly soft. It is better not to touch it: something lives on it.' },
  { name: 'roots', near: true, see: () => 'Roots have come through cracks in the roof and hang all the way down, fine as hair, with a drop at the end of each. There are planthoppers on them, white, with almost no eyes. They sing to each other by shaking the root. The song never enters the air at all.', touch: 'Fine wet threads touch your face. If you hold one between two fingers it is, very faintly, trembling.' },
  { name: 'a blind beetle', see: () => 'A ground beetle crosses the floor, amber, long in the leg, with no eyes. It stops, lifts one front foot, and goes round you. Your light means nothing to it. Your warmth does.', touch: 'Something very light walks over the back of your hand, in no hurry, and off the other side.' },
  { name: 'a still pool', see: (r) => `Water fills the floor from wall to wall, ${r.whole(5, 40)} cm deep and so still it can't be seen. It looks like a hole as deep as the roof is high. Then a drip lands and the whole cave shivers.`, sound: 'A drip falls into water close by, and the ring of it goes on longer than you would expect.', touch: 'Your foot goes into cold water that made no sound to warn you.' },
  { name: 'small bones', see: () => 'On a ledge, small bones, clean and brown: a finch with a bill much heavier than any finch on the island now. On one of the real islands, Graciosa, a bullfinch like this was known to nobody until its bones turned up in a cave. It was described in 2017. It had probably been gone for centuries.', touch: 'Your fingers find something on a ledge, light as straw, and leave it where it is.' },
  { name: 'white needles', see: () => 'A dry stretch. White needles of gypsum a few millimetres long stand out from the wall like frost. A breath is enough to move them, so the air in here has been still for a very long time.', touch: 'The air is drier here, and your steps sound harder.' },
  { name: 'a second floor', see: (r) => `The tube has a tube inside it. A later, smaller flow came down, crusted over and drained as well, and left a roof ${r.whole(1, 2)} m high along the floor of the first. You can walk on top of it. It rings hollow.`, sound: 'Your steps ring hollow, as if there were a room underneath. There is.', touch: '' },
  { name: 'a side passage', see: (r) => `On the ${r.pick(['left', 'right'])} an opening about ${r.whole(25, 45)} cm high goes off into the rock. Air moves through it, so it goes somewhere. You don't fit.`, touch: 'Air moves against one side of your face only.' },
  { name: 'a burst bubble', see: () => 'One place in the wall is a perfect hollow half-sphere, big enough to sit in, with a rim as thin as pottery. Gas swelled in the rock while it was soft, and broke through. If you sit in it and hum, one note comes back much louder than the rest.', sound: 'For two steps, everything you hear is suddenly close to your ears, and then it isn\'t.', touch: '' },
];

export function cave(spot, length) {
  const r = chance(spot.seed, 'cave');
  const skylight = length > 160 && r() < 0.6 ? Math.round(length * r.between(0.35, 0.75)) : null;
  const end = r.pick(['filled', 'fallen', 'low']);
  const places = [];
  const left = r.some(FINDS, FINDS.length);
  let d = r.between(26, 40);
  while (d < length - 12) {
    const room = r();
    const place = { from: d, to: Math.min(length, d + r.between(12, 26)), wide: room > 0.86 ? r.between(9, 16) : r.between(2.5, 6.5), high: room > 0.86 ? r.between(6, 11) : room < 0.12 ? r.between(0.6, 1.1) : r.between(1.8, 5), bend: r.pick(['', '', 'It bends left here.', 'It bends right here.', 'It climbs a little.']), find: null };
    if (r() < 0.72) { const i = left.findIndex((f) => !f.near || d < 90); if (i >= 0) [place.find] = left.splice(i, 1); }
    place.saw = place.find ? place.find.see(chance(spot.seed, 'cave', place.find.name)) : '';
    places.push(place);
    d = place.to;
  }
  return { length, skylight, end, places, drip: chance(spot.seed, 'cave', 'drip').whole(4, 31) };
}

/** What it is like some way in. Nothing here is remembered by anyone: you are back at the mouth when you stop looking. */
export function goIn(c, spot, w, night, metres, light) {
  const d = Math.max(1, Math.min(Math.round(metres), c.length));
  const temp = caveTemp(spot.height);
  const speed = 331.3 * Math.sqrt(1 + temp / 273.15);
  const out = [];
  const back = `The mouth is ${d} m behind you.`;
  if (d <= DAYLIGHT) {
    out.push(`Inside the mouth, ${d} m in`);
    out.push(d < 8 ? 'Ferns, thick, all leaning out toward the light.' : d < 14 ? 'The ferns have given up. There is moss on every edge that faces the opening, and nothing on the edges that don\'t.' : 'Past the moss. A green stain on the rock is algae, living on about a thousandth of the light outside. A few steps on there isn\'t enough even for that.');
    out.push(night ? 'It is night outside, so the opening behind you is only a slightly different black.' : 'If you turn round, the opening is a bright shape with the island in it, very small and very green.');
    out.push(Math.abs(w.temp - temp) < 1 ? 'The air doesn\'t move.' : w.temp < temp ? `The air sliding out past you along the roof is warmer than the day. In summer it will feel cold, and it will be the same air: ${near(temp)} °C, all year.` : `Cold air slides out past your ankles. In winter it will feel warm, and it will be the same air: ${near(temp)} °C, all year.`);
    out.push(`It goes on, down into the dark, for at least ${c.length - d} m more.`);
    return out.join('\n\n');
  }
  const place = c.places.find((p) => d >= p.from && d < p.to);
  const next = c.places.find((p) => p.from > d);
  const sky = c.skylight && Math.abs(d - c.skylight) <= 9;
  const atEnd = d > c.length - 12;
  const lit = light || (sky && !night);
  out.push(`${d} m in${lit ? '' : ', without a light'}`);
  if (sky) out.push(night ? 'The roof is open here. A piece of it fell in long ago, and through the hole there is a little less dark than everywhere else. Air comes down with the smell of leaves in it.' : `The roof is open here. A piece of it fell in long ago, and daylight comes down through the hole in one slanted block, onto a heap of rubble with a garden on it: ferns, moss, one small laurel growing straight up toward the only sky it knows. ${w.rain > 0 ? 'It is raining in this one place and nowhere else in the cave.' : 'Seeds fall in, and what can live here does.'}`);
  if (atEnd) out.push({
    filled: lit ? 'This is the end. The last of the lava never drained: it stands in the passage from floor to roof, a wall with a skin like poured tar. The mountain is behind it.' : 'Your hand meets a wall across the whole passage, smooth as poured tar. This is the end.',
    fallen: lit ? 'This is as far as you can go. The roof came down here, and blocks fill the passage. A thin steady draught comes between them, so the cave goes on. Nothing your size does.' : 'There are blocks, and then more blocks, up to the roof. A thin steady draught comes between them. The cave goes on without you.',
    low: lit ? 'The roof comes down to meet the floor, slowly, until there is a gap of about a hand. Your light goes in under it a long way and doesn\'t reach anything.' : 'You are on your hands and knees, then on your front, and then the roof is at the floor. Something about the sound says the gap goes on for a long way.',
  }[c.end]);
  else if (lit && place) {
    if (!sky) out.push(place.high < 1.2 ? `The roof comes down to ${near(place.high)} m. You go through on your hands and knees.` : `${place.high > 5.5 ? 'It opens into a hall, ' : 'The passage is '}${near(place.wide)} m wide and ${near(place.high)} m high. ${place.bend}`.trim());
    if (place.saw) out.push(place.saw);
    else if (!sky) out.push(chance(spot.seed, 'cave', Math.round(place.from)).pick(['Bare black rock, faintly shining. Nothing has happened here since it cooled.', 'The walls are the colour of liver, and glazed. Your light slides on them.', 'Rock dust lies on the floor, perfectly smooth. Nothing has walked here, or nothing that leaves a mark.', 'There is a line along the wall at knee height where the last thin stream of lava went by.']));
  } else if (place) {
    if (!sky) out.push(`It is completely dark. Not dim: there is no light here at all, and waiting won't change that. After a while your eyes begin to make up colours of their own. ${place.high > 5.5 ? 'The space around you is large. You can tell because your breath doesn\'t come back.' : place.high < 1.2 ? 'The roof is close. You know before you touch it, because everything sounds nearer.' : 'You find the wall and keep a hand on it.'}`);
    if (place.find) out.push([place.find.sound, place.find.touch].filter(Boolean).join(' '));
  }
  const echo = (2 * (c.length - d)) / speed;
  out.push(`${near(temp)} °C, and it always is. ${sky ? '' : `A drip falls every ${c.drip} seconds, somewhere ${chance(spot.seed, 'cave', 'where', Math.round(d / 40)).pick(['ahead', 'behind you', 'off to one side'])}. `}${atEnd ? '' : `If you call out, a little of it comes back from the far end ${echo < 0.15 ? 'at once' : `after ${echo.toFixed(1)} seconds`}.`}`.trim());
  if (!atEnd) {
    const ahead = [];
    if (light && next?.find && next.from - d < 30) ahead.push(`About ${Math.max(1, Math.round(next.from - d))} m on, your light just touches ${next.find.name}.`);
    if (c.skylight && !night && c.skylight - d > 9 && c.skylight - d < 90) ahead.push(`${light ? 'If you put the light out, there' : 'There'} is something ahead that isn't quite black. It could be daylight.`);
    out.push(`${ahead.join(' ')} ${back} The way on is ${place && next && next.high < 1.2 ? 'low' : 'open'}.`.trim());
  } else out.push(back);
  return out.filter(Boolean).join('\n\n');
}
