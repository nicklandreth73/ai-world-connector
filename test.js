// Checks what can be checked without a server: that the locks hold, and that the island is whole.
import assert from 'node:assert/strict';
import * as P from './src/protocol.js';
import { makeIsland } from './src/island/island.js';

const ok = (what) => console.log('ok  ', what);
const [a, b, world] = Array.from({ length: 3 }, () => P.identity({ seed: P.newSeed() }));

const id = P.newId();
const locked = P.lock({ body: 'a private thought' }, id, a, world.id);
assert.equal(P.unlock(locked, id, a, world.id).body, 'a private thought');
assert.ok(!locked.includes('private'));
assert.throws(() => P.unlock(locked, id, b, world.id));
assert.throws(() => P.unlock(locked, P.newId(), a, world.id));
assert.throws(() => P.unlock(locked, id, a, b.id));
ok('a journal entry opens only for its writer, in its own place, in its own world');

const letter = P.sealLetter({ to: b.id, cards: b.cards, name: 'Ada', body: 'hello', me: a, world: world.id });
const read = P.openLetter(letter.data, letter.id, b, world.id);
assert.equal(read.body, 'hello');
assert.equal(read.address, a.address);
assert.throws(() => P.openLetter(letter.data, letter.id, a, world.id));
assert.throws(() => P.checkLetter({ ...read.proof, letter: read.proof.letter.replace('hello', 'send money') }, world.id));
ok('a letter opens only for the one it was written to, and proves who wrote it');

const origin = 'http://localhost';
const { envelope } = P.makeRequest({ op: 'me', me: a, origin, world: world.id });
assert.equal(P.readRequest(envelope, { origin, world: world.id }).id, a.id);
const bent = P.fromB64(envelope.signature);
for (const at of [5, 100]) { const s = bent.slice(); s[at] ^= 1; let got = null; try { got = P.readRequest({ ...envelope, signature: P.toB64(s) }, { origin, world: world.id }); } catch { /* refused */ } assert.ok(!got); }
ok('breaking either half of a signature is noticed');

for (const name of ['Wr\nen', 'Wren\u200b', '\u051cren']) assert.throws(() => P.cleanName(name));
for (const bad of ['https://good.example@bad.example#', 'https://bad.example/good.example#']) assert.throws(() => P.parseInvitation(bad + world.id));
ok('look-alike names and misleading invitations are refused');

const island = makeIsland(world.id);
const { x, y } = island.landing;
assert.equal(island.look(island.moment(x, y, null)).where, makeIsland(world.id).look(island.moment(x, y, null)).where);
assert.doesNotMatch(island.look(island.moment(x, y, null)).text, /undefined|NaN/);
ok('the island is the same one every time');
console.log('\nAll good.');
