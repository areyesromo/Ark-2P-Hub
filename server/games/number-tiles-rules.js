// Number Tiles' rules: the tiles and what makes a set. 106 tiles: 1 to 13 in four colours, twice
// over, and two jokers. A tile is its colour letter, its number, and a or b ('R7a', 'K13b'); the
// jokers are 'J1' and 'J2'. A set is a group (one number in three or four different colours) or a
// run (three or more numbers in a row, one colour); a joker stands in for any tile.

export const COLOURS = ['R', 'B', 'O', 'K']; // red, blue, orange, black
export const JOKER_VALUE = 30; // what a joker left on your rack costs at the end

export const isJoker = (t) => t[0] === 'J';
export const colourOf = (t) => t[0];
export const numberOf = (t) => parseInt(t.slice(1), 10);
/** A tile without its copy letter: 'R7', or 'J' for a joker. */
export const keyOf = (t) => (isJoker(t) ? 'J' : t.replace(/[ab]$/, ''));

export function allTiles() {
  const out = [];
  for (const c of COLOURS) for (let n = 1; n <= 13; n++) out.push(c + n + 'a', c + n + 'b');
  out.push('J1', 'J2');
  return out;
}
export const ALL = new Set(allTiles());

/**
 * Is this a set? Returns null if not, else { kind: 'group' | 'run', tiles (in order, jokers in
 * their places), values (what each tile counts as) }.
 */
export function checkSet(tiles) {
  if (!Array.isArray(tiles) || tiles.length < 3 || tiles.length > 13) return null;
  const jokers = tiles.filter(isJoker);
  const real = tiles.filter((t) => !isJoker(t));
  if (!real.length) return null;
  // A group: one number, different colours, four at most.
  const n0 = numberOf(real[0]);
  if (tiles.length <= 4 && real.every((t) => numberOf(t) === n0) && new Set(real.map(colourOf)).size === real.length) {
    const ordered = real.slice().sort((a, b) => COLOURS.indexOf(colourOf(a)) - COLOURS.indexOf(colourOf(b))).concat(jokers);
    return { kind: 'group', tiles: ordered, values: ordered.map(() => n0) };
  }
  // A run: one colour, numbers in a row, the jokers filling the gaps (then the ends: above first).
  const col = colourOf(real[0]);
  if (!real.every((t) => colourOf(t) === col)) return null;
  const sorted = real.slice().sort((a, b) => numberOf(a) - numberOf(b));
  for (let i = 1; i < sorted.length; i++) if (numberOf(sorted[i]) === numberOf(sorted[i - 1])) return null;
  const lo = numberOf(sorted[0]);
  const hi = numberOf(sorted[sorted.length - 1]);
  const gaps = hi - lo + 1 - sorted.length;
  if (gaps > jokers.length) return null;
  let spare = jokers.length - gaps;
  const top = Math.min(13, hi + spare);
  spare -= top - hi;
  const bottom = lo - spare;
  if (bottom < 1) return null;
  const out = [];
  const values = [];
  const js = jokers.slice();
  let k = 0;
  for (let v = bottom; v <= top; v++) {
    if (k < sorted.length && numberOf(sorted[k]) === v) out.push(sorted[k++]);
    else out.push(js.pop());
    values.push(v);
  }
  return { kind: 'run', tiles: out, values };
}

export const setValue = (set) => set.values.reduce((t, v) => t + v, 0);

/** What a rack left at the end costs. */
export const rackValue = (rack) => rack.reduce((t, x) => t + (isJoker(x) ? JOKER_VALUE : numberOf(x)), 0);

/**
 * Check a whole new table against the old one and the rack. Returns { error } or
 * { table (each set in order), used (rack tiles laid) }. `melded`: has this player made the
 * first meld (30 points or more from their own tiles, the table left as it was)?
 */
export function checkPlay(oldTable, rack, newTable, melded, meldMin = 30) {
  if (!Array.isArray(newTable) || newTable.length > 60) return { error: 'bad' };
  const seen = new Set();
  for (const set of newTable) {
    if (!Array.isArray(set)) return { error: 'bad' };
    for (const t of set) {
      if (typeof t !== 'string' || !ALL.has(t) || seen.has(t)) return { error: 'bad' };
      seen.add(t);
    }
  }
  const before = new Set(oldTable.flat());
  for (const t of before) if (!seen.has(t)) return { error: 'Every tile on the table has to stay on it' };
  const used = [...seen].filter((t) => !before.has(t));
  const mine = new Set(rack);
  if (!used.every((t) => mine.has(t))) return { error: 'bad' };
  if (!used.length) return { error: 'Lay at least one of your tiles' };
  const sets = [];
  for (const set of newTable) {
    const ok = checkSet(set);
    if (!ok) return { error: "That's not a set: " + set.length + ' tiles' };
    sets.push(ok);
  }
  if (!melded) {
    // The first meld: the old sets just as they were, the new ones all yours, worth 30 or more.
    const same = (a, b) => a.length === b.length && a.every((t) => b.includes(t));
    const fresh = sets.filter((s) => !oldTable.some((o) => same(o, s.tiles)));
    if (oldTable.some((o) => !sets.some((s) => same(o, s.tiles)))) return { error: 'Your first meld comes from your own tiles alone' };
    if (fresh.some((s) => s.tiles.some((t) => before.has(t)))) return { error: 'Your first meld comes from your own tiles alone' };
    const worth = fresh.reduce((t, s) => t + setValue(s), 0);
    if (worth < meldMin) return { error: `Your first meld needs ${meldMin} points (that's ${worth})` };
  }
  return { table: sets.map((s) => s.tiles), used };
}
