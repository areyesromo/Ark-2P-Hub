(function () {
  Ark.loadCss('/games/market-trade/style.css');
  const ready = Ark.loadScript('/games/market-trade/cards.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;
  let lastN = -1;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  const seals = (v, s) => '🏅'.repeat(v.seals[s]) + '<span style="opacity:.3">' + '🏅'.repeat(Math.max(0, v.winRounds - v.seals[s])) + '</span>';

  function side(v, s) {
    const active = v.phase === 'play' && v.turn === s;
    let backs = '';
    for (let k = 0; k < v.handSizes[s]; k++) backs += ArkMarket.card(null);
    return '<div class="mt-side p' + (s + 1) + (active ? ' turn' : '') + '"><div class="name">' + nameOf(v, s) + '</div>' +
      '<div class="seals">' + seals(v, s) + '</div>' +
      '<div class="coins">🪙 ' + v.coins[s] + '</div>' +
      '<small>' + (v.bonusCounts[s] ? '+ ' + v.bonusCounts[s] + ' bonus token' + (v.bonusCounts[s] > 1 ? 's' : '') : 'no bonus tokens') + '</small>' +
      '<div>🐫 × ' + v.herds[s] + '</div>' +
      '<div class="backs">' + (backs || '<small>no cards</small>') + '</div>' +
      (active && v.timed && v.timeLeftMs ? '<div>⏱ <span class="mt-secs">' + secsLeft() + 's</span></div>' : '') + '</div>';
  }

  function caption(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    if (v.phase === 'roundEnd') {
      const r = v.result;
      return r.winner === null ? 'Round ' + v.round + ': a dead heat, play again' : nameOf(v, r.winner) + ' wins round ' + v.round + ', ' + r.totals[r.winner] + ' to ' + r.totals[1 - r.winner];
    }
    const m = v.lastMove;
    if (!m) return 'Sell sets early for the best prices, or wait for bigger bonuses';
    const I = ArkMarket.ICON;
    if (m.kind === 'take') return nameOf(v, m.by) + ' takes ' + I[m.good] + ' ' + ArkMarket.NAMES[m.good];
    if (m.kind === 'camels') return nameOf(v, m.by) + ' takes ' + m.count + ' camel' + (m.count > 1 ? 's' : '') + ' 🐫';
    if (m.kind === 'swap') return nameOf(v, m.by) + ' swaps for ' + m.took.map((g) => I[g]).join('') + ', giving ' + m.gave.map((g) => I[g]).join('') + '🐫'.repeat(m.camels);
    return nameOf(v, m.by) + ' sells ' + m.count + ' ' + I[m.good] + ' for ' + m.coins + ' coins' + (m.bonus ? ' + a ' + m.bonus + '-card bonus' : '');
  }

  /** The round's sums once it's over: coins, bonus tokens, the camel bonus. */
  function sums(v) {
    const r = v.result;
    const row = (label, f) => '<span>' + label + '</span><b>' + f(0) + '</b><b>' + f(1) + '</b>';
    return '<div class="mt-sums"><span></span>' + nameOf(v, 0) + nameOf(v, 1) +
      row('Goods', (s) => r.coins[s]) +
      row('Bonus tokens', (s) => (r.bonuses[s].length ? r.bonuses[s].join(' + ') : '–')) +
      row('Camel bonus 🐫', (s) => (r.camelBonus === s ? 5 : '–')) +
      row('Total', (s) => '<strong>' + r.totals[s] + '</strong>') + '</div>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const fresh = v.n !== lastN && lastN >= 0;
    lastN = v.n;
    const market = v.market.map((c) => ArkMarket.card(c, fresh ? 'new' : '')).join('');
    root.innerHTML = '<div class="mt-head"><span>Round <strong>' + v.round + '</strong></span><span>Bonus tokens left <strong>' + v.bonusLeft[3] + '·' + v.bonusLeft[4] + '·' + v.bonusLeft[5] + '</strong></span></div>' +
      '<div class="mt-table">' + side(v, 0) + '<div class="mt-mid">' +
      (v.phase === 'play' ? '<div class="mt-market">' + market + '<div class="mt-deck">' + (v.deck ? ArkMarket.card(null) : '') + '<span>' + v.deck + ' left</span></div></div>' : sums(v)) +
      ArkMarket.piles(v) + '</div>' + side(v, 1) + '</div>' +
      '<div class="mt-caption">' + caption(v) + '</div>';
  }

  Ark.register('host', 'market-trade', {
    sounds: function (prev, v) {
      if (prev.phase !== 'over' && v.phase === 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['point'];
      if (v.n > prev.n) return [v.lastMove && v.lastMove.kind === 'sell' ? 'point' : 'drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'mt-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.mt-secs').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; lastN = -1; },
  });
})();
