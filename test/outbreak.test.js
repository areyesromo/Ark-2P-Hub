import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Outbreak, CUBES, HAND, ACTIONS, EPIDEMIC, RATES, MAX_OUTBREAKS, TIMING } from '../server/games/outbreak.js';
import { CITIES, LINKS, STRAINS, START_CITY, DIST } from '../server/games/outbreak-map.js';
import { outbreakBot } from '../server/games/outbreak-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new Outbreak(ctx, seeded(4));
  g.start();
  return { ctx, g };
}

const city = (name) => CITIES.findIndex((c) => c.name === name);
const act = (g, id, slot = g.phase === 'discard' ? g.discarder : g.turn) => g.onInput(slot, { type: 'act', id });
const has = (g, id) => g.actions().some((a) => a.id === id);
/** A quiet board: no cubes anywhere, and a deck of plain cards, so a test sees only what it sets up. */
function quiet(g) {
  g.cubes = CITIES.map(() => [0, 0, 0, 0]);
  g.supply = [CUBES, CUBES, CUBES, CUBES];
  g.deck = [...Array(30)].map((_, i) => i % 24);
  g.infectPile = [city('Sydney'), city('Lima'), ...CITIES.keys()].filter((c, i, a) => a.indexOf(c) === i);
  g.infectUsed = [];
}

test('the map: 24 cities, six of each strain, every one reachable, routes both ways', () => {
  assert.equal(CITIES.length, 24);
  for (const s of STRAINS) assert.equal(CITIES.filter((c) => c.strain === s).length, 6);
  LINKS.forEach((ns, a) => ns.forEach((b) => assert.ok(LINKS[b].includes(a))));
  assert.ok(DIST.every((row) => row.every(Number.isFinite)));
});

test('the start: nine cities infected, four cards each, epidemics hidden in the deck, both at the lab', () => {
  const { g } = setup({ epidemics: 5 });
  const v = g.hostView();
  assert.equal(v.cubes.flat().reduce((a, b) => a + b, 0), 18);
  assert.deepEqual(v.hands.map((h) => h.length), [4, 4]);
  assert.equal(v.deckLeft, 48 - 8 + 5);
  assert.equal(g.deck.filter((c) => c === EPIDEMIC).length, 5);
  assert.deepEqual(v.labs, [START_CITY]);
  assert.deepEqual(v.pos, [START_CITY, START_CITY]);
  assert.equal(v.left, ACTIONS);
  assert.deepEqual(v.roles, ['medic', 'scientist']);
  assert.equal(v.winner, null);
});

test('moving and treating: a drive to a neighbour, one cube off (the Medic takes them all), only on your turn', () => {
  const { g } = setup();
  quiet(g);
  g.turn = 1;
  const paris = city('Paris');
  g.cubes[paris][2] = 3;
  g.supply[2] -= 3;
  g.onInput(0, { type: 'act', id: 'drive:' + paris });
  assert.equal(g.pos[0], START_CITY, 'not their turn');
  act(g, 'drive:' + city('Tokyo'));
  assert.equal(g.pos[1], START_CITY, 'not a neighbour');
  act(g, 'drive:' + paris);
  act(g, 'treat:2');
  assert.equal(g.cubes[paris][2], 2, 'the Scientist takes one');
  assert.equal(g.left, 2);
  act(g, 'pass');
  assert.equal(g.turn, 0);
  act(g, 'drive:' + paris);
  act(g, 'treat:2');
  assert.equal(g.cubes[paris][2], 0, 'the Medic takes them all');
  assert.equal(g.supply[2], CUBES);
});

test('the end of a turn: two cards drawn, then the spread; seven cards at most', () => {
  const { g } = setup();
  quiet(g);
  g.turn = 0;
  g.hands[0] = [1, 2, 3, 4, 5, 6];
  g.deck = [7, 8, 9, 10];
  act(g, 'pass');
  assert.equal(g.phase, 'discard', 'eight cards: one must go');
  assert.equal(g.discarder, 0);
  g.onInput(1, { type: 'act', id: 'drop:0' });
  assert.equal(g.hands[0].length, 8, 'only the one holding them throws away');
  act(g, 'drop:0');
  assert.equal(g.hands[0].length, HAND);
  assert.equal(g.phase, 'act');
  assert.equal(g.turn, 1);
  // Sydney and Lima were on top of the infection pile.
  assert.equal(g.cubes[city('Sydney')][3], 1);
  assert.equal(g.cubes[city('Lima')][1], 1);
});

test('an outbreak: a 4th cube spills into every neighbour, and a chain never comes back', () => {
  const { g } = setup();
  quiet(g);
  const a = city('Paris');
  const b = city('London');
  g.cubes[a][2] = 3;
  g.cubes[b][2] = 3;
  g.infect(a, 'violet', 1, new Set());
  assert.equal(g.outbreaks, 2, 'Paris, then London from it');
  for (const n of LINKS[a]) if (n !== b) assert.ok(g.cubes[n][2] >= 1, CITIES[n].name);
  assert.equal(g.cubes[a][2], 3);
  assert.equal(g.cubes[b][2], 3);
  g.outbreaks = MAX_OUTBREAKS - 1;
  g.infect(a, 'violet', 1, new Set());
  assert.equal(g.lost.why, 'outbreaks');
});

