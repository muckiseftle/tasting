import { html, render, useEffect, useRef, useState } from '../vendor/ui.js';
import { HostRoom, GuestRoom, createHost, adoptHost, ensureJoin, hostRecord, joinRecord, history, forget } from './room.js';
import { cleanCode, prettyCode, splitNames, addNames, shuffle, sameName } from './game.js';
import { TYPES, typeOf } from './data.js';
import { Tally, Mark, Icon, QR, Sheet, Toasts, toast, copy, share, Pour } from './parts.js';
import { startScan, lookup, remember } from './scan.js';
import { Results } from './results.js';

const go = h => { location.hash = h; };
const base = () => location.href.split('#')[0];
const joinLink = code => `${base()}#${code}`;
const DRAFT = 'bp:draft';
const emptyDraft = () => ({ title: '', type: 'bier', drinks: [], hostPlays: false, hostName: '' });
const loadDraft = () => { try { return { ...emptyDraft(), ...JSON.parse(localStorage.getItem(DRAFT)) }; } catch { return emptyDraft(); } };
const saveDraft = d => { try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch {} };

function Top({ back, room, children }) {
  const on = room?.net.online;
  return html`<header class="top">
    ${back ? html`<a class="round-btn" href=${back} aria-label="Zurück"><${Icon} n="back" /></a>` : html`<a class="brand" href="#" aria-label="Blindprobe Startseite"><${Mark} /></a>`}
    <span class="grow">${room && !on && html`<span class="offline" role="status">Verbinde …</span>`}</span>${children}</header>`;
}

function useWakeLock(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock, dead = false;
    const get = async () => { if (document.visibilityState === 'visible') try { lock = await navigator.wakeLock.request('screen'); if (dead) lock.release(); } catch {} };
    get();
    document.addEventListener('visibilitychange', get);
    return () => { dead = true; document.removeEventListener('visibilitychange', get); lock?.release().catch(() => {}); };
  }, [on]);
}

function useRoom(make, dep) {
  const [room, setRoom] = useState(null);
  const [, bump] = useState(0);
  useEffect(() => {
    let r, dead = false;
    (async () => {
      r = await make();
      if (dead) return r?.close();
      r?.listeners.add(() => bump(x => x + 1));
      setRoom(r);
    })().catch(() => toast('Speicher ist blockiert. Privaten Modus verlassen?'));
    return () => { dead = true; r?.close(); };
  }, [dep]);
  return room;
}

// ---- Start ----
const Bottles = () => html`<svg class="bottles" viewBox="0 0 330 200" aria-hidden="true">
  <g class="glass"><path d="M24 8h18v44c0 14 14 20 14 38v96a10 10 0 01-10 10H20a10 10 0 01-10-10V90c0-18 14-24 14-38z"/><path d="M95 4h16v58c0 10 14 14 14 34v90a10 10 0 01-10 10H91a10 10 0 01-10-10V96c0-20 14-24 14-34z"/><path class="pick" d="M157 26h22v30c0 6 21 8 21 24v106a10 10 0 01-10 10h-44a10 10 0 01-10-10V80c0-16 21-18 21-24z"/><path d="M231 8h18v44c0 14 14 20 14 38v96a10 10 0 01-10 10h-26a10 10 0 01-10-10V90c0-18 14-24 14-38z"/><path d="M291 36h16v24c16 4 22 16 22 30v96a10 10 0 01-10 10h-40a10 10 0 01-10-10V90c0-14 6-26 22-30z"/></g>
  <g class="tag"><rect x="10" y="104" width="46" height="52"/><rect x="81" y="108" width="44" height="50"/><rect x="136" y="98" width="64" height="62"/><rect x="217" y="104" width="46" height="52"/><rect x="269" y="104" width="60" height="54"/></g>
  <g class="no"><text x="33" y="142">1</text><text x="103" y="145">2</text><text x="168" y="143" class="q">?</text><text x="240" y="142">4</text><text x="299" y="143">5</text></g></svg>`;

