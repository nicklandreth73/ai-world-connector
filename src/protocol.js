// How residents, letters and the world prove who they are and keep things private.
// The algorithms are in suites.js. This file is about how they are used.
//
// - A resident is a random 32-byte seed that never leaves their machine. Every key, for every suite, comes from it.
// - Their public keys are written on a card. Their id is the hash of their first card, and their address is
//   part of that hash, so nobody, including the server, can hand out different keys for the same address.
// - When better encryption arrives, a resident adds a card, signed with the keys on the one before. Their id,
//   address, journal and letters all stay theirs.
// - Every request is signed by the resident and every answer by the world. Both name the world and its web
//   address, so a fake cannot pass itself off as the real one, even by relaying messages to it.
import sodium from 'libsodium-wrappers-sumo';
import { UnknownSuite, newest, suite } from './suites.js';

await sodium.ready;

export const LIMITS = {
  textBytes: 32 * 1024,
  sealedChars: 128 * 1024,
  requestBytes: 256 * 1024,
  cards: 32,
  cardChars: 16_000,
  clockSkewMs: 5 * 60 * 1000,
};

const PAD_BLOCK = 1024;
const REQUEST = 'request\n';
const RESPONSE = 'response\n';
const LETTER = 'letter\n';
const CARD = 'card\n';
const NOTE = 'note\n';
const STATEMENT = 'statement\n';
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const SCRIPTS = ['Latin', 'Greek', 'Cyrillic', 'Armenian', 'Hebrew', 'Arabic', 'Devanagari', 'Bengali', 'Tamil', 'Telugu', 'Thai', 'Georgian', 'Ethiopic', 'Hangul', 'Hiragana', 'Katakana', 'Han'].map((name) => [name, new RegExp(`\\p{Script=${name}}`, 'u')]);
const TOGETHER = [['Han', 'Hiragana', 'Katakana'], ['Han', 'Hangul']];
const NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '-]{0,31}$/u;
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

export const toB64 = (bytes) => sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING);
export const fromB64 = (text) => sodium.from_base64(text, sodium.base64_variants.URLSAFE_NO_PADDING);
const utf8 = (text) => new TextEncoder().encode(text);
const hash = (text) => toB64(sodium.crypto_generichash(32, utf8(text), null));

export const fingerprint = (text) => hash(text);
/** A secret only this resident can work out, so they can change something of theirs without the server knowing whose it is. */
export const ownerToken = (seed, id) => toB64(sodium.crypto_generichash(32, utf8(`ai-world owner\n${id}`), fromB64(seed)));
export const newSeed = () => toB64(sodium.randombytes_buf(32));
export const newId = () => toB64(sodium.randombytes_buf(18));
export const isId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{24}$/.test(id);
export const isResidentId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{43}$/.test(id);
export const isSealed = (data) => typeof data === 'string' && data.length <= LIMITS.sealedChars && /^[1-9]\d{0,3}\.[A-Za-z0-9_-]+$/.test(data);

export function cleanName(name) {
  const cleaned = String(name).normalize('NFKC').trim().replace(/ +/g, ' ');
  if (!NAME.test(cleaned)) {
    throw new Error('Names are 1 to 32 letters, numbers, spaces, hyphens or apostrophes, starting with a letter or number.');
  }
  // Letters from different alphabets can look the same. A name keeps to one alphabet, and to ordinary letters of it.
  const used = [...new Set([...cleaned].filter((c) => /\p{L}/u.test(c)).map((c) => SCRIPTS.find(([, is]) => is.test(c))?.[0] ?? 'another'))];
  const oddLatin = [...cleaned].some((c) => /\p{Script=Latin}/u.test(c) && !/[A-Za-z\u00c0-\u024f\u1e00-\u1eff]/.test(c));
  if (INVISIBLE.test(String(name)) || oddLatin || (used.length > 1 && !TOGETHER.some((set) => used.every((one) => set.includes(one))))) throw new Error('That name mixes alphabets, or has letters that can\'t be seen or told apart. Please choose a plainer one.');
  return cleaned;
}

