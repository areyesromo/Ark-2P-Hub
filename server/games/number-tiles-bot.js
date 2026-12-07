/**
 * The computer for Number Tiles (see `bot` in index.js). It finds the sets in its rack, and from
 * Normal up adds to the sets on the table.
 *   easy:   lays the first sets it spots in its own rack, and never touches the table.
 *   normal: finds the combination of its own sets that lays the most tiles, then adds what it can
 *           to the ends of runs and to groups of three.
 *   hard:   also borrows tiles from the table (the end of a long run, one of a group of four) to
 *           make new sets with its own, and tries rebuilding the whole table around its tiles.
 * With nothing to play it draws.
 */
import { checkSet, checkPlay, keyOf, isJoker, COLOURS } from './number-tiles-rules.js';

const pace = (rng) => 2200 + rng() * 2500;

/** Every set (as tile keys: 'R7', 'J') that these key counts could make. */
function candidates(counts, jokers) {
  const out = [];
  const has = (k) => (counts[k] || 0) > 0;
  // Groups.
  for (let n = 1; n <= 13; n++) {
    const cols = COLOURS.filter((c) => has(c + n));
    for (let mask = 1; mask < 1 << cols.length; mask++) {
      const pick = cols.filter((_, i) => mask & (1 << i));
      for (let j = 0; j <= Math.min(jokers, 1); j++) {
        const size = pick.length + j;
        if (size >= 3 && size <= 4 && pick.length >= 2) out.push([...pick.map((c) => c + n), ...new Array(j).fill('J')]);
      }
    }
  }
  // Runs: from each start, as far as the tiles (and one joker) go.
  for (const c of COLOURS) {
    for (let s = 1; s <= 11; s++) {
      for (let j = 0; j <= Math.min(jokers, 1); j++) {
        let left = j;
        const run = [];
        for (let v = s; v <= 13; v++) {
          if (has(c + v)) run.push(c + v);
          else if (left > 0 && run.length) { left--; run.push('J'); }
          else break;
          if (run.length >= 3 && run[0] !== 'J' && (j === 0 || run.includes('J'))) out.push(run.slice());
        }
      }
    }
  }
  return out;
}

const valueOfKeys = (keys) => {
  const set = checkSet(keys.map((k, i) => (k === 'J' ? 'J' + (i % 2 ? 1 : 2) : k + 'a')));
  return set ? set.values.reduce((t, v) => t + v, 0) : 0;
};

/** The best combination of sets from these keys: most tiles (or most points, for the first meld). */
function bestSets(counts, jokers, byValue, limit, rng, greedy) {
  const cands = candidates(counts, jokers).map((keys) => ({ keys, value: valueOfKeys(keys) }));
  if (greedy) {
    // Easy: the first sets it spots, in a shuffled order.
    for (let i = cands.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cands[i], cands[j]] = [cands[j], cands[i]];
    }
  } else cands.sort((a, b) => b.keys.length - a.keys.length || b.value - a.value);
  const c = { ...counts, J: jokers };
  let best = { sets: [], tiles: 0, value: 0 };
  let nodes = 0;
  const take = (keys, d) => { for (const k of keys) c[k] = (c[k] || 0) + d; };
  const fits = (keys) => {
    const need = {};
    for (const k of keys) need[k] = (need[k] || 0) + 1;
    return Object.keys(need).every((k) => (c[k] || 0) >= need[k]);
  };
  const go = (i, sets, tiles, value) => {
    if (++nodes > limit) return;
    if (byValue ? value > best.value : tiles > best.tiles || (tiles === best.tiles && value > best.value)) best = { sets: sets.slice(), tiles, value };
    for (let k = i; k < cands.length; k++) {
      const cand = cands[k];
      if (!fits(cand.keys)) continue;
      take(cand.keys, -1);
      sets.push(cand.keys);
      go(k, sets, tiles + cand.keys.length, value + cand.value);
      sets.pop();
      take(cand.keys, 1);
      if (greedy) return;
    }
  };
  go(0, [], 0, 0);
  return best;
}

/** Turn sets of keys back into real tiles from `pool` (a list of tile ids). */
function realise(sets, pool) {
  const left = pool.slice();
  return sets.map((keys) => keys.map((k) => {
    const i = left.findIndex((t) => keyOf(t) === k);
    return left.splice(i, 1)[0];
  }));
}

/** Add rack tiles one at a time to the table's sets where they fit (run ends, a group's fourth). */
function addOn(table, rack, useJokers) {
  const t = table.map((s) => s.slice());
  const r = rack.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < r.length; i++) {
      if (isJoker(r[i]) && !useJokers) continue;
      for (const set of t) {
        if (checkSet([...set, r[i]])) {
          set.push(r[i]);
          r.splice(i, 1);
          i--;
          changed = true;
          break;
        }
      }
    }
  }
  return { table: t, rack: r };
}

/**
 * Every tile on the table (`onTable`) in new sets, with as many rack tiles as will go: sets for the
 * table's tiles first (the one with fewest ways to fit first), then the rack's own sets.
 * Returns sets of keys, or null.
 */
