(function () {
  Ark.loadCss('/games/bomb-cards/style.css');
  const ready = Ark.loadScript('/games/bomb-cards/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let picked = null; // a card kind

  const count = function (list, k) { return list.filter(function (c) { return c === k; }).length; };

  function onClick(e) {
    if (!view) return;
    const v = view;
    const me = v.you;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    const c = e.target.closest('[data-card]');
    if (c) { picked = c.getAttribute('data-card'); api.vibrate(8); return render(); }
    const p = e.target.closest('[data-at]');
    if (p && v.phase === 'defuse' && v.turn === me) {
      let at = p.getAttribute('data-at');
      at = at === 'random' ? Math.floor(Math.random() * (v.deck + 1)) : at === 'bottom' ? v.deck : Number(at);
      api.send({ type: 'place', at: at });
      api.vibrate(20);
      return;
    }
    if (e.target.closest('.bc-draw')) { api.send({ type: 'draw' }); api.vibrate(15); picked = null; return; }
    if (e.target.closest('.bc-play') && picked) {
      if (v.phase === 'favour') api.send({ type: 'give', card: picked });
      else if (ArkBomb.ODD.indexOf(picked) >= 0) api.send({ type: 'pair', kind: picked });
      else api.send({ type: 'play', card: picked });
      api.vibrate(15);
      picked = null;
    }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd') return v.result.bomb === me ? '<span class="lost">💥 You drew the bomb!</span>' : '<span class="won">💥 They drew the bomb!</span>';
    if (v.phase === 'defuse') return v.turn === me ? '<strong>✂️ Defused!</strong> Where does the bomb go?' : 'They defused the bomb…';
    if (v.phase === 'favour') return v.turn === me ? 'They pick a card to give you…' : '<strong>🎁 Favour:</strong> pick a card to give them';
    if (v.turn !== me) return 'Their turn…';
    return '<strong>Your turn' + (v.turnsLeft > 1 ? ' (two turns!)' : '') + '</strong> Play cards, then draw';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    const myGo = v.phase === 'play' && v.turn === me;
    const giving = v.phase === 'favour' && v.turn !== me;
    let html = '<div class="bc-ptop"><span>You <b>' + '⭐'.repeat(v.scores[me]) + (v.scores[me] ? '' : '0') + '</b></span><span>deck ' + v.deck + ' · 💣 1 in ' + Math.max(1, v.deck) + '</span><span>Them <b>' + v.handSizes[1 - me] + ' cards</b></span></div>' +
      '<p class="bc-msg">' + message(v) + '</p>';
    const know = v.know || [];
    if (v.phase === 'play' && know.some(function (c) { return c; })) {
      html += '<div class="bc-know"><small>Top of the deck:</small>' + know.slice(0, 4).map(function (c) { return c ? ArkBomb.card(c) : ArkBomb.card(null, 'unknown'); }).join('') + '</div>';
    }
    if (v.got && v.got.card && v.phase === 'play') html += '<p class="bc-help">You took ' + ArkBomb.ICON[v.got.card] + ' ' + ArkBomb.NAMES[v.got.card] + '</p>';
    if (v.phase === 'defuse' && v.turn === me) {
      const places = [];
      for (let i = 0; i <= Math.min(3, v.deck); i++) places.push('<button type="button" data-at="' + i + '">' + (i === 0 ? 'On top' : i + 1 + (i === 1 ? 'nd' : i === 2 ? 'rd' : 'th')) + '</button>');
      places.push('<button type="button" data-at="bottom">Bottom</button><button type="button" data-at="random">Anywhere</button>');
      html += '<div class="bc-places">' + places.join('') + '</div>';
    }
    if (v.hand) {
      html += '<div class="bc-hand">' + v.hand.map(function (c) {
        return '<button type="button" data-card="' + c + '"' + (myGo || giving ? '' : ' disabled') + '>' + ArkBomb.card(c, picked === c ? 'on' : '') + '</button>';
      }).join('') + '</div>';
    }
    if (myGo || giving) {
      let can = false;
      let label = 'Pick a card';
      let help = '';
      if (picked && giving) { can = true; label = 'Give ' + ArkBomb.ICON[picked]; }
      else if (picked && ArkBomb.ODD.indexOf(picked) >= 0) {
        can = count(v.hand, picked) >= 2;
        label = 'Play the pair ' + ArkBomb.ICON[picked] + ArkBomb.ICON[picked];
        help = can ? 'Take a random card from them' : 'Odd cards go in pairs';
      } else if (picked && picked !== 'defuse') { can = true; label = 'Play ' + ArkBomb.ICON[picked] + ' ' + ArkBomb.NAMES[picked]; help = ArkBomb.HELP[picked]; }
      else if (picked) help = ArkBomb.HELP.defuse;
      html += '<p class="bc-help">' + help + '</p><div class="bc-actions">' +
        '<button type="button" class="bc-play' + (giving ? ' primary wide' : '') + '"' + (can ? '' : ' disabled') + '>' + label + '</button>' +
        (myGo ? '<button type="button" class="primary bc-draw">Draw 🂠</button>' : '') + '</div>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'bomb-cards', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'bc-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (picked && v.hand && v.hand.indexOf(picked) < 0) picked = null;
      if (prev && v.phase !== prev.phase) picked = null;
      const mineNow = (v.phase === 'play' && v.turn === v.you) || (v.phase === 'favour' && v.turn !== v.you) || (v.phase === 'defuse' && v.turn === v.you);
      const minePrev = prev && ((prev.phase === 'play' && prev.turn === v.you) || (prev.phase === 'favour' && prev.turn !== v.you) || (prev.phase === 'defuse' && prev.turn === v.you));
      if (prev && mineNow && !minePrev) api.vibrate(40);
      render();
      Ark.phoneClock(mineNow && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; picked = null; },
  });
})();
