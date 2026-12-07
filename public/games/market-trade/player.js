(function () {
  Ark.loadCss('/games/market-trade/style.css');
  const ready = Ark.loadScript('/games/market-trade/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  // What's picked: market cards (by place) and hand cards (by place); camels picks the market's camels.
  let pickM = [];
  let pickH = [];
  let camels = false;

  const clear = function () { pickM = []; pickH = []; camels = false; };
  const toggle = function (list, i) { const k = list.indexOf(i); if (k >= 0) list.splice(k, 1); else list.push(i); };

  /** The move the picked cards make, or null. */
  function move(v) {
    const herd = v.herds[v.you];
    if (camels) return { type: 'camels' };
    const give = pickH.map(function (i) { return v.hand[i]; });
    if (pickM.length === 1 && !pickH.length) return { type: 'take', at: pickM[0] };
    if (!pickM.length && pickH.length && give.every(function (g) { return g === give[0]; })) return { type: 'sell', good: give[0], count: give.length };
    if (pickM.length >= 2) return { type: 'swap', take: pickM.slice(), give: give, camels: Math.min(herd + 1, pickM.length - give.length) };
    return null;
  }

  function label(v, m) {
    const I = ArkMarket.ICON;
    if (m.type === 'camels') return 'Take ' + ArkMarket.count(v.market, 'camel') + ' 🐫';
    if (m.type === 'take') return 'Take ' + I[v.market[m.at]] + ' ' + ArkMarket.NAMES[v.market[m.at]];
    if (m.type === 'sell') {
      const coins = v.tokens[m.good].slice(0, m.count).reduce(function (a, b) { return a + b; }, 0);
      return 'Sell ' + m.count + ' ' + I[m.good] + ' for ' + coins + (m.count >= 3 ? ' + bonus' : '');
    }
    return 'Swap: take ' + m.take.length + ', give ' + m.give.map(function (g) { return I[g]; }).join('') + (m.camels > 0 ? '🐫'.repeat(m.camels) : '');
  }

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (v.phase !== 'play' || v.turn !== v.you) return;
    const mk = e.target.closest('[data-m]');
    if (mk) {
      const i = Number(mk.getAttribute('data-m'));
      if (v.market[i] === 'camel') { const was = camels; clear(); camels = !was; } else { camels = false; toggle(pickM, i); }
      api.vibrate(8);
      return render();
    }
    const h = e.target.closest('[data-h]');
    if (h) { camels = false; toggle(pickH, Number(h.getAttribute('data-h'))); api.vibrate(8); return render(); }
    if (e.target.closest('.mt-clear')) { clear(); return render(); }
    if (e.target.closest('.mt-go')) {
      const m = move(v);
      if (m && !ArkMarket.check(m, v.hand, v.herds[v.you], v.market)) { api.send(m); api.vibrate(15); clear(); }
    }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd') {
      const r = v.result;
      return r.winner === null ? 'A dead heat: one more round' : (r.winner === me ? 'You win the round, ' : 'They win the round, ') + r.totals[me] + ' to ' + r.totals[1 - me];
    }
    if (v.turn !== me) return 'Their turn…';
    return '<strong>Your turn!</strong> Take, swap or sell';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    const mine = v.phase === 'play' && v.turn === me;
    const bonus = (v.myBonuses || []).reduce(function (a, b) { return a + b; }, 0);
    let html = '<div class="mt-ptop"><span>You <b>🪙 ' + v.coins[me] + '</b>' + (bonus ? ' <small>+' + bonus + '</small>' : '') + ' · 🏅' + v.seals[me] + '</span><span>deck ' + v.deck + '</span><span>Them <b>🪙 ' + v.coins[1 - me] + '</b> · 🏅' + v.seals[1 - me] + '</span></div>' +
      '<p class="mt-msg">' + message(v) + '</p>';
    html += '<div class="mt-board">' + ArkMarket.piles(v);
    if (v.phase === 'play') {
      html += '<p class="mt-label">The market</p><div class="mt-row">' + v.market.map(function (c, i) {
        const on = pickM.indexOf(i) >= 0 || (camels && c === 'camel');
        return '<button type="button" data-m="' + i + '"' + (mine ? '' : ' disabled') + '>' + ArkMarket.card(c, on ? 'on' : '') + '</button>';
      }).join('') + '</div>';
    }
    html += '</div>';
    if (v.hand) {
      html += '<p class="mt-label">Your cards (' + v.hand.length + '/7) · 🐫 × ' + v.herds[me] + ' · them: ' + v.handSizes[1 - me] + ' cards, 🐫 × ' + v.herds[1 - me] + '</p>';
      html += '<div class="mt-hand">' + (v.hand.length ? v.hand.map(function (c, i) {
        return '<button type="button" data-h="' + i + '"' + (mine ? '' : ' disabled') + '>' + ArkMarket.card(c, pickH.indexOf(i) >= 0 ? 'on' : '') + '</button>';
      }).join('') : '<small>No cards</small>') + '</div>';
    }
    if (mine) {
      const m = move(v);
      const why = m ? ArkMarket.check(m, v.hand, v.herds[me], v.market) : null;
      html += '<p class="mt-why">' + (m ? why || '' : pickM.length || pickH.length ? 'Pick one market card to take it, two or more to swap, or cards of one kind to sell' : 'Tap market cards to take or swap, your cards to sell') + '</p>';
      html += '<div class="mt-actions"><button type="button" class="primary mt-go"' + (m && !why ? '' : ' disabled') + '>' + (m ? label(v, m) : 'Pick cards') + '</button><button type="button" class="mt-clear">Clear</button></div>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'market-trade', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'mt-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!prev || v.n !== prev.n || v.phase !== prev.phase) clear();
      if (prev && v.phase === 'play' && v.turn === v.you && prev.turn !== v.you) api.vibrate(40);
      render();
      Ark.phoneClock(v.phase === 'play' && v.turn === v.you && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; clear(); },
  });
})();
