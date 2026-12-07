(function () {
  Ark.loadCss('/games/build-piles/style.css');
  const ready = Ark.loadScript('/games/build-piles/piles.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  const show = (c) => (c === 0 ? 'a wild' : 'a ' + c);

  function side(v, s) {
    const P = ArkPiles;
    const m = v.lastMove;
    const fresh = (kind, i) => m && v.n === m.n && m.by === s && m.kind === kind && (i === undefined || m.to === i);
    const left = v.stockLeft[s];
    const fans = v.discards[s].map(function (pile, i) {
      // The last few cards of each discard pile, fanned down so the top one shows in full.
      const shown = pile.slice(-5);
      return '<div class="bp-fan">' + (shown.length ? shown.map(function (c, k) { return P.card(c, k === shown.length - 1 && fresh('discard', i) ? 'new' : ''); }).join('') : P.slot()) + '</div>';
    }).join('');
    let hand = '';
    for (let i = 0; i < v.handSizes[s]; i++) hand += P.card(null);
    return '<section class="bp-side p' + (s + 1) + (v.turn === s ? ' turn' : '') + '"><header>' + nameOf(v, s) +
      (v.turn === s && v.timed && v.timeLeftMs ? '<small>⏱ <span class="bp-clock">' + secsLeft() + 's</span></small>' : '') + '</header>' +
      '<div class="bp-stock">' + (left ? P.card(v.stockTops[s]) : P.slot('Empty!')) + '<div class="count">' + left + '<small>in the stock</small></div></div>' +
      '<div class="bp-bar"><i style="width:' + Math.round(100 * (1 - left / v.stockSize)) + '%"></i></div>' +
      '<div class="bp-handrow">' + hand + '</div>' +
      '<div class="bp-discards">' + fans + '</div></section>';
  }

  function say(v) {
    if (v.phase === 'over') {
      if (v.draw) return '<span class="ark-result draw">A draw!</span>';
      return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins' + (v.stockLeft[v.winner] ? ' (the smaller stock)' : ': the stock is empty!') + '</span>';
    }
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' starts. Count up from 1 to 12';
    const who = nameOf(v, m.by);
    if (m.kind === 'discard') return who + ' discards ' + show(m.card) + (m.late ? ' (out of time)' : '');
    const from = m.from === 'stock' ? ' from the stock' : m.from === 'discard' ? ' from a discard pile' : '';
    return who + ' plays ' + show(m.card) + (m.card === 0 ? ' as the ' + m.value : '') + from + (m.done ? ': 12, pile cleared!' : '');
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const P = ArkPiles;
    const m = v.lastMove;
    const builds = v.builds.map(function (b, i) {
      const fresh = m && v.n === m.n && m.kind === 'play' && m.to === i;
      if (fresh && m.done) return '<div class="bp-build">' + P.card(12, 'new') + '<span>Done!</span></div>';
      return '<div class="bp-build">' + (b.n ? P.card(b.top, fresh ? 'new' : '', '', b.n) : P.slot('1')) + '<span>' + (b.n ? 'next ' + (b.n + 1) : 'start') + '</span></div>';
    }).join('');
    const mid = '<div class="bp-mid"><div class="bp-builds">' + builds + '</div>' +
      '<div class="bp-deck">' + P.card(null) + '<span>Deck <b>' + v.deck + '</b></span></div>' +
      '<div class="bp-say">' + say(v) + '</div></div>';
    root.innerHTML = '<div class="bp-table">' + side(v, 0) + mid + side(v, 1) + '</div>';
  }

  Ark.register('host', 'build-piles', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.n > prev.n && v.lastMove) {
        if (v.lastMove.done) return ['coin'];
        return [v.lastMove.kind === 'discard' ? 'whoosh' : 'drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'bp-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.bp-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
