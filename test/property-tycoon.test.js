import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PropertyTycoon, START_CASH, TIMING, MAX_ROUNDS } from '../server/games/property-tycoon.js';
import { SPACES, SETS, OWNABLE, GROUPS, JAIL, LUCK, FORTUNE } from '../server/games/property-tycoon-board.js';
import { propertyTycoonBot } from '../server/games/property-tycoon-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded, play } from './helpers-bots.js';

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new PropertyTycoon(ctx, seeded(3));
  g.start();
  return { ctx, g };
}

/** Rig the next two dice. */
function dice(g, a, b) {
  const seq = [(a - 1) / 6 + 0.01, (b - 1) / 6 + 0.01];
  const rest = g.rng;
  g.rng = () => (seq.length ? seq.shift() : rest());
}

const act = (g, id) => g.onInput(g.turn, { type: 'act', id });
const has = (g, id) => g.actions().some((a) => a.id === id);

test('the board: 40 spaces, 22 streets in 8 sets, 4 stations, 2 works; 1500 each to start', () => {
  assert.equal(SPACES.length, 40);
  assert.equal(SPACES.filter((s) => s.kind === 'street').length, 22);
  assert.equal(Object.keys(SETS).length, 8);
  assert.equal(OWNABLE.length, 28);
  for (const s of SPACES.filter((x) => x.kind === 'street')) assert.equal(s.rent.length, 6);
  assert.equal(SPACES[JAIL].kind, 'jail');
  const { g } = setup();
  assert.deepEqual(g.cash, [START_CASH, START_CASH]);
  assert.equal(g.phase, 'roll');
  assert.ok(LUCK.length >= 10 && FORTUNE.length >= 10);
});

test('rolling and buying: move by the dice, buy or leave what nobody owns, pay 200 for passing Start', () => {
  const { g } = setup();
  const s = g.turn;
  g.onInput(1 - s, { type: 'act', id: 'roll' }); // not their turn
  assert.equal(g.dice, null);
  dice(g, 2, 3); // to 5, North Station
  act(g, 'roll');
  assert.equal(g.pos[s], 5);
  assert.equal(g.phase, 'buy');
  act(g, 'buy');
  assert.equal(g.owner[5], s);
  assert.equal(g.cash[s], START_CASH - 200);
  assert.equal(g.phase, 'done');
  act(g, 'end');
  assert.equal(g.turn, 1 - s);
  dice(g, 1, 2); // to 3, Ferry Row: leave it
  act(g, 'roll');
  act(g, 'pass');
  assert.equal(g.owner[3], null);
  act(g, 'end');
  g.pos[s] = 38;
  dice(g, 2, 4); // round past Start to 4 (a tax)
  act(g, 'roll');
  assert.equal(g.pos[s], 4);
  assert.equal(g.cash[s], START_CASH - 200 + 200 - 200);
});

test('rent: bare, doubled for a whole set, with houses; stations by how many; works by the dice', () => {
  const { g } = setup();
  const s = g.turn;
  const o = 1 - s;
  for (const i of SETS.brown) g.owner[i] = o;
  assert.equal(g.rent(1, 7), 4, 'a whole set doubles the bare rent');
  g.owner[3] = null;
  assert.equal(g.rent(1, 7), 2);
  g.owner[3] = o;
  g.houses[1] = 2;
  assert.equal(g.rent(1, 7), 30);
  g.mortgaged[3] = true;
  assert.equal(g.rent(3, 7), 0, 'nothing while mortgaged');
  g.owner[5] = o;
  g.owner[15] = o;
  assert.equal(g.rent(5, 7), 50);
  g.owner[12] = o;
  assert.equal(g.rent(12, 9), 36);
  g.owner[28] = o;
  assert.equal(g.rent(12, 9), 90);
  // Landing pays the owner.
  g.mortgaged[3] = false;
  g.houses[1] = 0;
  dice(g, 1, 4); // to 5
  act(g, 'roll');
  assert.equal(g.cash[s], START_CASH - 50);
  assert.equal(g.cash[o], START_CASH + 50);
});

