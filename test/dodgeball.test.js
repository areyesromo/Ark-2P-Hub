import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Dodgeball, FIELD, TIMING, LIVES, bounds } from '../server/games/dodgeball.js';
import { dodgeballBot } from '../server/games/dodgeball-bot.js';
import { fakeCtx } from './helpers.js';

function setup(settings) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  const game = new Dodgeball(ctx, () => 0.1); // (player 1 gets the ball to start)
  game.start();
  return { ctx, game };
}

const toPlay = (ctx) => ctx.advance(TIMING.countdownMs + 20);
/** Put the ball in `slot`'s hands. */
function give(game, ctx, slot) {
  Object.assign(game.ball, { state: 'held', owner: slot, vx: 0, vy: 0, since: ctx.now() });
}

test('a round starts with the ball loose on one side; walking over it picks it up', () => {
  const { ctx, game } = setup();
  assert.equal(game.hostView().phase, 'countdown');
  assert.equal(game.ball.state, 'loose');
  assert.ok(game.ball.x < FIELD.w / 2, 'on player 1\'s side');
  toPlay(ctx);
  assert.equal(game.hostView().phase, 'play');
  // Walk right, onto the ball.
  game.onInput(0, { type: 'move', x: 1, y: 0 });
  ctx.advance(800);
  assert.equal(game.ball.state, 'held');
  assert.equal(game.ball.owner, 0);
  // Player 2 can't come over the line.
  game.onInput(1, { type: 'move', x: -1, y: 0 });
  ctx.advance(3000);
  assert.ok(game.players[1].x >= bounds(1).x0 - 1e-9);
});

test('a throw that reaches the other player costs them a life and drops on their side', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  give(game, ctx, 0);
  game.players[1].y = game.players[0].y;
  game.onInput(0, { type: 'act' });
  assert.equal(game.ball.state, 'flying');
  assert.ok(game.ball.vx > 0);
  ctx.advance(1500);
  assert.equal(game.lives[1], LIVES - 1);
  assert.equal(game.lives[0], LIVES);
  assert.ok(game.ball.x > FIELD.w / 2, 'it ends up on their side');
  assert.ok(game.hostView().dodgers[1].hurt || game.lives[1] === LIVES - 1);
});

test('the stick bends a throw; a ball you get out of the way of hits the back wall and is dead', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  give(game, ctx, 0);
  game.players[0].y = FIELD.h / 2;
  game.players[1].y = FIELD.h / 2;
  game.onInput(0, { type: 'act', aim: -1 }); // (bent upwards)
  assert.ok(game.ball.vy < 0);
  game.onInput(1, { type: 'move', x: 0, y: 1 });
  ctx.advance(2500);
  assert.equal(game.lives[1], LIVES, 'dodged');
  assert.equal(game.ball.state, 'loose', 'dead: it can\'t hit anyone now');
  assert.ok(game.ball.x > FIELD.w / 2, 'lying in their half, for them to pick up');
});

test('a catch on time costs the thrower a life and keeps the ball; a mistimed one is a hit', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  give(game, ctx, 0);
  game.players[1].y = game.players[0].y;
  game.onInput(0, { type: 'act' });
  const gap = game.players[1].x - game.ball.x - FIELD.playerR - FIELD.ballR;
  ctx.advance(Math.max(0, (gap / Math.abs(game.ball.vx)) * 1000 - 150));
  game.onInput(1, { type: 'act' });
  assert.ok(game.hostView().dodgers[1].catching);
  ctx.advance(400);
  assert.equal(game.lives[0], LIVES - 1, 'the thrower lost a life');
  assert.equal(game.lives[1], LIVES);
  assert.equal(game.ball.state, 'held');
  assert.equal(game.ball.owner, 1);

  // Too early: the catch is over (and can't be tried again straight away) when it arrives.
  ctx.advance(TIMING.hurtMs);
  give(game, ctx, 0);
  game.players[1].y = game.players[0].y;
  game.onInput(1, { type: 'act' });
  ctx.advance(TIMING.catchMs + 50);
  game.onInput(1, { type: 'act' }); // (resting: ignored)
  game.onInput(0, { type: 'act' });
  ctx.advance(1500);
  assert.equal(game.lives[1], LIVES - 1);
});

