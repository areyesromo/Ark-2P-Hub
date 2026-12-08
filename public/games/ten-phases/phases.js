// Ten Phases: what the TV and phones share (cards, the phases, and the same checks as the server).
(function () {
  const COLOURS = ['r', 'b', 'g', 'y'];
  const set = (n) => ({ kind: 'set', n });
  const run = (n) => ({ kind: 'run', n });
  const colour = (n) => ({ kind: 'colour', n });
  // (The same list as server/games/ten-phases.js.)
  const PHASES = [
    [set(3), set(3)], [set(3), run(4)], [set(4), run(4)], [run(7)], [run(8)],
    [run(9)], [set(4), set(4)], [colour(7)], [set(5), set(2)], [set(5), set(3)],
  ];
  const isWild = (c) => c === 'W';
  const isSkip = (c) => c === 'S';
  const num = (c) => (isWild(c) || isSkip(c) ? 0 : Number(c.slice(1)));
  const col = (c) => (isWild(c) || isSkip(c) ? null : c[0]);

  const groupText = (g) => (g.kind === 'set' ? 'a set of ' + g.n : g.kind === 'run' ? 'a run of ' + g.n : g.n + ' of one colour');
  const phaseText = (p) => PHASES[p].map(groupText).join(' + ');

  function card(c, cls, attr) {
    let face;
    let kind;
    if (!c) { face = ''; kind = 'back'; }
    else if (isWild(c)) { face = '★<small>Wild</small>'; kind = 'wild'; }
    else if (isSkip(c)) { face = '⦸<small>Skip</small>'; kind = 'skip'; }
    else { face = '<b>' + num(c) + '</b>'; kind = 'c-' + col(c); }
    return '<span class="tp-card ' + kind + (cls && cls !== 'back' ? ' ' + cls : '') + '"' + (attr || '') + '>' + face + '</span>';
  }

  // The same solver as the server's: can these cards make the phase?
  function targets(g) {
    if (g.kind === 'set') return Array.from({ length: 12 }, (_, k) => k + 1);
    if (g.kind === 'run') return Array.from({ length: 13 - g.n }, (_, k) => k + 1);
    return COLOURS;
  }
  const fits = (c, g, t) => (g.kind === 'set' ? num(c) === t : g.kind === 'run' ? num(c) >= t && num(c) < t + g.n : col(c) === t);
  function solve(cards, phase) {
    const wilds = cards.filter(isWild).length;
    let best = { need: Infinity, groups: null };
    const tryTargets = (ts) => {
      const used = new Set();
      const groups = [];
      let need = 0;
      phase.forEach((g, k) => {
        const got = [];
        const nums = new Set();
        cards.forEach((c, i) => {
          if (got.length >= g.n || used.has(i) || isWild(c) || isSkip(c) || !fits(c, g, ts[k])) return;
          if (g.kind === 'run') {
            if (nums.has(num(c))) return;
            nums.add(num(c));
          }
          got.push(i);
          used.add(i);
        });
        need += g.n - got.length;
        groups.push(got);
      });
      const left = Math.max(0, need - wilds) + (groups.some((x) => !x.length) ? 1 : 0);
      if (left < best.need) best = { need: left, groups, ts };
    };
    const t0 = targets(phase[0]);
    if (phase.length === 1) t0.forEach((a) => tryTargets([a]));
    else t0.forEach((a) => targets(phase[1]).forEach((b) => tryTargets([a, b])));
    return best;
  }
  function canHit(c, g) {
    if (isSkip(c)) return false;
    if (g.kind === 'set') return isWild(c) || num(c) === g.v;
    if (g.kind === 'colour') return isWild(c) || col(c) === g.c;
    if (isWild(c)) return g.hi < 12 || g.lo > 1;
    return num(c) === g.hi + 1 || num(c) === g.lo - 1;
  }
  /** Would laying these cards work? Every card must fit the phase or go on one of its groups. */
  function canLay(cards, p) {
    const phase = PHASES[p];
    const sol = solve(cards, phase);
    if (sol.need) return false;
    const used = new Set(sol.groups.flat());
    return cards.every((c, i) => {
      if (used.has(i) || isWild(c)) return true; // (a spare wild goes on any group)
      if (isSkip(c)) return false;
      // A spare real card: its number for a set, its colour for a colour group, a run's ends (roughly).
      return phase.some((g, k) => (g.kind === 'set' ? num(c) === sol.ts[k] : g.kind === 'colour' ? col(c) === sol.ts[k] : num(c) === sol.ts[k] - 1 || num(c) === sol.ts[k] + g.n));
    });
  }
  const groupLabel = (g) => (g.kind === 'set' ? 'Set of ' + g.v + 's' : g.kind === 'run' ? 'Run ' + g.lo + '–' + g.hi : 'Colour');

  window.ArkPhases = { PHASES, card, phaseText, canHit, canLay, groupLabel, isSkip };
})();
