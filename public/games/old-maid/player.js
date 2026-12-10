(function () {
  Ark.loadCss('/games/old-maid/style.css');
  const ready = Ark.loadScript('/games/old-maid/maid.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand;

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (v.phase !== 'play') return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.classList.contains('om-shuffle')) {
      api.vibrate(10);
      return api.send({ type: 'shuffle' });
    }
    if (b.dataset.id !== undefined && myGo(v)) {
      const id = Number(b.dataset.id);
      api.vibrate(id === v.point ? 18 : 6);
      // Tap once to point at it (everyone sees), again to take it.
      api.send({ type: id === v.point ? 'take' : 'point', id });
    }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">Stuck with the Old Maid!</span>';
    if (v.phase === 'roundEnd') return v.loser === me ? 'You’re stuck with the Old Maid! Next game soon…' : 'Safe! They got the Old Maid. Next game soon…';
    const m = v.lastMove;
    if (m && m.kind === 'take' && m.by === me && m.pair && v.phase === 'played') return 'A pair! 🎉';
    if (myGo(v)) return '<strong>Your go:</strong> tap a card to point, tap again to take it';
    if (v.maidKnown) return 'They know where the Old Maid is in your hand: <strong>shuffle!</strong>';
    return 'They’re taking a card from you…';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const M = ArkMaid;
    const me = v.you;
    const go = myGo(v);
    let html = '<div class="om-ptop"><span>Pairs: you <b>' + v.pairs[me] + '</b> · them <b>' + v.pairs[1 - me] + '</b></span>' + (v.need > 1 ? '<span>Games <b>' + v.wins[me] + '–' + v.wins[1 - me] + '</b></span>' : '') + '</div>';
    html += '<p class="om-msg">' + message(v) + '</p>';
    if (v.phase === 'play' || v.phase === 'played') {
      html += '<p class="om-label">Their hand</p><div class="om-theirs">' + v.backs[1 - me].map(function (id) {
        const tag = id === v.maidAt ? '<span class="tag">👵</span>' : '';
        const card = M.card('', v.point === id && v.turn === me ? 'pointed' : '').replace('></span>', '>' + tag + '</span>');
        return '<button type="button" data-id="' + id + '"' + (go ? '' : ' disabled tabindex="-1"') + '>' + card + '</button>';
      }).join('') + '</div>';
      if (v.maidAt !== null) html += '<p class="om-help">👵 That’s where your Old Maid went (until they shuffle).</p>';
    }
    html += '<p class="om-label">Your hand (they see it in this order)</p><div class="om-mine">' + (v.hand || []).map(function (x) { return M.card(x.c); }).join('') + '</div>';
    if (v.phase === 'play' && !go) {
      html += '<button type="button" class="om-shuffle' + (v.maidKnown ? ' primary' : '') + '"' + (v.shuffles < 3 && v.hand.length > 1 ? '' : ' disabled') + '>🔀 Shuffle my hand</button>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'old-maid', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'om-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; },
  });
})();
