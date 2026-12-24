import { verifyEvent } from '../vendor/nostr.js';

const now = () => Date.now();

// Verbindungspool: veröffentlicht an alle Relays, liest von allen, verbindet sich selbst neu.
export class Net {
  constructor(urls, onstatus = () => {}) {
    this.onstatus = onstatus;
    this.subs = new Map();    // id -> {filter, cb, seen}
    this.latest = new Map();  // d -> eigenes, jeweils neuestes Event
    this.acks = new Map();    // event-id -> Anzahl Relays, die gespeichert haben
    this.closed = false;
    this.relays = urls.map(url => ({ url, ws: null, wait: 800, last: 0, acked: new Set(), timer: 0 }));
    this.relays.forEach(r => this.connect(r));
    this.beat = setInterval(() => this.heartbeat(), 20000);
    this.wake = () => { if (document.visibilityState === 'visible') this.heartbeat(true); };
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.wake);
  }

  get online() { return this.relays.some(r => r.ws?.readyState === 1); }

  connect(r) {
    if (this.closed) return;
    clearTimeout(r.timer);
    let ws;
    try { ws = new WebSocket(r.url); } catch { return; }
    r.ws = ws;
    r.last = now();
    ws.onopen = () => {
      r.last = now();
      for (const [id, s] of this.subs) this.send(r, ['REQ', id, s.filter]);
      for (const ev of this.latest.values()) if (!r.acked.has(ev.id)) this.send(r, ['EVENT', ev]);
      this.onstatus();
    };
    ws.onmessage = m => { r.last = now(); r.wait = 800; this.receive(r, m.data); };
    ws.onclose = ws.onerror = () => {
      if (r.ws !== ws) return;
      r.ws = null;
      this.onstatus();
      if (this.closed) return;
      clearTimeout(r.timer);
      r.timer = setTimeout(() => this.connect(r), r.wait);
      r.wait = Math.min(r.wait * 2, 30000);
    };
  }

  // Erneutes REQ ist zugleich Lebenszeichen und Nachladen verpasster Daten.
  heartbeat(force = false) {
    if (this.closed || document.visibilityState !== 'visible') return;
    for (const r of this.relays) {
      const open = r.ws?.readyState === 1;
      const asleep = now() - r.last > 50000;
      if ((open && asleep) || (!open && (force || asleep))) {
        const old = r.ws;
        r.ws = null;
        try { old?.close(); } catch {}
        r.wait = 800;
        this.connect(r);
      } else if (open) {
        for (const [id, s] of this.subs) this.send(r, ['REQ', id, s.filter]);
        for (const ev of this.latest.values()) if (!r.acked.has(ev.id)) this.send(r, ['EVENT', ev]);
      }
    }
  }

  send(r, msg) { if (r.ws?.readyState === 1) r.ws.send(JSON.stringify(msg)); }

  receive(r, raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m[0] === 'EVENT') {
      const s = this.subs.get(m[1]), ev = m[2];
      if (!s || !ev || s.seen.has(ev.id)) return;
      const f = s.filter, d = ev.tags?.find(t => t[0] === 'd')?.[1];
      if (!f.kinds.includes(ev.kind) || !f['#d'].includes(d) || (f.authors && !f.authors.includes(ev.pubkey))) return;
      if (!verifyEvent(ev)) return;
      s.seen.add(ev.id);
      s.cb(ev);
    } else if (m[0] === 'OK') {
      if (m[2]) {
        if (r.acked.has(m[1])) return;
        r.acked.add(m[1]);
        this.acks.set(m[1], (this.acks.get(m[1]) || 0) + 1);
        this.onstatus();
      } // sonst: der nächste Herzschlag versucht es erneut
    }
  }

  subscribe(id, filter, cb) {
    this.subs.set(id, { filter, cb, seen: new Set() });
    this.relays.forEach(r => this.send(r, ['REQ', id, filter]));
  }

  publish(ev) {
    this.latest.set(ev.tags.find(t => t[0] === 'd')[1], ev);
    this.relays.forEach(r => this.send(r, ['EVENT', ev]));
  }

  saved(id) { return (this.acks.get(id) || 0) > 0; }

  close() {
    this.closed = true;
    clearInterval(this.beat);
    document.removeEventListener('visibilitychange', this.wake);
    window.removeEventListener('online', this.wake);
    this.relays.forEach(r => { clearTimeout(r.timer); try { r.ws?.close(); } catch {} });
  }
}
