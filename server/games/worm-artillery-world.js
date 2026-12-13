// Worm Artillery's world: a side-on island of breakable ground on a grid of cells, and the physics
// that the game and its computer player share. Everything is worked out in cells (W × H, y down)
// and seconds; the screens scale it. A worm stands on the empty cell just above solid ground.

export const W = 200;
export const H = 100;
export const WATER = 92; // rows from here down are sea
export const G = 45; // gravity, cells/s²
export const DT = 1 / 60;
export const MAX_SPEED = 72; // a full-power shot, cells/s
export const WIND_PUSH = 22; // the strongest wind's push on a bazooka shell, cells/s²
export const HIT_R = 2.2; // how close a shell must pass a worm to hit it

export const WEAPONS = {
  bazooka: { name: 'Bazooka', r: 7, dmg: 45, wind: true },
  grenade: { name: 'Grenade', r: 7, dmg: 45, fuse: 3, bounce: 0.45 },
  shotgun: { name: 'Shotgun', r: 2, dmg: 25, range: 90 },
  dynamite: { name: 'Dynamite', r: 11, dmg: 70, fuse: 3, bounce: 0.15, uses: 1 },
};
export const WEAPON_LIST = Object.keys(WEAPONS);

/** A fresh island: rolling hills from a few waves, a lake or two of sky carved in, sea all round. */
export function makeIsland(rng) {
  const grid = new Array(W * H).fill(0);
  const waves = [0, 1, 2].map((k) => ({ f: (k + 1) * (0.018 + rng() * 0.02), p: rng() * Math.PI * 2, a: [10, 6, 3][k] }));
  for (let x = 0; x < W; x++) {
    // The island fades into the sea at both ends.
    const edge = Math.min(1, Math.min(x, W - 1 - x) / 18);
    let h = 48;
    for (const w of waves) h += Math.sin(x * w.f + w.p) * w.a;
    const top = Math.round(WATER - (WATER - h) * edge);
    for (let y = Math.max(8, top); y < H; y++) grid[y * W + x] = 1;
  }
  // A couple of caves.
  for (let c = 0; c < 2; c++) {
    const cx = 50 + Math.floor(rng() * 100);
    const cy = 64 + Math.floor(rng() * 14);
    carve(grid, cx, cy, 6 + Math.floor(rng() * 4));
  }
  return grid;
}

export function solid(grid, x, y) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || x >= W || y < 0 || y >= H) return false;
  return grid[y * W + x] === 1;
}

/** Blow a round hole in the ground. */
export function carve(grid, cx, cy, r) {
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) grid[y * W + x] = 0;
    }
  }
}

/** The ground as runs of solid cells per row, [x0, x1, x0, x1, ...] (x1 exclusive), for the screens. */
export function runs(grid) {
  const rows = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    let start = -1;
    for (let x = 0; x <= W; x++) {
      const s = x < W && grid[y * W + x] === 1;
      if (s && start < 0) start = x;
      if (!s && start >= 0) { row.push(start, x); start = -1; }
    }
    rows.push(row);
  }
  return rows;
}

/** Back from runs to a grid (for the computer player, which sees what the screens see). */
export function fromRuns(rows) {
  const grid = new Array(W * H).fill(0);
  rows.forEach((row, y) => {
    for (let k = 0; k < row.length; k += 2) for (let x = row[k]; x < row[k + 1]; x++) grid[y * W + x] = 1;
  });
  return grid;
}

/** Drop a worm (or anything) straight down from (x, y) to where it rests; Infinity if into the sea. */
export function restY(grid, x, y, water = WATER) {
  let yy = Math.floor(y);
  while (yy < H && !solid(grid, x, yy + 1)) {
    yy++;
    if (yy >= water) return Infinity;
  }
  return yy >= water ? Infinity : yy;
}

/**
 * A shell's flight: from (x, y) at `angle` degrees (0 right, 90 up, 180 left) and `power` 0–100.
 * Returns { path: [[x, y], ...] (every other step), x, y (where it stopped), boom (explodes there),
 * worm (index hit, or -1), splash (into the sea) }.
 */
export function flight(grid, worms, shooter, x, y, angle, power, weapon, wind, water = WATER) {
  const wp = WEAPONS[weapon];
  const a = (angle * Math.PI) / 180;
  const speed = (MAX_SPEED * Math.max(5, Math.min(100, power))) / 100;
  let vx = Math.cos(a) * speed;
  let vy = -Math.sin(a) * speed;
  const path = [[x, y]];
  const ax = wp.wind ? wind * WIND_PUSH : 0;
  const maxT = wp.fuse || 8;
  for (let step = 1, t = 0; t < maxT; step++, t += DT) {
    vx += ax * DT;
    vy += G * DT;
    let nx = x + vx * DT;
    let ny = y + vy * DT;
    if (ny >= water) return { path: path.concat([[nx, water]]), x: nx, y: water, boom: false, worm: -1, splash: true };
    if (nx < -30 || nx > W + 30) return { path, x: nx, y: ny, boom: false, worm: -1, gone: true };
    if (!wp.fuse) {
      // A bazooka shell explodes on the first worm or ground it meets.
      const hit = worms.findIndex((w, i) => w.alive && (i !== shooter || t > 0.25) && (w.x - nx) ** 2 + (w.y - 1 - ny) ** 2 < HIT_R * HIT_R);
      if (hit >= 0 || solid(grid, nx, ny)) {
        path.push([nx, ny]);
        return { path, x: nx, y: ny, boom: true, worm: hit, splash: false };
      }
    } else if (solid(grid, nx, ny)) {
      // A grenade bounces: off whichever way the ground is.
      const sideways = solid(grid, nx, y);
      const down = solid(grid, x, ny);
      if (sideways || !down) vx = -vx * wp.bounce;
      if (down || !sideways) vy = -vy * wp.bounce;
      vx *= 0.85;
      nx = x;
      ny = y;
    }
    x = nx;
    y = ny;
    if (step % 2 === 0) path.push([x, y]);
  }
  path.push([x, y]);
  return { path, x, y, boom: true, worm: -1, splash: false };
}

/** A shotgun blast: straight along the aim until it meets a worm or the ground. */
export function blast(grid, worms, shooter, x, y, angle) {
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = -Math.sin(a);
  for (let d = 1; d <= WEAPONS.shotgun.range; d += 0.5) {
    const px = x + dx * d;
    const py = y + dy * d;
    const hit = worms.findIndex((w, i) => w.alive && i !== shooter && (w.x - px) ** 2 + (w.y - 1 - py) ** 2 < HIT_R * HIT_R);
    if (hit >= 0) return { path: [[x, y], [px, py]], x: px, y: py, boom: true, worm: hit };
    if (solid(grid, px, py) || px < 0 || px >= W || py < 0) return { path: [[x, y], [px, py]], x: px, y: py, boom: solid(grid, px, py), worm: -1 };
  }
  return { path: [[x, y], [x + dx * WEAPONS.shotgun.range, y + dy * WEAPONS.shotgun.range]], x: -99, y: -99, boom: false, worm: -1 };
}

/** What an explosion at (x, y) would do to each worm: damage, falling off off the scale with distance. */
export function damageAt(worms, x, y, weapon) {
  const wp = WEAPONS[weapon];
  return worms.map((w) => {
    if (!w.alive) return 0;
    const d = Math.hypot(w.x - x, w.y - 1 - y);
    const reach = wp.r + 3;
    return d >= reach ? 0 : Math.round(wp.dmg * (1 - d / reach) ** 0.7);
  });
}
