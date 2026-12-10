(function () {
  Ark.loadCss('/games/canasta/style.css');
  const ready = Ark.loadScript('/games/canasta/cards.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function side(v, s) {
    const C = ArkCanasta;
    const on = v.turn === s && v.phase === 'play';
    const melds = v.melds[s].slice().sort(function (a, b) { return b.cards.length - a.cards.length; });
    const red = v.red3s[s].length ? ' <span class="cn-red3">' + v.red3s[s].map(function (c) { return C.card(c); }).join('') + '</span>' : '';
    return '<section class="cn-side p' + (s + 1) + (on ? ' turn' : '') + '"><header><span>' + nameOf(v, s) + red + '</span><small>' +
      v.handSizes[s] + ' in hand · ' + v.canastas[s] + ' canasta' + (v.canastas[s] === 1 ? '' : 's') + (v.opened[s] ? '' : ' · opens with ' + v.need[s]) +
      (on && v.timed && v.timeLeftMs ? ' · ⏱ <span class="cn-clock">' + secsLeft() + 's</span>' : '') + '</small><span>' + v.scores[s] + '</span></header>' +
      '<div class="cn-melds">' + (melds.length ? melds.map(function (m) { return C.meld(m); }).join('') : '<span class="none">No melds yet</span>') + '</div></section>';
  }

  function say(v) {
    const C = ArkCanasta;
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    if (v.phase === 'handEnd') return v.result.out === null ? 'The stock ran out' : nameOf(v, v.result.out) + ' goes out!';
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' starts';
    const who = nameOf(v, m.by);
    if (m.kind === 'draw') return who + ' draws two' + (m.red3 ? ' and lays a red 3!' : '');
    if (m.kind === 'pile') return who + ' takes the pile! (' + m.got + ' cards)';
    if (m.kind === 'meld') return who + ' lays down ' + m.ranks.map(function (r) { return C.rankText(r) + 's'; }).join(', ');
    if (m.kind === 'add') return who + (m.canasta ? ' makes a <b>canasta</b> of ' : ' adds to their ') + C.rankText(m.rank) + 's' + (m.canasta ? '!' : '');
    return who + ' throws away a card' + (m.late ? ' (out of time)' : '');
  }

  function scores(v) {
    const r = v.result.rows;
    const line = function (label, k) { return '<tr><td>' + label + '</td><td>' + r[0][k] + '</td><td>' + r[1][k] + '</td></tr>'; };
    return '<table class="cn-scores"><tr><th></th><th>' + nameOf(v, 0) + '</th><th>' + nameOf(v, 1) + '</th></tr>' +
      line('Melds', 'melds') + line('Canastas', 'bonus') + line('Red 3s', 'red3') + line('Going out', 'out') +
      '<tr><td>Left in hand</td><td>−' + r[0].left + '</td><td>−' + r[1].left + '</td></tr>' + line('<b>This hand</b>', 'total') +
      '<tr><td><b>Total</b></td><td><b>' + v.scores[0] + '</b></td><td><b>' + v.scores[1] + '</b></td></tr></table>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkCanasta;
    let mid;
    if (v.result && (v.phase === 'handEnd' || v.phase === 'over')) mid = '<div class="cn-mid">' + scores(v) + '</div>';
    else {
      mid = '<div class="cn-mid"><div class="pile">' + C.card('') + '<span>Stock ' + v.stock + '</span></div>' +
        '<div class="pile' + (v.frozen ? ' frozen' : '') + '">' + (v.top ? C.card(v.top, v.lastMove && v.lastMove.kind === 'discard' ? 'new' : '') : C.card('', '')) +
        '<span>' + (v.frozen ? '❄️ ' : '') + 'Pile ' + v.pileSize + '</span></div>' +
        '<div style="opacity:.8;max-width:18rem">Hand ' + v.handNo + ' · first to ' + v.target + '<br>Two canastas to go out. ❄️ frozen: only a natural pair takes it.</div></div>';
    }
    root.innerHTML = '<div class="cn-table">' + side(v, 0) + mid + side(v, 1) + '<div class="cn-say">' + say(v) + '</div></div>';
  }

  Ark.register('host', 'canasta', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'handEnd' && prev.phase !== 'handEnd') return ['reveal'];
      if (v.n > prev.n && v.lastMove) {
        const m = v.lastMove;
        if (m.kind === 'pile' || m.canasta) return ['correct'];
        if (m.kind === 'meld' || m.kind === 'add') return ['point'];
        return ['drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'cn-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.cn-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
