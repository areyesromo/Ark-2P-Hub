import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HexIsland, COSTS, TIMING, MAX_TURNS } from '../server/games/hex-island.js';
import { GEO, RES, PIPS, fair, makeIsland } from '../server/games/hex-island-board.js';
import { hexIslandBot } from '../server/games/hex-island-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new HexIsland(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

/** The four setting-out moves, each player on the best open corner (as the timer would). */
function setOut(g) {
  while (g.phase === 'settle') {
    const s = g.turn;
    if (g.placing === 'village') {
      const spots = g.actions().map((a) => Number(a.id.split(':')[1])).sort((p, q) => g.spotValue(q) - g.spotValue(p));
      g.onInput(s, { type: 'act', id: 'village:' + spots[0] });
    } else {
      g.onInput(s, { type: 'act', id: g.actions()[0].id });
    }
  }
}

const has = (g, id) => g.actions().some((a) => a.id === id);

test('the island: 19 lands, 54 corners, 72 sides, the right lands and numbers, no 6 or 8 touching', () => {
  assert.equal(GEO.hexes.length, 19);
  assert.equal(GEO.verts.length, 54);
  assert.equal(GEO.edges.length, 72);
  for (const random of [false, true]) {
    const isl = makeIsland(random, seeded(9));
    assert.equal(isl.lands.filter((l) => l === 'desert').length, 1);
    for (const r of RES) assert.equal(isl.lands.filter((l) => l === r).length, r === 'brick' || r === 'ore' ? 3 : 4);
    isl.lands.forEach((l, h) => assert.equal(l === 'desert', isl.nums[h] === 0));
    assert.ok(fair(isl.nums));
    assert.equal(isl.harbours.length, 9);
    for (const hb of isl.harbours) assert.equal(GEO.edges[hb.edge].hexes.length, 1);
  }
});

test('setting out: village then road, in the order a, b, b, a; the second village pays out at once', () => {
  const { g } = setup();
  const a = g.turn;
  assert.equal(g.phase, 'settle');
  // Nothing out of turn, and no road before the village.
  g.onInput(1 - a, { type: 'act', id: 'village:0' });
  assert.equal(Object.keys(g.buildings).length, 0);
  assert.ok(!g.actions().some((x) => x.id.startsWith('road:')));
  g.onInput(a, { type: 'act', id: 'village:20' });
  // A road only beside the village just put down; no village next to another.
  assert.ok(g.actions().every((x) => x.id.startsWith('road:') && GEO.verts[20].edges.includes(Number(x.id.split(':')[1]))));
  g.onInput(a, { type: 'act', id: g.actions()[0].id });
  assert.equal(g.turn, 1 - a);
  for (const u of GEO.verts[20].adj) assert.ok(!has(g, 'village:' + u));
  g.onInput(1 - a, { type: 'act', id: 'village:40' });
  g.onInput(1 - a, { type: 'act', id: g.actions()[0].id });
  assert.equal(g.turn, 1 - a, 'the second player goes twice');
  assert.equal(g.cards(1 - a), 0);
  g.onInput(1 - a, { type: 'act', id: 'village:10' });
  const paid = GEO.verts[10].hexes.filter((h) => g.lands[h] !== 'desert').length;
  assert.equal(g.cards(1 - a), paid);
  g.onInput(1 - a, { type: 'act', id: g.actions()[0].id });
  assert.equal(g.turn, a);
  g.onInput(a, { type: 'act', id: 'village:50' });
  g.onInput(a, { type: 'act', id: g.actions()[0].id });
  assert.equal(g.phase, 'roll');
  assert.equal(g.turn, a);
  assert.equal(g.points(a), 2);
});

