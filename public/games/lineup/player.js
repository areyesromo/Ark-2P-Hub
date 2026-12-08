(function () {
  Ark.loadCss('/games/lineup/style.css');
  const ready = Ark.loadScript('/games/lineup/lineup.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let sel = -1; // the card picked

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand;

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.i !== undefined) {
      const i = Number(b.dataset.i);
      sel = sel === i ? -1 : i;
      api.vibrate(6);
      return render();
    }
    if (sel < 0) return;
    if (b.dataset.cell !== undefined) {
      const cell = Number(b.dataset.cell);
      if (!ArkLineup.spotsFor(v, v.hand[sel], v.you).includes(cell)) return;
      api.send({ type: 'play', i: sel, cell });
    } else if (b.classList.contains('swap')) api.send({ type: 'swap', i: sel });
    else return;
    sel = -1;
    api.vibrate(14);
  }

  function message(v) {
    const L = ArkLineup;
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (!myGo(v)) return 'Their turn…';
    if (sel < 0) return '<strong>Your turn:</strong> pick a card';
    const c = v.hand[sel];
    if (L.isRemoveJack(c)) return 'Tap one of their chips to take it off';
    if (L.isWildJack(c)) return 'Wild: tap any empty space';
    return L.spotsFor(v, c, me).length ? 'Tap a green space' : 'Both its spaces are taken: swap it';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const L = ArkLineup;
    const me = v.you;
    const go = myGo(v);
    const c = go && sel >= 0 ? v.hand[sel] : null;
    const targets = c ? L.spotsFor(v, c, me) : [];
    let html = '<div class="lu-ptop"><span>Lines: you <b>' + v.lines[me] + '</b> them <b>' + v.lines[1 - me] + '</b></span><span>Need <b>' + v.target + '</b></span></div>';
    html += '<p class="lu-msg">' + message(v) + '</p>';
    const last = v.lastMove && (v.lastMove.kind === 'place' || v.lastMove.kind === 'remove') ? v.lastMove.cell : null;
    html += L.board(v, { targets, last });
    html += '<div class="lu-hand">' + (v.hand || []).map(function (x, i) {
      const dead = !L.spotsFor(v, x, me).length;
      return '<button type="button" data-i="' + i + '" class="' + (sel === i ? 'on' : '') + (dead ? ' dead' : '') + '">' + L.card(x) + '</button>';
    }).join('') + '</div>';
    if (c && !targets.length) {
      const can = !v.swapped || v.hand.every(function (x) { return !L.spotsFor(v, x, me).length; });
      html += '<div class="lu-actions"><button type="button" class="primary swap"' + (can ? '' : ' disabled') + '>🔄 Swap it for a new card</button></div>';
    }
    if (go) html += '<p class="lu-help">Five in a row makes a line (a ★ corner counts). Two-eyed Jacks ♦♣ are wild; one-eyed Jacks ♥♠ take a chip off.</p>';
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'lineup', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'lu-phone';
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
