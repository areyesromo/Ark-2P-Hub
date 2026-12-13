/**
 * The computer player for Worm Artillery (see `bot` in index.js). On its turn it tries shots with the
 * same physics the game uses (worm-artillery-world.js), scores each by the damage it does to your worms
 * (a knock-out counts extra) less the damage to its own, then picks its weapon, aims and fires.
 *   easy:   tries a coarse spread of bazooka and grenade shots, only half minds the wind, and its hand shakes.
 *   normal: a finer spread with every weapon, minds the wind, and a smaller shake.
 *   hard:   a fine spread, then fine-tunes the best one with a steady hand; with no good shot from where it stands it
 *           walks a few steps either way to find one.
 */
import { W, WEAPONS, fromRuns, solid, restY, flight, blast, damageAt } from './worm-artillery-world.js';
import { FALL_SAFE } from './worm-artillery.js';

const LEVELS = {
  easy: { angle: 12, power: 15, weapons: ['bazooka', 'grenade'], wind: 0.5, shake: [7, 9], walk: false },
  normal: { angle: 6, power: 8, weapons: ['bazooka', 'grenade', 'shotgun', 'dynamite'], wind: 1, shake: [3, 5], walk: false },
  hard: { angle: 3, power: 5, weapons: ['bazooka', 'grenade', 'shotgun', 'dynamite'], wind: 1, shake: [1, 2], walk: true },
};

/** Where a worm at x would stand after walking n steps one way (the game's rule), or null if it can't. */
function walked(grid, x, y, dir, n, water) {
  for (let k = 0; k < n; k++) {
    const nx = x + dir;
    if (nx < 1 || nx > W - 2) return null;
    let ny = y;
    while (solid(grid, nx, ny) && ny > y - 3) ny--;
    if (solid(grid, nx, ny) || solid(grid, nx, ny - 2)) return null;
    const rest = restY(grid, nx, ny, water);
    if (!Number.isFinite(rest) || rest - ny > FALL_SAFE) return null;
    x = nx;
    y = rest;
  }
  return { x, y };
}

/** How good a shot is: damage to the other team (a knock-out counts 30 more), less 1.5× its own team's. */
function score(view, worms, me, res, weapon) {
  if (!res.boom || res.x < -50) return res.splash ? -1 : -2;
  const dmg = damageAt(worms, res.x, res.y, weapon);
  if (weapon === 'shotgun' && res.worm >= 0) dmg[res.worm] = Math.max(dmg[res.worm], WEAPONS.shotgun.dmg);
  let s = 0;
  worms.forEach((w, i) => {
    if (!w.alive || !dmg[i]) return;
    const d = Math.min(dmg[i], w.hp);
    if (w.team === me.team) s -= 1.5 * d + (dmg[i] >= w.hp ? 40 : 0);
    else s += d + (dmg[i] >= w.hp ? 30 : 0);
  });
  return s;
}

/** The best shot from (x, y): { score, weapon, angle, power }. */
function bestShot(view, grid, worms, i, x, y, cfg) {
  const me = worms[i];
  const at = worms.map((w, k) => (k === i ? { ...w, x, y } : w));
  const wind = view.wind * cfg.wind;
  let best = { score: -Infinity, weapon: 'bazooka', angle: me.face > 0 ? 45 : 135, power: 60 };
  const tryShot = (weapon, angle, power) => {
    const res = weapon === 'shotgun'
      ? blast(grid, at, i, x, y - 2, angle)
      : flight(grid, at, i, x, y - 2, angle, power, weapon, wind, view.water);
    const s = score(view, at, me, res, weapon) - (weapon === 'dynamite' ? 12 : 0); // save the dynamite for a big hit
    if (s > best.score) best = { score: s, weapon, angle, power };
  };
  for (const weapon of cfg.weapons) {
    if (view.uses[me.team][weapon] === 0) continue;
    for (let angle = 0; angle <= 180; angle += cfg.angle) {
      if (weapon === 'shotgun') { tryShot(weapon, angle, 100); continue; }
      for (let power = 20; power <= 100; power += cfg.power) tryShot(weapon, angle, power);
    }
  }
  if (cfg.angle <= 3 && best.weapon !== 'shotgun') {
    const b = best;
    for (let da = -2; da <= 2; da++) {
      for (let dp = -4; dp <= 4; dp++) {
        const angle = b.angle + da;
        const power = b.power + dp;
        if (angle >= 0 && angle <= 180 && power >= 10 && power <= 100) tryShot(b.weapon, angle, power);
      }
    }
  }
  return best;
}

