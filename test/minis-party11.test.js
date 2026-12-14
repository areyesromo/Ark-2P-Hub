// Hammer Bell, Shuffleboard, Basket Shot, Paper Plane, Snowball Fight, Lasso, Rhythm Jump and Golf
// Putt Off, driven directly through their api.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeCtx } from './helpers.js';
import { seeded } from './helpers-bots.js';
import { PARTIES } from '../server/games/minis/index.js';
import shuffleboard, { pointsAt, powerFor, PUCKS, THROW_MS as SB_THROW_MS, TABLE } from '../server/games/minis/shuffleboard.js';
import basketShot, { SPOTS as BS_SPOTS, FLIGHT_MS as BS_FLIGHT, NEXT_MS as BS_NEXT, hoopAt, judge } from '../server/games/minis/basket-shot.js';
import paperPlane, { launch as ppLaunch, fly as ppFly, THROW_MS as PP_THROW_MS, AIR as PP_AIR, bandOf as ppBand } from '../server/games/minis/paper-plane.js';
import snowballFight, { WINDUP_MS as SB_WINDUP, FOLLOW_MS as SB_FOLLOW, FLIGHT_MS as SB_FLIGHT, WALL as SB_WALL, HEARTS as SB_HEARTS } from '../server/games/minis/snowball-fight.js';
import lasso, { calfAt, offX, FLIGHT_MS as LS_FLIGHT, RECOIL_MS as LS_RECOIL, NEXT_MS as LS_NEXT, REACH as LS_REACH } from '../server/games/minis/lasso.js';
import rhythmJump, { beatAt, AIR_MS as RJ_AIR, JUDGE_MS as RJ_JUDGE, FIRST_MS as RJ_FIRST, SLOW_MS as RJ_SLOW, FAST_MS as RJ_FAST, HEARTS as RJ_HEARTS } from '../server/games/minis/rhythm-jump.js';
import golfPuttOff, { roll as puttRoll, TEE as GP_TEE, ROLL as GP_ROLL, AIM_MS as GP_AIM, SHOW_MS as GP_SHOW } from '../server/games/minis/golf-putt-off.js';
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

// ---- Shuffleboard ----

/** Slides till everything's still. */
const settle = (inst, ctx) => {
  for (let i = 0; i < 400 && inst.view().phase === 'sliding'; i++) ctx.advance(50);
};

test('shuffleboard: a party minigame; the zones score 7, 8 and 10, nothing short or past the end', () => {
  isParty(shuffleboard);
  assert.equal(pointsAt(5), 0);
  assert.equal(pointsAt(8), 7);
  assert.equal(pointsAt(9), 8);
  assert.equal(pointsAt(9.6), 10);
  assert.equal(pointsAt(10.5), 0);
});

test('shuffleboard: turn about; a straight slide at the right power stops in the 10', () => {
  const { inst, ctx } = run(shuffleboard, 3);
  const first = inst.view().turn;
  inst.onInput(1 - first, { type: 'slide', aim: 0, power: 0.8 }); // not your turn
  assert.equal(inst.view().pucks.length, 0);
  inst.onInput(first, { type: 'slide', aim: 0, power: powerFor(9.6) });
  assert.equal(inst.view().phase, 'sliding');
  inst.onInput(first, { type: 'slide', aim: 0, power: 0.5 }); // one at a time
  settle(inst, ctx);
  const v = inst.view();
  assert.equal(v.pucks.length, 1);
  assert.ok(Math.abs(v.pucks[0].z - 9.6) < 0.05, String(v.pucks[0].z));
  assert.equal(v.scores[first], 10);
  assert.equal(v.turn, 1 - first);
  assert.equal(v.phase, 'aim');
});

test('shuffleboard: too hard drops off the end, too far sideways off the side', () => {
  const { inst, ctx } = run(shuffleboard, 3);
  const a = inst.view().turn;
  inst.onInput(a, { type: 'slide', aim: 0, power: 1 });
  settle(inst, ctx);
  assert.equal(inst.view().pucks.length, 0);
  inst.onInput(1 - a, { type: 'slide', aim: 1, power: 0.9 });
  settle(inst, ctx);
  assert.equal(inst.view().pucks.length, 0);
  for (const bad of [{ aim: 'x', power: 1 }, { aim: 0 }, { aim: NaN, power: 0.5 }]) inst.onInput(a, { type: 'slide', ...bad });
  assert.equal(inst.view().phase, 'aim');
});

