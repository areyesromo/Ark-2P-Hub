(function () {
  Ark.loadCss('/games/lineup/style.css');
  const ready = Ark.loadScript('/games/lineup/lineup.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function say(v, s) {
    const L = ArkLineup;
    const m = v.lastMove;
    if (v.phase === 'over') return v.winner === s ? '<span class="ark-result won">🏆 Wins!</span>' : '';
    if (!m || m.by !== s) return '';
    if (m.kind === 'late') return 'Out of time: a card thrown away';
    if (m.kind === 'swap') return 'Swaps a dead card';
    let line = m.kind === 'remove' ? 'Takes a chip off!' : L.isWildJack(m.card) ? 'Wild Jack: anywhere!' : 'Plays the ' + L.name(m.card);
    if (m.lines) line += '<br>🎉 Five in a row!';
    return '<div class="play">' + L.card(m.card) + '<span class="lu-say">' + line + '</span></div>';
  }

  function side(v, s) {
    const on = v.turn === s && v.phase === 'play';
    const dots = Array.from({ length: v.target }, function (_, k) { return '<span class="' + (k < v.lines[s] ? 'on' : '') + '"></span>'; }).join('');
    return '<section class="lu-side p' + (s + 1) + (on ? ' turn' : '') + '"><header>' + nameOf(v, s) + '</header>' +
      '<div class="lines">' + dots + ' ' + v.lines[s] + ' of ' + v.target + (v.target === 1 ? ' line' : ' lines') + '</div>' +
      '<div>' + v.handSizes[s] + ' cards' + (on && v.timed && v.timeLeftMs ? ' · ⏱ <span class="lu-clock">' + secsLeft() + 's</span>' : '') + '</div>' +
      say(v, s) + '</section>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const last = v.lastMove && (v.lastMove.kind === 'place' || v.lastMove.kind === 'remove') ? v.lastMove.cell : null;
    root.innerHTML = side(v, 0) + ArkLineup.board(v, { last }) + side(v, 1);
  }

  Ark.register('host', 'lineup', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.n > prev.n && v.lastMove) {
        const m = v.lastMove;
        if (m.lines) return ['correct'];
        if (m.kind === 'remove') return ['whoosh'];
        if (m.kind === 'place') return ['drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'lu-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.lu-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
