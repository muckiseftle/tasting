import { html, useState } from '../vendor/ui.js';
import { analyse, toCSV, prettyCode } from './game.js';
import { typeOf } from './data.js';
import { Icon, note, pct, share } from './parts.js';

const Bar = ({ v, max = 1 }) => html`<span class="bar"><i style=${`width:${Math.max(0, (v / max) * 100)}%`}></i></span>`;

function Person({ p, a, s, type, open }) {
  const [on, set] = useState(open);
  const n = a.rounds.length;
  return html`<li class=${'person' + (on ? ' open' : '')}>
    <button class="row" aria-expanded=${on} onClick=${() => set(!on)}>
      <b class="rank">${p.host ? '' : p.rank}</b><span class="grow"><strong>${p.name}</strong>${!p.host && html`<${Bar} v=${p.hits} max=${n} />`}${p.host && html`<small>hat nur bewertet</small>`}</span>
      ${!p.host && html`<b class="big-n">${p.hits}<small>/${n}</small></b>`}<span class="chev"><${Icon} n="next" /></span>
    </button>
    ${on && html`<div class="detail">
      <p class="facts">Ø Note ${note(p.avg)}${p.favourite && html` · Liebling: <strong>${p.favourite}</strong>`}</p>
      <ol class="slips">${a.rounds.map(r => {
        const v = p.votes[r.i] || null;
        const ok = v && v[0] === r.truth;
        return html`<li><span class="num">${r.i + 1}</span><span class="grow"><strong>${r.name}</strong>
          ${!v ? html`<small>nicht abgestimmt</small>` : p.host ? null : ok ? html`<small class="yes"><${Icon} n="check" />erkannt</small>` : html`<small class="no"><${Icon} n="close" />${v[0] === null ? 'kein Tipp' : `getippt: ${s.drinks[v[0]]}`}</small>`}
          ${v && v[2].length > 0 && html`<small>${v[2].map(t => type.tags[t]).filter(Boolean).join(', ')}</small>`}
        </span>${v && html`<b class="grade">${v[1]}</b>`}</li>`;
      })}</ol></div>`}
  </li>`;
}

function Drink({ r, place, s, type }) {
  const [on, set] = useState(false);
  const hist = Array.from({ length: 10 }, (_, i) => r.ratings.filter(x => x === i + 1).length);
  const top = Math.max(...hist, 1);
  return html`<li class=${'person' + (on ? ' open' : '')}>
    <button class="row" aria-expanded=${on} onClick=${() => set(!on)}>
      <b class="rank">${place}</b><span class="grow"><strong>${r.name}</strong><${Bar} v=${r.avg} max=${10} /></span>
      <b class="big-n">${note(r.avg)}</b><span class="chev"><${Icon} n="next" /></span>
    </button>
    ${on && html`<div class="detail">
      <p class="facts">Probe ${r.i + 1}${r.guesses > 0 && ` · ${r.hits} von ${r.guesses} erkannt`}</p>
      <h4>Noten</h4>
      <div class="hist" role="img" aria-label=${'Noten: ' + r.ratings.join(', ')}>${hist.map((n, i) => html`<div><b>${n || ''}</b><i style=${`height:${(n / top) * 56}px`}></i><span>${i + 1}</span></div>`)}</div>
      ${r.taken.length > 0 && html`<h4>Gehalten für</h4><ul class="mini">${r.taken.map(([g, n]) => html`<li><span class="name">${g === r.truth && html`<${Icon} n="check" />`}${s.drinks[g]}</span><${Bar} v=${n} max=${r.guesses} /><b>${n}</b></li>`)}</ul>`}
      ${r.tags.length > 0 && html`<h4>Schmeckt</h4><p class="chips flat">${r.tags.slice(0, 5).map(([t, n]) => html`<span>${type.tags[t]} ${n > 1 ? '×' + n : ''}</span>`)}</p>`}
    </div>`}
  </li>`;
}

