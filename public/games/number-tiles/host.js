(function () {
  Ark.loadCss('/games/number-tiles/style.css');
  const ready = Ark.loadScript('/games/number-tiles/tiles.js');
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
    const active = v.phase === 'play' && v.turn === s;
    const rack = v.racks ? '<div class="racked">' + v.racks[s].map((t) => ArkNumTiles.tile(t)).join('') + '</div>' : '';
    return '<div class="nt-side p' + (s + 1) + (active ? ' turn' : '') + '"><div class="name">' + nameOf(v, s) + '</div>' +
      (v.winsNeeded > 1 ? '<div>' + '⭐'.repeat(v.scores[s]) + '<span style="opacity:.3">' + '⭐'.repeat(Math.max(0, v.winsNeeded - v.scores[s])) + '</span></div>' : '') +
      '<div class="count">' + v.rackSizes[s] + '</div><small>tiles left' + (v.melded[s] ? '' : ' · not out yet') + '</small>' + rack +
      (v.result ? '<small>' + (v.result.out === s ? 'went out!' : v.result.left[s] + ' points left') + '</small>' : '') +
      (active && v.timed && v.timeLeftMs ? '<div>⏱ <span class="nt-secs">' + secsLeft() + 's</span></div>' : '') + '</div>';
  }

  function caption(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins' + (v.result.out === v.winner ? ', every tile laid!' : ' with the lower rack') + '</span>';
    if (v.phase === 'roundEnd') {
      const r = v.result;
      return r.winner === null ? 'The pool ran dry: a tie' : nameOf(v, r.winner) + (r.out === r.winner ? ' laid every tile!' : ' wins with the lower rack');
    }
    const m = v.lastMove;
    if (!m) return 'First meld: 30 points or more from your own tiles';
    if (m.kind === 'draw') return nameOf(v, m.by) + (m.late ? ' ran out of time and draws' : ' draws a tile');
    return nameOf(v, m.by) + ' lays ' + m.tiles.length + ' tile' + (m.tiles.length > 1 ? 's' : '') + (v.rackSizes[m.by] <= 2 ? ' · ' + v.rackSizes[m.by] + ' left!' : '');
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const fresh = v.lastMove && v.lastMove.kind === 'play' ? new Set(v.lastMove.tiles) : new Set();
    const many = v.table.flat().length > 60;
    const sets = v.table.length ? '<div class="nt-sets' + (many ? ' small' : '') + '">' + v.table.map((set) => '<span class="nt-set">' + set.map((t) => ArkNumTiles.tile(t, fresh.has(t) ? 'fresh' : '')).join('') + '</span>').join('') + '</div>' : '<div class="nt-empty">The table is empty</div>';
    root.innerHTML = '<div class="nt-head"><span>Pool <strong>' + v.pool + '</strong> tiles</span>' + (v.winsNeeded > 1 ? '<span>First to <strong>' + v.winsNeeded + '</strong></span>' : '') + '</div>' +
      '<div class="nt-table">' + side(v, 0) + sets + side(v, 1) + '</div>' +
      '<div class="nt-caption">' + caption(v) + '</div>';
  }

  Ark.register('host', 'number-tiles', {
    sounds: function (prev, v) {
      if (prev.phase !== 'over' && v.phase === 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['point'];
      if (v.n > prev.n && v.lastMove) return [v.lastMove.kind === 'play' ? 'lock' : 'drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'nt-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.nt-secs').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
