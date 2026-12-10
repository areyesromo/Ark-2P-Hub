(function () {
  Ark.loadCss('/games/blackjack/style.css');
  Ark.loadCss('/games/pinochle/style.css');
  const ready = Ark.loadScript('/games/blackjack/table.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const SUIT = { S: '♠ Spades', H: '♥ Hearts', D: '♦ Diamonds', C: '♣ Clubs' };
  // Card ids carry which of the two copies they are ('QS2'): the picture doesn't.
  const card = (c) => ArkBJ.card(c ? c.slice(0, -1) : null);
  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';

  function seat(v, slot) {
    let backs = '';
    const hidden = v.handCounts[slot] - v.melded[slot].length;
    for (let k = 0; k < hidden; k++) backs += card(null);
    const status = v.turn !== slot ? '' : v.phase === 'meld' ? 'Melding…' : 'To play';
    return '<section class="pn-seat p' + (slot + 1) + (v.turn === slot ? ' turn' : '') + '">' +
      '<header>' + nameOf(v, slot) + (v.dealer === slot ? ' <span class="pn-dealer">Dealer</span>' : '') + '<span class="pn-score">' + v.scores[slot] + '</span></header>' +
      '<div class="pn-backs">' + backs + '</div>' +
      '<div class="pn-label">Melds: <b>' + v.meldPts[slot] + '</b> · tricks ' + v.tricks[slot] + '</div>' +
      '<div class="pn-melds">' + v.melded[slot].map(card).join('') + '</div>' +
      '<footer>' + status + (status && v.timed && v.timeLeftMs ? ' · ⏱ <span class="pn-secs">' + secsLeft() + 's</span>' : '') + '</footer></section>';
  }

  function middle(v) {
    if (v.phase === 'handEnd' || v.phase === 'over') {
      const r = v.result;
      return '<div class="pn-sum">' + [0, 1].map(function (s) {
        return '<div>' + nameOf(v, s) + ': melds ' + r.melds[s] + ' + tricks ' + r.tricks[s] + ' → <b>+' + r.gained[s] + '</b></div>';
      }).join('') + (v.phase === 'over' ? '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins</span>' : '') + '</div>';
    }
    let html = '<div class="pn-trumps"><span>Trumps: <b>' + SUIT[v.trump] + '</b></span>' +
      (v.trumpCard ? card(v.trumpCard) : '') + (v.stock - (v.trumpCard ? 1 : 0) > 0 ? '<span class="stock">' + card(null) + '<b>' + (v.stock - 1) + '</b></span>' : '') + '</div>';
    const cards = v.phase === 'trick' && v.lastTrick ? v.lastTrick.cards : v.trick;
    html += '<div class="pn-trick">' + cards.map(function (t) { return '<div class="pn-play p' + (t.by + 1) + '">' + card(t.card) + '</div>'; }).join('') + '</div>';
    const last = v.meldLog[v.meldLog.length - 1];
    let note;
    if (v.phase === 'trick' && v.lastTrick) note = nameOf(v, v.lastTrick.winner) + ' takes it';
    else if (v.phase === 'meld') note = nameOf(v, v.turn) + ' may lay down a meld';
    else if (last && v.trick.length === 0) note = nameOf(v, last.by) + ' melded <b>' + esc(last.name) + '</b> for ' + last.points;
    else note = v.strict ? 'The last tricks: follow suit, and win it if you can' : 'No need to follow suit while there’s stock';
    return html + '<div class="pn-note">' + note + '</div>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    root.innerHTML = '<div class="pn-head">Hand <strong>' + v.deal + '</strong> · first to <strong>' + v.target + '</strong></div>' +
      '<div class="pn-table">' + seat(v, 0) + '<div class="pn-middle">' + middle(v) + '</div>' + seat(v, 1) + '</div>';
  }

  Ark.register('host', 'pinochle', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.meldLog.length > prev.meldLog.length) return ['correct'];
      if (v.phase === 'trick' && prev.phase !== 'trick') return ['point'];
      if (v.n > prev.n) return ['knock'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'pn-host';
      el.appendChild(root);
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.pn-secs').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