function rebuild(onTable, rack, rng, limit = 3000, leaves = 30) {
  const avail = {};
  const need = {};
  for (const t of [...onTable, ...rack]) avail[keyOf(t)] = (avail[keyOf(t)] || 0) + 1;
  for (const t of onTable) need[keyOf(t)] = (need[keyOf(t)] || 0) + 1;
  const plain = { ...avail };
  delete plain.J;
  const byKey = {};
  for (const cand of candidates(plain, avail.J || 0)) for (const x of new Set(cand)) (byKey[x] = byKey[x] || []).push(cand);
  let best = null;
  let nodes = 0;
  const sets = [];
  const fits = (keys) => {
    const n = {};
    for (const k of keys) n[k] = (n[k] || 0) + 1;
    return Object.keys(n).every((k) => (avail[k] || 0) >= n[k]);
  };
  const go = () => {
    if (++nodes > limit) return;
    const k = Object.keys(need).find((x) => need[x] > 0);
    if (!k) {
      // The table is covered: the rest of the rack's sets on top.
      if (--leaves < 0) nodes = limit + 1;
      const rest = { ...avail };
      const j = rest.J || 0;
      delete rest.J;
      const more = bestSets(rest, j, false, 300, rng, false);
      const all = [...sets, ...more.sets];
      const laid = all.reduce((t, s) => t + s.length, 0) - onTable.length;
      if (!best || laid > best.laid) best = { laid, sets: all.map((s) => s.slice()) };
      return;
    }
    for (const cand of byKey[k] || []) {
      if (!fits(cand)) continue;
      const took = [];
      for (const x of cand) {
        avail[x]--;
        if (need[x] > 0) { need[x]--; took.push(x); }
      }
      sets.push(cand);
      go();
      sets.pop();
      for (const x of cand) avail[x]++;
      for (const x of took) need[x]++;
      if (nodes > limit) return;
    }
  };
  go();
  return best && best.laid > 0 ? best.sets : null;
}

export function numberTilesBot(view, level, rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== view.you || !view.rack || !['easy', 'normal', 'hard'].includes(level)) return null;
  const say = (move) => ({ ...move, botDelayMs: pace(rng), botFor: view.round + ':' + view.n });
  const rack = view.rack;
  const table = view.table;
  const melded = view.melded[view.you];
  const counts = {};
  for (const t of rack) if (!isJoker(t)) counts[keyOf(t)] = (counts[keyOf(t)] || 0) + 1;
  const jokers = rack.filter(isJoker).length;
  const hard = level === 'hard';
  const draw = say({ type: 'draw' });
  const ok = (newTable) => !checkPlay(table, rack, newTable, melded, view.meld || 30).error;

  if (!melded) {
    const best = bestSets(counts, jokers, true, level === 'easy' ? 400 : 6000, rng, level === 'easy');
    if (best.value < (view.meld || 30)) return draw;
    const sets = realise(best.sets, rack);
    const newTable = [...table, ...sets];
    return ok(newTable) ? say({ type: 'play', table: newTable }) : draw;
  }

  // Easy: the first sets it spots in its own rack.
  if (level === 'easy') {
    const best = bestSets(counts, jokers, false, 300, rng, true);
    if (!best.sets.length) return draw;
    const newTable = [...table, ...realise(best.sets, rack)];
    return ok(newTable) ? say({ type: 'play', table: newTable }) : draw;
  }

  // Normal and Hard: the most tiles from its own sets, then adding on.
  // Hard also borrows spare tiles from the table, and tries rebuilding all of it.
  let plan = null;
  const tryPlan = (tbl, pool, sets) => {
    const laid = realise(sets, pool);
    const used = new Set(laid.flat());
    const after = addOn(tbl, pool.filter((t) => !used.has(t) && rack.includes(t)), true);
    const newTable = [...after.table, ...laid];
    if (!ok(newTable)) return;
    const n = rack.length - after.rack.length;
    if (n > 0 && (!plan || n > plan.n)) plan = { n, table: newTable };
  };
  const own = bestSets(counts, jokers, false, 6000, rng, false);
  tryPlan(table, rack, own.sets);
  if (hard) {
    // Borrow one spare tile from each set that can spare one, and see if it makes more sets.
    const tbl = table.map((s) => s.slice());
    const borrowed = [];
    for (const set of tbl) {
      const info = checkSet(set);
      if (!info || set.length < 4) continue;
      const ends = info.kind === 'run' ? [info.tiles[0], info.tiles[info.tiles.length - 1]] : info.tiles;
      const spare = ends.find((t) => !isJoker(t) && checkSet(set.filter((x) => x !== t)));
      if (spare) {
        set.splice(set.indexOf(spare), 1);
        borrowed.push(spare);
      }
    }
    if (borrowed.length) {
      const c2 = { ...counts };
      for (const t of borrowed) c2[keyOf(t)] = (c2[keyOf(t)] || 0) + 1;
      const pool = [...rack, ...borrowed];
      const more = bestSets(c2, jokers, false, 6000, rng, false);
      // Borrowed tiles not used go back where they came from.
      const laid = realise(more.sets, pool);
      const usedB = new Set(laid.flat());
      const back = table.map((s) => s.filter((t) => !borrowed.includes(t) || !usedB.has(t)));
      if (back.every((s) => checkSet(s))) tryPlan(back, pool, more.sets);
    }
    // Rebuild the whole table: every tile on it in new sets, with as many of ours as will go.
    const whole = rebuild(table.flat(), rack, rng);
    if (whole) tryPlan([], [...table.flat(), ...rack], whole);
  }
  return plan ? say({ type: 'play', table: plan.table }) : draw;
}
