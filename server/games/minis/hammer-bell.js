// Hammer Bell: the fairground strongman tower. A power meter swings up and down; SWING (tap, shake
// the phone, or A) stops it, and the puck flies up the tower as high as the meter was. Right at the
// top rings the bell. Three rounds, one swing each a round, the meter quicker each time; the higher
// puck takes the round. More rounds wins (level: the higher pucks all told).
//
// The meter is worked out from the time (needleAt), so the screens draw the same meter and a swing
// counts where the meter was when you pressed, not when it got here.
import { plausibleT } from './runner.js';

export const ROUNDS = 3;
export const PERIODS = [1400, 1150, 950]; // the meter's trip up and back down, each round
export const RING = 0.96; // the meter this high or more rings the bell
export const ROUND_MS = 6000; // a round's time to swing; none by then is a miss (0)
export const SHOW_MS = 1600; // the pucks fly, then the next round
const FIRST_MS = 600;

/** The meter, 0 (bottom) to 1 (top) and back, `ms` into a round on a meter of `period`. */
export function needleAt(ms, period) {
  if (!(ms >= 0)) return 0;
  const p = (ms % period) / period;
  return p < 0.5 ? 2 * p : 2 - 2 * p;
}

/** How high the puck goes for a meter reading: the top rings (100), below it a bit less than the meter. */
export function heightFor(needle) {
  return needle >= RING ? 100 : Math.round(Math.pow(needle, 1.3) * 95);
}

export default {
  id: 'hammer-bell', kind: 'party', look: '2d', name: 'Hammer Bell', order: 'RING THE BELL!', howTo: 'SWING (tap, shake or A) as the meter hits the top. Three rounds, quicker each time', durationMs: 30000,
  create(api) {
    const swings = [[], []]; // heights, a round each
    const wins = [0, 0];
    let round = 0; // 0-based
    let roundAt = FIRST_MS; // when this round's meter starts (ms into the minigame)
    let stage = 'swing';
    let timer = null;
    let done = false;

    const total = (s) => swings[s].reduce((a, b) => a + b, 0);
    function finish() {
      if (done) return;
      done = true;
      const [a, b] = wins;
      const winner = a !== b ? (a > b ? 0 : 1) : total(0) === total(1) ? null : total(0) > total(1) ? 0 : 1;
      api.end({ winner });
    }

    function endRound() {
      if (stage !== 'swing') return;
      api.clearTimeout(timer);
      for (const s of [0, 1]) if (swings[s].length <= round) swings[s].push(0);
      const [a, b] = [swings[0][round], swings[1][round]];
      if (a !== b) wins[a > b ? 0 : 1]++;
      stage = 'show';
      api.update();
      timer = api.setTimeout(() => {
        round++;
        if (round >= ROUNDS) return finish();
        stage = 'swing';
        roundAt = api.elapsed() + FIRST_MS;
        timer = api.setTimeout(endRound, FIRST_MS + ROUND_MS);
        api.update();
      }, SHOW_MS);
    }

    return {
      start() { timer = api.setTimeout(endRound, FIRST_MS + ROUND_MS); },
      onInput(slot, input) {
        if (done || stage !== 'swing' || (slot !== 0 && slot !== 1) || input.type !== 'swing' || swings[slot].length > round) return;
        const t = Math.max(roundAt, plausibleT(input.t, api.elapsed()));
        swings[slot].push(heightFor(needleAt(t - roundAt, PERIODS[round])));
        if (swings[0].length > round && swings[1].length > round) endRound();
        else api.update();
      },
      onTimeUp: finish,
      view: () => ({
        round, rounds: ROUNDS, stage, roundAt, period: PERIODS[Math.min(round, ROUNDS - 1)], ring: RING,
        swung: [swings[0].length > round, swings[1].length > round],
        // (this round's heights show once the round's done: no peeking at the other's swing first)
        heights: swings.map((h) => h.slice(0, stage === 'show' ? round + 1 : round)),
        wins,
      }),
    };
  },
};
