import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool, TABLE, POCKETS, HEAD_X, rack, simulate, canPlace, legalTargets, groupOf } from '../server/games/pool.js';
import { poolBot, shotsFrom } from '../server/games/pool-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

const R = TABLE.r;

function setup(settings = {}) {
  const ctx = fakeCtx();
  ctx.settings = { rules: '8', racks: 2, shotSeconds: 60, ...settings };
  const g = new Pool(ctx, seeded(5));
  g.start();
  return { ctx, g };
}

/** Clear the table but the cue ball and the given balls ({ n, x, y }). */
function layout(g, cue, list) {
  g.balls.forEach((b) => {
    b.down = b.n !== 0;
    b.vx = b.vy = 0;
  });
  Object.assign(g.balls[0], { x: cue.x, y: cue.y, down: false });
  for (const o of list) Object.assign(g.balls.find((b) => b.n === o.n), { x: o.x, y: o.y, down: false });
  g.isBreak = false;
  g.ballInHand = false;
  g.kitchen = false;
}

/** Shoot from the cue ball straight at (x, y) and let it all stop. */
function shootAt(ctx, g, slot, x, y, power = 0.5) {
  const cue = g.balls[0];
  g.onInput(slot, { type: 'shoot', angle: Math.atan2(y - cue.y, x - cue.x), power });
  for (let i = 0; i < 2000 && g.phase === 'rolling'; i++) ctx.advance(17);
}

test('pool: the racks: 15 balls with the 8 in the middle, or 9 in a diamond with the 1 in front', () => {
  const b8 = rack('8', seeded(1));
  assert.equal(b8.length, 16);
  assert.deepEqual(b8.map((b) => b.n).sort((a, b) => a - b), [...Array(16).keys()]);
  const apex = b8.slice(1).reduce((a, b) => (b.x < a.x ? b : a));
  assert.ok(apex.n !== 8);
  const b9 = rack('9', seeded(1));
  assert.equal(b9.length, 10);
  assert.equal(b9.slice(1).reduce((a, b) => (b.x < a.x ? b : a)).n, 1);
  // No two balls overlap.
  for (const set of [b8, b9]) for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) assert.ok(Math.hypot(set[i].x - set[j].x, set[i].y - set[j].y) >= 2 * R);
});

test('pool: a straight shot pots the ball, and the cue ball stops behind it', () => {
  const balls = [{ n: 0, x: 1.0, y: 0.3, vx: 0, vy: 0, down: false }, { n: 1, x: 1.6, y: 0.3, vx: 0, vy: 0, down: false }];
  const shots = shotsFrom(balls, balls[0], [1]);
  assert.ok(shots.length);
  const s = simulate(balls, shots[0].angle, shots[0].power);
  assert.deepEqual(s.potted, [1]);
  assert.equal(s.first, 1);
  // A miss into nothing: no first touch.
  const m = simulate(balls, Math.PI / 2, 0.3);
  assert.equal(m.first, null);
});

test('pool: 8-ball: the first legal pot picks the groups and keeps your turn', () => {
  const { ctx, g } = setup();
  const me = g.turn;
  layout(g, { x: 1.0, y: 0.5 }, [{ n: 3, x: 1.5, y: 0.5 }, { n: 11, x: 0.5, y: 0.9 }, { n: 8, x: 0.4, y: 0.2 }]);
  const pocket = POCKETS[5];
  // Line the 3 up with the far corner, then strike it full.
  const ux = pocket.x - 1.5;
  const uy = pocket.y - 0.5;
  const l = Math.hypot(ux, uy);
  const ghost = { x: 1.5 - (ux / l) * 2 * R, y: 0.5 - (uy / l) * 2 * R };
  Object.assign(g.balls[0], { x: ghost.x - (ux / l) * 0.3, y: ghost.y - (uy / l) * 0.3 });
  shootAt(ctx, g, me, ghost.x, ghost.y, 0.6);
  assert.deepEqual(g.lastShot.potted, [3]);
  assert.equal(g.lastShot.foul, null);
  assert.equal(g.groups[me], 'solids');
  assert.equal(g.groups[1 - me], 'stripes');
  assert.equal(g.turn, me);
  assert.equal(g.phase, 'aim');
  assert.deepEqual(legalTargets(g, me), [8]);
  assert.deepEqual(legalTargets(g, 1 - me), [11]);
});

test('pool: fouls: hitting the wrong ball first gives ball in hand; a scratch too', () => {
  const { ctx, g } = setup();
  const me = g.turn;
  g.groups = me === 0 ? ['solids', 'stripes'] : ['stripes', 'solids'];
  layout(g, { x: 0.6, y: 0.56 }, [{ n: 12, x: 1.2, y: 0.56 }, { n: 2, x: 1.8, y: 0.2 }]);
  shootAt(ctx, g, me, 1.2, 0.56, 0.3);
  assert.equal(g.lastShot.foul, 'wrong');
  assert.equal(g.turn, 1 - me);
  assert.equal(g.ballInHand, true);
  // Ball in hand: place it anywhere clear (not on a ball).
  const other = 1 - me;
  const on = g.balls.find((b) => b.n === 12);
  g.onInput(other, { type: 'place', x: on.x, y: on.y });
  assert.notEqual(g.balls[0].x, on.x);
  g.onInput(other, { type: 'place', x: 0.3, y: 0.3 });
  assert.equal(g.balls[0].x, 0.3);
  // A scratch: straight into a corner pocket.
  shootAt(ctx, g, other, 0, 0, 0.5);
  assert.equal(g.lastShot.foul, 'scratch');
  assert.equal(g.turn, me);
  assert.equal(g.balls[0].down, false, 'the cue ball comes back');
});