test('doubles roll again; three in a row is Jail; in Jail: doubles, the fine or the card', () => {
  const { g } = setup();
  const s = g.turn;
  dice(g, 3, 3); // to 6
  act(g, 'roll');
  act(g, 'pass');
  assert.equal(g.phase, 'roll', 'a double rolls again');
  assert.equal(g.turn, s);
  dice(g, 2, 2); // to 10 (just visiting)
  act(g, 'roll');
  assert.equal(g.phase, 'roll');
  dice(g, 1, 1); // third double
  act(g, 'roll');
  assert.equal(g.pos[s], JAIL);
  assert.ok(g.inJail[s]);
  assert.equal(g.phase, 'done');
  act(g, 'end');
  act(g, 'roll');
  if (g.phase === 'buy') act(g, 'pass');
  if (g.phase === 'roll') { act(g, 'roll'); if (g.phase === 'buy') act(g, 'pass'); }
  if (g.phase === 'debt') g.autoRaise(g.turn);
  if (g.turn !== s) act(g, 'end');
  assert.equal(g.turn, s);
  // A miss stays; the third miss pays 50 and moves.
  dice(g, 1, 2);
  act(g, 'roll');
  assert.ok(g.inJail[s] && g.phase === 'done');
  g.jailTries[s] = 2;
  g.phase = 'roll';
  const before = g.cash[s];
  dice(g, 1, 3);
  act(g, 'roll');
  assert.ok(!g.inJail[s]);
  assert.equal(g.pos[s], 14);
  assert.equal(g.cash[s], before - 50);
  // The card gets you out before rolling.
  g.phase = 'done';
  g.inJail[s] = true;
  g.freeCards[s] = 1;
  g.phase = 'roll';
  assert.ok(has(g, 'free') && has(g, 'fine'));
  act(g, 'free');
  assert.ok(!g.inJail[s]);
  assert.equal(g.freeCards[s], 0);
});

test('building evenly on a whole set, selling for half, mortgaging and paying off at 10% more', () => {
  const { g } = setup();
  const s = g.turn;
  g.owner[1] = s;
  assert.ok(!has(g, 'build:1'), 'not without the whole set');
  g.owner[3] = s;
  act(g, 'build:1');
  assert.equal(g.houses[1], 1);
  assert.equal(g.cash[s], START_CASH - 50);
  assert.ok(!has(g, 'build:1'), 'evenly: the other street first');
  act(g, 'build:3');
  act(g, 'build:1');
  assert.ok(!has(g, 'mortgage:1') && !has(g, 'mortgage:3'), 'no mortgage with houses in the set');
  assert.ok(!has(g, 'sell:3'), 'sell evenly too');
  act(g, 'sell:1');
  assert.equal(g.houses[1], 1);
  assert.equal(g.cash[s], START_CASH - 150 + 25);
  act(g, 'sell:1');
  act(g, 'sell:3');
  act(g, 'mortgage:3');
  assert.ok(g.mortgaged[3]);
  assert.ok(!has(g, 'build:1'), 'no building with a street mortgaged');
  const c = g.cash[s];
  act(g, 'unmortgage:3');
  assert.equal(g.cash[s], c - 33);
  assert.equal(GROUPS.navy.house, 200);
});

test('the buy-out: owning the rest of a set, buy the last street for twice its price', () => {
  const { g } = setup();
  const s = g.turn;
  g.owner[37] = s;
  g.owner[39] = 1 - s;
  assert.ok(has(g, 'buyout:39'));
  g.mortgaged[39] = true;
  assert.ok(!has(g, 'buyout:39'), 'not while mortgaged');
  g.mortgaged[39] = false;
  act(g, 'buyout:39');
  assert.equal(g.owner[39], s);
  assert.equal(g.cash[s], START_CASH - 800);
  assert.equal(g.cash[1 - s], START_CASH + 800);
  g.owner[6] = 1 - s;
  assert.ok(!has(g, 'buyout:6'), 'not without the rest of the set');
});

test('cards: move, pay, collect, the birthday gift, repairs; Luck and Fortune go back under the pile', () => {
  const { g } = setup();
  const s = g.turn;
  g.luck = [LUCK.findIndex((c) => c.back), ...g.luck.filter((i) => !LUCK[i].back)];
  dice(g, 3, 4); // to 7, Luck: back 3 to 4 (a tax)
  act(g, 'roll');
  assert.equal(g.pos[s], 4);
  assert.equal(g.cash[s], START_CASH - 200);
  assert.equal(g.luck[g.luck.length - 1], LUCK.findIndex((c) => c.back));
  act(g, 'end');
  const o = g.turn;
  g.fortune = [FORTUNE.findIndex((c) => c.gift), ...g.fortune.filter((i) => !FORTUNE[i].gift)];
  dice(g, 1, 1); // to 2, Fortune: the birthday
  act(g, 'roll');
  assert.equal(g.cash[o], START_CASH + 10);
  assert.equal(g.cash[1 - o], START_CASH - 210);
  // Repairs count houses and hotels.
  g.houses[1] = 2;
  g.owner[1] = o;
  g.houses[3] = 5;
  g.owner[3] = o;
  g.fortune = [FORTUNE.findIndex((c) => c.repairs), ...g.fortune.filter((i) => !FORTUNE[i].repairs)];
  const before = g.cash[o];
  g.takeCard(o, 'fortune');
  assert.equal(g.cash[o], before - 80 - 115);
  // The station card: double rent.
  g.owner[15] = 1 - o;
  g.pos[o] = 7;
  g.luck = [LUCK.findIndex((c) => c.station), ...g.luck.filter((i) => !LUCK[i].station)];
  const c2 = g.cash[o];
  g.takeCard(o, 'luck');
  assert.equal(g.pos[o], 15);
  assert.equal(g.cash[o], c2 - 50);
});

