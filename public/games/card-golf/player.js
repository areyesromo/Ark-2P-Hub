(function () {
  Ark.loadCss('/games/blackjack/style.css');
  Ark.loadCss('/games/card-golf/style.css');
  const ready = Promise.all([Ark.loadScript('/games/blackjack/table.js'), Ark.loadScript('/games/card-golf/grid.js')]);

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let throwing = false; // a drawn card to throw away: now pick a face-down card to turn up

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    const slot = e.target.closest('[data-at]');
    if (slot && !slot.disabled) {
      const at = Number(slot.getAttribute('data-at'));
      if (v.phase === 'flip') api.send({ type: 'flip', at: at });
      else if (throwing) api.send({ type: 'throw', at: at });
      else api.send({ type: 'swap', at: at });
      throwing = false;
      api.vibrate(12);
      return;
    }
    const take = e.target.closest('[data-take]');
    if (take) { api.send({ type: 'take', from: take.getAttribute('data-take') }); api.vibrate(10); return; }
    if (e.target.closest('.throw')) {
      // With nothing face down, it just goes.
      if (v.grids[v.you].indexOf(null) < 0) { api.send({ type: 'throw', at: -1 }); return; }
      throwing = !throwing;
      api.vibrate(6);
      render();
    }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'holeEnd') return 'Hole ' + v.hole + ': you ' + v.result.scores[me] + ', them ' + v.result.scores[1 - me];
    if (v.phase === 'flip') return v.flipped[me] < 2 ? '<strong>Turn up two cards</strong>' : 'Waiting for them…';
    if (v.turn !== me) return 'Their turn…' + (v.out === me ? ' (their last)' : '');
    const last = v.out === 1 - me ? ' <b>Your last turn!</b>' : '';
    if (v.phase === 'draw') return '<strong>Your turn:</strong> take the discard or draw' + last;
    if (throwing) return '<strong>Turn up one of your face-down cards</strong>';
    return '<strong>Tap a card to swap it</strong>' + (v.held && v.held.from === 'deck' ? ', or throw it away' : '') + last;
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    const mine = v.grids[me];
    const myGo = v.turn === me && (v.phase === 'draw' || v.phase === 'place');
    const top = v.discard[v.discard.length - 1];
    let html = '<div class="cg-ptop"><span>Hole <b>' + v.hole + '/' + v.holes + '</b></span><span>You <b>' + v.totals[me] + '</b></span><span>Them <b>' + v.totals[1 - me] + '</b></span></div>' +
      '<div class="cg-them"><span>Them</span>' + ArkCardGolf.grid(v.grids[1 - me]) + '<span>showing ' + ArkCardGolf.showing(v.grids[1 - me]) + '</span></div>' +
      '<p class="cg-msg">' + message(v) + '</p>';
    const can = function (i) {
      if (v.phase === 'flip') return v.flipped[me] < 2 && !mine[i];
      if (!myGo || v.phase !== 'place') return false;
      return throwing ? !mine[i] : true;
    };
    html += '<div class="cg-mine">' + ArkCardGolf.grid(mine, { button: true, can: can }) + '</div>';
    html += '<p class="cg-help">Showing ' + ArkCardGolf.showing(mine) + ' · 2 is −2, King 0, a pair in a column 0</p>';
    if (myGo && v.phase === 'draw') {
      html += '<div class="cg-hand">' + (top ? ArkBJ.card(top) : '') + ArkBJ.card(null) + '</div>' +
        '<div class="cg-actions"><button type="button" data-take="discard"' + (top ? '' : ' disabled') + '>Take the ' + (top ? top.slice(0, -1) : 'discard') + '</button>' +
        '<button type="button" class="primary" data-take="deck">Draw from the deck</button></div>';
    }
    if (myGo && v.phase === 'place' && v.held) {
      html += '<div class="cg-hand"><span>In hand</span>' + ArkBJ.card(v.held.card) + '</div>';
      if (v.held.from === 'deck') html += '<div class="cg-actions"><button type="button" class="throw wide' + (throwing ? ' on' : '') + '">' + (throwing ? 'Keep it after all' : 'Throw it away (turn one up)') + '</button></div>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'card-golf', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'cg-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!prev || v.phase !== prev.phase || v.turn !== prev.turn) throwing = false;
      const mineNow = (v.phase === 'draw' || v.phase === 'place') && v.turn === v.you;
      const minePrev = prev && (prev.phase === 'draw' || prev.phase === 'place') && prev.turn === v.you;
      if (prev && mineNow && !minePrev) api.vibrate(40);
      render();
      Ark.phoneClock((mineNow || (v.phase === 'flip' && v.flipped[v.you] < 2)) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; throwing = false; },
  });
})();
