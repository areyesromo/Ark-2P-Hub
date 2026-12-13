import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HorseRace, TIMING, START, FIELD, TIPS, chances } from '../server/games/horse-race.js';
import { horseRaceBot, guess } from '../server/games/horse-race-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(settings = {}, rng = seeded(5)) {
  const ctx = fakeCtx();
  ctx.settings = { timer: 'off', ...settings };
  const g = new HorseRace(ctx, rng);
  g.start();
  return { ctx, g };
}

test('a field of six with odds; chances add up', () => {
  const { g } = setup();
  assert.equal(g.horses.length, FIELD);
  assert.equal(new Set(g.horses.map((h) => h.name)).size, FIELD);
  for (const h of g.horses) assert.ok(h.odds >= 1.5 && (h.odds * 2) % 1 === 0, 'odds in halves: ' + h.odds);
  const p = chances([0, 1, 2]);
  assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(p[2] > p[1] && p[1] > p[0]);
});

test('tips are private, true, and the form stays off the board until the race', () => {
  const { g } = setup();
  const host = g.hostView();
  assert.equal(host.tips, undefined);
  assert.ok(host.horses.every((h) => h.form === undefined && h.record === undefined));
  for (const slot of [0, 1]) {
    const v = g.playerView(slot);
    assert.equal(v.tips.length, TIPS);
    assert.notEqual(v.tips[0].horse, v.tips[1].horse);
    for (const t of v.tips) assert.equal(t.form, g.horses[t.horse].form);
    assert.equal(JSON.stringify(v).includes('"record"'), false);
  }
});

test('bets are secret until the off, in tens, no more than you have', () => {
  const { g } = setup();
  for (const bad of [{ horse: 6, amount: 10 }, { horse: -1, amount: 10 }, { horse: 1.5, amount: 10 }, { horse: 0, amount: 5 }, { horse: 0, amount: 15 }, { horse: 0, amount: START + 10 }, { horse: '0', amount: 10 }]) {
    g.onInput(0, { type: 'bet', ...bad });
  }
  assert.equal(g.bets[0], null);
  g.onInput(0, { type: 'bet', horse: 2, amount: 100 });
  g.onInput(0, { type: 'bet', horse: 3, amount: 50 }); // changed mind
  assert.deepEqual(g.bets[0], { horse: 3, amount: 50 });
  assert.deepEqual(g.hostView().betDown, [true, false]);
  assert.equal(JSON.stringify(g.playerView(1)).includes('"amount"'), false, "the rival can't see it");
  g.onInput(0, { type: 'clear' });
  assert.equal(g.bets[0], null);
  g.onInput(5, { type: 'bet', horse: 0, amount: 10 });
  g.onInput(0, null);
});

test('a winning bet pays its odds, a losing one is lost; most coins after the last race wins', () => {
  const { ctx, g } = setup({ races: 4 });
  g.onInput(0, { type: 'bet', horse: 0, amount: 100 });
  g.onInput(1, { type: 'bet', horse: 1, amount: 50 });
  g.onInput(0, { type: 'done' });
  g.onInput(0, { type: 'bet', horse: 2, amount: 10 }); // too late: locked in
  g.onInput(1, { type: 'done' });
  assert.equal(g.phase, 'race');
  const r = g.result;
  assert.equal(r.order.length, FIELD);
  assert.equal(new Set(r.order).size, FIELD);
  const pay = (slot, horse, amount) => (r.order[0] === horse ? Math.round(amount * g.horses[horse].odds) - amount : -amount);
  assert.deepEqual(r.net, [pay(0, 0, 100), pay(1, 1, 50)]);
  // The plan: six marks each, rising, and the winner crosses the line first.
  for (const marks of g.plan) for (let k = 1; k < 6; k++) assert.ok(marks[k] > marks[k - 1]);
  const finish = g.plan.map((m) => m[5]);
  for (let k = 1; k < FIELD; k++) assert.ok(finish[r.order[k]] > finish[r.order[k - 1]]);
  ctx.advance(TIMING.raceMs);
  assert.equal(g.phase, 'result');
  assert.deepEqual(g.coins, [START + r.net[0], START + r.net[1]]);
  ctx.advance(TIMING.resultMs);
  assert.equal(g.race, 2);
  assert.equal(g.bets[0], null);
  for (let race = 2; race <= 4; race++) {
    g.onInput(0, { type: 'done' });
    g.onInput(1, { type: 'done' });
    ctx.advance(TIMING.raceMs + TIMING.resultMs);
  }
  assert.equal(g.phase, 'over');
  const [a, b] = g.coins;
  assert.equal(g.winner, a === b ? null : a > b ? 0 : 1);
  assert.equal(ctx.pendingTimers(), 0);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'bet');
  assert.deepEqual(g.coins, [START, START]);
});

test('the betting clock runs the race when it is timed, and running out of coins ends it', () => {
  const { ctx, g } = setup({ timer: 'timed' });
  g.onInput(0, { type: 'bet', horse: 0, amount: START });
  ctx.advance(TIMING.betMs);
  assert.equal(g.phase, 'race');
  const lost = g.result.order[0] !== 0;
  ctx.advance(TIMING.raceMs + TIMING.resultMs);
  if (lost) {
    assert.equal(g.phase, 'over');
    assert.equal(g.winner, 1);
  } else assert.equal(g.phase, 'bet');
});

test('the computer uses its tips and bets in tens', () => {
  const { g } = setup();
  const v = g.playerView(0);
  const plain = guess(v, false);
  const tipped = guess(v, true);
  for (const t of v.tips) if (t.form > 0) assert.ok(tipped[t.horse] > plain[t.horse]);
  for (const level of ['easy', 'normal', 'hard']) {
    const move = horseRaceBot(v, level, seeded(2));
    assert.ok(move.type === 'bet' || move.type === 'done');
    if (move.type === 'bet') assert.ok(move.amount >= 10 && move.amount % 10 === 0 && move.amount <= START);
  }
  assert.equal(horseRaceBot(v, 'silly'), null);
});