test('shuffleboard: a puck knocks another off; all six down and the higher total wins', () => {
  const { inst, ctx, ended } = run(shuffleboard, 3);
  const a = inst.view().turn;
  inst.debugPucks([{ slot: 1 - a, x: 0, z: 9.6 }]);
  inst.onInput(a, { type: 'slide', aim: 0, power: powerFor(11.2) });
  settle(inst, ctx);
  let v = inst.view();
  assert.ok(!v.pucks.some((p) => p.slot === 1 - a && p.z >= 9.25 && p.z < 10), 'knocked out of the 10: ' + JSON.stringify(v.pucks));
  // The rest: player a lands in the 10 each time, the other is short.
  for (let k = 0; k < 2 * PUCKS - 1 && !ended(); k++) {
    v = inst.view();
    const z = v.turn === a ? 9.4 + 0.12 * k : 6;
    inst.onInput(v.turn, { type: 'slide', aim: v.turn === a ? 0.3 * (k % 3 - 1) : 0, power: powerFor(z) });
    settle(inst, ctx);
  }
  assert.ok(ended(), 'over once all six are down');
  assert.equal(ended().winner, a);
});

test('shuffleboard: too slow to slide loses that puck', () => {
  const { inst, ctx } = run(shuffleboard, 3);
  const a = inst.view().turn;
  ctx.advance(SB_THROW_MS + 10);
  const v = inst.view();
  assert.equal(v.slid[a], 1);
  assert.equal(v.turn, 1 - a);
  assert.equal(v.table.half, TABLE.half);
});

// ---- Basket Shot ----

/** Shoots one ball for `slot` at its spot (now) and lets it land. */
function shoot(inst, ctx, slot, power, aim) {
  inst.onInput(slot, { type: 'shoot', power, aim, t: ctx.now() });
  ctx.advance(BS_FLIGHT + 10);
}

test('basket-shot: a party minigame; the right power straight on goes in, off by much misses', () => {
  isParty(basketShot);
  assert.deepEqual(judge(0.6, 0, 0.6, 0), { made: true, how: 'swish' });
  assert.equal(judge(0.64, 0.1, 0.6, 0).how, 'in');
  assert.equal(judge(0.5, 0, 0.6, 0).how, 'short');
  assert.equal(judge(0.7, 0, 0.6, 0).how, 'long');
  assert.equal(judge(0.6, -0.3, 0.6, 0).how, 'left');
  assert.equal(judge(0.6, 0.4, 0.6, 0.2).how, 'right');
});

test('basket-shot: one ball in the air at a time; it lands, scores and steps to the next spot', () => {
  const { inst, ctx } = run(basketShot);
  inst.onInput(0, { type: 'shoot', power: BS_SPOTS[0].need, aim: 0, t: 0 });
  inst.onInput(0, { type: 'shoot', power: 0.1, aim: 0, t: 0 }); // already shooting
  assert.ok(inst.view().players[0].flying.made);
  ctx.advance(BS_FLIGHT + 10);
  let v = inst.view();
  assert.equal(v.players[0].points, 1);
  assert.equal(v.players[0].spot, 1);
  assert.deepEqual(v.players[0].made, [true]);
  shoot(inst, ctx, 0, BS_SPOTS[1].need, 0); // too soon: still walking to the spot
  assert.equal(inst.view().players[0].spot, 1);
  for (const bad of [{ power: 'x', aim: 0 }, { aim: 0 }, { power: NaN, aim: 0 }]) inst.onInput(1, { type: 'shoot', ...bad });
  assert.equal(inst.view().players[1].flying, null);
});

test('basket-shot: the money ball is worth 2, aimed where the hoop will be; all done and the most points wins', () => {
  const { inst, ctx, ended } = run(basketShot);
  for (let i = 0; i < BS_SPOTS.length - 1; i++) {
    shoot(inst, ctx, 0, BS_SPOTS[i].need, 0);
    shoot(inst, ctx, 1, 0.1, 0); // all short
    ctx.advance(BS_NEXT);
  }
  const v = inst.view();
  assert.equal(v.players[0].points, 5);
  assert.notEqual(v.moveAt, null);
  ctx.advance(300);
  const t = ctx.now();
  inst.onInput(0, { type: 'shoot', power: BS_SPOTS[5].need, aim: hoopAt(t + BS_FLIGHT - v.moveAt), t });
  ctx.advance(BS_FLIGHT + 10);
  assert.equal(inst.view().players[0].points, 7);
  shoot(inst, ctx, 1, 0.76, 0.9); // wide of it
  assert.equal(inst.view().players[1].points, 0);
  ctx.advance(BS_NEXT + 10);
  assert.deepEqual(ended(), { winner: 0 });
});