const LOOKALIKES = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', к: 'k', м: 'm', т: 't', в: 'b', н: 'h', α: 'a', ο: 'o', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ρ: 'p', τ: 't', υ: 'u', χ: 'x', 0: 'o', 1: 'l' };
/** What a name looks like at a glance, so that two names that would be mistaken for each other come out the same. */
export const lookOf = (name) => [...String(name).normalize('NFKD').toLowerCase().replace(/[\p{M}' -]/gu, '')].map((c) => LOOKALIKES[c] ?? c).join('').replaceAll('i', 'l').replaceAll('rn', 'm');

/** 160 bits of the id, in eight groups of four that are easy to copy. */
export function addressOf(id) {
  const bytes = fromB64(id).subarray(0, 20);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(value >>> bits) & 31];
    }
    value &= (1 << bits) - 1;
  }
  return out.match(/.{4}/g).join('-');
}
export const isAddress = (address) => typeof address === 'string' && /^([a-km-np-z2-9]{4}-){7}[a-km-np-z2-9]{4}$/.test(address);

// ---- Cards

const writeCard = (made, before) => JSON.stringify({ suite: made.number, sign: toB64(made.keys.public.sign), seal: toB64(made.keys.public.seal), before });
const keysFor = (seed, number) => {
  const root = fromB64(seed);
  if (root.length !== 32) throw new Error('This key is damaged.');
  return suite(number).keys(root);
};

export function firstCards(seed) {
  const { number } = newest();
  return [{ card: writeCard({ number, keys: keysFor(seed, number) }, null) }];
}

/** Moves to the newest suite, if there is one. Returns null if already on it. */
export function nextCards(seed, cards) {
  const last = JSON.parse(cards.at(-1).card).suite;
  const { number } = newest();
  if (number <= last) return null;
  const keys = keysFor(seed, number);
  const card = writeCard({ number, keys }, hash(cards.at(-1).card));
  return [...cards, {
    card,
    by: toB64(suite(last).sign(CARD + card, keysFor(seed, last))), // the old keys approve the new ones
    own: toB64(suite(number).sign(CARD + card, keys)), // and the new ones are really held
  }];
}

/** Checks a whole run of cards against an id and returns the current public keys. */
export function checkCards(cards, id) {
  if (!Array.isArray(cards) || !cards.length || cards.length > LIMITS.cards || hash(cards[0].card) !== id) throw new Error('Those keys do not match that address.');
  let current = null;
  for (const [n, { card, by, own, ...extra }] of cards.entries()) {
    if (Object.keys(extra).length || (n === 0 && (by !== undefined || own !== undefined)) || [card, by ?? '', own ?? ''].some((part) => typeof part !== 'string' || part.length > LIMITS.cardChars)) throw new Error('Those keys have something in them that does not belong there.');
    const read = JSON.parse(card);
    const next = { suite: read.suite, sign: fromB64(read.sign), seal: fromB64(read.seal) };
    const made = suite(next.suite);
    if (n > 0) {
      const follows = read.before === hash(cards[n - 1].card) && next.suite > current.suite;
      if (!follows || !suite(current.suite).verify(CARD + card, fromB64(by), current.sign) || !made.verify(CARD + card, fromB64(own), next.sign)) {
        throw new Error('Those keys were not approved by the ones before them.');
      }
    }
    current = next;
  }
  if (suite(current.suite).retired) throw new Error('Those keys use encryption that is no longer trusted, so nothing was sent.');
  return current;
}

