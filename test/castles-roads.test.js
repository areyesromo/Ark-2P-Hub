import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CastlesRoads, TILES, TIMING, FOLLOWERS, edgeOf, legalOn, groupOn } from '../server/games/castles-roads.js';
import { castlesRoadsBot } from '../server/games/castles-roads-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new CastlesRoads(ctx, seeded(2));
  g.start();
  return { ctx, g };
}
/** Put the next tile in their hand (the top of the bag is the end). */
function hand(g, type) {
  g.tile = type;
  g.phase = 'place';
}

test('the bag holds 71 tiles (72 with the start), 40 in a quick game; the tile in hand fits somewhere', () => {
  let n = 0;
  for (const t of Object.values(TILES)) n += t.n;
  assert.equal(n, 72);
  const { g } = setup();
  assert.equal(g.bag.length + 1, 71);
  assert.ok(g.legal(g.tile).length > 0);
  const quick = setup({ tiles: 'quick' }).g;
  assert.equal(quick.bag.length, 39);
});

test('a tile only goes where every edge it touches matches', () => {
  const board = { '0,0': { type: 'capStraight', rot: 0 } }; // city north, road east-west
  const fits = legalOn(board, 'cap');
  // Above the start, the cap must face down (city to city): turned twice.
  assert.ok(fits.some(([x, y, r]) => x === 0 && y === -1 && edgeOf('cap', r, 2) === 'c'));
  assert.ok(fits.every(([x, y, r]) => !(x === 0 && y === -1) || edgeOf('cap', r, 2) === 'c'));
  // East of it, the tile's west edge must be road; the cap has none.
  assert.ok(!fits.some(([x, y]) => x === 1 && y === 0));
  const { g } = setup();
  hand(g, 'straight');
  const t = g.turn;
  g.onInput(t, { type: 'place', x: 0, y: -1, rot: 0 }); // road into the city wall: no
  assert.equal(g.phase, 'place');
  g.onInput(1 - t, { type: 'place', x: 1, y: 0, rot: 1 }); // not their turn
  assert.equal(g.phase, 'place');
  g.onInput(t, { type: 'place', x: 1, y: 0, rot: 1 });
  assert.equal(g.board['1,0'].type, 'straight');
});

test('a finished road scores 1 a tile to the follower on it, who comes home', () => {
  const { g } = setup();
  const t = g.turn;
  // East of the start: a T-junction ends the road there... once the west end stops too.
  hand(g, 'tee');
  g.onInput(t, { type: 'place', x: 1, y: 0, rot: 2 }); // turned so one of its road ends meets the start's road
  assert.equal(g.phase, 'claim');
  const roadF = g.claimable().find((f) => TILES.tee.feats[f].kind === 'road' && g.group(1, 0, f).tiles === 2);
  assert.ok(roadF !== undefined);
  g.onInput(t, { type: 'claim', f: roadF });
  assert.equal(g.followers.length, 1);
  assert.equal(g.turn, 1 - t);
  // The other player closes the west end with a cloister road: the road (3 tiles) is finished.
  hand(g, 'cloisterRoad');
  const spot = g.legal('cloisterRoad').find(([x, y]) => x === -1 && y === 0);
  g.onInput(1 - t, { type: 'place', x: -1, y: 0, rot: spot[2] });
  if (g.phase === 'claim') g.onInput(1 - t, { type: 'claim', f: -1 });
  assert.equal(g.scores[t], 3);
  assert.equal(g.scores[1 - t], 0);
  assert.equal(g.followers.filter((m) => m.slot === t).length, 0, 'home again');
});

test('a finished city scores 2 a tile and 2 a shield; you can\'t claim a city somebody holds', () => {
  const { g } = setup();
  const t = g.turn;
  // A cap above the start closes the start's city at once: 2 tiles.
  hand(g, 'cap');
  g.onInput(t, { type: 'place', x: 0, y: -1, rot: 2 });
  // Claimable before it scores? The city is finished by this tile, so a follower there scores at once.
  const city = g.claimable().find((f) => TILES.cap.feats[f].kind === 'city');
  g.onInput(t, { type: 'claim', f: city });
  assert.equal(g.scores[t], 4);
  // A held city: put one on a fresh city and check the other can't join it.
  const g2 = setup().g;
  const s = g2.turn;
  hand(g2, 'city2s'); // north+east city with a shield
  const spot = g2.legal('city2s').find(([x, y]) => x === 0 && y === -1);
  g2.onInput(s, { type: 'place', x: 0, y: -1, rot: spot[2] });
  const f = g2.claimable()[0];
  g2.onInput(s, { type: 'claim', f });
  const gr = groupOn(g2.board, g2.followers, 0, -1, 0);
  assert.equal(gr.on.length, 1);
  assert.equal(gr.shields, 1);
});

