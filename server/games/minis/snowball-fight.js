// Snowball Fight: each behind your own snow wall. Hold STAND to pop up; once you've been up a moment
// (the wind-up) you can throw. A snowball takes a moment to fly: if the other one is still standing
// when it gets there, they lose a heart; ducked, it splats on the wall. After a throw you follow
// through, stuck up a moment, so a throw is a risk. Each snowball that splats on your wall chips it,
// and with the wall gone, ducking doesn't save you (so hiding the whole time loses). Three hearts
// each: last one with any left wins (at time up, the most hearts; even is a draw).
export const HEARTS = 3;
export const WALL = 4; // splats before the wall's gone
export const WINDUP_MS = 500; // up this long before you can throw
export const FOLLOW_MS = 400; // stuck standing after a throw
export const FLIGHT_MS = 600; // a snowball's flight
export const END_MS = 1500;

export default {
  id: 'snowball-fight', kind: 'party', look: '2d', name: 'Snowball Fight', order: 'SNOWBALL FIGHT!', howTo: 'Hold STAND to pop up, then THROW. Duck when one is coming! Three hits and you\'re out (controller: hold A, RT throws)', durationMs: 60000,
  create(api) {
    const players = [0, 1].map(() => ({ up: false, upSince: 0, stuckUntil: 0, hearts: HEARTS, wall: WALL, thrown: 0, hits: 0, holding: false }));
    let balls = []; // { id, from, at, lands }
    let splats = []; // the last few landings: { id, on, hit, at }
    let ids = 0;
    let done = false;

    function over(winner) {
      if (done) return;
      done = true;
      api.setTimeout(() => api.end({ winner }), END_MS);
      api.update();
    }

    /** Stand or duck, as held (but not while following through). */
    function settle(slot) {
      const p = players[slot];
      const now = api.elapsed();
      const want = p.holding || now < p.stuckUntil;
      if (want && !p.up) Object.assign(p, { up: true, upSince: now });
      else if (!want && p.up) p.up = false;
    }

    function land(id) {
      const b = balls.find((x) => x.id === id);
      if (!b || done) return;
      balls = balls.filter((x) => x !== b);
      const target = players[1 - b.from];
      const hit = target.up || target.wall <= 0;
      if (!hit) target.wall--;
      else {
        target.hearts--;
        players[b.from].hits++;
      }
      splats = [...splats, { id: b.id, on: 1 - b.from, hit, at: api.elapsed() }].slice(-6);
      if (target.hearts <= 0) over(b.from);
      api.update();
    }

    return {
      start() {},
      onInput(slot, input) {
        if (done || (slot !== 0 && slot !== 1)) return;
        const p = players[slot];
        const now = api.elapsed();
        if (input.type === 'stand') {
          if (typeof input.on !== 'boolean' || input.on === p.holding) return;
          p.holding = input.on;
          settle(slot);
          // (let go mid follow-through: down as soon as it's over)
          if (!input.on && p.up) api.setTimeout(() => { settle(slot); api.update(); }, p.stuckUntil - now + 1);
          api.update();
        } else if (input.type === 'throw') {
          if (!p.up || now - p.upSince < WINDUP_MS || now < p.stuckUntil) return;
          p.thrown++;
          p.stuckUntil = now + FOLLOW_MS;
          // (the wind-up starts again for the next one)
          p.upSince = now + FOLLOW_MS - WINDUP_MS;
          const b = { id: ++ids, from: slot, at: now, lands: now + FLIGHT_MS };
          balls.push(b);
          api.setTimeout(() => land(b.id), FLIGHT_MS);
          api.setTimeout(() => { settle(slot); api.update(); }, FOLLOW_MS + 1);
          api.update();
        }
      },
      onTimeUp() {
        const [a, b] = players.map((p) => p.hearts);
        over(a === b ? null : a > b ? 0 : 1);
      },
      view: () => ({
        hearts: HEARTS, walls: WALL, windupMs: WINDUP_MS, flightMs: FLIGHT_MS, done,
        players: players.map((p) => ({ up: p.up, holding: p.holding, upSince: p.upSince, stuckUntil: p.stuckUntil, hearts: p.hearts, wall: p.wall, hits: p.hits, thrown: p.thrown })),
        balls: balls.map((b) => ({ id: b.id, from: b.from, at: b.at, lands: b.lands })),
        splats,
      }),
    };
  },
};
