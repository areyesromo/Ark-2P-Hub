(function () {
  Ark.loadCss('/games/expeditions/style.css');
  const ready = Ark.loadScript('/games/expeditions/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let picked = null;

  /** May `card` go on top of this row? (The same rule as the server's.) */
  function fits(row, card) {
    if (!row.length) return true;
    const top = ArkTrek.value(row[row.length - 1]);
    const v = ArkTrek.value(card);
    return v === 0 ? top === 0 : v > top;
  }

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (v.phase !== 'play' || v.turn !== v.you) return;
    if (v.stage === 'play') {
      const c = e.target.closest('[data-card]');
      if (c) { picked = c.getAttribute('data-card'); api.vibrate(8); return render(); }
      const a = e.target.closest('[data-to]');
      if (a && picked && !a.disabled) { api.send({ type: 'play', card: picked, to: a.getAttribute('data-to') }); api.vibrate(15); picked = null; }
      return;
    }
    const d = e.target.closest('[data-from]');
    if (d) { api.send({ type: 'draw', from: d.getAttribute('data-from') }); api.vibrate(15); }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd') return 'Round over: you ' + (v.result.scores[me] > 0 ? '+' : '') + v.result.scores[me] + ' · them ' + (v.result.scores[1 - me] > 0 ? '+' : '') + v.result.scores[1 - me];
    if (v.turn !== me) return 'Their turn…';
    if (v.stage === 'draw') return '<strong>Draw a card:</strong> the deck, or a lit discard';
    return picked ? 'Play it on ' + ArkTrek.NAMES[picked[0]] + ', or throw it away?' : '<strong>Your turn!</strong> Pick a card';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    const mine = v.phase === 'play' && v.turn === me;
    const round = function (s) { return v.running[s].reduce(function (a, b) { return a + b; }, 0); };
    let takeable = null;
    if (mine && v.stage === 'draw') {
      takeable = {};
      const thrown = v.played && v.played.to === 'discard' ? v.played.card[0] : null;
      ArkTrek.COLOURS.forEach(function (col) { if (v.discards[col].length && col !== thrown) takeable[col] = true; });
    }
    let html = '<div class="ex-ptop"><span>You <b>' + v.totals[me] + '</b> <small>(' + (round(me) > 0 ? '+' : '') + round(me) + ')</small></span><span>Round ' + v.round + '/' + v.rounds + ' · deck ' + v.deck + '</span><span>Them <b>' + v.totals[1 - me] + '</b></span></div>' +
      '<p class="ex-msg">' + message(v) + '</p>' +
      '<div class="ex-board">' + ArkTrek.rows(v, 1 - me, true) + ArkTrek.discards(v, takeable) + ArkTrek.rows(v, me, false) + '</div>';
    if (v.hand) {
      html += '<div class="ex-hand">' + v.hand.map(function (c) {
        return '<button type="button" data-card="' + c + '"' + (mine && v.stage === 'play' ? '' : ' disabled') + '>' + ArkTrek.card(c, picked === c ? 'on' : '') + '</button>';
      }).join('') + '</div>';
    }
    if (mine && v.stage === 'play' && picked) {
      const ok = fits(v.rows[me][picked[0]], picked);
      html += '<div class="ex-actions"><button type="button" class="primary" data-to="row"' + (ok ? '' : ' disabled') + '>' + ArkTrek.ICON[picked[0]] + ' Play it</button><button type="button" data-to="discard">Throw away</button></div>';
    }
    if (mine && v.stage === 'draw') html += '<div class="ex-actions"><button type="button" class="primary" data-from="deck">Draw from the deck (' + v.deck + ')</button></div>';
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'expeditions', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'ex-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (picked && v.hand && !v.hand.includes(picked)) picked = null;
      if (prev && v.phase === 'play' && v.turn === v.you && prev.turn !== v.you) api.vibrate(40);
      render();
      Ark.phoneClock(v.phase === 'play' && v.turn === v.you && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; picked = null; },
  });
})();
