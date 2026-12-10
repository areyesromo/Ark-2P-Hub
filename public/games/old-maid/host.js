(function () {
  Ark.loadCss('/games/old-maid/style.css');
  const ready = Ark.loadScript('/games/old-maid/maid.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function seat(v, s) {
    const M = ArkMaid;
    const taking = v.phase === 'play' && v.turn === s;
    const m = v.lastMove;
    const landed = m && m.kind === 'take' && m.by === s && !m.pair ? m.id : null;
    const fan = v.backs[s].map(function (id) {
      const cls = (v.point === id && v.turn === 1 - s ? 'pointed' : '') + (id === landed ? ' new' : '');
      return M.card('', cls);
    }).join('');
    const tally = v.need > 1 ? ' · ' + v.wins[s] + ' won' : '';
    return '<section class="om-seat p' + (s + 1) + (taking ? ' turn' : '') + '"><header><span>' + nameOf(v, s) + '</span><small>' + v.backs[s].length + (v.backs[s].length === 1 ? ' card · ' : ' cards · ') + v.pairs[s] + (v.pairs[s] === 1 ? ' pair' : ' pairs') + tally +
      (taking && v.timed && v.timeLeftMs ? ' · ⏱ <span class="om-clock">' + secsLeft() + 's</span>' : '') + '</small></header><div class="om-fan">' + fan + '</div></section>';
  }

  function say(v) {
    const M = ArkMaid;
    if (v.phase === 'over' || v.phase === 'roundEnd') {
      const stuck = nameOf(v, v.loser) + ' is stuck with the Old Maid!';
      return M.card('M') + '<span>' + stuck + (v.phase === 'over' ? '<br><span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>' : '') + '</span>';
    }
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' takes first';
    if (m.kind === 'shuffle') return nameOf(v, m.by) + ' shuffles their hand 🔀';
    const who = nameOf(v, m.by);
    if (m.pair) return who + ' makes a pair! ' + M.card(m.pair[0]) + M.card(m.pair[1]);
    return who + ' takes a card' + (m.late ? ' (out of time)' : '') + (v.phase === 'play' ? ' · ' + nameOf(v, v.turn) + '’s go' : '');
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    root.innerHTML = '<div class="om-table">' + seat(v, 0) + '<div class="om-say">' + say(v) + '</div>' + seat(v, 1) + '</div>';
  }

  Ark.register('host', 'old-maid', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['reveal'];
      if (v.n > prev.n && v.lastMove) {
        const m = v.lastMove;
        if (m.kind === 'shuffle') return ['whoosh'];
        return [m.pair ? 'correct' : 'drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'om-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.om-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
