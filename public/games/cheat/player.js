(function () {
  Ark.loadCss('/games/blackjack/style.css');
  Ark.loadCss('/games/cheat/style.css');
  const ready = Promise.all([Ark.loadScript('/games/blackjack/table.js'), Ark.loadScript('/games/cheat/words.js')]);

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let picked = []; // cards to lay
  let claim = null; // the rank to say

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    const c = e.target.closest('[data-card]');
    if (c && !c.disabled) {
      const id = c.getAttribute('data-card');
      const i = picked.indexOf(id);
      if (i >= 0) picked.splice(i, 1);
      else if (picked.length < 4) picked.push(id);
      // Every card picked of one allowed rank: say it.
      const ranks = picked.map(function (x) { return x.slice(0, -1); });
      if (picked.length && ranks.every(function (r) { return r === ranks[0]; }) && v.claims.indexOf(ranks[0]) >= 0) claim = ranks[0];
      api.vibrate(6);
      return render();
    }
    const r = e.target.closest('[data-rank]');
    if (r) { claim = r.getAttribute('data-rank'); api.vibrate(6); return render(); }
    if (e.target.closest('.call')) { api.send({ type: 'call' }); api.vibrate(30); return; }
    if (e.target.closest('.accept')) { api.send({ type: 'accept' }); api.vibrate(10); return; }
    if (e.target.closest('.lay') && picked.length && claim) {
      api.send({ type: 'lay', cards: picked.slice(), claim: claim });
      api.vibrate(15);
      picked = [];
      claim = null;
    }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd') return v.result.winner === me ? '<span class="won">You win the round!</span>' : '<span class="lost">They win the round</span>';
    if (v.phase === 'reveal' && v.reveal) {
      const r = v.reveal;
      return (r.lie ? 'A lie! ' : 'All true! ') + (r.taker === me ? '<span class="lost">You pick up the pile</span>' : '<span class="won">They pick up the pile</span>');
    }
    if (v.turn !== me) return v.phase === 'last' ? 'Your last cards… will they call?' : 'Their turn…';
    if (v.phase === 'last') return '<strong>Their last cards: “' + ArkCheat.claim(v.last.count, v.last.claim) + '”</strong>';
    if (v.last) return '<strong>They said “' + ArkCheat.claim(v.last.count, v.last.claim) + '”</strong> Call it, or lay yours';
    return '<strong>Your turn:</strong> lay cards and say what they are';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    const myGo = v.phase === 'play' && v.turn === me;
    let html = '<div class="ch-ptop"><span>You <b>' + '⭐'.repeat(v.scores[me]) + (v.scores[me] ? '' : '0') + '</b></span><span>pile <b>' + v.pile + '</b></span><span>Them <b>' + v.handSizes[1 - me] + ' cards</b></span></div>' +
      '<p class="ch-msg">' + message(v) + '</p>';
    if (v.hand) {
      html += '<div class="ch-hand">' + v.hand.map(function (c) {
        return '<button type="button" data-card="' + c + '"' + (myGo ? '' : ' disabled') + (picked.indexOf(c) >= 0 ? ' class="on"' : '') + '>' + ArkBJ.card(c) + '</button>';
      }).join('') + '</div>';
    }
    if (myGo) {
      html += '<p class="ch-help">' + (picked.length ? 'Say they are:' : 'Pick one to four cards') + '</p>';
      if (picked.length) {
        html += '<div class="ch-ranks">' + v.claims.map(function (r) {
          return '<button type="button" data-rank="' + r + '"' + (claim === r ? ' class="on"' : '') + '>' + r + '</button>';
        }).join('') + '</div>';
      }
      const label = picked.length && claim ? 'Lay “' + ArkCheat.claim(picked.length, claim) + '”' : 'Lay cards';
      html += '<div class="ch-actions">' +
        (v.last ? '<button type="button" class="call">Cheat!</button>' : '') +
        '<button type="button" class="primary lay' + (v.last ? '' : ' wide') + '"' + (picked.length && claim ? '' : ' disabled') + '>' + label + '</button></div>';
    }
    if (v.phase === 'last' && v.turn === me) {
      html += '<div class="ch-actions"><button type="button" class="call">Cheat!</button><button type="button" class="accept">Let it stand</button></div>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'cheat', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'ch-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (v.hand) picked = picked.filter(function (c) { return v.hand.indexOf(c) >= 0; });
      if (prev && (v.phase !== prev.phase || v.turn !== prev.turn)) { picked = []; claim = null; }
      if (claim && v.claims.indexOf(claim) < 0) claim = null;
      const mineNow = (v.phase === 'play' || v.phase === 'last') && v.turn === v.you;
      const minePrev = prev && (prev.phase === 'play' || prev.phase === 'last') && prev.turn === v.you;
      if (prev && mineNow && !minePrev) api.vibrate(40);
      render();
      Ark.phoneClock(mineNow && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; picked = []; claim = null; },
  });
})();