function plan(view, memory, cfg, rng) {
  if (memory.ground !== view.ground) {
    memory.ground = view.ground;
    memory.grid = fromRuns(view.terrain);
  }
  const grid = memory.grid;
  const i = view.current;
  const me = view.worms[i];
  let best = { ...bestShot(view, grid, view.worms, i, me.x, me.y, cfg), x: me.x };
  if (cfg.walk && best.score < 20) {
    for (const dir of [-1, 1]) {
      for (const n of [8, 16, 24]) {
        if (n > view.steps) break;
        const to = walked(grid, me.x, me.y, dir, n, view.water);
        if (!to) break;
        const shot = bestShot(view, grid, view.worms, i, to.x, to.y, cfg);
        if (shot.score > best.score + 5) best = { ...shot, x: to.x };
      }
    }
  }
  // No hit from anywhere it looked: head for the nearest worm of the other team and look again there.
  if (best.score <= 0 && !memory.walked) {
    const foes = view.worms.filter((w) => w.alive && w.team !== me.team);
    const near = foes.reduce((a, w) => (Math.abs(w.x - me.x) < Math.abs(a.x - me.x) ? w : a), foes[0]);
    const dir = near.x > me.x ? 1 : -1;
    let to = null;
    for (let n = Math.min(view.steps, Math.abs(near.x - me.x) - 10); n >= 4 && !to; n -= 4) to = walked(grid, me.x, me.y, dir, n, view.water);
    if (to) return { key: `${view.turnNo}:${i}`, x: to.x, replan: true, calls: 0, far: Math.abs(to.x - me.x) };
  }
  const [sa, sp] = cfg.shake;
  const shake = (n) => Math.round((rng() * 2 - 1) * n);
  return {
    key: `${view.turnNo}:${i}`,
    x: best.x,
    weapon: best.weapon,
    angle: Math.max(0, Math.min(180, best.angle + shake(sa))),
    power: Math.max(10, Math.min(100, best.power + shake(sp))),
    calls: 0,
    far: Math.abs(best.x - me.x),
  };
}

export function wormArtilleryBot(view, level, rng, retries, memory) {
  if (view.phase !== 'aim' || view.turn !== view.you) return null;
  const cfg = LEVELS[level];
  if (!cfg) return null;
  const key = `${view.turnNo}:${view.current}`;
  if (!memory.plan || memory.plan.key !== key) {
    memory.walked = false;
    memory.plan = plan(view, memory, cfg, rng);
  }
  let p = memory.plan;
  const me = view.worms[view.current];
  // Walk there first (giving up if the steps get it nowhere).
  if (p.x !== me.x && view.steps > 0 && p.calls++ < p.far * 3 + 6) {
    return { type: 'walk', dir: p.x > me.x ? 1 : -1, botDelayMs: 140 };
  }
  if (p.replan) {
    memory.walked = true;
    p = memory.plan = plan(view, memory, { ...cfg, walk: false }, rng);
  }
  if (view.weapon !== p.weapon) return { type: 'weapon', w: p.weapon, botDelayMs: 500 };
  if (view.angle !== p.angle || view.power !== p.power) return { type: 'aim', angle: p.angle, power: p.power, botDelayMs: 900 };
  return { type: 'fire', botDelayMs: 600 };
}