const PHASE = { lobby: 'Wartet auf Start', round: 'Läuft', done: 'Ergebnis' };
function Home() {
  const [code, setCode] = useState('');
  const [bad, setBad] = useState(false);
  const [list, setList] = useState(history);
  const join = e => { e.preventDefault(); const c = cleanCode(code); if (c) go(c); else setBad(true); };
  const items = list.map(r => ({ r, s: r.role === 'host' ? r.doc : r.state })).filter(x => x.s);
  const remove = r => { if (confirm('Von diesem Gerät löschen?')) { forget(r); setList(history()); } };
  return html`<main class="home">
    <section class="stage hero"><div class="hero-in"><h1>Blind<br />probe</h1><p class="sub">Probieren, raten, auflösen.</p><a class="btn sun" href="#neu">Tasting starten</a></div><${Bottles} /></section>
    <form class="join" onSubmit=${join}><label for="code">Mitmachen</label><div class="field"><input id="code" value=${code} placeholder="Code, z. B. K7QF-M2XP" autocomplete="off" autocapitalize="characters" spellcheck=${false} aria-invalid=${bad} aria-describedby="code-err" onInput=${e => { setCode(e.target.value); setBad(false); }} /><button class="btn">Los</button></div>
      <p id="code-err" class="err" role="alert">${bad && 'Der Code hat 8 Zeichen, ohne 0, O, 1 und I.'}</p></form>
    ${items.length > 0 && html`<section class="past"><h2>Deine Tastings</h2><ul class="list">${items.map(({ r, s }) => html`<li class="row-wrap"><a class="row" href=${r.role === 'host' ? `#h/${r.code}` : `#${r.code}`}><span class="grow"><strong>${s.title}</strong><small>${new Date(s.created).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })} · ${PHASE[s.phase]}${r.role === 'host' ? ' · Verwalter' : ''}</small></span></a><button class="round-btn quiet" aria-label=${`${s.title} löschen`} onClick=${() => remove(r)}><${Icon} n="close" /></button></li>`)}</ul></section>`}
    <footer><details><summary>Wo liegen meine Daten?</summary><p>Auf deinem Gerät und verschlüsselt auf mehreren offenen Servern (Nostr). Lesen kann sie nur, wer den Code hat. Beim Scannen fragt die App Open Food Facts nach dem Namen.</p></details><p>Genieß mit Maß. Kein Alkohol für Minderjährige.</p></footer>
  </main>`;
}

// ---- Einrichten ----
function Scanner({ onAdd, onClose }) {
  const video = useRef();
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);
  const [name, setName] = useState('');
  const [last, setLast] = useState('');
  const busy = useRef(false);
  useEffect(() => {
    let stop, dead = false;
    startScan(video.current, async ean => {
      if (busy.current) return;
      busy.current = true;
      setLast('Suche …');
      const n = await lookup(ean);
      if (dead) return;
      if (n) { setLast(onAdd(n) ? `${n} hinzugefügt` : `${n} ist schon dabei`); busy.current = false; }
      else { setLast(''); setAsk(ean); }
    }).then(s => { stop = s; if (dead) s(); }, e => setErr(e.name === 'NotAllowedError' ? 'Kamera ist gesperrt. Erlaube sie im Browser oder tippe den Namen ein.' : 'Keine Kamera gefunden. Tippe den Namen ein.'));
    return () => { dead = true; stop?.(); };
  }, []);
  const save = e => { e.preventDefault(); const n = name.trim(); if (!n) return; remember(ask, n); setLast(onAdd(n) ? `${n} hinzugefügt` : `${n} ist schon dabei`); setAsk(null); setName(''); busy.current = false; };
  return html`<${Sheet} title="Barcode scannen" onClose=${onClose}>
    ${err ? html`<p class="hint">${err}</p>` : html`<div class="cam"><video ref=${video} playsinline muted></video><i></i></div>`}
    ${ask ? html`<form onSubmit=${save}><label for="unk">Nicht gefunden. Wie heißt es?</label><div class="field"><input id="unk" ref=${el => el && !name && el.focus()} value=${name} onInput=${e => setName(e.target.value)} maxlength="60" /><button class="btn">Dazu</button></div></form>` : html`<p class="hint" aria-live="polite">${last || (!err && 'Strichcode ins Bild halten')}</p>`}
    <button class="btn wide" onClick=${onClose}>Fertig</button><//>`;
}

function DrinkList({ drinks, set }) {
  const [drag, setDrag] = useState(null);
  const ul = useRef();
  const swap = (a, b) => { if (b < 0 || b >= drinks.length || a === b) return; const d = [...drinks]; const [x] = d.splice(a, 1); d.splice(b, 0, x); set(d); };
  const move = e => {
    if (drag === null) return;
    const rows = [...ul.current.children];
    const to = rows.findIndex(r => { const b = r.getBoundingClientRect(); return e.clientY >= b.top && e.clientY < b.bottom; });
    if (to >= 0 && to !== drag) { swap(drag, to); setDrag(to); }
  };
  const key = (e, i) => { const s = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (s) { e.preventDefault(); swap(i, i + s); setTimeout(() => ul.current.children[i + s]?.querySelector('.grip')?.focus()); } };
  return html`<ol class="list drinks" ref=${ul} onPointerMove=${move} onPointerUp=${() => setDrag(null)} onPointerCancel=${() => setDrag(null)}>
    ${drinks.map((d, i) => html`<li class=${'row' + (drag === i ? ' drag' : '')}><span class="num">${i + 1}</span><strong class="grow">${d}</strong>
      <button class="round-btn quiet" aria-label=${`${d} entfernen`} onClick=${() => set(drinks.filter((_, x) => x !== i))}><${Icon} n="close" /></button>
      <button class="round-btn quiet grip" aria-label=${`${d} verschieben, Pfeiltasten`} onKeyDown=${e => key(e, i)} onPointerDown=${e => { e.preventDefault(); ul.current.setPointerCapture(e.pointerId); setDrag(i); }}><${Icon} n="grip" /></button></li>`)}</ol>`;
}

function Editor({ d, set, submit, submitLabel, back, room }) {
  const [text, setText] = useState('');
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = useRef(d);
  live.current = d;
  const input = useRef();
  const type = typeOf(d);
  const patch = p => { live.current = { ...live.current, ...p }; set(live.current); };
  const add = names => { const n = addNames(live.current.drinks, names); const ok = n.length > live.current.drinks.length; if (ok) patch({ drinks: n }); return ok; };
  const commit = e => { e?.preventDefault(); const n = splitNames(text); if (!n.length) return; if (!add(n)) toast(d.drinks.length >= 40 ? 'Mehr als 40 geht nicht' : 'Schon dabei'); setText(''); input.current.focus(); };
  const free = type.names.filter(n => !d.drinks.some(x => sameName(x, n)));
  const q = text.trim().toLowerCase();
  const hints = q ? free.filter(n => n.toLowerCase().includes(q)).slice(0, 6) : d.drinks.length < 3 ? free.filter((_, i) => i % 9 === 3).slice(0, 5) : [];
  const ready = d.drinks.length >= 2 && (!d.hostPlays || d.hostName.trim());
  const save = async () => { setBusy(true); try { await submit(); } catch { toast('Speichern nicht möglich. Privaten Modus verlassen?'); setBusy(false); } };
  return html`<${Top} back=${back} room=${room} /><main class="setup">
    <h1>Was gibt’s?</h1>
    <div class="chips" role="radiogroup" aria-label="Art">${Object.entries(TYPES).map(([k, t]) => html`<button role="radio" aria-checked=${d.type === k} onClick=${() => patch({ type: k })}>${t.label}</button>`)}</div>
    <form class="field add" onSubmit=${commit}><input ref=${input} aria-label="Getränk eingeben" placeholder="Marke eintippen" value=${text} maxlength="400" enterkeyhint="done" autocomplete="off" onInput=${e => setText(e.target.value)} onPaste=${e => { const t = e.clipboardData.getData('text'); if (/[\n;,]/.test(t)) { e.preventDefault(); add(splitNames(t)); } }} />
      ${text.trim() ? html`<button class="btn" aria-label="Hinzufügen"><${Icon} n="plus" /></button>` : html`<button type="button" class="btn" onClick=${() => setScan(true)}><${Icon} n="scan" />Scannen</button>`}</form>
    ${hints.length > 0 && html`<div class="chips hints">${hints.map(n => html`<button onClick=${() => { add([n]); setText(''); }}>+ ${n}</button>`)}</div>`}
    ${d.drinks.length > 0 && html`<section><div class="split"><h2>Reihenfolge</h2>${d.drinks.length > 1 && html`<button class="text-btn" onClick=${() => patch({ drinks: shuffle(d.drinks) })}><${Icon} n="dice" />Mischen</button>`}</div>
      <${DrinkList} drinks=${d.drinks} set=${x => patch({ drinks: x })} /><p class="hint">In dieser Reihenfolge schenkst du aus. Gäste sehen sie nicht.</p></section>`}
    <section class="opts"><label for="title">Name des Tastings</label><input id="title" value=${d.title} maxlength="40" placeholder=${`${type.label === 'Gemischt' ? 'Unser' : type.label + '-'}${type.label === 'Gemischt' ? ' Tasting' : 'Tasting'}`} onInput=${e => patch({ title: e.target.value })} />
      <label class="switch"><input type="checkbox" checked=${d.hostPlays} onChange=${e => patch({ hostPlays: e.target.checked })} /><i></i><span>Ich trinke mit<small>Du bewertest, rätst aber nicht.</small></span></label>
      ${d.hostPlays && html`<label for="hname">Dein Name</label><input id="hname" value=${d.hostName} maxlength="20" autocomplete="given-name" onInput=${e => patch({ hostName: e.target.value })} />`}</section>
    <div class="dock"><button class="btn wide sun" disabled=${!ready || busy} onClick=${save}>${d.drinks.length < 2 ? 'Mindestens 2 Getränke' : !ready ? 'Dein Name fehlt' : submitLabel}</button></div>
  </main>${scan && html`<${Scanner} onAdd=${n => add([n])} onClose=${() => setScan(false)} />`}`;
}
const finishDraft = d => ({ ...d, title: d.title.trim() || (d.type === 'mix' ? 'Unser Tasting' : `${typeOf(d).label}-Tasting`), hostName: d.hostName.trim() });

function New() {
  const [d, setD] = useState(loadDraft);
  const set = x => { setD(x); saveDraft(x); };
  return html`<${Editor} d=${d} set=${set} back="#" submitLabel="Gäste einladen" submit=${async () => { const c = await createHost(finishDraft(d)); localStorage.removeItem(DRAFT); navigator.storage?.persist?.(); location.replace(`#h/${c}`); }} />`;
}

// ---- Abstimmen ----
function Ballot({ s, mine, onVote, guessing, used = {}, cta = 'Abstimmen' }) {
  const [v, set] = useState(mine || { g: null, r: null, t: [] });
  const type = typeOf(s);
  const tag = i => set({ ...v, t: v.t.includes(i) ? v.t.filter(x => x !== i) : [...v.t, i] });
  const ok = v.r && (!guessing || v.g !== null);
  return html`<div class="ballot">
    <section><h2>Wie schmeckt’s?</h2><${Pour} value=${v.r} onChange=${r => set({ ...v, r })} />
      <div class="chips">${type.tags.map((t, i) => html`<button aria-pressed=${v.t.includes(i)} onClick=${() => tag(i)}>${t}</button>`)}</div></section>
    ${guessing && html`<section><h2>${type.ask}</h2><div class="picks" role="radiogroup" aria-label=${type.ask}>${s.drinks.map((d, i) => html`<button role="radio" aria-checked=${v.g === i} onClick=${() => set({ ...v, g: i })}><i></i><span class="grow">${d}</span>${used[i] && v.g !== i && html`<small>Tipp bei ${used[i]}</small>`}</button>`)}</div></section>`}
    <div class="dock"><button class="btn wide sun" disabled=${!ok} onClick=${() => onVote(v)}>${!v.r ? 'Erst bewerten' : !ok ? 'Jetzt noch tippen' : cta}</button></div>
  </div>`;
}

const RoundHead = ({ s, small }) => html`<section class=${'stage round' + (small ? ' small' : '')}><p class="over">Probe</p><h1 key=${s.round}>${s.round + 1}</h1><${Tally} total=${s.drinks.length} done=${s.round + 1} label=${`Probe ${s.round + 1} von ${s.drinks.length}`} /></section>`;

const Voters = ({ players, onPick }) => html`<ul class="voters">${players.map(p => html`<li key=${p.id} class=${p.done ? 'done' : ''}>${onPick && !p.host ? html`<button onClick=${() => onPick(p)}>${p.done && html`<${Icon} n="check" />`}${p.name}</button>` : html`<span>${p.done && html`<${Icon} n="check" />`}${p.name}</span>`}${p.done && html`<span class="sr"> hat abgestimmt</span>`}</li>`)}</ul>`;

function Guest({ code }) {
  const room = useRoom(async () => { await ensureJoin(code); return new GuestRoom(joinRecord(code)); }, code);
  const [name, setName] = useState(() => { try { return localStorage.getItem('bp:name') || ''; } catch { return ''; } });
  const [edit, setEdit] = useState(false);
  const [late, setLate] = useState(false);
  const s = room?.state, rec = room?.rec;
  useEffect(() => { const t = setTimeout(() => setLate(true), 9000); return () => clearTimeout(t); }, [code]);
  useEffect(() => { setEdit(false); scrollTo(0, 0); }, [s?.phase, s?.round]);
  useWakeLock(s?.phase === 'round');

  if (!s) return html`<${Top} room=${room} /><main class="center"><div class="wait"><${Tally} total=${5} done=${5} label="Lädt" /></div><h1>${late ? 'Nichts gefunden' : 'Moment …'}</h1><p class="hint">${late ? 'Stimmt der Code, und hat der Verwalter das Tasting offen? Wir suchen weiter.' : prettyCode(code)}</p>${late && html`<a class="btn ghost" href="#">Zur Startseite</a>`}</main>`;
  if (s.phase === 'done') return html`<${Top} room=${room} /><${Results} s=${s} code=${code} link=${joinLink(code)} me=${room.id} />`;
  if (room.removed) return html`<${Top} /><main class="center"><h1>Du bist raus</h1><p class="hint">Der Verwalter hat dich entfernt.</p><a class="btn" href="#">Zur Startseite</a></main>`;
  if (!rec.name) {
    const taken = s.players.some(p => sameName(p.name, name));
    const join = e => { e.preventDefault(); if (!name.trim() || taken) return; try { localStorage.setItem('bp:name', name.trim()); } catch {} navigator.storage?.persist?.(); room.join(name.trim()); };
    return html`<${Top} room=${room} /><main class="center"><p class="over">${s.title}</p><h1>Wer bist du?</h1><form class="namer" onSubmit=${join}><input aria-label="Dein Name" placeholder="Dein Name" value=${name} maxlength="20" autocomplete="given-name" enterkeyhint="go" onInput=${e => setName(e.target.value)} /><p class="err" role="alert">${taken && 'Den Namen gibt es schon.'}</p><button class="btn wide sun" disabled=${!name.trim() || taken}>Mitmachen</button></form></main>`;
  }
  const me = s.players.find(p => p.id === room.id);
  if (s.phase === 'lobby') return html`<${Top} room=${room} /><main class="center"><p class="over">${s.title}</p><h1>${me ? 'Du bist dabei' : 'Melde dich an …'}</h1><p class="hint">${s.drinks.length} Proben. Gleich geht’s los.</p><${Voters} players=${s.players} /></main>`;

  const mine = rec.votes[s.round];
  const used = {};
  for (const [i, v] of Object.entries(rec.votes)) if (Number(i) !== s.round && v.g !== null) used[v.g] = used[v.g] ? `${used[v.g]}, ${Number(i) + 1}` : `Probe ${Number(i) + 1}`;
  return html`<${Top} room=${room} /><main class="play"><${RoundHead} s=${s} small=${!mine || edit} />
    ${!mine || edit ? html`<${Ballot} key=${s.round} s=${s} mine=${mine} guessing used=${used} cta=${edit ? 'Ändern' : 'Abstimmen'} onVote=${v => { room.vote(s.round, v); setEdit(false); scrollTo(0, 0); }} />`
    : html`<section class="after"><h2>${room.delivered ? 'Abgestimmt' : 'Wird gesendet …'}</h2><p class="myvote"><b class="grade">${mine.r}</b><span><small>Dein Tipp</small><strong>${s.drinks[mine.g]}</strong></span><button class="text-btn" onClick=${() => setEdit(true)}>Ändern</button></p>
      <h3>${s.players.filter(p => p.done).length} von ${s.players.length} fertig</h3><${Voters} players=${s.players} /></section>`}
  </main>`;
}

// ---- Verwalter ----
function Invite({ code, title }) {
  const link = joinLink(code);
  return html`<div class="invite"><${QR} text=${link} /><p class="code">${prettyCode(code)}</p><button class="btn ghost" onClick=${() => share(link, title)}><${Icon} n="share" />Link teilen</button></div>`;
}

function Host({ code }) {
  const room = useRoom(async () => { const r = hostRecord(code); return r ? new HostRoom(r) : null; }, code);
  const [sheet, setSheet] = useState(null);
  const [peek, setPeek] = useState(false);
  const [draft, setDraft] = useState(null);
  const [rate, setRate] = useState(false);
  const doc = room?.doc, s = room?.state;
  useEffect(() => { setPeek(false); setRate(false); setSheet(null); scrollTo(0, 0); }, [doc?.phase, doc?.round]);
  useWakeLock(doc && doc.phase !== 'done');
  if (!hostRecord(code)) return html`<${Top} /><main class="center"><h1>Nicht auf diesem Gerät</h1><p class="hint">Öffne das Tasting mit deinem Verwalter-Link.</p><a class="btn" href=${`#${code}`}>Als Gast öffnen</a></main>`;
  if (!s) return html`<${Top} room=${room} /><main class="center"><div class="wait"><${Tally} total=${5} done=${5} label="Lädt" /></div><h1>Moment …</h1></main>`;

  const adminLink = `${base()}#v/${code}/${room.rec.sk}`;
  const kick = p => setSheet({ kind: 'kick', p });
  const close = () => setSheet(null);
  if (draft) return html`<${Editor} d=${draft} set=${setDraft} room=${room} submitLabel="Speichern" submit=${async () => { const f = finishDraft(draft); room.change(d => Object.assign(d, { title: f.title, type: f.type, drinks: f.drinks, hostPlays: f.hostPlays, hostName: f.hostName })); setDraft(null); scrollTo(0, 0); }} />`;
  if (doc.phase === 'done') return html`<${Top} room=${room} /><${Results} s=${s} code=${code} link=${joinLink(code)} me="host" onAgain=${() => { saveDraft({ title: doc.title, type: doc.type, drinks: shuffle(doc.drinks), hostPlays: doc.hostPlays, hostName: doc.hostName }); go('neu'); }} />`;

  const menu = html`<button class="round-btn" aria-label="Menü" onClick=${() => setSheet({ kind: 'menu' })}><${Icon} n="more" /></button>`;
  const voters = s.players, done = voters.filter(p => p.done).length, all = done === voters.length;
  const last = doc.round + 1 === doc.drinks.length;
  const advance = () => { room.next(); };
  const sheets = sheet && html`<${Sheet} key=${sheet.kind} title=${{ menu: 'Verwalten', invite: 'Einladen', kick: sheet.p?.name, open: 'Noch nicht alle fertig', end: 'Jetzt auflösen?' }[sheet.kind]} onClose=${close}>
    ${sheet.kind === 'menu' && html`<div class="menu">
      ${doc.phase === 'round' && html`<button onClick=${() => setSheet({ kind: 'invite' })}>Gäste einladen</button>`}
      ${doc.phase === 'lobby' && html`<button onClick=${() => { close(); setDraft({ title: doc.title, type: doc.type, drinks: doc.drinks, hostPlays: doc.hostPlays, hostName: doc.hostName }); }}>Getränke bearbeiten</button>`}
      ${doc.phase === 'round' && doc.round > 0 && html`<button onClick=${() => room.back()}>Eine Probe zurück</button>`}
      ${doc.phase === 'round' && !last && html`<button onClick=${() => setSheet({ kind: 'end' })}>Vorzeitig auflösen</button>`}
      <button onClick=${() => copy(adminLink, 'Verwalter-Link kopiert')}>Verwalter-Link kopieren<small>Damit steuerst du auf einem anderen Gerät weiter. Nicht an Gäste geben.</small></button></div>`}
    ${sheet.kind === 'invite' && html`<${Invite} code=${code} title=${doc.title} />`}
    ${sheet.kind === 'kick' && html`<p class="hint">Aus dem Tasting entfernen? Alle Stimmen von ${sheet.p.name} fallen weg.</p><button class="btn wide danger" onClick=${() => { room.kick(sheet.p.id); close(); }}>Entfernen</button>`}
    ${sheet.kind === 'open' && html`<p class="hint">Es fehlen: ${voters.filter(p => !p.done).map(p => p.name).join(', ')}</p><button class="btn wide" onClick=${advance}>Trotzdem weiter</button><button class="btn wide ghost" onClick=${close}>Warten</button>`}
    ${sheet.kind === 'end' && html`<p class="hint">Die restlichen Proben entfallen. Danach sehen alle das Ergebnis.</p><button class="btn wide" onClick=${() => room.finish()}>Auflösen</button>`}<//>`;

  if (doc.phase === 'lobby') return html`<${Top} room=${room}>${menu}<//><main class="lobby"><div><h1>${doc.title}</h1><p class="hint">Scannen und mitmachen</p><${Invite} code=${code} title=${doc.title} /></div>
    <section><h2>${voters.length ? `${voters.length} dabei` : 'Noch niemand da'}</h2><${Voters} players=${voters} onPick=${kick} /></section>
    <div class="dock"><button class="btn wide sun" disabled=${!voters.length} onClick=${() => room.start()}>${voters.length ? 'Tasting starten' : 'Warte auf Gäste'}</button></div></main>${sheets}`;

  const own = doc.hostVotes[doc.round];
  return html`<${Top} room=${room}>${menu}<//><main class="play hosting"><${RoundHead} s=${s} />
    <button class="secret" aria-pressed=${peek} onClick=${() => setPeek(!peek)}><${Icon} n="eye" />${peek ? html`<strong>${doc.drinks[doc.round]}</strong>` : html`<span>Was schenke ich aus?</span>`}</button>
    <section><h2>${voters.length ? `${done} von ${voters.length} fertig` : 'Keine Gäste'}</h2><${Voters} players=${voters} onPick=${kick} /></section>
    ${doc.hostPlays && html`<button class="btn wide ghost" onClick=${() => setRate(true)}>${own ? `Deine Note: ${own.r}` : 'Selbst bewerten'}</button>`}
    <div class="dock"><button class="btn wide sun" onClick=${() => (all ? advance() : setSheet({ kind: 'open' }))}>${last ? 'Auflösen' : 'Nächste Probe'}</button></div></main>
    ${rate && html`<${Sheet} title=${`Probe ${doc.round + 1}`} onClose=${() => setRate(false)}><${Ballot} s=${s} mine=${own} cta="Speichern" onVote=${v => { room.rate(v); setRate(false); }} /><//>`}${sheets}`;
}

// ---- Wege ----
function App() {
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => { const f = () => { setHash(location.hash.slice(1)); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [a, b, c] = hash.split('/');
  useEffect(() => {
    const code = cleanCode(b);
    if (a === 'v' && code && /^[0-9a-f]{64}$/.test(c || '')) adoptHost(code, c).then(() => location.replace(`#h/${code}`));
  }, [hash]);
  let view;
  const code = cleanCode(a), hostCode = a === 'h' && cleanCode(b);
  if (a === 'neu') view = html`<${New} />`;
  else if (hostCode) view = html`<${Host} key=${hash} code=${hostCode} />`;
  else if (a === 'v') view = html`<main class="center"><h1>Moment …</h1></main>`;
  else if (code) view = html`<${Guest} key=${code} code=${code} />`;
  else view = html`<${Home} />`;
  return html`${view}<${Toasts} />`;
}
render(html`<${App} />`, document.getElementById('app'));
