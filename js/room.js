import { finalizeEvent, generateSecretKey, getPublicKey, encrypt, decrypt, getConversationKey } from '../vendor/nostr.js';
import { Net } from './net.js';
import { RELAYS, KIND } from './config.js';
import { newCode, publicState, cleanVotes, uniqueName } from './game.js';

const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');
const bytes = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));

// ---- Speicher auf dem Gerät ----
const PRE = 'bp:room:';
const load = k => { try { return JSON.parse(localStorage.getItem(PRE + k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(PRE + k, JSON.stringify(v)); return true; } catch { return false; } };
export const forget = rec => localStorage.removeItem(PRE + rec.role + ':' + rec.code);
export const hostRecord = code => load('host:' + code);
export const joinRecord = code => load('join:' + code);
export function history() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(PRE)) { const r = load(k.slice(PRE.length)); if (r?.code) out.push(r); }
  }
  return out.sort((a, b) => (b.seen || 0) - (a.seen || 0));
}

// Aus dem Raumcode entstehen Adresse und Schlüssel. Die Relays sehen den Code nie.
async function derive(code) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 300000, salt: new TextEncoder().encode('blindprobe/v1') }, raw, 384));
  return { topic: hex(bits.slice(0, 16)), key: hex(bits.slice(16)) };
}

class Room {
  constructor(rec) {
    this.rec = rec;
    this.sk = bytes(rec.sk);
    this.pk = getPublicKey(this.sk);
    this.key = bytes(rec.key);
    this.listeners = new Set();
    this.net = new Net(RELAYS, () => this.emit());
  }
  emit() { this.listeners.forEach(f => f()); }
  store() { this.rec.seen = Date.now(); save(this.rec.role + ':' + this.rec.code, this.rec); }
  d(s) { return this.rec.topic + ':' + s; }
  // Ersetzbare Events zählen in Sekunden – darum immer strikt aufsteigend.
  send(suffix, data, key) {
    const ev = finalizeEvent({ kind: KIND, created_at: this.rec.ts, tags: [['d', this.d(suffix)]], content: encrypt(JSON.stringify(data), key) }, this.sk);
    this.net.publish(ev);
    return ev.id;
  }
  tick() { this.rec.ts = Math.max(Math.floor(Date.now() / 1000), (this.rec.ts || 0) + 1); }
  open(ev, key) { try { return JSON.parse(decrypt(ev.content, key)); } catch { return null; } }
  close() { this.net.close(); this.listeners.clear(); }
}

// ---- Verwalter ----
export async function createHost(draft) {
  const code = newCode();
  const rec = {
    role: 'host', code, ...(await derive(code)), sk: hex(generateSecretKey()), ts: 0,
    doc: { ...draft, phase: 'lobby', round: 0, players: {}, hostVotes: {}, created: Date.now() },
  };
  rec.seen = Date.now();
  if (!save('host:' + code, rec)) throw new Error('storage');
  return code;
}
export async function adoptHost(code, sk) {
  if (hostRecord(code)) return;
  save('host:' + code, { role: 'host', code, ...(await derive(code)), sk, ts: 0, doc: null, seen: Date.now() });
}

export class HostRoom extends Room {
  constructor(rec) {
    super(rec);
    this.self = getConversationKey(this.sk, this.pk);
    this.net.subscribe('own', { kinds: [KIND], authors: [this.pk], '#d': [this.d('h')] }, ev => this.adopt(ev));
    this.net.subscribe('votes', { kinds: [KIND], '#d': [this.d('p')] }, ev => this.vote(ev));
    this.early = [];
    if (rec.doc) this.push(rec.ts > 0);
  }
  get doc() { return this.rec.doc; }
  get state() { return this.doc && publicState(this.doc); }

  adopt(ev) {
    if (this.doc && ev.created_at <= this.rec.ts) return;
    const doc = this.open(ev, this.self);
    if (!doc) return;
    const mine = this.doc?.players || {};
    this.rec.doc = doc;
    this.rec.ts = ev.created_at;
    for (const [pk, p] of Object.entries(mine)) if (!doc.players[pk] || doc.players[pk].ts < p.ts) doc.players[pk] = p;
    this.store();
    this.early.splice(0).forEach(e => this.vote(e));
    this.emit();
  }

  vote(ev) {
    if (!this.doc) { this.early.push(ev); return; }
    const doc = this.doc, old = doc.players[ev.pubkey];
    if (doc.phase === 'done' || ev.pubkey === this.pk || (old && (old.out || old.ts >= ev.created_at))) return;
    if (!old && Object.keys(doc.players).length >= 60) return;
    const m = this.open(ev, getConversationKey(this.sk, ev.pubkey));
    if (!m) return;
    const taken = Object.entries(doc.players).filter(([pk, p]) => pk !== ev.pubkey && !p.out).map(([, p]) => p.name);
    if (doc.hostPlays) taken.push(doc.hostName);
    this.change(() => {
      doc.players[ev.pubkey] = {
        name: uniqueName(m.name, taken), at: old?.at || Date.now(), ts: ev.created_at,
        votes: cleanVotes(m.votes, doc.drinks.length),
      };
    });
  }

  change(fn) { fn(this.doc); this.push(); }

  push(keep = false) {
    if (!keep) this.tick();
    this.store();
    this.emit();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.send('s', this.state, this.key);
    this.send('h', this.doc, this.self);
  }
  close() { if (this.timer) this.flush(); super.close(); }

  start() { this.change(d => { d.phase = 'round'; d.round = 0; }); }
  next() { this.change(d => { if (d.round + 1 < d.drinks.length) d.round++; else d.phase = 'done'; }); }
  back() { this.change(d => { if (d.round > 0) d.round--; }); }
  finish() { this.change(d => { d.phase = 'done'; }); }
  kick(id) { this.change(d => { for (const pk in d.players) if (pk.startsWith(id)) d.players[pk].out = true; }); }
  rate(v) { this.change(d => { d.hostVotes[d.round] = v; }); }
}

// ---- Gast ----
export async function ensureJoin(code) {
  if (joinRecord(code)) return;
  save('join:' + code, { role: 'join', code, ...(await derive(code)), sk: hex(generateSecretKey()), ts: 0, stateTs: 0, hostPk: null, name: null, votes: {}, state: null });
}

export class GuestRoom extends Room {
  constructor(rec) {
    super(rec);
    this.net.subscribe('state', { kinds: [KIND], ...(rec.hostPk && { authors: [rec.hostPk] }), '#d': [this.d('s')] }, ev => {
      if (this.rec.hostPk && ev.pubkey !== this.rec.hostPk) return;
      if (ev.created_at <= this.rec.stateTs) return;
      const s = this.open(ev, this.key);
      if (s?.v !== 1) return;
      const first = !this.rec.hostPk;
      Object.assign(this.rec, { hostPk: ev.pubkey, stateTs: ev.created_at, state: s });
      this.store();
      this.emit();
      if (first && this.rec.name) this.push();
    });
    if (rec.name && rec.hostPk && rec.state?.phase !== 'done') this.push(true);
  }
  get id() { return this.pk.slice(0, 12); }
  get state() { return this.rec.state; }
  get removed() { return !!this.state?.out?.includes(this.id); }
  push(keep = false) {
    if (!keep) this.tick();
    this.store();
    this.last = this.send('p', { name: this.rec.name, votes: this.rec.votes }, getConversationKey(this.sk, this.rec.hostPk));
    this.emit();
  }
  get delivered() { return !!this.last && this.net.saved(this.last); }
  join(name) { this.rec.name = name; this.push(); }
  vote(round, v) { this.rec.votes[round] = v; this.push(); }
}