// ---- Paper Plane ----

/** Flies a plane with stick `u` until it lands; how far it got. */
function ppDistance(angle, power, u, winds = [0, 0, 0]) {
  let p = ppLaunch(angle, power);
  for (let t = 0; t < 16 && p.y > 0; t += 0.05) p = ppFly(p, typeof u === 'function' ? u(p) : u, winds, 0.05);
  return p.x;
}

test('paper-plane: a party minigame; harder goes further, a tail wind helps, nose up too long stalls', () => {
  isParty(paperPlane);
  assert.equal(ppBand(0), 0);
  assert.equal(ppBand(4), 1);
  assert.equal(ppBand(9), 2);
  assert.ok(ppDistance(5, 1, 0) > ppDistance(5, 0.4, 0) + 5);
  assert.ok(ppDistance(5, 1, 0, [2, 2, 2]) > ppDistance(5, 1, 0, [-2, -2, -2]) + 5);
  let p = ppLaunch(20, 0.8);
  let stalled = false;
  for (let i = 0; i < 60; i++) { p = ppFly(p, 1, [0, 0, 0], 0.05); stalled ||= p.stall; }
  assert.ok(stalled);
  assert.ok(PP_AIR.stall > 0);
});

test('paper-plane: throw then fly; both down and the furthest wins; a plane not thrown slips out', () => {
  const { inst, ctx, ended } = run(paperPlane, 2);
  inst.onInput(0, { type: 'pitch', dir: 1 }); // not thrown yet
  assert.equal(inst.view().planes[0].u, 0);
  for (const bad of [{ angle: 'x', power: 1 }, { angle: 10 }, { angle: NaN, power: 1 }]) inst.onInput(0, { type: 'throw', ...bad });
  assert.equal(inst.view().planes[0].state, 'aim');
  inst.onInput(0, { type: 'throw', angle: 10, power: 1 });
  assert.equal(inst.view().planes[0].state, 'flying');
  inst.onInput(0, { type: 'pitch', dir: 7 });
  assert.equal(inst.view().planes[0].u, 0);
  inst.onInput(0, { type: 'pitch', dir: -1 });
  assert.equal(inst.view().planes[0].u, -1);
  inst.onInput(0, { type: 'pitch', dir: 0 });
  ctx.advance(PP_THROW_MS + 50);
  assert.notEqual(inst.view().planes[1].state, 'aim');
  for (let i = 0; i < 400 && !ended(); i++) ctx.advance(100);
  const v = inst.view();
  assert.ok(v.planes.every((p) => p.state === 'landed'));
  assert.ok(v.planes[0].x > v.planes[1].x);
  assert.deepEqual(ended(), { winner: 0 });
});

// ---- Snowball Fight ----

test('snowball-fight: a party minigame; throw only once wound up; a ball hits someone standing', () => {
  isParty(snowballFight);
  const { inst, ctx } = run(snowballFight);
  inst.onInput(0, { type: 'throw' }); // ducked
  inst.onInput(0, { type: 'stand', on: true });
  inst.onInput(0, { type: 'throw' }); // not wound up yet
  assert.equal(inst.view().balls.length, 0);
  inst.onInput(1, { type: 'stand', on: true });
  ctx.advance(SB_WINDUP);
  inst.onInput(0, { type: 'throw' });
  assert.equal(inst.view().balls.length, 1);
  inst.onInput(0, { type: 'stand', on: false }); // following through: still up
  assert.equal(inst.view().players[0].up, true);
  inst.onInput(0, { type: 'throw' }); // one at a time
  assert.equal(inst.view().balls.length, 1);
  ctx.advance(SB_FOLLOW + 5);
  assert.equal(inst.view().players[0].up, false);
  ctx.advance(SB_FLIGHT);
  const v = inst.view();
  assert.equal(v.players[1].hearts, SB_HEARTS - 1);
  assert.equal(v.players[0].hits, 1);
  for (const bad of [{ type: 'stand', on: 'yes' }, { type: 'stand' }, { type: 'nope' }]) inst.onInput(1, bad);
  assert.equal(inst.view().players[1].up, true);
});