test('rolling: lands with the number pay 1 to a village and 2 to a town, not under the bandit', () => {
  const { g } = setup();
  setOut(g);
  const s = g.turn;
  const v = Object.keys(g.buildings).map(Number).find((k) => g.buildings[k].slot === s);
  const h = GEO.verts[v].hexes.find((x) => g.lands[x] !== 'desert');
  g.buildings[v].town = true;
  g.hands = [{}, {}];
  // Rig the dice to the land's number.
  const n = g.nums[h];
  const a = Math.max(1, n - 6);
  const seq = [(a - 1) / 6 + 0.01, (n - a - 1) / 6 + 0.01];
  g.rng = () => seq.shift();
  g.onInput(s, { type: 'act', id: 'roll' });
  assert.equal(g.dice.n, n);
  assert.ok(g.count(s, g.lands[h]) >= 2);
  assert.equal(g.phase, 'build');
  // Under the bandit it pays nothing.
  g.endTurn();
  g.endTurn();
  g.hands = [{}, {}];
  g.bandit = h;
  for (const x of g.nums.keys()) if (x !== h && g.nums[x] === n) g.nums[x] = 0;
  const seq2 = [(a - 1) / 6 + 0.01, (n - a - 1) / 6 + 0.01];
  g.rng = () => seq2.shift();
  g.onInput(s, { type: 'act', id: 'roll' });
  assert.equal(g.cards(s), 0);
});

test('a 7: more than 7 cards loses half, then the bandit moves and takes a card from a village beside it', () => {
  const { g } = setup();
  setOut(g);
  const s = g.turn;
  const o = 1 - s;
  g.hands[s] = { grain: 9 };
  g.hands[o] = { ore: 5, wool: 2 };
  const seq = [0.01, 5 / 6 + 0.01]; // 1 + 6
  g.rng = () => (seq.length ? seq.shift() : 0);
  g.onInput(s, { type: 'act', id: 'roll' });
  assert.equal(g.dice.n, 7);
  assert.equal(g.count(s, 'grain'), 5, 'nine cards: four go');
  assert.equal(g.cards(o), 7, 'seven is safe');
  assert.equal(g.phase, 'bandit');
  assert.ok(!has(g, 'bandit:' + g.bandit), 'it has to move');
  const theirs = Object.keys(g.buildings).map(Number).find((k) => g.buildings[k].slot === o);
  const land = GEO.verts[theirs].hexes.find((h) => h !== g.bandit);
  g.onInput(s, { type: 'act', id: 'bandit:' + land });
  assert.equal(g.bandit, land);
  assert.equal(g.cards(o), 6);
  assert.equal(g.cards(s), 6);
  assert.equal(g.phase, 'build');
  // The two players see which card; the TV doesn't.
  assert.ok(g.playerView(o).stolen);
  assert.equal(g.hostView().stolen, undefined);
});

test('building: roads join your network, villages need a road and room, towns replace villages, costs are paid', () => {
  const { g } = setup();
  setOut(g);
  const s = g.turn;
  g.phase = 'build';
  g.hands[s] = {};
  assert.ok(!g.actions().some((a) => a.id.startsWith('road:')), 'nothing to pay with');
  g.hands[s] = { timber: 5, brick: 5, wool: 2, grain: 4, ore: 3 };
  const roads = g.roadSpots(s);
  for (const e of roads) {
    const ed = GEO.edges[e];
    assert.ok([ed.a, ed.b].some((v) => (g.buildings[v] && g.buildings[v].slot === s) || GEO.verts[v].edges.some((x) => x !== e && g.roads[x] === s)));
  }
  // Build out two roads in a line, then a village at the end.
  let spot = null;
  for (let i = 0; i < 3 && spot === null; i++) {
    const e = g.roadSpots(s).find((x) => g.roads[x] === undefined);
    g.onInput(s, { type: 'act', id: 'road:' + e });
    spot = g.villageSpots(s)[0] ?? null;
  }
  assert.ok(spot !== null);
  const before = g.cards(s);
  g.onInput(s, { type: 'act', id: 'village:' + spot });
  assert.equal(g.buildings[spot].slot, s);
  assert.equal(g.cards(s), before - 4);
  const pts = g.points(s);
  g.onInput(s, { type: 'act', id: 'town:' + spot });
  assert.equal(g.buildings[spot].town, true);
  assert.equal(g.points(s), pts + 1);
  // A corner next to a building is never offered.
  for (const u of GEO.verts[spot].adj) assert.ok(!g.villageSpots(s).includes(u));
  assert.deepEqual(COSTS.town, { grain: 2, ore: 3 });
});