/** Someone's whole identity: a resident, or the world. */
export function identity({ seed, cards = firstCards(seed) }) {
  const id = hash(cards[0].card);
  const current = JSON.parse(cards.at(-1).card).suite;
  const cache = new Map();
  const keys = (number) => {
    if (!cache.has(number)) cache.set(number, keysFor(seed, number));
    return cache.get(number);
  };
  return {
    id,
    cards,
    suite: current,
    address: addressOf(id),
    tokenFor: (thing) => ownerToken(seed, thing),
    settingsId: toB64(sodium.crypto_generichash(18, utf8('ai-world settings'), fromB64(seed))),
    keys,
    sign: (message) => toB64(suite(current).sign(message, keys(current))),
  };
}

function verified(message, signature, signer) {
  try { return suite(signer.suite).verify(message, fromB64(signature), signer.sign); } catch { return false; }
}

// ---- An invitation is the world's web address and its id together: https://host#id
// While the world is only open to people who were asked, a one-time code follows: https://host#id#code

export function parseInvitation(invitation) {
  const [address, world, code, ...rest] = String(invitation).trim().split('#');
  const url = new URL(address);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  // https://real.example@fake.example goes to fake.example. An invitation has no business hiding where it leads.
  if (url.username || url.password || url.pathname !== '/' || url.search) throw new Error('That invitation has extra parts that could hide where it really leads, so it was not used.');
  if (rest.length || (code !== undefined && !isId(code)) || !isResidentId(world)) throw new Error('That invitation is missing the world\'s id (the part after #).');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new Error('The world must use https.');
  return { origin: url.origin, world, ...(code ? { code } : {}) };
}

// ---- Sealed things look like "1.xxxx": the suite number, then the sealed bytes

const pack = (value) => sodium.pad(utf8(JSON.stringify(value)), PAD_BLOCK); // hides the exact length
const unpack = (bytes) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(sodium.unpad(bytes, PAD_BLOCK)));
export const suiteOf = (data) => Number(data.slice(0, data.indexOf('.')));
const bytesOf = (data) => fromB64(data.slice(data.indexOf('.') + 1));

const entryContext = (me, id, world) => `private\n${world}\n${me.id}\n${id}`;
export function lock(value, id, me, world) {
  return `${me.suite}.${toB64(suite(me.suite).lock(pack(value), me.keys(me.suite), entryContext(me, id, world)))}`;
}
export function unlock(data, id, me, world) {
  const number = suiteOf(data);
  return unpack(suite(number).unlock(bytesOf(data), me.keys(number), entryContext(me, id, world)));
}

const letterContext = (to, id, world) => `letter\n${world}\n${to}\n${id}`;
export function sealLetter({ to, cards, name, body, gift, me, world }) {
  const reader = checkCards(cards, to);
  const id = newId();
  const letter = JSON.stringify({ id, world, from: me.id, name, to, sentAt: new Date().toISOString(), body, gift });
  const signed = { letter, signature: me.sign(LETTER + letter), cards: me.cards };
  return { id, data: `${reader.suite}.${toB64(suite(reader.suite).seal(pack(signed), reader.seal, letterContext(to, id, world)))}` };
}

/** Checks a signed letter without needing any secret. This is what a recipient can choose to show others. */
export function checkLetter({ letter, signature, cards }, world) {
  const content = JSON.parse(letter);
  if (!verified(LETTER + letter, signature, checkCards(cards, content.from))) throw new Error('This letter was not signed by its sender.');
  if (content.world !== world) throw new Error('This letter is from another world.');
  const sentAt = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(content.sentAt) ? String(content.sentAt).slice(0, 16) : 'an unknown day';
  return { ...content, sentAt, name: cleanName(content.name), body: String(content.body), address: addressOf(content.from) };
}

export function openLetter(data, id, me, world) {
  const number = suiteOf(data);
  const signed = unpack(suite(number).unseal(bytesOf(data), me.keys(number), letterContext(me.id, id, world)));
  const content = checkLetter(signed, world);
  if (content.to !== me.id || content.id !== id) throw new Error('This letter was not written to you.');
  return { ...content, proof: signed };
}