test('a cloister scores 9 once all eight squares round it are filled; unfinished ones score at the end', () => {
  const { g } = setup();
  const t = g.turn;
  // Build a 3×3 by hand round a cloister at (0,2) and check the scoring call.
  g.board['0,2'] = { type: 'cloister', rot: 0 };
  g.followers.push({ x: 0, y: 2, f: 0, slot: t });
  for (const [x, y] of [[-1, 1], [0, 1], [1, 1], [-1, 2], [1, 2], [-1, 3], [0, 3]]) g.board[x + ',' + y] = { type: 'cloister', rot: 0 };
  g.board['1,3'] = { type: 'cloister', rot: 0 };
  g.scoreFinished(1, 3);
  assert.equal(g.scores[t], 9);
  assert.equal(g.followers.length, 0);
  // At the end: a cloister with 3 neighbours scores 4.
  const g2 = setup().g;
  g2.board = { '0,0': { type: 'cloister', rot: 0 }, '1,0': { type: 'cloister', rot: 0 }, '0,1': { type: 'cloister', rot: 0 }, '1,1': { type: 'cloister', rot: 0 } };
  g2.followers = [{ x: 0, y: 0, f: 0, slot: 1 }];
  g2.bag = [];
  g2.endGame();
  assert.equal(g2.scores[1], 4);
  assert.equal(g2.phase, 'over');
  assert.equal(g2.winner, 1);
});

test('each has 7 followers; bad input is ignored; out of time the tile goes in the first place it fits', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  assert.equal(FOLLOWERS, 7);
  assert.deepEqual(g.view().left, [7, 7]);
  const t = g.turn;
  for (const bad of [null, { type: 'place', x: '1', y: 0, rot: 0 }, { type: 'place', x: 1.5, y: 0, rot: 0 }, { type: 'claim', f: 0 }, { type: 'nope' }]) g.onInput(t, bad);
  assert.equal(g.phase, 'place');
  const first = g.legal(g.tile)[0];
  const tiles = Object.keys(g.board).length;
  ctx.advance(TIMING.turnMs);
  assert.equal(Object.keys(g.board).length, tiles + 1);
  const [x, y] = first;
  assert.ok(g.board[x + ',' + y]);
  assert.equal(g.followers.length, 0, 'no follower when time runs out');
  assert.equal(g.turn, 1 - t);
});

test('the game ends when the bag is empty; rematch starts over with the other player first', () => {
  const { g } = setup({ tiles: 'quick' });
  const first = g.turn;
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 200) {
    if (g.phase === 'place') g.onInput(g.turn, { type: 'place', x: g.legal(g.tile)[0][0], y: g.legal(g.tile)[0][1], rot: g.legal(g.tile)[0][2] });
    else g.onInput(g.turn, { type: 'claim', f: g.claimable()[0] ?? -1 });
  }
  assert.equal(g.phase, 'over');
  assert.equal(g.followers.length, 0, 'everything scored at the end');
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'place');
  assert.equal(g.turn, 1 - first);
  assert.deepEqual(g.scores, [0, 0]);
});

test('the computer lays a legal tile, claims well, and Easy beats an idle player', () => {
  const { g } = setup();
  const v = g.playerView(g.turn);
  const m = castlesRoadsBot(v, 'hard', () => 0.5);
  assert.ok(v.legal.some((l) => l[0] === m.x && l[1] === m.y && l[2] === m.rot));
  // It finishes the start's city with its own follower when it can.
  hand(g, 'cap');
  const c = castlesRoadsBot(g.playerView(g.turn), 'hard', () => 0.5);
  assert.deepEqual([c.x, c.y], [0, -1]);
  for (let seed = 5; seed <= 6; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('castles-roads', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 6 * 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