test('the bank: 4 for 1, 3 for 1 on an any-harbour, 2 for 1 on its own kind', () => {
  const { g } = setup();
  setOut(g);
  const s = g.turn;
  g.phase = 'build';
  g.buildings = {};
  g.hands[s] = { wool: 4 };
  assert.equal(g.rate(s, 'wool'), 4);
  g.onInput(s, { type: 'act', id: 'trade:wool:ore' });
  assert.equal(g.count(s, 'ore'), 1);
  assert.equal(g.count(s, 'wool'), 0);
  const any = g.harbours.find((h) => h.kind === 'any');
  const own = g.harbours.find((h) => h.kind === 'grain');
  g.buildings[GEO.edges[any.edge].a] = { slot: s, town: false };
  assert.equal(g.rate(s, 'wool'), 3);
  g.buildings[GEO.edges[own.edge].b] = { slot: s, town: false };
  assert.equal(g.rate(s, 'grain'), 2);
  assert.equal(g.rate(s, 'ore'), 3);
});

test('scrolls: bought secretly, not played the turn they are bought, one a turn; knights win the army', () => {
  const { g } = setup();
  setOut(g);
  const s = g.turn;
  g.phase = 'build';
  g.deck.push('knight');
  g.hands[s] = { wool: 3, grain: 3, ore: 3 };
  g.onInput(s, { type: 'act', id: 'buy' });
  assert.equal(g.scrolls[s].length, 1);
  assert.ok(!has(g, 'play:knight'), 'not on the turn it was bought');
  // The other player and the TV see only how many.
  assert.equal(g.playerView(1 - s).scrolls.length, 0);
  assert.equal(g.playerView(1 - s).scrollCounts[s], 1);
  assert.equal(g.hostView().scrolls, undefined);
  g.onInput(s, { type: 'act', id: 'end' });
  g.onInput(1 - s, { type: 'act', id: 'roll' });
  if (g.phase === 'bandit') g.onInput(1 - s, { type: 'act', id: g.actions()[0].id });
  g.onInput(1 - s, { type: 'act', id: 'end' });
  assert.ok(has(g, 'play:knight'), 'a knight before rolling');
  g.onInput(s, { type: 'act', id: 'play:knight' });
  assert.equal(g.phase, 'bandit');
  g.onInput(s, { type: 'act', id: g.actions()[0].id });
  assert.equal(g.phase, 'roll', 'back to rolling');
  assert.equal(g.knights[s], 1);
  g.knights[s] = 3;
  g.updateBonuses();
  assert.equal(g.army, s);
  g.knights[1 - s] = 3;
  g.updateBonuses();
  assert.equal(g.army, s, 'a tie keeps it');
  g.knights[1 - s] = 4;
  g.updateBonuses();
  assert.equal(g.army, 1 - s);
  // Corner the Market takes all of a kind; Bumper Harvest any two.
  g.phase = 'build';
  g.played = false;
  g.scrolls[s] = [{ kind: 'market', fresh: false }, { kind: 'harvest', fresh: false }];
  g.hands[1 - s] = { ore: 3, wool: 1 };
  g.hands[s] = {};
  g.onInput(s, { type: 'act', id: 'play:market' });
  g.onInput(s, { type: 'act', id: 'corner:ore' });
  assert.equal(g.count(s, 'ore'), 3);
  assert.equal(g.count(1 - s, 'ore'), 0);
  assert.ok(!has(g, 'play:harvest'), 'one scroll a turn');
});

test('the longest road: 5 or more sides, broken by the other player\'s village; 10 points on your turn wins', () => {
  const { g } = setup();
  setOut(g);
  const s = g.turn;
  g.roads = {};
  g.buildings = {};
  // A path of 6 sides along the coast.
  const coast = [];
  let v = GEO.edges.find((e) => e.hexes.length === 1).a;
  const seen = new Set();
  while (coast.length < 6) {
    const e = GEO.verts[v].edges.find((x) => GEO.edges[x].hexes.length === 1 && !seen.has(x));
    seen.add(e);
    coast.push(e);
    v = GEO.edges[e].a === v ? GEO.edges[e].b : GEO.edges[e].a;
  }
  coast.forEach((e) => { g.roads[e] = s; });
  assert.equal(g.roadLength(s), 6);
  g.updateBonuses();
  assert.equal(g.longest, s);
  // A village of theirs in the middle splits it 3 and 3: under 5, so nobody has it.
  const mid = GEO.edges[coast[2]];
  const cut = GEO.edges[coast[3]].a === mid.a || GEO.edges[coast[3]].b === mid.a ? mid.a : mid.b;
  g.buildings[cut] = { slot: 1 - s, town: false };
  assert.equal(g.roadLength(s), 3);
  g.updateBonuses();
  assert.equal(g.longest, null);
  // Points: 4 towns (8) and a Point scroll... and the road back: 10 on their own turn wins.
  delete g.buildings[cut];
  g.buildings = { 0: { slot: s, town: true }, 9: { slot: s, town: true }, 30: { slot: s, town: true } };
  g.scrolls[s] = [{ kind: 'point', fresh: false }, { kind: 'point', fresh: false }];
  g.phase = 'build';
  g.hands[s] = { timber: 1, brick: 1 };
  assert.equal(g.points(s), 6, 'scrolls are hidden');
  assert.equal(g.points(s, true), 8);
  g.onInput(s, { type: 'act', id: 'trade:timber:ore' }); // not a legal trade (only 1): ignored
  g.onInput(s, { type: 'act', id: 'road:' + g.roadSpots(s)[0] });
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, s);
  assert.deepEqual(g.hostView().reveal[s], ['point', 'point']);
});