test('three hits end the round; the match goes to the first to the rounds asked for; rematch', () => {
  const { ctx, game } = setup({ wins: 1, lives: 2 });
  toPlay(ctx);
  for (let i = 0; i < 2; i++) {
    give(game, ctx, 0);
    game.players[1].y = game.players[0].y;
    game.onInput(0, { type: 'act' });
    ctx.advance(TIMING.hurtMs + 600);
  }
  assert.equal(game.hostView().phase, 'roundEnd');
  assert.deepEqual(game.result, { winner: 0, how: 'out' });
  ctx.advance(TIMING.roundEndMs + 50);
  const v = game.hostView();
  assert.equal(v.phase, 'over');
  assert.equal(v.winner, 0);
  game.onInput(1, { type: 'rematch' });
  assert.equal(game.hostView().phase, 'countdown');
  assert.deepEqual(game.scores, [0, 0]);
});

test('time up: more lives wins the round; level lives score nobody; holding too long throws it', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  game.lives = [2, 3];
  // (nobody moves, and the ball lies out of reach: nothing happens till the whistle)
  Object.assign(game.ball, { state: 'loose', x: FIELD.w / 2, y: 1, vx: 0, vy: 0, since: Infinity });
  ctx.advance(TIMING.roundMs);
  assert.equal(game.hostView().phase, 'roundEnd');
  assert.equal(game.result.winner, 1);
  assert.deepEqual(game.scores, [0, 1]);

  const c = setup();
  toPlay(c.ctx);
  Object.assign(c.game.ball, { state: 'loose', x: FIELD.w / 2, y: 1, vx: 0, vy: 0, since: Infinity });
  c.ctx.advance(TIMING.roundMs);
  assert.equal(c.game.result.winner, null);
  assert.deepEqual(c.game.scores, [0, 0]);
  c.ctx.advance(TIMING.roundEndMs + 50);
  assert.equal(c.game.hostView().round, 2, 'on to another round');

  const b = setup();
  toPlay(b.ctx);
  give(b.game, b.ctx, 0);
  b.ctx.advance(TIMING.holdMs + 50);
  assert.notEqual(b.game.ball.state === 'held' && b.game.ball.owner === 0, true, 'it threw itself');
});

test('bad input is ignored', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  const before = JSON.stringify(game.controls);
  game.onInput(0, null);
  game.onInput(5, { type: 'move', x: 1, y: 0 });
  game.onInput(0, { type: 'move', x: 'a', y: 0 });
  game.onInput(0, { type: 'move', x: Infinity, y: 0 });
  assert.equal(JSON.stringify(game.controls), before);
  give(game, ctx, 0);
  game.onInput(0, { type: 'act', aim: 'up' });
  assert.equal(game.ball.state, 'held');
  game.onInput(0, { type: 'move', x: 9, y: -9 });
  assert.deepEqual(game.controls[0], { x: 1, y: -1 });
  game.onInput(0, { type: 'rematch' }); // (not over yet)
  assert.equal(game.hostView().phase, 'play');
});

test('the computer fetches the ball, throws it, and steps out of the way of a throw', () => {
  const { ctx, game } = setup();
  assert.equal(dodgeballBot(game.playerView(0), 'hard'), null, 'not in the countdown');
  toPlay(ctx);
  const fetch = dodgeballBot(game.playerView(0), 'normal', () => 0.5, 0, {});
  assert.equal(fetch.type, 'move');
  assert.ok(fetch.x > 0, 'towards the ball');
  give(game, ctx, 1);
  ctx.advance(3000);
  const memory = {};
  let move = null;
  for (let i = 0; i < 200 && !(move && move.type === 'act'); i++) {
    move = dodgeballBot(game.playerView(1), 'hard', () => 0.5, 0, memory);
    if (move) game.onInput(1, move);
    ctx.advance(33);
  }
  assert.equal(game.ball.state, 'flying');
  assert.equal(game.ball.thrower, 1);
  // Player 1 (easy) sees it coming and moves off its line.
  const dodge = dodgeballBot(game.playerView(0), 'easy', () => 0.5, 0, {});
  assert.equal(dodge.type, 'move');
  assert.equal(dodgeballBot(game.playerView(0), 'silly'), null);
});

test('a ball nobody fetches rolls over to the other side', () => {
  const { ctx, game } = setup();
  toPlay(ctx);
  assert.ok(game.ball.x < FIELD.w / 2);
  ctx.advance(TIMING.stillMs + 4000);
  assert.ok(game.ball.x > FIELD.w / 2, 'over the line');
  assert.equal(game.ball.state, 'loose');
});
