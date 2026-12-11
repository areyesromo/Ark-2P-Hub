import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LanderDuel, LANDER, SAFE, TIMING, WORLDS, groundAt } from '../server/games/lander-duel.js';
import { landerDuelBot } from '../server/games/lander-duel-bot.js';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';

function setup(rng = seeded(7), settings) {
  const ctx = fakeCtx();
  if (settings) ctx.settings = settings;
  let game = null;
  // As the room does: every update builds every view.
  const update = ctx.update.bind(ctx);
  ctx.update = () => {
    if (game) [game.hostView(), game.playerView(0), game.playerView(1)];
    update();
  };
  game = new LanderDuel(ctx, rng);
  game.start();
  return { ctx, game };
}

const play = (ctx) => ctx.advance(TIMING.countdownMs + 20);

/** Puts a lander just over the ground at x, moving as given (calm air). */
function hover(game, slot, x, over) {
  game.windBase = 0;
  game.world = { ...game.world, g: 0, wind: 0 };
  Object.assign(game.landers[slot], { x, y: groundAt(game.ground, x) - LANDER.r - 0.02, vx: 0, vy: 0, angle: 0, ...over });
}

test('both landers start at the same spot, then fall once the countdown ends', () => {
  const { ctx, game } = setup();
  assert.equal(game.phase, 'countdown');
  const [a, b] = game.landers;
  assert.deepEqual([a.x, a.y], [b.x, b.y]);
  const y0 = a.y;
  ctx.advance(1000);
  assert.equal(a.y, y0, 'held still in the countdown');
  play(ctx);
  ctx.advance(500);
  assert.equal(game.phase, 'play');
  assert.ok(a.y > y0 && b.y > y0, 'gravity pulls them down');
});

test('the pad is flat and away from the start', () => {
  for (let s = 1; s <= 20; s++) {
    const { game } = setup(seeded(s));
    for (let x = game.padX - game.padHalf + 0.01; x <= game.padX + game.padHalf - 0.01; x += 0.1) assert.ok(Math.abs(groundAt(game.ground, x) - game.padY) < 1e-6);
    assert.ok(Math.abs(game.landers[0].x - game.padX) > 2);
  }
});

test('turning tilts the lander; the engine pushes the way it faces and burns fuel', () => {
  const { ctx, game } = setup();
  play(ctx);
  game.windBase = 0;
  game.world = { ...game.world, wind: 0 };
  game.onInput(0, { type: 'controls', turn: 1, thrust: false });
  ctx.advance(200);
  assert.ok(game.landers[0].angle > 0.3);
  assert.equal(game.landers[1].angle, 0);
  const vx = game.landers[0].vx;
  game.onInput(0, { type: 'controls', turn: 0, thrust: true });
  ctx.advance(500);
  assert.ok(game.landers[0].vx > vx + 0.5, 'tilted right, it pushes right');
  assert.ok(game.landers[0].fuel < LANDER.fuel - 2);
  assert.equal(game.landers[1].fuel, LANDER.fuel);
});

test('no fuel, no thrust', () => {
  const { ctx, game } = setup();
  play(ctx);
  game.landers[0].fuel = 0;
  const vy = game.landers[0].vy;
  game.onInput(0, { type: 'controls', turn: 0, thrust: true });
  ctx.advance(300);
  assert.ok(game.landers[0].vy > vy);
  assert.equal(game.landers[0].thrust, false);
});

test('a soft, upright touchdown on the pad lands and scores 100 plus fuel', () => {
  const { ctx, game } = setup();
  play(ctx);
  hover(game, 0, game.padX, { vy: 0.5, fuel: 60 });
  ctx.advance(100);
  const l = game.landers[0];
  assert.equal(l.state, 'landed');
  assert.equal(l.score, 160);
});

test('too fast, too tilted, sliding or off the pad: a crash', () => {
  const cases = [
    (g) => ({ x: g.padX, over: { vy: SAFE.vy + 0.5 } }),
    (g) => ({ x: g.padX, over: { vy: 0.3, angle: SAFE.tilt + 0.2 } }),
    (g) => ({ x: g.padX, over: { vy: 0.3, vx: SAFE.vx + 0.3 } }),
    (g) => ({ x: g.padX < 8 ? g.padX + g.padHalf + 1.5 : g.padX - g.padHalf - 1.5, over: { vy: 0.3 } }),
  ];
  for (const c of cases) {
    const { ctx, game } = setup();
    play(ctx);
    const { x, over } = c(game);
    hover(game, 0, x, over);
    ctx.advance(100);
    assert.equal(game.landers[0].state, 'crashed', JSON.stringify(over));
    assert.equal(game.landers[0].score, 0);
  }
});