test('debt: sell and mortgage to pay; bankrupt if even that isn\'t enough', () => {
  const { g } = setup();
  const s = g.turn;
  const o = 1 - s;
  g.owner[39] = o;
  g.owner[37] = o;
  g.houses[39] = 5;
  g.cash[s] = 100;
  g.owner[1] = s;
  g.owner[3] = s;
  g.owner[5] = s;
  g.pos[s] = 35;
  dice(g, 1, 3); // to 39: 2000 rent, far more than they could raise
  act(g, 'roll');
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, o);
  assert.equal(g.reason, 'bankrupt');
  // Enough to raise: pay by mortgaging, then on with the turn.
  const r = setup().g;
  const t = r.turn;
  r.owner[37] = 1 - t;
  r.houses[37] = 0;
  r.owner[39] = null;
  r.cash[t] = 10;
  r.owner[5] = t;
  r.owner[15] = t;
  r.pos[t] = 33;
  dice(r, 1, 3); // to 37: 35
  r.onInput(t, { type: 'act', id: 'roll' });
  assert.equal(r.phase, 'debt');
  assert.ok(r.actions().every((a) => /^(sell|mortgage):/.test(a.id)));
  r.onInput(t, { type: 'act', id: 'mortgage:5' });
  assert.equal(r.phase, 'done');
  assert.equal(r.cash[t], 10 - 35 + 100);
});

test('the round limit: the richer wins; with no limit it still stops at 200 rounds', () => {
  const { g } = setup({ rounds: 25 });
  g.round = 25;
  g.owner[39] = g.starter;
  g.turn = 1 - g.starter;
  g.phase = 'done';
  g.endTurn();
  assert.equal(g.phase, 'over');
  assert.equal(g.reason, 'rounds');
  assert.equal(g.winner, g.starter);
  const h = setup().g;
  assert.equal(h.maxRounds, 0);
  h.round = MAX_ROUNDS;
  h.turn = 1 - h.starter;
  h.endTurn();
  assert.equal(h.phase, 'over');
  assert.equal(h.winner, null, 'level: a draw');
});

test('out of time: it rolls, leaves what\'s for sale and ends the turn; bad input is ignored', () => {
  const ctx = fakeCtx();
  ctx.settings = {};
  const g = new PropertyTycoon(ctx, seeded(5));
  g.start();
  const s = g.turn;
  for (const bad of [null, 1, {}, { type: 'act' }, { type: 'act', id: 'buy' }, { type: 'act', id: 'build:1' }, { type: 'act', id: 99 }]) g.onInput(s, bad);
  assert.equal(g.phase, 'roll');
  ctx.advance(TIMING.turnMs);
  assert.equal(g.turn, 1 - s);
  assert.ok(OWNABLE.every((i) => g.owner[i] === null));
  assert.equal(g.phase, 'roll');
  g.phase = 'over';
  g.clearTimer();
  g.onInput(1, { type: 'rematch' });
  assert.equal(g.turn, 1 - s, 'the other player starts the rematch');
  assert.deepEqual(g.cash, [START_CASH, START_CASH]);
});

test('the computer buys what finishes a set, builds, and Easy beats an idle player', () => {
  const { g } = setup();
  const s = g.turn;
  g.owner[1] = s;
  g.pos[s] = 3;
  g.phase = 'buy';
  g.cash[s] = 120;
  const m = propertyTycoonBot(g.playerView(s), 'hard', () => 0.5);
  assert.equal(m.id, 'buy', 'Hard buys the last of a set even when short');
  g.owner[3] = s;
  g.cash[s] = 1000;
  g.phase = 'roll';
  const b = propertyTycoonBot(g.playerView(s), 'normal', () => 0.5);
  assert.ok(b.id.startsWith('build:'));
  for (let seed = 5; seed <= 6; seed++) {
    const cpu = seed % 2 === 0;
    const { view } = play('property-tycoon', cpu ? [null, 'easy'] : ['easy', null], { seed, limitMs: 12 * 3600 * 1000 });
    assert.equal(view.winner, cpu ? 1 : 0, 'seed ' + seed);
  }
});
