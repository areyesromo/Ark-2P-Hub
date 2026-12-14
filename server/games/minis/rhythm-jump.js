// Rhythm Jump: a long rope swings under you both, and it speeds up. JUMP so you're in the air as it
// passes under your feet: too soon and you're down again before it gets there, too late and it
// catches you. Caught, you lose a heart (two each). Last one jumping wins; at time up, the most
// hearts (even is a draw, as is both going out on the same swing).
//
// The swings are worked out from the time (beatAt), the same for you both. Each swing is judged a
// moment after it passes, so a phone's jump (sent with when it was pressed) counts where it was made.
import { plausibleT } from './runner.js';

export const HEARTS = 2;
export const AIR_MS = 220; // in the air this long
export const FIRST_MS = 2000; // the first swing
export const SLOW_MS = 900; // the first gap between swings
export const FAST_MS = 380; // the quickest it gets
export const QUICKEN = 0.97; // each gap this much of the last
export const JUDGE_MS = 160; // how long after a swing passes it's judged (a phone's jump may be on its way)

/** When swing `k` (0 the first) passes under your feet, in ms from the start. */
export function beatAt(k) {
  let t = FIRST_MS;
  let gap = SLOW_MS;
  for (let i = 0; i < k; i++) {
    t += gap;
    gap = Math.max(FAST_MS, gap * QUICKEN);
  }
  return Math.round(t);
}

export default {
  id: 'rhythm-jump', kind: 'party', look: '2d', name: 'Rhythm Jump', order: 'JUMP THE ROPE!', howTo: 'JUMP as the rope swings under your feet. It speeds up! Two trips and you\'re out (controller: A)', durationMs: 60000,
  create(api) {
    const players = [0, 1].map(() => ({ hearts: HEARTS, jumpAt: -1e9, tripAt: null, jumps: 0, cleared: 0 }));
    let k = 0; // the next swing to judge
    let done = false;
    let timer = null;

    function over(winner) {
      if (done) return;
      done = true;
      api.clearTimeout(timer);
      api.setTimeout(() => api.end({ winner }), 1500);
      api.update();
    }

    function judge() {
      if (done) return;
      const b = beatAt(k);
      players.forEach((p) => {
        if (p.hearts <= 0) return;
        if (p.jumpAt <= b && b <= p.jumpAt + AIR_MS) p.cleared++;
        else {
          p.hearts--;
          p.tripAt = b;
        }
      });
      k++;
      const left = players.map((p) => p.hearts > 0);
      if (!left[0] || !left[1]) return over(left[0] ? 0 : left[1] ? 1 : null);
      timer = api.setTimeout(judge, beatAt(k) + JUDGE_MS - api.elapsed());
      api.update();
    }

    return {
      start() { timer = api.setTimeout(judge, FIRST_MS + JUDGE_MS); },
      onInput(slot, input) {
        if (done || (slot !== 0 && slot !== 1) || input.type !== 'jump') return;
        const p = players[slot];
        const now = api.elapsed();
        if (p.hearts <= 0) return;
        const t = plausibleT(input.t, now);
        // (not while still in the air, and not back in time past a swing already judged)
        if (t < p.jumpAt + AIR_MS || (k > 0 && t <= beatAt(k - 1))) return;
        p.jumpAt = t;
        p.jumps++;
        api.update();
      },
      onTimeUp() {
        const [a, b] = players.map((p) => p.hearts);
        over(a === b ? null : a > b ? 0 : 1);
      },
      view: () => ({
        hearts: HEARTS, airMs: AIR_MS, done,
        // the swing just judged and the next few
        last: k > 0 ? beatAt(k - 1) : 0,
        next: [0, 1, 2, 3].map((i) => beatAt(k + i)),
        swing: k,
        players: players.map((p) => ({ hearts: p.hearts, jumpAt: p.jumpAt, tripAt: p.tripAt, jumps: p.jumps, cleared: p.cleared })),
      }),
    };
  },
};
