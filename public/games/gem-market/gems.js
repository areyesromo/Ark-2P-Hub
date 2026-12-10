// Gem Market: what the TV and phones share (the cards, patrons, chips and how to draw them).
(function () {
  const COLOURS = ['r', 'b', 'g', 'w', 'k'];
  const NAMES = { r: 'Ruby', b: 'Sapphire', g: 'Emerald', w: 'Diamond', k: 'Onyx', gold: 'Gold' };
  // (The same cards as server/games/gem-market.js: test/gem-market.test.js checks they match.)
  const PATTERNS = [
    [
      [{ o1: 1, o2: 1, o3: 1, o4: 1 }, 0], [{ o1: 1, o2: 1, o3: 2, o4: 1 }, 0], [{ o1: 2, o3: 2 }, 0],
      [{ o2: 2, o4: 1 }, 0], [{ o3: 3 }, 0], [{ o1: 1, o4: 3, s: 1 }, 0], [{ o2: 1, o3: 2, o4: 2 }, 0], [{ o4: 4 }, 1],
    ],
    [
      [{ o1: 2, o2: 2, o3: 3 }, 1], [{ o2: 3, o4: 2, s: 2 }, 1], [{ o1: 4, o3: 1, o4: 2 }, 2],
      [{ o3: 5 }, 2], [{ o2: 5, o4: 3 }, 2], [{ s: 6 }, 3],
    ],
    [
      [{ o1: 3, o2: 3, o3: 5, o4: 3 }, 3], [{ o4: 7 }, 4], [{ o3: 6, o4: 3, s: 3 }, 4], [{ o4: 7, s: 3 }, 5],
    ],
  ];
  const CARDS = [];
  PATTERNS.forEach(function (pats, tier) {
    COLOURS.forEach(function (colour, ci) {
      pats.forEach(function (pp) {
        const cost = {};
        Object.keys(pp[0]).forEach(function (k) { cost[k === 's' ? colour : COLOURS[(ci + Number(k[1])) % 5]] = pp[0][k]; });
        CARDS.push({ id: CARDS.length, tier, colour, points: pp[1], cost });
      });
    });
  });
  const PATRONS = [];
  COLOURS.forEach(function (c, i) { const need = {}; need[c] = 4; need[COLOURS[(i + 1) % 5]] = 4; PATRONS.push({ id: PATRONS.length, need }); });
  COLOURS.forEach(function (c, i) { const need = {}; need[c] = 3; need[COLOURS[(i + 2) % 5]] = 3; need[COLOURS[(i + 4) % 5]] = 3; PATRONS.push({ id: PATRONS.length, need }); });

  const costList = function (cost) {
    return '<ul class="cost">' + COLOURS.filter(function (c) { return cost[c]; }).map(function (c) { return '<li class="c-' + c + '">' + cost[c] + '</li>'; }).join('') + '</ul>';
  };
  function chip(col, n, cls, attr) {
    return '<span class="gm-chip c-' + col + (cls ? ' ' + cls : '') + '"' + (attr || '') + '>' + (n === undefined ? '' : n) + '</span>';
  }
  function card(id, cls, attr) {
    if (id === null || id === undefined) return '<span class="gm-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '></span>';
    const c = CARDS[id];
    return '<span class="gm-card c-' + c.colour + ' t' + (c.tier + 1) + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><header><b>' + (c.points || '') + '</b><i class="gem"></i></header>' + costList(c.cost) + '</span>';
  }
  function patron(id, cls) {
    return '<span class="gm-patron' + (cls ? ' ' + cls : '') + '"><b>3</b><span class="face">👑</span>' + costList(PATRONS[id].need).replace('class="cost"', 'class="cost need"') + '</span>';
  }
  /** What seat q would pay for card id (null if they can't): the server's rule. */
  function price(q, id) {
    const c = CARDS[id];
    let gold = 0;
    const pay = {};
    Object.keys(c.cost).forEach(function (col) {
      const owe = Math.max(0, c.cost[col] - q.gems[col]);
      pay[col] = Math.min(owe, q.chips[col]);
      gold += owe - pay[col];
    });
    return gold <= q.chips.gold ? { pay, gold } : null;
  }

  window.ArkGems = { COLOURS, NAMES, CARDS, PATRONS, chip, card, patron, price };
})();