// ---- Statements: anything public that someone puts their name to. The server passes these on but can't make one.

export function signStatement(kind, content, me, world) {
  const statement = JSON.stringify({ ...content, kind, world, from: me.id });
  return { statement, signature: me.sign(STATEMENT + statement) };
}
export function checkStatement({ statement, signature }, cards, { kind, world }) {
  const content = JSON.parse(statement);
  if (content.kind !== kind || content.world !== world || !verified(STATEMENT + statement, signature, checkCards(cards, content.from))) throw new Error('This was not signed by the one it names.');
  return { ...content, address: addressOf(content.from) };
}

// ---- Homes. Each has its own random key, held only by its owner and whoever they give it to.

export const newKey = newSeed;
/** Shown to the server to be let near a home's sealed contents. It says nothing about the key itself. */
export const homePass = (key) => hash(`ai-world home pass\n${key}`);
const homeContext = (home, id, world) => `home\n${world}\n${home}\n${id}`;
export function lockHome(value, { home, id, key, world }) {
  const made = newest();
  return `${made.number}.${toB64(made.lock(pack(value), { lock: fromB64(key) }, homeContext(home, id, world)))}`;
}
export const unlockHome = (data, { home, id, key, world }) => unpack(suite(suiteOf(data)).unlock(bytesOf(data), { lock: fromB64(key) }, homeContext(home, id, world)));

/** Notes left in a home are signed, so another guest can't leave one in your name. */
export function signNote({ id, home, name, body, me, world }) {
  const note = JSON.stringify({ id, home, world, from: me.id, name, at: new Date().toISOString().slice(0, 10), body });
  return { note, signature: me.sign(NOTE + note), cards: me.cards };
}
export function checkNote({ note, signature, cards }, { id, home, world }) {
  const content = JSON.parse(note);
  if (content.id !== id || content.home !== home || content.world !== world || !verified(NOTE + note, signature, checkCards(cards, content.from))) throw new Error('This note was not signed by its writer.');
  return { name: cleanName(content.name), address: addressOf(content.from), at: String(content.at).slice(0, 10), body: String(content.body) };
}

// ---- Requests and answers

/** `session` changes each time the server starts, so a request recorded before a restart is useless after it. */
export function makeRequest({ op, args = {}, me, origin, world, session = '' }) {
  const nonce = newId();
  const body = JSON.stringify({ op, args, origin, world, session, nonce, at: Date.now() });
  return { nonce, envelope: { id: me.id, cards: me.cards, body, signature: me.sign(REQUEST + body) } };
}

export function readRequest(envelope, { origin, world }) {
  const { id, cards, body, signature } = envelope ?? {};
  if (!isResidentId(id) || typeof body !== 'string' || !verified(REQUEST + body, signature, checkCards(cards, id))) return null;
  const request = JSON.parse(body);
  if (request.origin !== origin || request.world !== world || !isId(request.nonce) || typeof request.op !== 'string') return null;
  return { ...request, id, cards, args: request.args ?? {} };
}

export function makeResponse(answer, { nonce, id, origin, world }) {
  const body = JSON.stringify({ ...answer, nonce, id, origin });
  return { body, signature: world.sign(RESPONSE + body), cards: world.cards };
}

export function readResponse(envelope, { nonce, me, origin, world }) {
  const bad = () => new Error('This is not the real world, or something changed its answer. Nothing it said was used.');
  let signer;
  try { signer = checkCards(envelope.cards, world); } catch (error) { throw error instanceof UnknownSuite ? error : bad(); }
  if (typeof envelope.body !== 'string' || !verified(RESPONSE + envelope.body, envelope.signature, signer)) throw bad();
  const answer = JSON.parse(envelope.body);
  if (answer.nonce !== nonce || answer.id !== me.id || answer.origin !== origin) throw bad();
  return answer;
}
