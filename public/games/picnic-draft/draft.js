// Picnic Draft cards for the TV and the phones, and a table's running score (as the server scores
// it). Sets window.ArkDraft.
(function () {
  const INFO = {
    fries: { icon: '🍟', name: 'Fries', text: 'A pair: 5', col: '#e0a21f' },
    taco: { icon: '🌮', name: 'Taco', text: 'Three: 10', col: '#d9692b' },
    dumpling: { icon: '🥟', name: 'Dumpling', text: '1 3 6 10 15', col: '#b98a5e' },
    pizza1: { icon: '🍕', name: '1 slice', text: 'Most slices: 6', col: '#d23f3a', n: 1 },
    pizza2: { icon: '🍕🍕', name: '2 slices', text: 'Most slices: 6', col: '#d23f3a', n: 2 },
    pizza3: { icon: '🍕🍕🍕', name: '3 slices', text: 'Most slices: 6', col: '#d23f3a', n: 3 },
    sand1: { icon: '🥪', name: 'Jam', text: '1 point', col: '#7c5fc4' },
    sand2: { icon: '🥪', name: 'Cheese', text: '2 points', col: '#7c5fc4' },
    sand3: { icon: '🥪', name: 'Club', text: '3 points', col: '#7c5fc4' },
    sauce: { icon: '🌶️', name: 'Hot sauce', text: 'Next sandwich ×3', col: '#b3262d' },
    cake: { icon: '🍰', name: 'Cake', text: 'Most at the end: 6', col: '#d65f9a' },
    fork: { icon: '🍴', name: 'Fork', text: 'Later: keep two', col: '#4b7f9c' },
  };
  const ORDER = Object.keys(INFO);
  const DUMPLINGS = [0, 1, 3, 6, 10, 15];

  function card(c, cls, attr) {
    const i = INFO[c];
    return '<span class="pd-card' + (cls ? ' ' + cls : '') + '" style="--k:' + i.col + '"' + (attr || '') + '><i' + (i.n === 3 ? ' class="many"' : '') + '>' + i.icon + '</i><b>' + i.name + '</b><small>' + i.text + '</small></span>';
  }

  /** A table's points so far (pizza as it stands against the other table). */
  function score(table, other) {
    const n = function (k) { return table.filter(function (c) { return c === k; }).length; };
    let sauces = 0;
    let sand = 0;
    table.forEach(function (c) {
      if (c === 'sauce') sauces++;
      else if (c.indexOf('sand') === 0) { sand += Number(c.slice(4)) * (sauces ? 3 : 1); if (sauces) sauces--; }
    });
    const slices = function (t) { return t.reduce(function (a, c) { return a + (INFO[c].n || 0); }, 0); };
    const a = slices(table);
    const b = slices(other);
    const pizza = a === b ? (a ? 3 : 0) : a > b ? 6 : a ? 3 : 0;
    return Math.floor(n('fries') / 2) * 5 + Math.floor(n('taco') / 3) * 10 + DUMPLINGS[Math.min(5, n('dumpling'))] + sand + pizza;
  }

  /** A table, grouped: each kind with how many. */
  function groups(table, fresh) {
    const counts = {};
    table.forEach(function (c) { counts[c] = (counts[c] || 0) + 1; });
    return ORDER.filter(function (k) { return counts[k]; }).map(function (k) {
      const i = INFO[k];
      return '<span class="pd-chip' + (fresh && fresh.indexOf(k) >= 0 ? ' new' : '') + '" style="--k:' + i.col + '"><i>' + i.icon + '</i>' + (k.indexOf('sand') === 0 ? i.name : '') + (counts[k] > 1 ? ' ×' + counts[k] : '') + '</span>';
    }).join('');
  }

  /** A table as cards, sorted by kind (the TV). */
  function spread(table) {
    return table.slice().sort(function (a, b) { return ORDER.indexOf(a) - ORDER.indexOf(b); }).map(function (c) { return card(c); }).join('');
  }

  window.ArkDraft = { INFO: INFO, card: card, score: score, groups: groups, spread: spread };
})();
