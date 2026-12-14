// Paper Plane: both throw a paper plane down your own lane, then fly it. The throw sets the angle and
// the speed; then hold nose up or nose down. Nose up too long and it slows and stalls (it tumbles and
// loses height); nose down and it picks up speed but drops. The wind blows at three heights (the same
// for you both): find the one that carries you. Whoever's lands furthest wins.
//
// The flight is a little sum of speed and height: climbing trades speed for height, diving height for
// speed, the air slows it all the time (more with the nose working), and below stall speed the nose
// drops whatever you do.
export const TICK_MS = 50;
export const THROW_MS = 8000; // to throw, or it's thrown for you (a feeble one)
export const FLIGHT_MS = 16000; // no flight lasts longer (it's put down where it is)
export const LAUNCH_Y = 1.5; // metres up, out of your hand
export const MAX_ANGLE = 60; // degrees
export const BANDS = [2.5, 6]; // the wind bands' edges, in metres: low, middle, high
export const WINDS = [-2, -1, 0, 1, 2, 3]; // what a band's wind can be (m/s, + is behind you)
export const AIR = { g: 9.8, drag: 0.045, work: 1.2, trim: -0.16, settle: 0.35, rate: 1.2, stall: 4.5, tumble: 2.2, tumbleDrag: 3, minPitch: -1.2, maxPitch: 0.9 };
const LIMIT_X = 99; // (it never gets this far)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (n) => Math.round(n * 100) / 100;

/** The band height `y` is in (0 low, 1 middle, 2 high). */
export const bandOf = (y) => (y < BANDS[0] ? 0 : y < BANDS[1] ? 1 : 2);

/** A plane just out of your hand. */
export function launch(angle, power) {
  return { x: 0, y: LAUNCH_Y, s: 6 + 10 * clamp(power, 0, 1), th: (clamp(angle, 0, MAX_ANGLE) * Math.PI) / 180, stall: false };
}

/** One step of flight: `u` is the stick (-1 nose down, 0 let it be, 1 nose up). Returns the plane moved on. */
export function fly(p, u, winds, dt) {
  let { x, y, s, th } = p;
  let drag = AIR.drag * s * s * (1 + AIR.work * Math.abs(u));
  const stall = s < AIR.stall;
  if (stall) {
    th -= AIR.tumble * dt;
    drag += AIR.tumbleDrag;
  } else if (u) th += u * AIR.rate * dt;
  else th += (AIR.trim - th) * AIR.settle * dt;
  th = clamp(th, AIR.minPitch, AIR.maxPitch);
  s = Math.max(0.5, s + (-AIR.g * Math.sin(th) - drag) * dt);
  x = Math.min(LIMIT_X, x + (s * Math.cos(th) + winds[bandOf(y)]) * dt);
  y += s * Math.sin(th) * dt;
  return { x, y, s, th, stall };
}

export default {
  id: 'paper-plane', kind: 'party', look: '2d', name: 'Paper Plane', order: 'FLY IT FAR!', howTo: 'Swipe to throw (the angle and speed count), then hold nose up or down. Too slow and it stalls! Ride the wind (controller: stick and A)', durationMs: 45000,
  create(api) {
    const planes = [0, 1].map(() => ({ state: 'aim', x: 0, y: LAUNCH_Y, s: 0, th: 0, stall: false, u: 0, thrownAt: 0, trail: [] }));
    const winds = [0, 1, 2].map(() => WINDS[Math.floor(api.rng() * WINDS.length)]);
    let done = false;
    let ticking = false;

    function throwIt(slot, angle, power) {
      const p = planes[slot];
      Object.assign(p, launch(angle, power), { state: 'flying', u: 0, thrownAt: api.elapsed(), trail: [] });
      if (!ticking) {
        ticking = true;
        api.setTimeout(tick, TICK_MS);
      }
      api.update();
    }

    function finish() {
      if (done) return;
      done = true;
      const [a, b] = planes.map((p) => Math.round(p.x * 10));
      api.setTimeout(() => api.end({ winner: a === b ? null : a > b ? 0 : 1 }), 1500);
    }

    function tick() {
      if (done) return;
      const dt = TICK_MS / 1000;
      const now = api.elapsed();
      planes.forEach((p) => {
        if (p.state !== 'flying') return;
        Object.assign(p, fly(p, p.u, winds, dt));
        if (Math.round(now / TICK_MS) % 4 === 0) p.trail.push([r2(p.x), r2(p.y)]);
        if (p.trail.length > 60) p.trail.shift();
        if (p.y <= 0 || now - p.thrownAt >= FLIGHT_MS) Object.assign(p, { state: 'landed', y: 0, u: 0, stall: false });
      });
      api.update();
      if (planes.every((p) => p.state === 'landed')) return finish();
      if (planes.some((p) => p.state === 'flying')) api.setTimeout(tick, TICK_MS);
      else ticking = false;
    }

    return {
      start() {
        // Not thrown in time: it slips out of your hand.
        api.setTimeout(() => planes.forEach((p, slot) => { if (p.state === 'aim') throwIt(slot, 8, 0.3); }), THROW_MS);
      },
      onInput(slot, input) {
        if (done || (slot !== 0 && slot !== 1)) return;
        const p = planes[slot];
        if (input.type === 'throw') {
          if (p.state !== 'aim' || !num(input.angle) || !num(input.power)) return;
          throwIt(slot, input.angle, input.power);
        } else if (input.type === 'pitch') {
          if (p.state !== 'flying' || ![-1, 0, 1].includes(input.dir) || p.u === input.dir) return;
          p.u = input.dir;
          api.update();
        }
      },
      onTimeUp() {
        planes.forEach((p) => { if (p.state !== 'landed') Object.assign(p, { state: 'landed', y: 0 }); });
        finish();
      },
      view: () => ({
        winds, bands: BANDS, throwBy: THROW_MS, done,
        planes: planes.map((p) => ({ state: p.state, x: r2(p.x), y: r2(Math.max(0, p.y)), s: r2(p.s), th: r2(p.th), stall: p.stall, u: p.u, trail: p.trail })),
      }),
    };
  },
};