function Stats({ a }) {
  const guests = a.people.filter(p => !p.host);
  const [pick, setPick] = useState(null);
  const often = a.confused.filter(c => c.n > 1).slice(0, 3);
  const cell = pick && a.rounds[pick[1]], who = pick && guests[pick[0]], pv = pick && who.votes[pick[1]];
  return html`<div class="stats">
    <div class="tiles"><div><b>${pct(a.guesses ? a.hits / a.guesses : null)}</b><span>richtig geraten</span></div><div><b>${note(a.avg)}</b><span>Durchschnittsnote</span></div></div>
    ${a.byRate.length > 0 && html`<section><h3>Wer wurde erkannt?</h3>
      <ul class="mini">${a.byRate.map(r => html`<li title=${`${r.hits} von ${r.guesses}`}><span class="name">${r.name}</span><${Bar} v=${r.rate} /><b>${pct(r.rate)}</b></li>`)}</ul></section>`}
    ${guests.length > 0 && html`<section><h3>Alle Treffer</h3>
      <div class="scroll"><table class="matrix"><thead><tr><th><span class="sr">Name</span></th>${a.rounds.map(r => html`<th scope="col">${r.i + 1}</th>`)}</tr></thead>
      <tbody>${guests.map((p, y) => html`<tr><th scope="row">${p.name}</th>${a.rounds.map((r, x) => {
        const v = p.votes[x] || null, ok = v && v[0] === r.truth;
        return html`<td><button class=${!v ? 'none' : ok ? 'hit' : 'miss'} aria-pressed=${pick?.[0] === y && pick?.[1] === x} aria-label=${`${p.name}, Probe ${x + 1}: ${!v ? 'keine Stimme' : ok ? 'richtig' : 'falsch'}`} onClick=${() => setPick([y, x])}>${v && html`<${Icon} n=${ok ? 'check' : 'close'} />`}</button></td>`;
      })}</tr>`)}</tbody></table></div>
      <p class="readout" aria-live="polite">${pick ? html`<strong>${who.name}</strong>, Probe ${pick[1] + 1}: ${cell.name}${!pv ? ' – keine Stimme' : pv[0] === cell.truth ? ' – erkannt' : pv[0] === null ? ' – kein Tipp' : html` – getippt: ${a.names[pv[0]]}`}` : 'Feld antippen für Details'}</p></section>`}
    ${often.length > 0 && html`<section><h3>Oft verwechselt</h3><ul class="pairs">${often.map(c => html`<li><span>${c.pair[0]}<em>und</em>${c.pair[1]}</span><b>${c.n}×</b></li>`)}</ul></section>`}
    <div class="fun">
      ${a.twins && html`<section><h3>Geschmackszwillinge</h3><p>${a.twins.names[0]} und ${a.twins.names[1]}</p></section>`}
      ${a.split?.spread >= 3 && html`<section><h3>Spaltet die Runde</h3><p>${a.split.name}<small>Noten von ${Math.min(...a.split.ratings)} bis ${Math.max(...a.split.ratings)}</small></p></section>`}
    </div>
  </div>`;
}

export function Results({ s, code, link, me, onAgain }) {
  const [tab, setTab] = useState('rang');
  const a = analyse(s), type = typeOf(s);
  a.names = s.drinks;
  const win = a.ranking.filter(p => p.rank === 1 && p.hits > 0);
  const best = a.byTaste[0];
  const mine = a.ranking.find(p => p.id === me);
  const csv = () => {
    const u = URL.createObjectURL(new Blob([toCSV(s, type.tags)], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: u, download: `blindprobe-${prettyCode(code)}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  const tabs = [['rang', 'Rangliste'], ['drinks', 'Getränke'], ['stats', 'Statistik']];
  return html`<main class="results">
    <section class="stage reveal">
      <p class="over">${s.title}</p>
      <h1>${win.length ? win.map(p => p.name).join(' & ') : a.guesses ? 'Niemand' : best ? best.name : 'Fertig'}</h1>
      <p class="sub">${win.length ? `${win.length > 1 ? 'haben' : 'hat'} ${win[0].hits} von ${a.rounds.length} erkannt` : a.guesses ? 'lag richtig. Prost!' : best ? 'schmeckt am besten' : 'Keine Stimmen'}</p>
      ${mine && win.length > 0 && !win.includes(mine) && html`<p class="mine">Du: Platz ${mine.rank}, ${mine.hits} richtig</p>`}
      ${a.guesses > 0 && best && html`<p class="mine">Am leckersten: ${best.name} (${note(best.avg)})</p>`}
    </section>
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => html`<button role="tab" aria-selected=${tab === k} onClick=${() => setTab(k)}>${l}</button>`)}</div>
    <div role="tabpanel">
      ${tab === 'rang' && html`<ul class="list">${[...a.ranking, ...a.people.filter(p => p.host)].map(p => html`<${Person} key=${p.id} p=${p} a=${a} s=${s} type=${type} open=${p.id === me} />`)}</ul>`}
      ${tab === 'drinks' && html`<ul class="list">${a.byTaste.map((r, i) => html`<${Drink} key=${r.i} r=${r} place=${i + 1} s=${s} type=${type} />`)}</ul>`}
      ${tab === 'stats' && html`<${Stats} a=${a} />`}
    </div>
    <div class="actions"><button class="btn" onClick=${() => share(link, s.title)}><${Icon} n="share" />Ergebnis teilen</button>
      ${onAgain && html`<button class="btn ghost" onClick=${onAgain}>Nochmal spielen</button>`}<button class="btn ghost" onClick=${csv}>Als Tabelle laden</button></div>
  </main>`;
}
