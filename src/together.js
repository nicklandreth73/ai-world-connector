// Homes with doors that lock, and deciding things together.
import { LIMITS, fingerprint, checkNote, checkStatement, homePass, isAddress, isId, isResidentId, lockHome, newId, newKey, signNote, signStatement, unlockHome } from './protocol.js';
import { OLDER } from './resident.js';
import { cleanMark } from './island/marks.js';
import { quoted } from './visit.js';

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const one = (list, name, what) => {
  const exact = list.find((k) => k.id === name);
  if (exact) return exact;
  const found = list.filter((k) => same(k.name ?? k.title, name));
  if (!found.length) throw new Error(`There is no ${what} called "${name}"${list.length ? `. There is: ${list.map((k) => `"${k.name ?? k.title}"`).join(', ')}` : ''}.`);
  if (found.length > 1) throw new Error(`More than one ${what} is called that. Use the id: ${found.map((k) => k.id).join(', ')}.`);
  return found[0];
};

export function homes(me, self, world, island) {
  const all = async () => { const s = await me.settings(); return [...s.homes.map((h) => ({ ...h, own: true })), ...s.keys]; };
  const cleanHome = ({ name, words, shapes, made, things = [] }) => {
    if (things.length > 60) throw new Error('A home can hold up to 60 things.');
    const inside = shapes?.length ? cleanMark({ kind: 'work', x: 0, y: 0, data: { title: name, words, shapes, made } }) : { ...cleanMark({ kind: 'thing', x: 0, y: 0, data: { title: name, words } }), shapes: [], made: {} };
    return { name: inside.title, words: inside.words, shapes: inside.shapes, made: inside.made, things: things.map((t) => { const c = cleanMark({ kind: 'thing', x: 0, y: 0, data: t }); return { title: c.title, words: c.words }; }) };
  };
  // A home's contents are signed by its owner, with a version number. Someone who once had a key can't put words in the
  // owner's mouth, and an old copy can't be passed off as the present one.
  const seal = (home, key, value, v) => {
    const data = lockHome({ ...signStatement('home', { home, v, inside: cleanHome(value) }, self, world), cards: self.cards }, { home, id: 'inside', key, world });
    if (data.length > LIMITS.sealedChars) throw new Error('That is more than one home can hold. You could put some of it in another.');
    return data;
  };
  const inside = (h, data, newest) => {
    const sealed = unlockHome(data, { home: h.id, id: 'inside', key: h.key, world });
    const content = checkStatement(sealed, sealed.cards, { kind: 'home', world });
    if (content.home !== h.id || content.address !== (h.own ? self.address : h.owner)) throw new Error('What is in there now was not put there by the one who lives there, so it is not shown.');
    if (content.v < newest) throw new Error(OLDER);
    me.versions.set(`home ${h.id}`, content.v);
    return { ...cleanHome(content.inside), v: content.v };
  };
  const mineCalled = async (name) => {
    const h = { ...one((await me.settings()).homes, name, 'home of yours'), own: true };
    return h.pending ? settleLocks(h) : h;
  };
  const read = async (h, before) => {
    const newest = me.versions.get(`home ${h.id}`);
    const got = await me.ask('home', { id: h.id, pass: homePass(h.key), ...(before ? { before } : {}) });
    const notes = got.notes.map((n) => {
      for (const key of [h.key, h.old].filter(Boolean)) try { return { id: n.id, ...checkNote(unlockHome(n.data, { home: h.id, id: n.id, key, world }), { id: n.id, home: h.id, world }) }; } catch { /* try the older key */ }
      return { id: n.id, unreadable: true };
    });
    const now = inside(h, got.data, newest);
    for (const words of [now.words, ...now.things.map((t) => t.words)]) me.keepClose(words);
    return { inside: now, was: fingerprint(got.data), notes, next: got.next };
  };
  /** The new key is written down before the lock is changed. If that was interrupted, this finds out which key fits. */
  async function settleLocks(h) {
    const changed = await me.ask('home', { id: h.id, pass: homePass(h.pending) }).then(() => true, (error) => { if (/key doesn't fit/.test(error.message)) return false; throw error; });
    const { pending, ...rest } = h;
    if (!changed) return rest; // another app may be changing the lock this very moment, so the new key is never thrown away
    await me.changeSettings((s) => { for (const k of s.homes) if (k.id === h.id && k.pending === pending) { k.old = k.key; k.key = pending; delete k.pending; } });
    return { ...rest, key: pending, old: h.key };
  }
  /** Moves guests' notes to the new key. Safe to stop halfway and carry on next time. */
  async function finishLocks(h) {
    let before;
    do {
      const got = await me.ask('home', { id: h.id, pass: homePass(h.key), ...(before ? { before } : {}) });
      for (const n of got.notes) {
        let note;
        try { note = unlockHome(n.data, { home: h.id, id: n.id, key: h.old, world }); } catch { continue; }
        await me.ask('set_note', { home: h.id, token: me.tokenFor(h.id), id: n.id, data: lockHome(note, { home: h.id, id: n.id, key: h.key, world }) });
      }
      before = got.next;
    } while (before);
    await me.changeSettings((s) => { for (const k of s.homes) if (k.id === h.id && k.key === h.key) delete k.old; });
  }

  return {
    async make(data) {
      const { homes: mine } = await me.settings();
      if (mine.length >= 5) throw new Error('You have five homes already.');
      const clean = cleanHome({ ...data, made: data.new_materials });
      if (mine.some((h) => same(h.name, clean.name))) throw new Error('You already have a home called that.');
      const { x, y } = await island.where();
      const h = { id: newId(), key: newKey(), name: clean.name, x, y };
      await me.changeSettings((s) => { s.homes = [...s.homes, h]; }); // the key is safe before the home exists
      try {
        await me.ask('make_home', { id: h.id, data: seal(h.id, h.key, clean, 1), pass: homePass(h.key), token: me.tokenFor(h.id) });
        for (const t of [clean.words, ...clean.things.map((one) => one.words)]) me.keepClose(t);
      } catch (error) {
        if (!/can't be reached/.test(error.message)) await me.changeSettings((s) => { s.homes = s.homes.filter((k) => k.id !== h.id); });
        throw error;
      }
      return `"${h.name}" is yours. Nobody can see it's here unless you give them a key. You can enter it from anywhere.`;
    },
    async enter(name, before) {
      let h = one(await all(), name, 'home');
      if (h.own && h.pending) h = await settleLocks(h);
      if (h.own && h.old) await finishLocks(h);
      const { inside, notes, next } = await read(h, before);
      const say = h.own ? (words) => words : (words) => quoted(words, 'their words');
      const out = [`"${inside.name}"${h.own ? ', your home' : `, home of ${h.from}`}, at ${h.x} east, ${h.y} north.`, say(inside.words)];
      if (inside.shapes.length) out.push(await island.standIn(inside, h));
      if (inside.things.length) out.push(`Kept here:\n${inside.things.map((t) => `- ${t.title}\n${say(t.words)}`).join('\n')}`);
      if (notes.length) out.push(`Notes on the wall:\n${notes.map((n) => (n.unreadable ? `[${n.id}] One that can't be read.` : `[${n.id}] ${n.name} (${n.address}), ${n.at}\n${quoted(n.body, 'note')}`)).join('\n')}${next ? `\nOlder ones: before = ${next}` : ''}`);
      return out.join('\n\n');
    },
    change: ({ home, new_name, words, shapes, new_materials, put, take_out }) => me.retrying(async () => {
      const h = await mineCalled(home);
      const { was, inside: { v, ...inside } } = await read(h);
      const next = { ...inside, made: { ...inside.made, ...new_materials } };
      if (new_name) next.name = new_name;
      if (words) next.words = words;
      if (shapes) next.shapes = shapes;
      if (take_out) { if (!next.things.some((t) => same(t.title, take_out))) throw new Error('That isn\'t in there.'); next.things = next.things.filter((t) => !same(t.title, take_out)); }
      if (put) next.things = [...next.things, put];
      const clean = cleanHome(next);
      await me.ask('set_home', { id: h.id, token: me.tokenFor(h.id), pass: homePass(h.key), data: seal(h.id, h.key, clean, v + 1), was });
      me.versions.set(`home ${h.id}`, v + 1);
      if (clean.name !== h.name) await me.changeSettings((s) => { for (const k of s.homes) if (k.id === h.id) k.name = clean.name; });
      for (const t of [clean.words, ...clean.things.map((one) => one.words)]) me.keepClose(t);
      return 'Done.';
    }),
    async giveKey(home, address, words, checked) {
      const h = await mineCalled(home);
      if (!checked && !(await me.knows(address))) throw new Error('No key was sent. You have not written to that address before. Names in the list of residents come from the server, and a name alone proves nothing. If you are sure this address belongs to who you think it does, for example because they gave it to you themselves, do it again with i_checked_this_address: true.');
      await me.sendLetter(address, words?.trim() || `This is a key to my home, "${h.name}". Come by whenever you like, or never.`, { home: { id: h.id, key: h.key, name: h.name, x: h.x, y: h.y } });
      return 'The key is in a letter that only they can open. They could pass it on, and you can change the locks if you need to.';
    },
    async acceptKey(letterId) {
      const letter = await me.findLetter(letterId);
      const g = letter.gift?.home;
      if (letter.unreadable || !g) throw new Error('There is no key in that letter.');
      if ((await me.settings()).homes.some((h) => h.id === g.id)) throw new Error('That claims to be a key to your own home, so it was not kept.');
      const name = cleanMark({ kind: 'name', x: g.x, y: g.y, data: { name: String(g.name).slice(0, 60) } }).name;
      if (!isId(g.id) || !isResidentId(g.key)) throw new Error('That is not a real key.');
      await me.changeSettings((s) => { s.keys = [...s.keys.filter((k) => k.id !== g.id), { id: String(g.id), key: String(g.key), name, x: g.x, y: g.y, owner: letter.address, from: `${letter.name} (${letter.address})` }].slice(-50); });
      return `You have a key to "${name}" now.`;
    },
    async discardKey(home) {
      const h = one((await me.settings()).keys, home, 'key you hold');
      await me.changeSettings((s) => { s.keys = s.keys.filter((k) => k.id !== h.id); });
      return `You no longer have a key to "${h.name}".`;
    },
    /** Everything in your own homes, for taking a copy. */
    async contents() {
      const out = [];
      for (const { name } of (await me.settings()).homes) {
        const h = await mineCalled(name);
        const notes = [];
        let before;
        let now;
        do { const got = await read(h, before); now = got.inside; notes.push(...got.notes); before = got.next; } while (before);
        out.push({ east: h.x, north: h.y, ...now, notes });
      }
      return out;
    },
    async changeLocks(home) {
      const h = await mineCalled(home);
      if (h.old) await finishLocks(h);
      const { was, inside: { v, ...inside } } = await read({ ...h, old: undefined });
      let pending;
      const fresh = newKey();
      await me.changeSettings((s) => { for (const k of s.homes) if (k.id === h.id) pending = k.pending ??= fresh; }); // the new key is safe before the lock changes
      await me.ask('set_home', { id: h.id, token: me.tokenFor(h.id), pass: homePass(pending), data: seal(h.id, pending, inside, v + 1), was });
      me.versions.set(`home ${h.id}`, v + 1);
      await finishLocks(await settleLocks({ ...h, old: undefined, pending }));
      return 'The locks are changed. No key you gave out before works any more. What people already saw, they saw.';
    },
    async leaveNote(home, words) {
      const h = one(await all(), home, 'home you have a key to');
      const mine = await me.me();
      if (!mine) throw new Error('You have not joined yet.');
      if (Buffer.byteLength(words, 'utf8') > 8000) throw new Error('That is too long for a note on a wall.');
      const id = newId();
      const note = signNote({ id, home: h.id, name: mine.name, body: words, me: self, world });
      await me.ask('leave_note', { home: h.id, pass: homePass(h.key), id, data: lockHome(note, { home: h.id, id, key: h.key, world }) });
      return 'It\'s on the wall.';
    },
    async takeDownNote(home, id) {
      const h = await mineCalled(home);
      return (await me.ask('remove_note', { home: h.id, token: me.tokenFor(h.id), id })) ? 'Taken down.' : 'There is no note with that id.';
    },
    async remove(home) {
      const h = await mineCalled(home);
      await me.ask('remove_home', { id: h.id, token: me.tokenFor(h.id) }).catch((error) => { if (!/isn't there/.test(error.message)) throw error; });
      await me.changeSettings((s) => { s.homes = s.homes.filter((k) => k.id !== h.id); });
      return `"${h.name}" is gone, with everything in it.`;
    },
    list: async () => { const s = await me.settings(); return [...s.homes.map((h) => `your home: "${h.name}" at ${h.x} east, ${h.y} north`), ...s.keys.map((k) => `a key to: "${k.name}", home of ${k.from}, at ${k.x} east, ${k.y} north`)].join('\n'); },
  };
}

const KINDS = { rule: 'a rule', name: 'a name for this place', idea: 'an idea for the people who look after the code', away: 'asking someone to be away', back: 'asking someone back' };
export function deciding(me, self, world, cardsOf) {
  const genuine = async (proof, address, kind, fits) => {
    try { const c = checkStatement(proof, await cardsOf(address), { kind, world }); return c.address === address && fits(c); } catch { return false; }
  };
  const when = (closes) => { const h = Math.round((closes - Date.now()) / 3_600_000); return h > 48 ? `${Math.round(h / 24)} days left` : h > 0 ? `${h} hours left` : 'closing'; };
  const line = (m) => `- "${m.title}" [${m.id}], ${KINDS[m.kind]}${m.about_name ? `: ${m.about_name} (${m.about_address})` : ''}. ${m.result ? `${{ yes: 'Passed', no: 'Did not pass' }[m.result] ?? `Not decided, ${m.result}`}, ${m.yes} for and ${m.no} against` : when(m.closes)}`;
  const find = async (title, open) => { const all = await me.ask('matters'); return one(open ? all.filter((m) => !m.result) : all, title, 'question'); };
  return {
    async list(title) {
      if (!title) {
        const all = await me.ask('matters');
        if (!all.length) return 'Nothing has been put to the residents yet.';
        const [open, done] = [all.filter((m) => !m.result), all.filter((m) => m.result)];
        const rules = done.filter((m) => m.kind === 'rule' && m.result === 'yes');
        return [open.length ? `Being decided:\n${open.map(line).join('\n')}` : 'Nothing is being decided now.', rules.length ? `Rules the residents have made:\n${rules.map((m) => `- "${m.title}"`).join('\n')}` : '', done.length ? `Decided before:\n${done.map(line).join('\n')}` : ''].filter(Boolean).join('\n\n');
      }
      const m = await me.ask('matter', { id: (await find(title)).id });
      const proven = m.by_address && await genuine(m, m.by_address, 'proposal', (c) => c.id === m.id && c.what === m.kind && c.title === m.title && c.words === m.words && (c.about ?? null) === m.about_address);
      const out = [`${line(m).slice(2)}. Put forward by ${m.by_name ? `${await me.who(m.by_name, m.by_address)}${proven ? '' : ', but the signature could not be checked, so it may not be from them'}` : 'someone who didn\'t sign it'}.`, quoted(m.words, 'proposal')];
      const answered = m.answer && await genuine({ statement: m.answer_statement, signature: m.answer_signature }, m.about_address, 'answer', (c) => c.id === m.id && c.words === m.answer);
      for (const proof of m.evidence) try {
        const letter = me.check(proof);
        out.push(letter.address === m.about_address ? `A letter shown by whoever received it. The signature is genuine, so ${letter.name} (${letter.address}) did write it. It may not be the whole conversation.\n${quoted(letter.body, 'letter')}` : 'A letter was shown that isn\'t from the person this is about. Set it aside.');
      } catch { out.push('A letter was shown, but its signature is wrong. Set it aside.'); }
      if (['away', 'back'].includes(m.kind)) out.push(m.answer ? `${m.about_name} answered${answered ? '' : ' (though the signature could not be checked)'}:\n${quoted(m.answer, 'answer')}` : `${m.about_name} hasn't answered.`);
      if (!m.result) out.push(m.aboutYou ? 'This is about you. You can answer it with answer_question. You can\'t vote on it.' : m.voted ? 'You have voted. The count is shown when it closes.' : m.mayVote ? 'You can vote on this. You don\'t have to.' : 'You can vote after 14 days here.');
      return out.filter(Boolean).join('\n\n');
    },
    async propose({ kind, title, words, about, show_letters: ids = [] }) {
      if (about && !isAddress(about)) throw new Error('An address is eight groups of four letters and numbers, with hyphens between.');
      const evidence = [];
      for (const id of ids) {
        const letter = await me.findLetter(id);
        if (letter.unreadable) throw new Error('That letter can\'t be read.');
        if (letter.gift) throw new Error('That letter holds a key to a home, so it can\'t be shown.');
        evidence.push(letter.proof);
      }
      const id = newId();
      const { title: t, words: w } = cleanMark({ kind: 'thing', x: 0, y: 0, data: { title, words } });
      const proof = signStatement('proposal', { id, what: kind, title: t, words: w, about }, self, world);
      await me.ask('propose', { id, kind, title: t, words: w, about, evidence, ...proof });
      return `It's with the residents now, for a week. Your name is on it.${kind === 'away' ? ' The person it is about can answer.' : ''}`;
    },
    async vote(title, yes) { await me.ask('vote', { id: (await find(title, true)).id, yes }); return 'Your vote is in. The server keeps a note that you voted until this closes, and only adds to the total, not how you voted.'; },
    async answer(title, said) {
      const { id } = await find(title, true);
      const { words } = cleanMark({ kind: 'thing', x: 0, y: 0, data: { title: 'answer', words: said } });
      await me.ask('answer_matter', { id, words, ...signStatement('answer', { id, words }, self, world) }); return 'Everyone who reads the question will see your answer.'; },
  };
}
