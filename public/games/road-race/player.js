(function () {
  Ark.loadCss('/games/road-race/style.css');
  const ready = Ark.loadScript('/games/road-race/road.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let sel = -1; // the card picked

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand && v.hand.length;

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const c = e.target.closest('[data-i]');
    if (c) {
      const i = Number(c.getAttribute('data-i'));
      sel = sel === i ? -1 : i;
      api.vibrate(6);
      return render();
    }
    if (sel < 0) return;
    if (e.target.closest('.play') && !e.target.closest('.play').disabled) api.send({ type: 'play', i: sel });
    else if (e.target.closest('.toss')) api.send({ type: 'discard', i: sel });
    else return;
    sel = -1;
    api.vibrate(14);
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'handEnd') return 'Hand over: you ' + v.result.rows[me].total + ', them ' + v.result.rows[1 - me].total;
    if (!myGo(v)) return 'Their turn…';
    if (sel < 0) return '<strong>Your turn:</strong> pick a card to play or throw away';
    return '<strong>' + ArkRoad.INFO[v.hand[sel]].name + '</strong>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const R = ArkRoad;
    const me = v.you;
    const mine = v.cars[me];
    const theirs = v.cars[1 - me];
    const go = myGo(v);
    let html = '<div class="rr-ptop"><span>Hand <b>' + v.round + '</b></span><span>You <b>' + v.totals[me] + '</b></span><span>Them <b>' + v.totals[1 - me] + '</b></span><span>Deck <b>' + v.deck + '</b></span></div>';
    const carBox = function (label, car) {
      return '<div>' + label + ' <b>' + car.km + ' km</b><br>' + R.status(car) + (car.safeties.length ? '<br>' + car.safeties.map(function (c) { return R.INFO[c].icon; }).join(' ') : '') + '</div>';
    };
    html += '<div class="rr-cars">' + carBox('You', mine) + carBox('Them', theirs) + '</div>';
    html += '<p class="rr-msg">' + message(v) + '</p>';
    html += '<div class="rr-hand">' + (v.hand || []).map(function (c, i) {
      const ok = go && R.canPlay(c, mine, theirs);
      return '<button type="button" data-i="' + i + '" class="' + (ok ? 'ok' : '') + (sel === i ? ' on' : '') + '">' + R.card(c) + '</button>';
    }).join('') + '</div>';
    if (go) {
      const can = sel >= 0 && R.canPlay(v.hand[sel], mine, theirs);
      const k = sel >= 0 ? R.INFO[v.hand[sel]].kind : '';
      html += '<div class="rr-actions"><button type="button" class="primary play"' + (can ? '' : ' disabled') + '>' + (k === 'hazard' ? '💥 Play it on them' : '▶ Play it') + '</button>' +
        '<button type="button" class="toss"' + (sel >= 0 ? '' : ' disabled') + '>🗑️ Throw away</button></div>';
      html += '<p class="rr-help">Green edge: you can play it. Keep a safety: if they play its hazard on you, it counters (+300).</p>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'road-race', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'rr-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || !prev || prev.n !== v.n || (v.hand && sel >= v.hand.length)) sel = -1;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; sel = -1; },
  });
})();