test('snowball-fight: ducking saves you but chips the wall; with no wall, hiding doesn\'t help', () => {
  const { inst, ctx, ended } = run(snowballFight);
  inst.onInput(0, { type: 'stand', on: true });
  ctx.advance(SB_WINDUP);
  for (let i = 0; i < SB_WALL + SB_HEARTS; i++) {
    inst.onInput(0, { type: 'throw' });
    ctx.advance(SB_FLIGHT + 10);
  }
  const v = inst.view();
  assert.equal(v.players[1].wall, 0);
  assert.equal(v.players[1].hearts, 0);
  assert.equal(v.players[0].hearts, SB_HEARTS);
  ctx.advance(2000);
  assert.deepEqual(ended(), { winner: 0 });
});

// ---- Lasso ----

/** The next time (from `from`) a throw lands with the calf right on the X. */
function lassoTime(v, slot, from) {
  const p = v.players[slot];
  for (let t = from; t < from + 6000; t += 5) if (offX(calfAt(v.calves[p.catches], t + LS_FLIGHT - p.since)) < 0.05) return t;
  throw new Error('no crossing');
}

test('lasso: a party minigame; the calf runs its lap; the X is at the bottom', () => {
  isParty(lasso);
  const c = { lapMs: 2000, phase: 0, w2: 3, phase2: 0, surge: 0 };
  assert.ok(Math.abs(calfAt(c, 500) - Math.PI / 2) < 1e-9);
  assert.ok(offX(Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(offX(Math.PI / 2 + 2 * Math.PI + 0.2) - 0.2) < 1e-9);
  assert.ok(Math.abs(offX(-Math.PI / 2) - Math.PI) < 1e-9);
});

test('lasso: timed right it catches; a miss costs the recoil; three catches wins', () => {
  const { inst, ctx, ended } = run(lasso, 4);
  // A miss: thrown with the calf across the pen.
  let v = inst.view();
  let t = 0;
  while (offX(calfAt(v.calves[0], t + LS_FLIGHT)) < LS_REACH * 2) t += 10;
  ctx.advance(t);
  inst.onInput(0, { type: 'throw', t });
  inst.onInput(0, { type: 'throw', t }); // one loop at a time
  assert.equal(inst.view().players[0].rope.caught, undefined); // (not told till it lands)
  ctx.advance(LS_FLIGHT + 5);
  v = inst.view();
  assert.equal(v.players[0].last.caught, false);
  assert.equal(v.players[0].readyAt, t + LS_FLIGHT + LS_RECOIL);
  inst.onInput(0, { type: 'throw' }); // still coiling
  assert.equal(inst.view().players[0].rope, null);
  inst.onInput(0, { type: 'throw', t: 'soon' });
  for (let k = 0; k < 3; k++) {
    v = inst.view();
    const at = lassoTime(v, 0, Math.max(ctx.now(), v.players[0].readyAt) + 50);
    ctx.advance(at - ctx.now());
    inst.onInput(0, { type: 'throw', t: at });
    ctx.advance(LS_FLIGHT + 5);
    assert.equal(inst.view().players[0].catches, k + 1);
    if (k < 2) assert.equal(inst.view().players[0].since, at + LS_FLIGHT + LS_NEXT);
  }
  ctx.advance(2000);
  assert.deepEqual(ended(), { winner: 0 });
});

// ---- Rhythm Jump ----

test('rhythm-jump: a party minigame; the swings come quicker, down to the fastest', () => {
  isParty(rhythmJump);
  assert.equal(beatAt(0), RJ_FIRST);
  assert.equal(beatAt(1), RJ_FIRST + RJ_SLOW);
  assert.ok(beatAt(2) - beatAt(1) < RJ_SLOW);
  assert.equal(beatAt(201) - beatAt(200), RJ_FAST);
});

test('rhythm-jump: in the air as it passes clears it; too soon trips you; two trips and you\'re out', () => {
  const { inst, ctx, ended } = run(rhythmJump);
  // Swing 0: both clear it (one jump sent late, with when it was pressed).
  ctx.advance(beatAt(0) - 100);
  inst.onInput(0, { type: 'jump', t: ctx.now() });
  inst.onInput(0, { type: 'jump', t: ctx.now() + 50 }); // still in the air
  ctx.advance(50);
  inst.onInput(1, { type: 'jump', t: ctx.now() - 50 });
  ctx.advance(50 + RJ_JUDGE + 5);
  let v = inst.view();
  assert.deepEqual(v.players.map((p) => p.cleared), [1, 1]);
  assert.equal(v.players[0].jumps, 1);
  assert.equal(v.swing, 1);
  inst.onInput(1, { type: 'jump', t: beatAt(0) - 10 }); // back past a judged swing
  assert.equal(inst.view().players[1].jumps, 1);
  // Swing 1: player 0 jumps far too soon, player 1 clears it.
  ctx.advance(beatAt(1) - RJ_AIR - 200 - ctx.now());
  inst.onInput(0, { type: 'jump', t: ctx.now() });
  ctx.advance(200 + RJ_AIR - 60);
  inst.onInput(1, { type: 'jump', t: ctx.now() });
  ctx.advance(beatAt(1) + RJ_JUDGE + 5 - ctx.now());
  v = inst.view();
  assert.equal(v.players[0].hearts, RJ_HEARTS - 1);
  assert.equal(v.players[0].tripAt, beatAt(1));
  assert.equal(v.players[1].hearts, RJ_HEARTS);
  // Swing 2: player 0 doesn't jump at all; player 1 does.
  ctx.advance(beatAt(2) - 100 - ctx.now());
  inst.onInput(1, { type: 'jump', t: ctx.now() });
  ctx.advance(100 + RJ_JUDGE + 5);
  assert.equal(inst.view().players[0].hearts, 0);
  ctx.advance(2000);
  assert.deepEqual(ended(), { winner: 1 });
});

// ---- Golf Putt Off ----

/** A flat-green putt for distance `d` (v² = 2ad, plus a touch so it reaches). */
const flatPower = (d) => Math.sqrt(2 * GP_ROLL.decel * (d + 0.15)) / GP_ROLL.maxSpeed;

test('golf-putt-off: a party minigame; a straight putt on the flat drops; the slope breaks it', () => {
  isParty(golfPuttOff);
  const flat = { cup: [9, 4], slope: [0, 0] };
  const d = 9 - GP_TEE[0];
  assert.equal(puttRoll(flat, 0, flatPower(d)).holed, true);
  const short = puttRoll(flat, 0, flatPower(d - 2));
  assert.equal(short.holed, false);
  assert.ok(Math.abs(short.off - 1.85) < 0.1, String(short.off));
  assert.equal(puttRoll(flat, 0, 1).holed, false); // too quick to drop
  const tilted = puttRoll({ cup: [9, 4], slope: [0, 0.8] }, 0, flatPower(d));
  assert.equal(tilted.holed, false);
  assert.ok(tilted.y > 4.3, String(tilted.y)); // broke downhill
});

test('golf-putt-off: putts hidden till both are in; holed beats near; three holes then the most won', () => {
  const { inst, ctx, ended } = run(golfPuttOff, 5);
  let v = inst.view();
  assert.equal(v.phase, 'aim');
  inst.onInput(0, { type: 'putt', angle: 0, power: 'hard' });
  inst.onInput(0, { type: 'putt', angle: 0 });
  assert.deepEqual(inst.view().putted, [false, false]);
  for (let r = 0; r < 3; r++) {
    v = inst.view();
    assert.equal(v.round, r);
    // Player 0 reads the green (tries putts till one drops); player 1 barely taps it.
    let best = null;
    const straight = Math.atan2(v.hole.cup[1] - GP_TEE[1], v.hole.cup[0] - GP_TEE[0]);
    for (let i = -40; i <= 40 && !best; i++) for (let j = 0; j <= 80 && !best; j++) if (puttRoll(v.hole, straight + i * 0.01, 0.2 + j * 0.01).holed) best = [straight + i * 0.01, 0.2 + j * 0.01];
    assert.ok(best);
    inst.onInput(0, { type: 'putt', angle: best[0], power: best[1] });
    v = inst.view();
    assert.deepEqual(v.putted, [true, false]);
    assert.deepEqual(v.results, [null, null]); // (not shown till both roll)
    inst.onInput(0, { type: 'putt', angle: 0, power: 1 }); // one each
    inst.onInput(1, { type: 'putt', angle: 0, power: 0.1 });
    v = inst.view();
    assert.equal(v.phase, 'rolling');
    assert.equal(v.results[0].holed, true);
    assert.equal(v.roundWinner, 0);
    ctx.advance(9000 + GP_SHOW);
  }
  assert.deepEqual(inst.view().wins, [3, 0]);
  ctx.advance(2000);
  assert.deepEqual(ended(), { winner: 0 });
});

test('golf-putt-off: not putted in time rolls a feeble one', () => {
  const { inst, ctx } = run(golfPuttOff, 6);
  inst.onInput(0, { type: 'putt', angle: 0, power: 0.5 });
  ctx.advance(GP_AIM + 10);
  const v = inst.view();
  assert.equal(v.phase, 'rolling');
  assert.ok(v.results[1].x < GP_TEE[0] + 1.5);
});
