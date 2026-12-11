(function () {
  Ark.loadCss('/games/timeline/style.css');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let gotAt = 0;
  let tick = null;
  const cursor = { at: 0, key: '' }; // a controller's gap, on the TV

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';
  const card = (c, cls) => '<div class="tl-card' + (cls ? ' ' + cls : '') + '"><span class="y">' + c.year + '</span><span>' + esc(c.text) + '</span></div>';

  function render() {
    if (!root || !view) return;
    const v = view;
    const left = Math.max(0, v.timeLeftMs - (Date.now() - gotAt));
    const padding = v.phase === 'place' && cursor.key === v.round + ':' + v.row.length + ':' + v.turn;
    let row = '';
    v.row.forEach(function (c, i) {
      row += '<div class="tl-gap' + (padding && cursor.at === i ? ' cur p' + (v.turn + 1) : '') + '"></div>';
      const last = v.last && v.phase !== 'place' && v.last.at === i ? (v.last.ok ? 'ok' : 'bad') : '';
      row += card(c, last);
    });
    row += '<div class="tl-gap' + (padding && cursor.at === v.row.length ? ' cur p' + (v.turn + 1) : '') + '"></div>';
    let top = '';
    if (v.phase === 'place') top = '<span class="who">' + nameOf(v, v.turn) + ', where does this go?' + (left > 0 ? ' <span class="tl-clock">⏱ ' + Math.ceil(left / 1000) + ' s</span>' : '') + '</span><div class="tl-card new">' + esc(v.card.text) + '</div>';
    let say = '';
    if (v.phase === 'show') say = '✓ ' + nameOf(v, v.last.by) + ' got it right: ' + v.last.card.year;
    else if (v.phase === 'roundOver' || v.phase === 'over') {
      const l = v.last;
      say = (l.timeUp ? '⏱ Out of time! ' : '✗ ') + esc(l.card.text) + ': ' + l.card.year + '. ' + (v.phase === 'over' ? '' : nameOf(v, v.roundWinner) + ' takes the round');
      if (v.phase === 'over') say += '<br><span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins!</span>';
    }
    root.innerHTML = '<div class="tl-top"><span>' + nameOf(v, 0) + ' <b>' + v.wins[0] + '</b></span><span>Round ' + v.round + ' · first to ' + v.need + '</span><span><b>' + v.wins[1] + '</b> ' + nameOf(v, 1) + '</span></div>' +
      '<div class="tl-new">' + top + '</div><div class="tl-say">' + say + '</div><div class="tl-row">' + row + '</div>';
  }

  Ark.register('host', 'timeline', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'roundOver' && prev.phase !== 'roundOver') return ['wrong'];
      if (v.phase === 'show' && prev.phase !== 'show') return ['correct'];
      if (v.phase === 'place' && prev.phase !== 'place') return ['whoosh'];
      return [];
    },
    padHint: '◀ ▶ pick a gap in the row · A puts the card there · A: rematch at the end',
    pad: function (btn, v, slot) {
      if (v.phase === 'over') return btn === 'A' || btn === 'START' ? { type: 'rematch' } : null;
      if (v.phase !== 'place' || slot !== v.turn) return null;
      const key = v.round + ':' + v.row.length + ':' + v.turn;
      if (cursor.key !== key) { cursor.key = key; cursor.at = Math.floor(v.row.length / 2); }
      if (btn === 'LEFT' || btn === 'UP') cursor.at = Math.max(0, cursor.at - 1);
      else if (btn === 'RIGHT' || btn === 'DOWN') cursor.at = Math.min(v.row.length, cursor.at + 1);
      else if (btn === 'A') return { type: 'place', at: cursor.at };
      render();
      return null;
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'tl-host';
      el.appendChild(root);
      tick = setInterval(render, 1000);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
