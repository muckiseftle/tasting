// Reine Spiellogik – ohne DOM und Netz, damit testbar (test/game.test.mjs).
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // ohne 0/O und 1/I
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => ABC[b % 32]).join('');
export const cleanCode = s => {
  const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 8 && [...c].every(x => ABC.includes(x)) ? c : null;
};
export const prettyCode = c => c.slice(0, 4) + '-' + c.slice(4);

export const sameName = (a, b) => a.trim().toLocaleLowerCase('de') === b.trim().toLocaleLowerCase('de');
export const splitNames = s => s.split(/[\n,;]+/).map(x => x.trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean);
export const addNames = (list, names) => {
  const out = [...list];
  for (const n of names) if (out.length < 40 && !out.some(x => sameName(x, n))) out.push(n);
  return out;
};
export const shuffle = a => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

// Alphabetisch: die Liste der Gäste darf die Ausschank-Reihenfolge nicht verraten.
export const publicDrinks = drinks => [...drinks].sort((a, b) => a.localeCompare(b, 'de'));

const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
// Stimmen kommen von fremden Geräten: nur Erlaubtes übernehmen.
export function cleanVotes(votes, n) {
  const out = {};
  for (const [k, v] of Object.entries(votes || {})) {
    const i = int(Number(k), 0, n - 1);
    if (i === null || !v || typeof v !== 'object') continue;
    const r = int(v.r, 1, 10);
    if (r === null) continue;
    out[i] = { g: int(v.g, 0, n - 1), r, t: Array.isArray(v.t) ? [...new Set(v.t.filter(x => int(x, 0, 20) !== null))].slice(0, 10) : [] };
  }
  return out;
}

export function uniqueName(name, taken) {
  const base = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20) || 'Gast';
  let out = base, i = 2;
  while (taken.some(t => sameName(t, out))) out = `${base} ${i++}`;
  return out;
}

// Was alle sehen dürfen. Die Reihenfolge steht erst nach der Auflösung drin.
export function publicState(doc) {
  const drinks = publicDrinks(doc.drinks);
  const people = Object.entries(doc.players)
    .filter(([, p]) => !p.out)
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([pk, p]) => ({ id: pk.slice(0, 12), name: p.name, votes: p.votes }));
  if (doc.hostPlays) people.unshift({ id: 'host', name: doc.hostName, votes: doc.hostVotes, host: true });
  const s = {
    v: 1, title: doc.title, type: doc.type, phase: doc.phase, round: doc.round, drinks, created: doc.created,
    out: Object.entries(doc.players).filter(([, p]) => p.out).map(([pk]) => pk.slice(0, 12)),
    players: people.map(p => ({
      id: p.id, name: p.name, ...(p.host && { host: true }),
      ...(doc.phase === 'round' && p.votes[doc.round] && { done: true }),
    })),
  };
  if (doc.phase === 'done') {
    const played = doc.round + 1;
    s.order = doc.drinks.slice(0, played).map(d => drinks.indexOf(d));
    s.votes = Object.fromEntries(people.map(p => [p.id, s.order.map((_, i) => {
      const v = p.votes[i];
      return v ? [p.host ? null : v.g, v.r, v.t] : 0;
    })]));
  }
  return s;
}

