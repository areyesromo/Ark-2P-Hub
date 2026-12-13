/**
 * The computer player for Gem Swap Duel (see `bot` in index.js). It looks over every swap on its
 * board and scores what each pops straight away (more for lines of four and five, and for cracking
 * stones), then swaps after a moment's look.
 *   easy:   slow, and takes any swap that pops something (often not the best);
 *   normal: quicker, and takes the best it sees most of the time;
 *   hard:   quick, and always the best, counting what the falling gems line up next.
 */
import { SIZE } from '../solo/games/gems.js';
import { Board, STONE } from './gem-swap-duel.js';

export const LEVELS = {
  easy: { from: 2600, to: 4200, best: 0.25, ahead: false },
  normal: { from: 1500, to: 2600, best: 0.75, ahead: false },
  hard: { from: 900, to: 1600, best: 1, ahead: true },
};

const probe = new Board(1);

/** Every swap that pops something, with what it's worth. */
export function swapsOn(board, ahead) {
  const out = [];
  for (let a = 0; a < SIZE * SIZE; a++) {
    for (const b of [a + 1, a + SIZE]) {
      if (b >= SIZE * SIZE || !probe.adjacent(a, b) || board[a] === STONE || board[b] === STONE) continue;
      const t = board.slice();
      [t[a], t[b]] = [t[b], t[a]];
      const lines = probe.lines(t);
      if (!lines.length) continue;
      let worth = 0;
      const gone = new Set();
      for (const run of lines) {
        run.forEach((i) => gone.add(i));
        worth += run.length === 4 ? 6 : run.length >= 5 ? 14 : 0;
      }
      worth += gone.size;
      for (const i of gone) {
        for (const j of [i - 1, i + 1, i - SIZE, i + SIZE]) if (j >= 0 && j < SIZE * SIZE && t[j] === STONE) worth += 2;
      }
      if (ahead) {
        // What the gems falling into the gap line up (new gems from the top unknown: left empty).
        for (const i of gone) t[i] = null;
        for (let x = 0; x < SIZE; x++) {
          const col = [];
          for (let y = SIZE - 1; y >= 0; y--) if (t[y * SIZE + x] !== null) col.push(t[y * SIZE + x]);
          for (let y = SIZE - 1, k = 0; y >= 0; y--, k++) t[y * SIZE + x] = k < col.length ? col[k] : null;
        }
        worth += probe.lines(t).length * 5;
      }
      out.push({ a, b, worth });
    }
  }
  return out;
}

export function gemSwapDuelBot(view, level, rng = Math.random) {
  const cfg = LEVELS[level];
  if (!cfg || !view || view.phase !== 'play') return null;
  const me = view.boards[view.you];
  const moves = swapsOn(me.board, cfg.ahead);
  if (!moves.length) return null;
  moves.sort((x, y) => y.worth - x.worth);
  const pick = rng() < cfg.best ? moves[0] : moves[Math.floor(rng() * moves.length)];
  const inc = me.incoming ? me.incoming.n : 0;
  return { type: 'swap', a: pick.a, b: pick.b, botDelayMs: cfg.from + rng() * (cfg.to - cfg.from), botFor: 'g' + me.swaps + ':' + inc };
}
