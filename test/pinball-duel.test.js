import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PinballDuel, TABLE, PHYSICS, TIMING } from '../server/games/pinball-duel.js';
import { pinballDuelBot } from '../server/games/pinball-duel-bot.js';
import { fakeCtx } from './helpers.js';

function setup(settings) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new PinballDuel(ctx, () => 0.1); // (the first ball rolls to player 1)
  game.start();
  return { ctx, game };
}

const toPlay = (ctx) => ctx.advance(TIMING.countdownMs + 20);
/** Where a ball sits just above the middle of `slot`'s flipper `i`, at rest. */
function onFlipper(slot, i) {
  const f = TABLE.ends[slot].flippers[i];
  const mid = { x: f.pivot.x + Math.cos(f.rest) * TABLE.flipperLen * 0.6, y: f.pivot.y + Math.sin(f.rest) * TABLE.flipperLen * 0.6 };
  // (out from the flipper, on the table's side of it: away from the drain)
  const n = { x: -Math.sin(f.rest), y: Math.cos(f.rest) };
  const side = slot === 0 ? Math.sign(n.x) || 1 : -(Math.sign(n.x) || 1);
  const off = TABLE.ballR + TABLE.flipperR + 0.02;
  return { x: mid.x + n.x * side * off, y: mid.y + n.y * side * off };
}

test('the first ball rolls down to one end; past the flippers it is a point to the other player', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  assert.equal(game.hostView().phase, 'play');
  assert.ok(game.ball.vx < 0, 'towards player 1');
  for (let k = 0; k < 200 && game.scores[1] === 0; k++) ctx.advance(50); // (nobody flips)
  assert.deepEqual(game.scores, [0, 1]);
  assert.equal(game.hostView().phase, 'serve');
  assert.equal(game.serveTo, 0, 'the next ball goes to the one who let it in');
  ctx.advance(TIMING.serveMs + 20);
  assert.ok(game.ball && game.ball.vx < 0);
});

test('flippers swing up while held, drop when let go, and tire after a few seconds', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  const left = TABLE.ends[0].flippers[0];
  game.onInput(0, { type: 'flip', side: 'left', down: true });
  ctx.advance(200);
  assert.ok(Math.abs(game.flippers[0][0].angle - left.up) < 1e-6, 'up');
  assert.ok(Math.abs(game.flippers[0][1].angle - TABLE.ends[0].flippers[1].rest) < 1e-6, 'the other stays down');
  ctx.advance(PHYSICS.holdMs);
  assert.equal(game.flippers[0][0].held, false, 'dropped on its own');
  assert.ok(Math.abs(game.flippers[0][0].angle - left.rest) < 1e-6);
  game.onInput(1, { type: 'flip', side: 'both', down: true });
  ctx.advance(200);
  assert.ok(game.flippers[1].every((f) => f.held));
  game.onInput(1, { type: 'flip', side: 'both', down: false });
  ctx.advance(200);
  game.onInput(0, { type: 'flippers', left: false, right: true }); // (a controller: both buttons at once)
  assert.deepEqual(game.flippers[0].map((f) => f.held), [false, true]);
  game.onInput(0, { type: 'flippers', left: 1, right: false }); // (not booleans: ignored)
  assert.deepEqual(game.flippers[0].map((f) => f.held), [false, true]);
  game.onInput(0, { type: 'flippers', left: false, right: false });
  assert.ok(game.flippers[1].every((f, i) => Math.abs(f.angle - TABLE.ends[1].flippers[i].rest) < 1e-6));
});

