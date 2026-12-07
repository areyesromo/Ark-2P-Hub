(function () {
  Ark.loadCss('/games/build-piles/style.css');
  const ready = Ark.loadScript('/games/build-piles/piles.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  // The card picked up: { from: 'hand' | 'stock' | 'discard', i }. Then tap where it goes.
  let sel = null;

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand;
  const fits = (c, n) => n < 12 && (c === 0 || c === n + 1);

  function selected(v) {
    if (!sel) return undefined;
    const me = v.you;
    if (sel.from === 'hand') return v.hand[sel.i];
    if (sel.from === 'stock') return v.stockLeft[me] ? v.stockTops[me] : undefined;
    const pile = v.discards[me][sel.i];
    return pile[pile.length - 1];
  }

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b) return;
    const kind = b.getAttribute('data-k');
    const i = Number(b.getAttribute('data-i'));
    const c = selected(v);
    if (kind === 'build') {
      if (c === undefined || !fits(c, v.builds[i].n)) return;
      api.send({ type: 'play', from: sel.from, i: sel.i || 0, to: i });
      sel = null;
      api.vibrate(14);
      return;
    }
    if (kind === 'pile' && sel && sel.from === 'hand') {
      // A hand card onto one of your discard piles: the end of your turn.
      api.send({ type: 'discard', i: sel.i, to: i });
      sel = null;
      api.vibrate(20);
      return;
    }
    const from = kind === 'pile' ? 'discard' : kind;
    if (from !== 'hand' && from !== 'stock' && from !== 'discard') return;
    sel = sel && sel.from === from && (sel.i || 0) === (i || 0) ? null : { from: from, i: from === 'stock' ? 0 : i };
    if (selected(v) === undefined) sel = null;
    api.vibrate(6);
    render();
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') {
      if (v.draw) return '<span class="big ark-result draw">A draw</span>';
      return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    }
    if (v.turn !== me) return 'Their turn…';
    if (!sel) return '<strong>Your turn:</strong> tap a card, then where it goes';
    return sel.from === 'hand' ? 'Onto a <b>build pile</b>, or a <b>discard pile</b> to end your turn' : 'Onto a <b>build pile</b>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const P = ArkPiles;
    const me = v.you;
    const go = myGo(v);
    const c = go ? selected(v) : undefined;
    const btn = function (k, i, inner, on, tgt) {
      return '<button type="button" data-k="' + k + '" data-i="' + i + '" class="' + (on ? 'on' : '') + (tgt ? ' tgt' : '') + '">' + inner + '</button>';
    };
    const isSel = function (from, i) { return go && sel && sel.from === from && (sel.i || 0) === i; };
    let html = '<div class="bp-ptop"><span>Your stock <b>' + v.stockLeft[me] + '</b></span><span>Theirs <b>' + v.stockLeft[1 - me] + '</b></span><span>Deck <b>' + v.deck + '</b></span></div>';
    const themTop = v.stockTops[1 - me];
    html += '<div class="bp-them">Their stock ' + (v.stockLeft[1 - me] ? P.card(themTop) : '–') + ' · discards ' +
      v.discards[1 - me].map(function (p) { return p.length ? P.card(p[p.length - 1]) : P.slot(); }).join('') + '</div>';
    html += '<p class="bp-msg">' + message(v) + '</p>';
    // The four build piles (where cards go).
    html += '<div class="bp-row bp-builds-p">' + v.builds.map(function (b, i) {
      const face = b.n ? P.card(b.top, '', '', b.n) : P.slot('1');
      return btn('build', i, face, false, c !== undefined && fits(c, b.n));
    }).join('') + '</div>';
    // Your stock and discard piles.
    const stock = v.stockLeft[me] ? P.card(v.stockTops[me]) : P.slot('Empty');
    html += '<div class="bp-row bp-mine">' + btn('stock', 0, stock, isSel('stock', 0)) +
      v.discards[me].map(function (pile, i) {
        const shown = pile.slice(-3);
        const fan = '<div class="bp-fan">' + (shown.length ? shown.map(function (x) { return P.card(x); }).join('') : P.slot('discard')) + '</div>';
        return btn('pile', i, fan, isSel('discard', i), go && sel && sel.from === 'hand');
      }).join('') + '</div><p class="bp-help">Your stock · your discard piles</p>';
    // Your hand.
    html += '<div class="bp-row bp-hand">' + (v.hand || []).map(function (x, i) { return btn('hand', i, P.card(x), isSel('hand', i)); }).join('') + '</div>';
    html += '<p class="bp-help">Build piles go 1 to 12 · ★ is any number · empty your stock to win</p>';
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'build-piles', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'bp-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || (prev && prev.n !== v.n)) sel = null;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; sel = null; },
  });
})();
