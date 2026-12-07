(function () {
  Ark.loadCss('/games/blackjack/style.css');
  Ark.loadCss('/games/card-golf/style.css');
  const ready = Promise.all([Ark.loadScript('/games/blackjack/table.js'), Ark.loadScript('/games/card-golf/grid.js')]);
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';

  function seat(v, s) {
    const active = (v.phase === 'draw' || v.phase === 'place') && v.turn === s;
    const m = v.lastMove;
    const fresh = m && m.by === s && (m.kind === 'swap' || m.kind === 'throw') ? m.at : -1;
    const ended = v.phase === 'holeEnd' || v.phase === 'over';
    return '<section class="cg-seat p' + (s + 1) + (active ? ' turn' : '') + '"><header>' + nameOf(v, s) + '</header>' +
      ArkCardGolf.grid(v.grids[s], { fresh: fresh }) +
      '<div class="cg-sum">' + (ended && v.result ? 'This hole <b>' + v.result.scores[s] + '</b>' : 'Showing <b>' + ArkCardGolf.showing(v.grids[s]) + '</b>') + ' · total ' + v.totals[s] + '</div>' +
      (v.out === s && !ended ? '<span class="cg-tag">All up! One last turn for the other</span>' : '') +
      (active && v.timed && v.timeLeftMs ? '<div>⏱ <span class="cg-clock">' + secsLeft() + 's</span></div>' : '') + '</section>';
  }

  function caption(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins, ' + v.totals[v.winner] + ' to ' + v.totals[1 - v.winner] + '</span>';
    if (v.phase === 'holeEnd') return 'Hole ' + v.hole + ': ' + nameOf(v, 0) + ' ' + v.result.scores[0] + ', ' + nameOf(v, 1) + ' ' + v.result.scores[1] + (v.hole >= v.holes && v.totals[0] === v.totals[1] ? ' · tied: one more hole!' : '');
    if (v.phase === 'flip') return 'Turn up two cards each';
    const m = v.lastMove;
    if (v.phase === 'place' && v.held) return nameOf(v, v.turn) + (v.held.from === 'deck' ? ' drew from the deck' : ' took the discard');
    if (m && m.kind === 'throw') return nameOf(v, m.by) + ' threw it away' + (m.at >= 0 ? ' and turned one up' : '');
    if (m && m.kind === 'swap') return nameOf(v, m.by) + ' swapped it in';
    return 'Lowest score wins';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const top = v.discard[v.discard.length - 1];
    const middle = '<div class="cg-middle"><div>Hole <b>' + v.hole + '</b> of ' + v.holes + '</div>' +
      '<div class="cg-piles"><div class="cg-pile">' + ArkBJ.card(null) + '<span>Deck ' + v.deck + '</span></div>' +
      '<div class="cg-pile">' + (top ? ArkBJ.card(top) : '<div class="bj-card back" style="opacity:.2"></div>') + '<span>Discard</span></div></div>' +
      '<div class="cg-held">' + (v.held ? ArkBJ.card(v.held.card) + '<span>in hand</span>' : '') + '</div>' +
      ArkCardGolf.scorecard(v, [nameOf(v, 0), nameOf(v, 1)]) + '</div>';
    root.innerHTML = '<div class="cg-table">' + seat(v, 0) + middle + seat(v, 1) + '<div class="cg-caption">' + caption(v) + '</div></div>';
  }

  Ark.register('host', 'card-golf', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'holeEnd' && prev.phase !== 'holeEnd') return ['reveal'];
      if (v.n > prev.n) return [v.lastMove && v.lastMove.kind === 'swap' ? 'drop' : 'whoosh'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'cg-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.cg-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