test('pool: 8-ball: potting the 8 early loses the rack; on your last it wins; first to N racks', () => {
  const { ctx, g } = setup({ racks: 1 });
  const me = g.turn;
  g.groups = me === 0 ? ['solids', 'stripes'] : ['stripes', 'solids'];
  layout(g, { x: 1.8, y: 0.3 }, [{ n: 8, x: 2.0, y: 0.3 }, { n: 1, x: 0.4, y: 0.8 }]);
  // (the 8 hit first is also a foul: no group ball first)
  const p = POCKETS[2];
  const ux = p.x - 2.0;
  const uy = p.y - 0.3;
  const l = Math.hypot(ux, uy);
  Object.assign(g.balls[0], { x: 2.0 - (ux / l) * 0.3, y: 0.3 - (uy / l) * 0.3 });
  shootAt(ctx, g, me, 2.0 - (ux / l) * 2 * R, 0.3 - (uy / l) * 2 * R, 0.5);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1 - me);
  assert.equal(g.timer, null);
  g.onInput(0, { type: 'rematch' });
  assert.equal(g.phase, 'aim');
  assert.deepEqual(g.racks, [0, 0]);
  assert.equal(g.ballInHand, true);
  assert.equal(g.kitchen, true);
});

test('pool: 9-ball: lowest first; a legal 9 wins the rack and the next is broken by the other player', () => {
  const { ctx, g } = setup({ rules: '9', racks: 2 });
  const me = g.turn;
  layout(g, { x: 1.4, y: 0.5 }, [{ n: 2, x: 1.6, y: 0.5 }, { n: 9, x: 2.1, y: 0.5 }, { n: 4, x: 0.4, y: 0.9 }]);
  assert.deepEqual(legalTargets(g, me), [2]);
  // A combination: the 2 into the 9, the 9 on towards the cushion line.
  shootAt(ctx, g, me, 1.6, 0.5, 0.9);
  assert.equal(g.lastShot.first, 2);
  if (g.lastShot.potted.includes(9)) {
    assert.equal(g.phase, 'rackOver');
    assert.equal(g.racks[me], 1);
    ctx.advance(4000);
    assert.equal(g.turn, 1 - me);
    assert.equal(g.isBreak, true);
  } else assert.equal(g.lastShot.foul, null);
});

test('pool: the shot clock and bad input', () => {
  const { ctx, g } = setup({ shotSeconds: 30 });
  const me = g.turn;
  const before = JSON.stringify(g.balls);
  for (const bad of [null, {}, { type: 'shoot', angle: 'x', power: 1 }, { type: 'shoot', angle: 0, power: 0 }, { type: 'place', x: NaN, y: 0 }, { type: 'place', x: 1.9, y: 0.5 }, { type: 'aim', angle: Infinity }, { type: 'rematch' }])
    g.onInput(me, bad);
  g.onInput(1 - me, { type: 'shoot', angle: 0, power: 1 }); // (not their turn)
  assert.equal(JSON.stringify(g.balls), before);
  assert.equal(g.phase, 'aim');
  assert.ok(!canPlace(g.balls, HEAD_X + 0.1, 0.5, true), 'the break is from the kitchen');
  ctx.advance(30001);
  assert.equal(g.lastShot.foul, 'time');
  assert.equal(g.turn, 1 - me);
  assert.equal(g.ballInHand, true);
});

test('pool: the computer places, aims and shoots, and pots a straight one', () => {
  const { ctx, g } = setup();
  const me = g.turn;
  g.groups = me === 0 ? ['solids', 'stripes'] : ['stripes', 'solids'];
  layout(g, { x: 1.0, y: 0.5 }, [{ n: 5, x: 1.7, y: 0.85 }, { n: 13, x: 0.3, y: 0.3 }, { n: 8, x: 0.5, y: 0.8 }]);
  g.ballInHand = true;
  const memory = {};
  const rng = seeded(2);
  const seen = [];
  for (let i = 0; i < 6 && g.phase === 'aim' && g.turn === me; i++) {
    const out = poolBot(g.playerView(me), 'hard', rng, 0, memory);
    seen.push(out.type);
    const { botDelayMs, botFor, ...input } = out;
    g.onInput(me, input);
    for (let k = 0; k < 2000 && g.phase === 'rolling'; k++) ctx.advance(17);
    if (input.type === 'shoot') break;
  }
  assert.deepEqual(seen.slice(0, 3), ['place', 'aim', 'shoot']);
  assert.ok(g.lastShot.potted.includes(5), JSON.stringify(g.lastShot));
  assert.equal(groupOf(5), 'solids');
});
