(function () {
  Ark.loadCss('/games/expeditions/style.css');
  const ready = Ark.loadScript('/games/expeditions/cards.js');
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
    const round = v.running[s].reduce(function (a, b) { return a + b; }, 0);
    return '<div class="ex-side p' + (s + 1) + (active ? ' turn' : '') + '"><div class="name">' + nameOf(v, s) + '</div>' +
      '<div class="total">' + v.totals[s] + '</div><small>this round ' + (round > 0 ? '+' : '') + round + '</small>' +
      (active ? '<div>' + (v.stage === 'play' ? 'Playing a card' : 'Drawing') + (v.timed && v.timeLeftMs ? ' · ⏱ <span class="ex-secs">' + secsLeft() + 's</span>' : '') + '</div>' : '') + '</div>';
  }

  function caption(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins, ' + v.totals[v.winner] + ' to ' + v.totals[1 - v.winner] + '</span>';
    if (v.phase === 'roundEnd') {
      const r = v.result;
      return 'Round ' + v.round + ': ' + nameOf(v, 0) + ' ' + (r.scores[0] > 0 ? '+' : '') + r.scores[0] + ' · ' + nameOf(v, 1) + ' ' + (r.scores[1] > 0 ? '+' : '') + r.scores[1];
    }
    const m = v.lastMove;
    if (!m) return 'Start expeditions with care: each costs 20';
    const where = m.to === 'row' ? 'plays the ' + (ArkTrek.value(m.card) || 'wager') + ' on ' + ArkTrek.NAMES[m.card[0]] : 'throws away ' + (/^[AEIOU]/.test(ArkTrek.NAMES[m.card[0]]) ? 'an ' : 'a ') + ArkTrek.NAMES[m.card[0]] + ' ' + (ArkTrek.value(m.card) || 'wager');
    return nameOf(v, m.by) + ' ' + where + (m.drew === 'deck' ? ', draws from the deck' : ', takes the ' + ArkTrek.NAMES[m.drew] + ' card');
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    root.innerHTML = '<div class="ex-head"><span>Round <strong>' + v.round + '</strong> of ' + v.rounds + '</span><span>Deck <strong>' + v.deck + '</strong></span></div>' +
      '<div class="ex-table">' + side(v, 1) + '<div class="ex-mid">' + ArkTrek.rows(v, 1, true) + ArkTrek.discards(v) + ArkTrek.rows(v, 0, false) + '</div>' + side(v, 0) + '</div>' +
      '<div class="ex-caption">' + caption(v) + '</div>';
  }

  Ark.register('host', 'expeditions', {
    sounds: function (prev, v) {
      if (prev.phase !== 'over' && v.phase === 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['point'];
      if (v.n > prev.n) return ['drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'ex-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.ex-secs').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