test('a flip sends a ball on the flipper back up the table, into the other half', () => {
  for (const slot of [0, 1]) {
    for (const i of [0, 1]) {
      const { ctx, game } = setup();
      toPlay(ctx);
      Object.assign(game.ball, onFlipper(slot, i), { vx: 0, vy: 0 });
      game.onInput(slot, { type: 'flip', side: i === 0 ? 'left' : 'right', down: true });
      ctx.advance(50);
      const up = slot === 0 ? game.ball.vx > 5 : game.ball.vx < -5;
      assert.ok(up, 'player ' + (slot + 1) + ' flipper ' + i + ': vx ' + game.ball.vx);
      assert.ok(game.hits >= 1);
      game.onInput(slot, { type: 'flip', side: 'both', down: false });
      // It gets over the top into the other half (or off a bumper) before it's back.
      let crossed = false;
      for (let k = 0; k < 60 && game.ball; k++) {
        ctx.advance(25);
        if (game.ball && (slot === 0 ? game.ball.x > TABLE.w / 2 : game.ball.x < TABLE.w / 2)) crossed = true;
      }
      assert.ok(crossed || game.scores[slot] === 1, 'over the top');
    }
  }
});

test('a bumper kicks the ball away; a ball at rest gets a nudge', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  const bp = TABLE.bumpers[0];
  Object.assign(game.ball, { x: bp.x, y: bp.y + bp.r + TABLE.ballR + 0.3, vx: 0, vy: -3 });
  ctx.advance(150);
  assert.ok(Math.hypot(game.ball.vx, game.ball.vy) >= PHYSICS.bumperKick * 0.8);
  assert.ok(game.ball.vy > 0, 'bounced back');
  // Pinned still against a held flipper's corner: after a moment the table nudges it out.
  game.onInput(0, { type: 'flip', side: 'left', down: true });
  const s = game;
  s.stillFor = 0;
  const pinned = { x: 2.3, y: 2.6 };
  let moved = false;
  for (let k = 0; k < 120; k++) {
    if (k < 1) Object.assign(s.ball, pinned, { vx: 0, vy: 0 });
    ctx.advance(25);
    if (!s.ball || Math.hypot(s.ball.x - pinned.x, s.ball.y - pinned.y) > 2) { moved = true; break; }
  }
  assert.ok(moved);
});

test('first to the points asked for wins; rematch starts again', () => {
  const { ctx, game } = setup({ wins: 2 });
  toPlay(ctx);
  ctx.advance(8000);
  ctx.advance(TIMING.serveMs + 8000);
  const v = game.hostView();
  assert.equal(v.phase, 'over');
  assert.equal(v.winner, 1);
  assert.equal(v.ball, null);
  game.onInput(0, { type: 'flip', side: 'left', down: true }); // (ignored when it's over)
  assert.equal(game.flippers[0][0].held, false);
  game.onInput(0, { type: 'rematch' });
  assert.equal(game.hostView().phase, 'countdown');
  assert.deepEqual(game.scores, [0, 0]);
});

test('bad input is ignored', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  game.onInput(0, null);
  game.onInput(3, { type: 'flip', side: 'left', down: true });
  game.onInput(0, { type: 'flip', side: 'middle', down: true });
  game.onInput(0, { type: 'flip', side: 'left', down: 'yes' });
  game.onInput(0, { type: 'rematch' });
  assert.ok(game.flippers.every((p) => p.every((f) => !f.held)));
  assert.equal(game.hostView().phase, 'play');
});

test('the computer flips as the ball comes onto its flipper, and lets go after', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  assert.equal(pinballDuelBot(game.playerView(0), 'silly'), null);
  const at = onFlipper(0, 0);
  Object.assign(game.ball, { x: at.x + 0.6, y: at.y - 0.5, vx: -4, vy: 2 });
  const move = pinballDuelBot(game.playerView(0), 'hard', () => 0.5, 0, {});
  assert.deepEqual(move, { type: 'flip', side: 'left', down: true });
  game.onInput(0, move);
  ctx.advance(60);
  // Ball gone up the table: it lets go.
  Object.assign(game.ball, { x: 10, y: 4, vx: 8, vy: 0 });
  assert.deepEqual(pinballDuelBot(game.playerView(0), 'hard', () => 0.5, 0, {}), { type: 'flip', side: 'left', down: false });
  // Nothing to do with the ball at the far end.
  game.onInput(0, { type: 'flip', side: 'left', down: false });
  assert.equal(pinballDuelBot(game.playerView(0), 'hard', () => 0.5, 0, {}), null);
});
