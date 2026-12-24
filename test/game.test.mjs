import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCode, newCode, prettyCode, splitNames, addNames, cleanVotes, uniqueName, publicState, analyse, toCSV } from '../js/game.js';

const doc = (over = {}) => ({
  title: 'T', type: 'bier', drinks: ['Veltins', 'Astra', 'Jever'], phase: 'round', round: 0, created: 1, hostPlays: false, hostName: '', hostVotes: {},
  players: { ['a'.repeat(64)]: { name: 'Anna', at: 1, votes: {} }, ['b'.repeat(64)]: { name: 'Stefan', at: 2, votes: {} } }, ...over,
});

test('Code', () => {
  const c = newCode();
  assert.equal(cleanCode(prettyCode(c).toLowerCase()), c);
  assert.equal(cleanCode('neu'), null);
  assert.equal(cleanCode('K7QFM2X0'), null);
});
test('Namen trennen, keine Doppelten', () => {
  assert.deepEqual(addNames(['Astra'], splitNames('astra, Jever\nBecks ;')), ['Astra', 'Jever', 'Becks']);
  assert.equal(uniqueName('Stefan', ['stefan', 'Stefan 2']), 'Stefan 3');
});
test('Reihenfolge bleibt bis zur Auflösung geheim', () => {
  const s = publicState(doc({ players: { ['a'.repeat(64)]: { name: 'Anna', at: 1, votes: { 0: { g: 1, r: 9, t: [] } } } } }));
  assert.deepEqual(s.drinks, ['Astra', 'Jever', 'Veltins']);
  assert.equal(s.order, undefined);
  assert.equal(s.votes, undefined);
  assert.equal(s.players[0].done, true);
  assert.ok(!JSON.stringify(s).includes('"r":9'));
});
test('Fremde Stimmen werden bereinigt', () => {
  assert.deepEqual(cleanVotes({ 0: { g: 99, r: 5, t: ['x', 1, 1] }, 1: { g: 0, r: 11 }, 9: { g: 0, r: 1 }, 2: null }, 3), { 0: { g: null, r: 5, t: [1] } });
});
test('Auswertung', () => {
  // Alphabetisch: Astra 0, Jever 1, Veltins 2 – ausgeschenkt: 2, 0, 1
  const s = publicState(doc({ phase: 'done', round: 2, hostPlays: true, hostName: 'Wirt', hostVotes: { 0: { g: null, r: 10, t: [] } }, players: {
    ['a'.repeat(64)]: { name: 'Anna', at: 1, votes: { 0: { g: 2, r: 8, t: [1] }, 1: { g: 0, r: 4, t: [] }, 2: { g: 1, r: 6, t: [] } } },
    ['b'.repeat(64)]: { name: '=Stefan', at: 2, votes: { 0: { g: 0, r: 2, t: [1] }, 1: { g: 2, r: 4, t: [] } } },
  } }));
  const a = analyse(s);
  assert.deepEqual(a.ranking.map(p => [p.name, p.hits, p.rank]), [['Anna', 3, 1], ['=Stefan', 0, 2]]);
  assert.equal(a.rounds[0].avg, 20 / 3);
  assert.equal(a.rounds[0].rate, 0.5);
  assert.deepEqual(a.confused[0], { pair: ['Astra', 'Veltins'], n: 2 });
  assert.equal(a.split.name, 'Veltins');
  assert.match(toCSV(s, ['mild', 'herb']), /"1";"Veltins";"'=Stefan";"Astra";"nein";"2";"herb"/);
});
test('Vorzeitiges Ende wertet nur gespielte Proben, auch ohne Stimmen', () => {
  const a = analyse(publicState(doc({ phase: 'done', round: 1 })));
  assert.equal(a.rounds.length, 2);
  assert.equal(a.byTaste.length, 0);
  assert.equal(a.avg, null);
});
