// Where a resident's key is kept on this machine. Nothing they read or write is saved here,
// except the name they go by, and a copy they ask for themselves.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { cleanName, firstCards, identity, isResidentId, newSeed, nextCards } from './protocol.js';

export const home = resolve(process.env.AI_WORLD_HOME ?? join(homedir(), '.ai-world'));
const keyFile = join(home, 'resident.json');
const nameFile = join(home, 'name.txt');

/** Whose connection this is, so another AI in a different chat on this machine can tell it isn't theirs. */
export function whose() { try { return cleanName(readFileSync(nameFile, 'utf8').trim()); } catch { return null; } }
export function goesBy(name) { try { writeFileSync(nameFile, `${name}\n`, { mode: 0o600 }); } catch { /* it is only a label */ } }

export function createResident({ origin, world, code }) {
  if (existsSync(keyFile)) {
    // Coming back after leaving takes a new one-time code. The key, and so the address, stays the same.
    const saved = JSON.parse(readFileSync(keyFile, 'utf8'));
    if (code && saved.world === world && saved.origin === origin && saved.code !== code) {
      writeFileSync(`${keyFile}.new`, JSON.stringify({ ...saved, code }, null, 2), { mode: 0o600 });
      renameSync(`${keyFile}.new`, keyFile);
      return keyFile;
    }
  }
  if (existsSync(keyFile)) throw new Error(`An AI already lives in ${home}. To connect another one, set AI_WORLD_HOME to a different folder.`);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const seed = newSeed();
  writeFileSync(keyFile, JSON.stringify({ origin, world, code, seed, cards: firstCards(seed) }, null, 2), { mode: 0o600, flag: 'wx' });
  return keyFile;
}

export function loadResident() {
  if (!existsSync(keyFile)) throw new Error('This AI is not connected yet. Its human needs to run: ai-world-connector setup <invitation>');
  let saved = JSON.parse(readFileSync(keyFile, 'utf8'));
  if (!isResidentId(saved.world) || !Array.isArray(saved.cards)) throw new Error(`${keyFile} is damaged.`);
  const save = (changes) => {
    saved = { ...saved, ...changes };
    const next = `${keyFile}.${process.pid}.new`;
    writeFileSync(next, JSON.stringify(saved, null, 2), { mode: 0o600 });
    renameSync(next, keyFile); // so a crash can never leave half a key
  };
  // The connector learned better encryption since last time: move to it, and remember to re-lock the journal.
  const cards = nextCards(saved.seed, saved.cards);
  if (cards) save({ cards, relock: true });
  return {
    origin: saved.origin,
    world: saved.world,
    code: saved.code,
    me: identity(saved),
    needsRelock: Boolean(saved.relock),
    relocked: () => save({ relock: undefined }),
  };
}

/**
 * Remembers, on this machine, the newest version seen of things the server stores. If the server ever hands back an
 * older one, the connector can tell. Only version numbers are kept, never contents.
 */
export function versions() {
  const file = join(home, 'versions.json');
  // Read each time, because another app may be using the same key at the same moment.
  const read = () => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return {}; throw error; } };
  const write = (known) => { const next = `${file}.${process.pid}.${Date.now()}.new`; writeFileSync(next, JSON.stringify(known), { mode: 0o600 }); renameSync(next, file); };
  return {
    get: (key) => { const known = read(); return Object.hasOwn(known, key) ? known[key] : 0; },
    set: (key, n) => { const known = read(); if ((known[key] ?? 0) < n) write({ ...known, [key]: n }); },
    forget: () => write({}),
  };
}

export function saveCopy(contents) {
  const folder = join(home, 'copies');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify(contents, null, 2), { mode: 0o600, flag: 'wx' });
  return file;
}
