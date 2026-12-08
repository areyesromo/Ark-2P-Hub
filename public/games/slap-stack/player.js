(function () {
  Ark.loadCss('/games/slap-stack/style.css');
  const ready = Ark.loadScript('/games/slap-stack/slap.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;

  const live = (v) => v.phase === 'play' || v.phase === 'claim';
  const myFlip = (v) => v.phase === 'play' && v.turn === v.you && v.counts[v.you] > 0;

  // Slap and Flip go on the touch itself (pointerdown), not the click after it: every bit counts.
  function onDown(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.ss-slap') && live(v)) {
      e.preventDefault();
      api.send({ type: 'slap', n: v.n });
      api.vibrate(25);
    } else if (e.target.closest('.ss-flip') && myFlip(v)) {
      e.preventDefault();
      api.send({ type: 'flip' });
      api.vibrate(8);
    }
  }
  function onClick(e) {
    if (view && e.target.closest('.rematch')) api.send({ type: 'rematch' });
  }

  function message(v) {
    const me = v.you;
    const m = v.lastMove;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (m && m.kind === 'bad' && m.by === me) return '<span class="lost">Wrong slap: a card under the pile</span>';
    if (m && m.kind === 'slap' && m.at === v.n) return m.by === me ? '<span class="won">Yours! +' + m.got + ' cards</span>' : '<span class="lost">They slapped first</span>';
    if (v.phase === 'claim') return v.claimer === me ? 'You win the challenge… (unless they slap)' : 'They win the challenge… slap if you can!';
    if (v.challenge) return v.challenge.by === me ? 'Your challenge: ' + v.challenge.left + ' left for them' : '<strong>Face card needed!</strong> ' + v.challenge.left + ' to go';
    if (!v.counts[me]) return 'Out of cards: slap your way back in!';
    return myFlip(v) ? '<strong>Your flip</strong>' : 'Their flip…';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const me = v.you;
    let html = '<div class="ss-ptop"><span>You <b>' + v.counts[me] + '</b></span><span>Pile <b>' + v.pileSize + '</b></span><span>Them <b>' + v.counts[1 - me] + '</b></span></div>';
    html += '<div class="ss-table">' + ArkSlap.pile(v) + '</div>';
    html += '<p class="ss-msg">' + message(v) + '</p>';
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    else {
      html += '<button type="button" class="primary ss-flip"' + (myFlip(v) ? '' : ' disabled') + '>🂠 Flip</button>';
      html += '<button type="button" class="ss-slap"' + (live(v) ? '' : ' disabled') + '>✋ SLAP</button>';
    }
    root.innerHTML = html;
  }

  Ark.register('player', 'slap-stack', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'ss-phone';
      root.addEventListener('pointerdown', onDown);
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (prev && myFlip(v) && !myFlip(prev)) api.vibrate(20);
      render();
    },
    unmount: function () { root = view = null; },
  });
})();