const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export function analyse(s) {
  const rounds = s.order.map((truth, i) => {
    const votes = s.players.map(p => ({ p, v: s.votes[p.id]?.[i] })).filter(x => x.v);
    const guesses = votes.filter(x => !x.p.host && x.v[0] !== null);
    const hits = guesses.filter(x => x.v[0] === truth);
    const ratings = votes.map(x => x.v[1]);
    const tags = {}, taken = {};
    votes.forEach(x => x.v[2].forEach(t => { tags[t] = (tags[t] || 0) + 1; }));
    guesses.forEach(x => { taken[x.v[0]] = (taken[x.v[0]] || 0) + 1; });
    return {
      i, truth, name: s.drinks[truth], avg: mean(ratings), ratings,
      spread: ratings.length > 1 ? Math.max(...ratings) - Math.min(...ratings) : 0,
      guesses: guesses.length, hits: hits.length, rate: guesses.length ? hits.length / guesses.length : null,
      tags: Object.entries(tags).map(([t, n]) => [Number(t), n]).sort((a, b) => b[1] - a[1]),
      taken: Object.entries(taken).map(([g, n]) => [Number(g), n]).sort((a, b) => b[1] - a[1]),
    };
  });

  const people = s.players.map(p => {
    const votes = s.votes[p.id] || [];
    const rated = votes.filter(Boolean);
    const best = votes.map((v, i) => ({ v, i })).filter(x => x.v).sort((a, b) => b.v[1] - a.v[1])[0];
    return {
      ...p, votes, count: rated.length,
      hits: p.host ? null : votes.filter((v, i) => v && v[0] === s.order[i]).length,
      avg: mean(rated.map(v => v[1])),
      favourite: best ? s.drinks[s.order[best.i]] : null,
    };
  });
  const ranking = people.filter(p => !p.host).sort((a, b) => b.hits - a.hits || a.name.localeCompare(b.name, 'de'));
  ranking.forEach(p => { p.rank = 1 + ranking.filter(q => q.hits > p.hits).length; });

  const byTaste = rounds.filter(r => r.avg !== null).sort((a, b) => b.avg - a.avg || a.i - b.i);
  const byRate = rounds.filter(r => r.rate !== null).sort((a, b) => b.rate - a.rate || a.i - b.i);

  const mix = {};
  for (const r of rounds) for (const [g, n] of r.taken) if (g !== r.truth) {
    const k = [g, r.truth].sort((a, b) => a - b).join('-');
    mix[k] = (mix[k] || 0) + n;
  }
  const confused = Object.entries(mix).map(([k, n]) => ({ pair: k.split('-').map(i => s.drinks[i]), n })).sort((a, b) => b.n - a.n);

  let twins = null;
  for (let a = 0; a < people.length; a++) for (let b = a + 1; b < people.length; b++) {
    const diffs = s.order.map((_, i) => [people[a].votes[i], people[b].votes[i]]).filter(([x, y]) => x && y).map(([x, y]) => Math.abs(x[1] - y[1]));
    if (diffs.length < 3) continue;
    const d = mean(diffs);
    if (!twins || d < twins.d) twins = { names: [people[a].name, people[b].name], d };
  }
  const g = rounds.reduce((x, r) => x + r.guesses, 0), h = rounds.reduce((x, r) => x + r.hits, 0);
  return {
    rounds, people, ranking, byTaste, byRate, confused, twins: people.length > 2 ? twins : null,
    split: [...rounds].sort((a, b) => b.spread - a.spread)[0], guesses: g, hits: h,
    avg: mean(rounds.flatMap(r => r.ratings)),
  };
}

export function toCSV(s, tags) {
  const a = analyse(s);
  // Führende =+-@ entschärfen, sonst führt Excel fremde Namen als Formel aus.
  const q = v => { const t = String(v ?? ''); return '"' + (/^[=+\-@\t\r]/.test(t) ? "'" + t : t).replace(/"/g, '""') + '"'; };
  const rows = [['Probe', 'Getränk', 'Person', 'Tipp', 'Richtig', 'Note', 'Geschmack']];
  for (const r of a.rounds) for (const p of a.people) {
    const v = p.votes[r.i];
    if (!v) continue;
    rows.push([r.i + 1, r.name, p.name, v[0] === null ? '' : s.drinks[v[0]], p.host || v[0] === null ? '' : v[0] === r.truth ? 'ja' : 'nein', v[1], v[2].map(t => tags[t]).filter(Boolean).join(', ')]);
  }
  return '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n');
}
