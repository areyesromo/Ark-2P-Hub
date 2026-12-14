// Hammer Bell, Shuffleboard, Basket Shot, Paper Plane, Snowball Fight, Lasso, Rhythm Jump and Golf
// Putt Off, driven directly through their api.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';
import { PARTIES } from '../server/games/minis/index.js';
import hammerBell, { needleAt, heightFor, PERIODS, ROUND_MS, SHOW_MS, RING } from '../server/games/minis/hammer-bell.js';

function run(def, seed = 1) {
  const ctx = fakeCtx();
  let ended = null;
  let updates = 0;
  const api = {
    players: ctx.players, rng: seeded(seed), speed: 1, now: () => ctx.now() + 600000, elapsed: () => ctx.now(), update() { updates++; },
    setTimeout: ctx.setTimeout, clearTimeout: ctx.clearTimeout,
    end(r) { if (!ended) ended = r; },
  };
  const inst = def.create(api);
  inst.start();
  return { inst, ctx, ended: () => ended, updates: () => updates };
}

const isParty = (def) => {
  assert.equal(def.kind, 'party');
  assert.ok(PARTIES.includes(def));
  assert.ok(def.durationMs <= 80000 && def.howTo && def.order && def.name);
};

// ---- Hammer Bell ----

test('hammer-bell: a party minigame; the meter climbs and falls; the top rings', () => {
  isParty(hammerBell);
  assert.equal(needleAt(0, 1000), 0);
  assert.equal(needleAt(500, 1000), 1);
  assert.equal(needleAt(250, 1000), 0.5);
  assert.equal(needleAt(1000, 1000), 0);
  assert.equal(heightFor(RING), 100);
  assert.ok(heightFor(0.9) < 90 && heightFor(0.9) > 70);
  assert.equal(heightFor(0), 0);
});

test('hammer-bell: a swing counts where the meter was when pressed; the higher puck takes the round; best of three', () => {
  const { inst, ctx, ended } = run(hammerBell);
  for (let r = 0; r < 3; r++) {
    const s = inst.view();
    assert.equal(s.round, r);
    const top = s.roundAt + PERIODS[r] / 2;
    ctx.advance(Math.max(0, top + 100 - ctx.now()));
    // Player 1 swung right at the top (the press time says so); Player 2 a quarter of the way.
    inst.onInput(0, { type: 'swing', t: top });
    assert.deepEqual(inst.view().heights, inst.view().heights.map((h) => h.slice(0, r)), 'hidden till both swing');
    inst.onInput(0, { type: 'swing', t: top }); // once a round
    inst.onInput(1, { type: 'swing', t: s.roundAt + PERIODS[r] / 8 });
    const v = inst.view();
    assert.equal(v.stage, 'show');
    assert.equal(v.heights[0][r], 100);
    assert.ok(v.heights[1][r] < 30);
    ctx.advance(SHOW_MS);
  }
  assert.deepEqual(ended(), { winner: 0 });
});

test('hammer-bell: no swing in time is a miss; level rounds go to the higher pucks all told', () => {
  const { inst, ctx, ended } = run(hammerBell);
  // Round 1: nobody swings.
  ctx.advance(ROUND_MS + 1000);
  assert.deepEqual(inst.view().heights, [[0], [0]]);
  assert.equal(inst.view().stage, 'show');
  ctx.advance(SHOW_MS);
  // Round 2: Player 2 rings it. Round 3: Player 1 rings it, Player 2 nearly.
  let s = inst.view();
  ctx.advance(s.roundAt + PERIODS[1] - ctx.now());
  inst.onInput(1, { type: 'swing', t: s.roundAt + PERIODS[1] / 2 });
  inst.onInput(0, { type: 'swing', t: s.roundAt + 10 });
  ctx.advance(SHOW_MS);
  s = inst.view();
  ctx.advance(s.roundAt + PERIODS[2] - ctx.now());
  inst.onInput(0, { type: 'swing', t: s.roundAt + PERIODS[2] / 2 });
  inst.onInput(1, { type: 'swing', t: s.roundAt + PERIODS[2] * 0.45 });
  ctx.advance(SHOW_MS);
  assert.deepEqual(inst.view().wins, [1, 1]);
  assert.equal(ended().winner, 1, 'more height all told');
});

test('hammer-bell: a press time from the future or before the round is not believed', () => {
  const { inst, ctx } = run(hammerBell);
  ctx.advance(900);
  inst.onInput(0, { type: 'swing', t: 999999 });
  inst.onInput(1, { type: 'swing', t: -5 });
  inst.onInput(1, { type: 'wiggle' });
  const v = inst.view();
  assert.equal(v.stage, 'show');
  // Both judged at the time they arrived (900 ms: 300 into a 1400 ms meter).
  assert.equal(v.heights[0][0], heightFor(needleAt(300, PERIODS[0])));
});
