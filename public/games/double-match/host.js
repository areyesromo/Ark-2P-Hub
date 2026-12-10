(function () {
  Ark.loadCss('/games/double-match/style.css');
  const ready = Ark.loadScript('/games/double-match/cards.js');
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
    const D = ArkDouble;
    const on = v.turn === s && v.phase === 'play';
    const backs = Array.from({ length: v.handSizes[s] }, function () { return D.card(''); }).join('');
    return '<section class="dm-seat p' + (s + 1) + (on ? ' turn' : '') + '"><header>' + nameOf(v, s) + '<span>' + v.scores[s] + ' pts</span></header>' +
      '<div class="back-row">' + backs + '<span style="margin-left:0.8rem">' + v.handSizes[s] + '</span>' +
      (on && v.timed && v.timeLeftMs ? '<span style="margin-left:auto">⏱ <span class="dm-clock">' + secsLeft() + 's</span></span>' : '') + '</div></section>';
  }

  function spot(r) {
    const D = ArkDouble;
    return '<span class="dm-spot' + (r.by ? ' used' : '') + '">' + D.card(r.card) + (r.by ? '<span class="on-top">' + r.by.map(function (c) { return D.card(c, 'new'); }).join('') + '</span>' : '') + '</span>';
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    if (v.phase === 'handEnd') return nameOf(v, v.result.winner) + ' empties their hand: +' + v.result.gain + ' points';
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' starts';
    const who = nameOf(v, m.by);
    if (m.kind === 'match') {
      const what = m.cards.length === 2 ? 'a double match' : 'a match';
      if (m.bonus === 2) return who + ' makes a <b>double colour match</b>! ' + nameOf(v, 1 - m.by) + ' draws a card';
      if (m.bonus === 1) return who + ' makes a colour match: a card into the row';
      return who + ' makes ' + what;
    }
    if (m.kind === 'draw') return who + ' can’t match and draws';
    if (m.kind === 'place') return who + ' puts a card into the row' + (m.late ? ' (out of time)' : '');
    return '';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const D = ArkDouble;
    let mid = '<div class="dm-mid">';
    if (v.result && (v.phase === 'handEnd' || v.phase === 'over')) {
      mid += '<div class="dm-reveal">' + [0, 1].map(function (s) {
        return '<section><header>' + nameOf(v, s) + '<span>' + (v.result.winner === s ? 'Out! +' + v.result.gain : v.result.hands[s].length + ' left') + '</span></header><div class="cards">' +
          v.result.hands[s].map(function (c) { return D.card(c); }).join('') + '</div></section>';
      }).join('') + '</div>';
    } else {
      mid += '<div class="dm-row">' + v.row.map(spot).join('') + '</div>';
      mid += '<div class="dm-info">Match a card by its number, or two that add up to it. Same colour: a bonus card goes too.</div>';
    }
    mid += '<div class="dm-info">Hand ' + v.handNo + ' · first to ' + v.target + ' · deck ' + v.deck + '</div></div>';
    root.innerHTML = '<div class="dm-table"><div class="dm-seats">' + seat(v, 0) + seat(v, 1) + '</div>' + mid + '<div class="dm-say">' + say(v) + '</div></div>';
  }

  Ark.register('host', 'double-match', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'handEnd' && prev.phase !== 'handEnd') return ['reveal'];
      if (v.n > prev.n && v.lastMove) {
        const m = v.lastMove;
        if (m.kind === 'match') return [m.bonus ? 'correct' : 'point'];
        return ['drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'dm-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.dm-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
