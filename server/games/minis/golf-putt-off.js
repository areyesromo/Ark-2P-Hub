// Golf Putt Off: one green, one cup, one putt each, both at once (each on your own copy of the green).
// The green slopes, a new way each round, and the ball breaks with it: read the arrows and aim off.
// Holed beats not; otherwise nearer the cup takes the round (both holed, or the same distance: no
// one does). Three rounds: most rounds wins, then the nearer putts all told, else a draw.
//
// Both putts roll together once both are in (or the clock runs out), so neither sees the other's
// first.
export const GREEN = { w: 12, h: 8 };
export const TEE = [2, 4];
export const CUP_R = 0.3;
export const ROLL = { maxSpeed: 8, decel: 2.4, stop: 0.05, capture: 2.2, dt: 0.01, maxS: 8 };
export const ROUNDS = 3;
export const AIM_MS = 15000;
export const SHOW_MS = 2500; // the result, before the next round
const PATH_EVERY = 5; // a point on the path every this many steps (50 ms)

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * A putt rolled out on `hole` ({ cup: [x, y], slope: [gx, gy] }): where it stops, whether it
 * dropped, how far from the cup, and its path (for the screens). Off the edge of the green: it stops
 * at the fringe.
 */
export function roll(hole, angle, power) {
  let x = TEE[0];
  let y = TEE[1];
  const v0 = clamp(power, 0, 1) * ROLL.maxSpeed;
  let vx = Math.cos(angle) * v0;
  let vy = Math.sin(angle) * v0;
  const path = [[x, y]];
  let holed = false;
  let n = 0;
  for (let t = 0; t < ROLL.maxS; t += ROLL.dt) {
    const sp = Math.hypot(vx, vy);
    if (sp < ROLL.stop) break;
    // Rolling friction against the way it's going, and the slope pulling it downhill.
    vx += (-ROLL.decel * (vx / sp) + hole.slope[0]) * ROLL.dt;
    vy += (-ROLL.decel * (vy / sp) + hole.slope[1]) * ROLL.dt;
    x += vx * ROLL.dt;
    y += vy * ROLL.dt;
    if (Math.hypot(x - hole.cup[0], y - hole.cup[1]) < CUP_R && Math.hypot(vx, vy) < ROLL.capture) {
      [x, y] = hole.cup;
      holed = true;
      path.push([x, y]);
      break;
    }
    if (x < 0 || y < 0 || x > GREEN.w || y > GREEN.h) {
      x = clamp(x, 0, GREEN.w);
      y = clamp(y, 0, GREEN.h);
      path.push([x, y]);
      break;
    }
    if (++n % PATH_EVERY === 0) path.push([r2(x), r2(y)]);
  }
  if (!holed && path[path.length - 1][0] !== x) path.push([r2(x), r2(y)]);
  return { x: r2(x), y: r2(y), holed, off: holed ? 0 : r2(Math.hypot(x - hole.cup[0], y - hole.cup[1])), path };
}

export default {
  id: 'golf-putt-off', kind: 'party', look: '2d', name: 'Golf Putt Off', order: 'SINK THE PUTT!', howTo: 'Pull back from the ball and let go to putt. The green slopes (follow the arrows): aim off and let it break. Holed or nearest wins the round (controller: stick aims, hold A)', durationMs: 75000,
  create(api) {
    const holes = [];
    for (let i = 0; i < ROUNDS; i++) {
      const a = api.rng() * 2 * Math.PI;
      const g = 0.35 + api.rng() * 0.65;
      holes.push({ cup: [r2(8 + api.rng() * 2.5), r2(2.2 + api.rng() * 3.6)], slope: [r2(Math.cos(a) * g), r2(Math.sin(a) * g)] });
    }
    let round = 0;
    let phase = 'aim';
    let phaseAt = 0;
    let putts = [null, null];
    let results = [null, null];
    const wins = [0, 0];
    const offs = [0, 0];
    let roundWinner = null;
    let timer = null;
    let done = false;

    function go(next, ms, fn) {
      phase = next;
      phaseAt = api.elapsed();
      api.clearTimeout(timer);
      timer = ms === null ? null : api.setTimeout(fn, ms);
      api.update();
    }

    function startRound() {
      putts = [null, null];
      results = [null, null];
      roundWinner = null;
      go('aim', AIM_MS, rollThem);
    }

    function rollThem() {
      // (not putted in time: a feeble one straight ahead)
      results = putts.map((p) => roll(holes[round], p ? p.angle : 0, p ? p.power : 0.15));
      const [a, b] = results;
      if (a.holed !== b.holed) roundWinner = a.holed ? 0 : 1;
      else if (!a.holed && a.off !== b.off) roundWinner = a.off < b.off ? 0 : 1;
      else roundWinner = null;
      const longest = Math.max(a.path.length, b.path.length) * PATH_EVERY * ROLL.dt * 1000;
      go('rolling', longest + 300, scoreRound);
    }

    function scoreRound() {
      if (roundWinner !== null) wins[roundWinner]++;
      results.forEach((r, slot) => { offs[slot] += r.off; });
      go('result', SHOW_MS, () => {
        round++;
        if (round < ROUNDS) return startRound();
        finish();
      });
    }

    function finish() {
      if (done) return;
      done = true;
      api.clearTimeout(timer);
      let winner = null;
      if (wins[0] !== wins[1]) winner = wins[0] > wins[1] ? 0 : 1;
      else if (Math.round(offs[0] * 100) !== Math.round(offs[1] * 100)) winner = offs[0] < offs[1] ? 0 : 1;
      phase = 'over';
      api.update();
      api.setTimeout(() => api.end({ winner }), 1200);
    }

    return {
      start() { startRound(); },
      onInput(slot, input) {
        if (done || (slot !== 0 && slot !== 1) || input.type !== 'putt' || phase !== 'aim' || putts[slot]) return;
        if (!num(input.angle) || !num(input.power)) return;
        putts[slot] = { angle: input.angle, power: clamp(input.power, 0, 1) };
        if (putts[0] && putts[1]) rollThem();
        else api.update();
      },
      onTimeUp() { finish(); },
      view: () => ({
        green: GREEN, tee: TEE, cupR: CUP_R, rounds: ROUNDS, round, phase, phaseAt, aimMs: AIM_MS,
        hole: holes[Math.min(round, ROUNDS - 1)], wins, roundWinner: phase === 'aim' ? null : roundWinner,
        putted: putts.map((p) => !!p),
        // (the rolls only once both are rolling)
        results: phase === 'aim' ? [null, null] : results.map((r) => r && { x: r.x, y: r.y, holed: r.holed, off: r.off, path: r.path }),
      }),
    };
  },
};