test('the higher score takes the round; then a new world', () => {
  const { ctx, game } = setup();
  play(ctx);
  const world = game.world.name;
  hover(game, 0, game.padX, { vy: 0.3, fuel: 30 });
  hover(game, 1, game.padX, { vy: 0.3, fuel: 50 });
  ctx.advance(100);
  assert.equal(game.phase, 'roundEnd');
  assert.deepEqual(game.result, { winner: 1, scores: [130, 150] });
  assert.deepEqual(game.wins, [0, 1]);
  ctx.advance(TIMING.roundEndMs + 50);
  assert.equal(game.phase, 'countdown');
  assert.equal(game.round, 2);
  assert.notEqual(game.world.name, world);
  assert.ok(game.landers.every((l) => l.state === 'flying' && l.fuel === LANDER.fuel));
});

test('both crash: nobody takes it; still flying at time-up counts as nothing', () => {
  const { ctx, game } = setup();
  play(ctx);
  hover(game, 0, game.padX, { vy: 3 });
  hover(game, 1, game.padX, { vy: 3 });
  ctx.advance(100);
  assert.deepEqual(game.result, { winner: null, scores: [0, 0] });
  ctx.advance(TIMING.roundEndMs + 50);
  play(ctx);
  hover(game, 0, game.padX, { vy: 0.3 });
  game.landers[1].y = -50; // (far up, falling a long way)
  ctx.advance(TIMING.roundMs);
  assert.equal(game.landers[1].state, 'lost');
  assert.equal(game.result.winner, 0);
});

test('first to the setting wins; rematch starts over; bad input is ignored', () => {
  const { ctx, game } = setup(seeded(3), { wins: 2 });
  for (let r = 0; r < 2; r++) {
    play(ctx);
    hover(game, 0, game.padX, { vy: 0.3 });
    hover(game, 1, game.padX, { vy: 3 });
    ctx.advance(100);
    if (r === 0) ctx.advance(TIMING.roundEndMs + 50);
  }
  assert.equal(game.phase, 'over');
  assert.equal(game.winner, 0);
  for (const bad of [null, {}, { type: 'controls' }, { type: 'controls', turn: 'x', thrust: true }, { type: 'controls', turn: 1, thrust: 1 }, { type: 'controls', turn: NaN, thrust: true }]) {
    game.onInput(0, bad);
  }
  game.onInput(5, { type: 'rematch' });
  assert.equal(game.phase, 'over');
  game.onInput(1, { type: 'rematch' });
  assert.equal(game.phase, 'countdown');
  assert.deepEqual(game.wins, [0, 0]);
  game.onInput(0, { type: 'controls', turn: 7, thrust: true });
  assert.deepEqual(game.controls[0], { turn: 1, thrust: true });
});

test('every world has its gravity and wind; the phone sees its own gauges', () => {
  assert.ok(WORLDS.every((w) => w.g > 0 && w.wind >= 0));
  const { ctx, game } = setup();
  play(ctx);
  const v = game.playerView(1);
  assert.equal(v.you, 1);
  assert.equal(v.me.fuel, LANDER.fuel);
  assert.equal(v.landers, undefined);
  assert.ok(game.hostView().ground.length > 10);
});

test('the computer lands a calm moon (each level)', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    let landed = 0;
    for (let s = 1; s <= 4; s++) {
      const { ctx, game } = setup(seeded(s));
      game.world = { name: 'The Moon', g: 0.9, wind: 0 };
      game.windBase = 0;
      const mem = {};
      const seen = []; // (it sees the game a reaction late, as the room's Sight shows it)
      for (let t = 0; t < 40000 && game.phase !== 'roundEnd'; t += 16) {
        seen.push({ t, v: game.botView(0) });
        while (seen[1] && seen[1].t <= t - 270) seen.shift();
        const m = landerDuelBot(seen[0].v, level, seeded(t), 0, mem);
        if (m) game.onInput(0, m);
        ctx.advance(16);
        if (game.landers[0].state !== 'flying') break;
      }
      if (game.landers[0].state === 'landed') landed++;
    }
    assert.ok(landed >= 3, level + ' landed ' + landed + ' of 4');
  }
});