test('hidden things: hands and scrolls only on your own phone; bad input is ignored', () => {
  const { g } = setup();
  setOut(g);
  const s = g.turn;
  g.hands = [{}, {}];
  g.hands[s] = { ore: 2 };
  const tv = JSON.stringify(g.hostView());
  assert.ok(!tv.includes('"hand"'));
  assert.equal(g.playerView(1 - s).hand.ore, undefined);
  assert.equal(g.playerView(s).hand.ore, 2);
  assert.equal(g.playerView(1 - s).cardCounts[s], 2);
  assert.equal(g.playerView(1 - s).actions.length, 0);
  for (const bad of [null, 5, {}, { type: 'act' }, { type: 'act', id: 7 }, { type: 'act', id: 'town:999' }, { type: 'act', id: 'end' }]) g.onInput(s, bad);
  assert.equal(g.phase, 'roll');
  g.onInput(2, { type: 'act', id: 'roll' });
  assert.equal(g.phase, 'roll');
});

test('out of time: setting out is done for you, and a turn rolls and ends; a very long game ends on points', () => {
  const ctx = fakeCtx();
  ctx.settings = {};
  const g = new HexIsland(ctx, seeded(4));
  g.start();
  const a = g.turn;
  ctx.advance(TIMING.turnMs);
  assert.equal(g.turn, 1 - a);
  assert.equal(Object.keys(g.buildings).length, 1);
  assert.equal(Object.keys(g.roads).length, 1);
  ctx.advance(TIMING.turnMs);
  assert.equal(g.turn, 1 - a, 'their second placing is a new turn');
  ctx.advance(TIMING.turnMs * 2);
  assert.equal(g.phase, 'roll');
  assert.equal(g.turn, a, 'the first player rolls first');
  ctx.advance(TIMING.turnMs);
  assert.ok(g.phase === 'roll' && g.turn === 1 - a, 'rolled and ended');
  g.turns = MAX_TURNS - 1;
  g.phase = 'build';
  g.endTurn();
  assert.equal(g.phase, 'over');
  assert.equal(ctx.pendingTimers(), 0);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'settle');
  assert.equal(g.turn, 1 - a, 'the other player sets out first');
});

test('the computer: sets out on good corners, moves the bandit onto you, and Easy beats an idle player', () => {
  const { g } = setup();
  const v = g.playerView(g.turn);
  const m = hexIslandBot(v, 'hard', () => 0.5);
  const spot = Number(m.id.split(':')[1]);
  const dots = (x) => GEO.verts[x].hexes.reduce((t, h) => t + (PIPS[g.nums[h]] || 0), 0);
  assert.ok(dots(spot) >= 10, 'a corner with plenty of dots');
  setOut(g);
  const s = g.turn;
  g.phase = 'bandit';
  g.back = 'build';
  const b = hexIslandBot(g.playerView(s), 'normal', () => 0.5);
  const land = Number(b.id.split(':')[1]);
  assert.ok(GEO.hexes[land].corners.some((x) => g.buildings[x] && g.buildings[x].slot === 1 - s));
  assert.ok(!GEO.hexes[land].corners.some((x) => g.buildings[x] && g.buildings[x].slot === s));
  for (let seed = 5; seed <= 6; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('hex-island', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 12 * 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
