(function () {
  Ark.loadCss('/games/war/style.css');
  const ready = Ark.loadScript('/games/war/cards.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function side(v, s) {
    const W = ArkWar;
    const n = v.counts[s];
    return '<div class="wr-side"><span>' + nameOf(v, s) + '</span><div class="wr-pile">' + (n ? W.card('') : '<span class="wr-card" style="opacity:.15"></span>') + '</div>' +
      '<span class="count">' + n + (n === 1 ? ' card' : ' cards') + '</span><span class="ready">' + (v.phase === 'choose' && v.ready[s] ? '✓ Ready' : '') + '</span></div>';
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    const l = v.last;
    if (v.phase === 'show' && l) {
      if (l.war) return 'Same card… it’s <b>WAR!</b>';
      return nameOf(v, l.wonBy) + ' takes ' + l.got + ' cards' + (l.got > 2 ? '! 🎉' : '');
    }
    return v.pick ? 'Pick a card on your phone!' : 'Tap to turn your card over!';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const W = ArkWar;
    const shown = v.phase === 'show' || v.phase === 'over';
    const l = v.last;
    const slot = function (s) {
      if (shown && v.played[s]) return W.card(v.played[s], 'flip' + (l && l.wonBy === s ? ' win' : ''));
      return '<span class="slot"></span>';
    };
    let mid = '<div class="wr-mid">';
    if (v.phase === 'show' && l && l.war) mid += '<div class="wr-banner">WAR!</div>';
    mid += '<div class="wr-played">' + slot(0) + slot(1) + '</div>';
    mid += '<div class="wr-pot">' + Array.from({ length: Math.min(v.pot, 12) }, function () { return W.card(''); }).join('') + '</div>';
    if (v.quick && v.phase !== 'over') mid += '<div style="opacity:.8">' + v.turnsLeft + ' turns left</div>';
    mid += '</div>';
    root.innerHTML = '<div class="wr-table">' + side(v, 0) + mid + side(v, 1) + '<div class="wr-say">' + say(v) + '</div></div>';
  }

  Ark.register('host', 'war', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.n > prev.n && v.last) return [v.last.war ? 'boom' : v.last.got > 2 ? 'correct' : 'drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'wr-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) { view = v; render(); },
    unmount: function () { root = view = null; },
  });
})();
