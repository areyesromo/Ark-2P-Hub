(function () {
  Ark.loadCss('/games/picnic-draft/style.css');
  const ready = Ark.loadScript('/games/picnic-draft/draft.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';

  function side(v, s) {
    const D = ArkDraft;
    let backs = '';
    for (let i = 0; i < v.handSizes[s]; i++) backs += '<span class="pd-back"></span>';
    const picked = v.phase === 'pick' ? (v.picked[s] ? '✅ Picked' : '🤔 Choosing…') : '';
    return '<section class="pd-side p' + (s + 1) + '"><header>' + nameOf(v, s) + '<small>' + v.totals[s] + ' pts · 🍰 ' + v.cakes[s] + '</small></header>' +
      '<div class="pd-picked">' + picked + '</div><div class="pd-hand">' + backs + '</div>' +
      '<div>This round: <b>' + D.score(v.tables[s], v.tables[1 - s]) + '</b></div>' +
      '<div class="pd-spread">' + D.spread(v.tables[s]) + '</div></section>';
  }

  function scores(v) {
    if (!v.result) return '';
    const rows = [['🍟 Fries', 'fries'], ['🌮 Tacos', 'taco'], ['🥟 Dumplings', 'dumpling'], ['🍕 Pizza', 'pizza'], ['🥪 Sandwiches', 'sandwich']];
    if ('cake' in v.result[0]) rows.push(['🍰 Cake', 'cake']);
    return '<table class="pd-scores"><tr><th></th><th>' + nameOf(v, 0) + '</th><th>' + nameOf(v, 1) + '</th></tr>' +
      rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + v.result[0][r[1]] + '</td><td>' + v.result[1][r[1]] + '</td></tr>'; }).join('') +
      '<tr class="total"><td>Round ' + v.round + '</td><td>' + v.result[0].total + '</td><td>' + v.result[1].total + '</td></tr>' +
      '<tr class="total"><td>Total</td><td>' + v.totals[0] + '</td><td>' + v.totals[1] + '</td></tr></table>';
  }

  function say(v) {
    if (v.phase === 'over') {
      if (v.draw) return '<span class="ark-result draw">A draw!</span>';
      return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins, ' + v.totals[v.winner] + ' to ' + v.totals[1 - v.winner] + '</span>';
    }
    if (v.phase === 'roundEnd') return 'Round ' + v.round + ' scored. Next round soon…';
    if (v.phase === 'pick') return 'Keep one card, pass the rest' + (v.timed && v.timeLeftMs ? ' · ⏱ <span class="pd-clock">' + secsLeft() + 's</span>' : '');
    return '';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const D = ArkDraft;
    let mid = '<div class="pd-mid"><div>Round <b>' + v.round + '</b> of ' + v.rounds + '</div>';
    if ((v.phase === 'reveal' || v.phase === 'pick') && v.lastPicks && v.phase === 'reveal') {
      mid += '<div class="pd-reveal">' + [0, 1].map(function (s) {
        const p = v.lastPicks[s];
        const cards = p.cards.map(function (c) { return D.card(c, 'new'); }).join('');
        return '<div>' + (p.cards.length > 1 ? '<div class="two">' + cards + '</div>' : cards) + '<span>' + nameOf(v, s) + (p.fork ? ' 🍴' : '') + '</span></div>';
      }).join('') + '</div>';
    }
    if (v.phase === 'roundEnd' || v.phase === 'over') mid += scores(v);
    mid += '<div class="pd-say">' + say(v) + '</div></div>';
    root.innerHTML = '<div class="pd-table">' + side(v, 0) + mid + side(v, 1) + '</div>';
  }

  Ark.register('host', 'picnic-draft', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['point'];
      if (v.n > prev.n) return ['reveal'];
      if (v.picked[0] + v.picked[1] > prev.picked[0] + prev.picked[1]) return ['lock'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'pd-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.pd-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