test('an epidemic: the spread speeds up, the bottom city gets 3, and the cities hit go back on top', () => {
  const { g } = setup();
  quiet(g);
  g.turn = 0;
  g.deck = [EPIDEMIC, 5, 6, 7];
  g.infectUsed = [city('Tokyo')];
  const bottom = g.infectPile[g.infectPile.length - 1];
  act(g, 'pass');
  assert.equal(g.rate, 1);
  assert.equal(g.cubes[bottom][STRAINS.indexOf(CITIES[bottom].strain)] >= 3, true);
  // The spread drew the two re-shuffled cities first (Tokyo and the bottom one).
  assert.ok(g.infectUsed.includes(city('Tokyo')));
  assert.equal(RATES[g.rate], 2);
});

test('labs, cures and the win: the Scientist cures with 4 cards, the Medic needs 5; all four cured wins', () => {
  const { g } = setup();
  quiet(g);
  g.turn = 1;
  const teal = CITIES.map((c, i) => i).filter((i) => CITIES[i].strain === 'teal');
  g.hands[1] = teal.slice(0, 4);
  assert.ok(has(g, 'cure:0'));
  act(g, 'cure:0');
  assert.ok(g.cured[0]);
  assert.equal(g.hands[1].length, 0);
  g.turn = 0;
  g.left = 4;
  g.hands[0] = teal.slice(0, 4).map((c) => (c === START_CITY ? teal[5] : c));
  g.cured[1] = false;
  const amber = CITIES.map((c, i) => i).filter((i) => CITIES[i].strain === 'amber');
  g.hands[0] = amber.slice(0, 4);
  assert.ok(!has(g, 'cure:1'), 'the Medic needs five');
  g.hands[0].push(amber[4]);
  // A lab where you stand, with that city's card.
  g.hands[0].push(city('Paris'));
  act(g, 'drive:' + city('Paris'));
  act(g, 'lab');
  assert.deepEqual(g.labs, [START_CITY, city('Paris')]);
  act(g, 'cure:1');
  g.cured[2] = true;
  g.cured[3] = false;
  const crimson = CITIES.map((c, i) => i).filter((i) => CITIES[i].strain === 'crimson');
  g.turn = 1;
  g.left = 4;
  g.pos[1] = city('Paris');
  g.hands[1] = crimson.slice(0, 4);
  act(g, 'cure:3');
  assert.equal(g.phase, 'over');
  const v = g.hostView();
  assert.equal(v.won, true);
  assert.equal(v.stars, 3);
});

test('losing: the city cards run out, or a strain\'s cubes; stars for the cures found', () => {
  const { g } = setup();
  quiet(g);
  g.turn = 0;
  g.deck = [3];
  g.cured = [true, true, false, false];
  act(g, 'pass');
  assert.equal(g.phase, 'over');
  assert.equal(g.lost.why, 'cards');
  assert.equal(g.hostView().stars, 1);
  const b = setup().g;
  quiet(b);
  b.supply[0] = 0;
  b.infect(city('Chicago'), 'teal', 1, new Set());
  assert.equal(b.lost.why, 'cubes');
});

test('giving and taking the card of the city you share; the Medic keeps a cured strain away', () => {
  const { g } = setup();
  quiet(g);
  g.turn = 0;
  g.hands = [[START_CITY], [5]];
  assert.ok(has(g, 'give'));
  assert.ok(!has(g, 'take'));
  act(g, 'give');
  assert.deepEqual(g.hands, [[], [5, START_CITY]]);
  act(g, 'take');
  assert.deepEqual(g.hands, [[START_CITY], [5]]);
  // Cured violet: the Medic's city gets none, and walking in clears it.
  g.cured[2] = true;
  g.infect(START_CITY, 'violet', 2, new Set());
  assert.equal(g.cubes[START_CITY][2], 0);
  g.cubes[city('Paris')][2] = 2;
  act(g, 'drive:' + city('Paris'));
  assert.equal(g.cubes[city('Paris')][2], 0);
});

test('with the timer on, an idle turn ends after 90 seconds', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  const t = g.turn;
  ctx.advance(TIMING.turnMs - 1);
  assert.equal(g.turn, t);
  ctx.advance(1);
  assert.ok(g.turn !== t || g.phase !== 'act');
});

test('the computer teammate: acts only when it\'s its move, and Hard teams do better than Easy ones', () => {
  const { g } = setup();
  assert.equal(outbreakBot(g.playerView(1 - g.turn), 'hard', seeded(1)), null);
  const move = outbreakBot(g.playerView(g.turn), 'normal', seeded(1));
  assert.ok(g.actions().some((a) => a.id === move.id));
  let easy = 0;
  let hard = 0;
  for (let seed = 1; seed <= 12; seed++) {
    easy += play('outbreak', ['easy', 'easy'], { seed }).view.stars;
    hard += play('outbreak', ['hard', 'hard'], { seed }).view.stars;
  }
  assert.ok(hard > easy, `hard ${hard}, easy ${easy}`);
});
