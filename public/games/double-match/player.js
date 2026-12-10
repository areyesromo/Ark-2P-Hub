(function () {
  Ark.loadCss('/games/double-match/style.css');
  const ready = Ark.loadScript('/games/double-match/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let sel = []; // the hand cards picked (one or two)
  let spot = null; // the row card picked

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand;
  const canMatch = (v) => v.step === 'match' || v.step === 'drawn';
  // After drawing, a match has to use the drawn card.
  const withDrawn = (v) => v.step !== 'drawn' || sel.includes(v.drew);
  const picked = (v) => sel.map(function (i) { return v.hand[i]; });

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.i !== undefined) {
      const i = Number(b.dataset.i);
      const one = v.step === 'bonus';
      sel = sel.includes(i) ? sel.filter((x) => x !== i) : one ? [i] : sel.concat(i).slice(-2);
      api.vibrate(6);
      return render();
    }
    if (b.dataset.slot !== undefined) {
      spot = Number(b.dataset.slot);
      api.vibrate(6);
      return render();
    }
    if (b.classList.contains('do-match') && spot !== null) api.send({ type: 'match', slot: spot, cards: sel.slice() });
    else if (b.classList.contains('do-place') && sel.length === 1) api.send({ type: 'place', i: sel[0] });
    else if (b.classList.contains('do-draw')) api.send({ type: 'draw' });
    else if (b.classList.contains('do-done')) api.send({ type: 'done' });
    else return;
    sel = [];
    spot = null;
    api.vibrate(14);
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'handEnd') return v.result.winner === me ? 'Hand won! +' + v.result.gain + ' points' : 'They emptied their hand first';
    if (!myGo(v)) return 'Their turn…';
    if (v.step === 'bonus') return '<strong>Colour bonus:</strong> put ' + (v.bonus === 1 ? 'a card' : v.bonus + ' cards') + ' into the row';
    if (v.step === 'drawn') return 'Match with the card you drew (outlined), or put a card into the row';
    if (v.matched) return 'Match more, or tap Done';
    return '<strong>Your turn:</strong> pick a row card and one or two of yours';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const D = ArkDouble;
    const me = v.you;
    const go = myGo(v);
    const cards = go ? picked(v) : [];
    let html = '<div class="dm-ptop"><span>Hand <b>' + v.handNo + '</b></span><span>You <b>' + v.scores[me] + '</b>/' + v.target + '</span><span>Them <b>' + v.scores[1 - me] + '</b> · ' + v.handSizes[1 - me] + ' cards</span></div>';
    html += '<p class="dm-msg">' + message(v) + '</p>';
    if (v.phase === 'play' || v.phase === 'played') {
      html += '<div class="dm-prow">' + v.row.map(function (r, k) {
        const ok = go && canMatch(v) && !r.by && cards.length && D.fits(r.card, cards) && withDrawn(v);
        const inner = '<span class="dm-spot' + (r.by ? ' used' : '') + '">' + D.card(r.card) + (r.by ? '<span class="on-top">' + r.by.map(function (c) { return D.card(c); }).join('') + '</span>' : '') + '</span>';
        return '<button type="button" data-slot="' + k + '" class="' + (spot === k ? 'on' : '') + (ok ? ' ok' : '') + '"' + (go && canMatch(v) && !r.by ? '' : ' disabled') + '>' + inner + '</button>';
      }).join('') + '</div>';
    }
    html += '<div class="dm-hand">' + (v.hand || []).map(function (c, i) {
      return '<button type="button" data-i="' + i + '" class="' + (sel.includes(i) ? 'on' : '') + (v.drew === i ? ' drew' : '') + '"' + (go ? '' : ' tabindex="-1"') + '>' + D.card(c) + '</button>';
    }).join('') + '</div>';
    if (go) {
      const target = spot !== null && v.row[spot] && !v.row[spot].by ? v.row[spot].card : null;
      const can = canMatch(v) && target && cards.length && D.fits(target, cards) && withDrawn(v);
      const bonus = can ? D.colourBonus(target, cards) : 0;
      let left;
      if (v.step === 'bonus' || v.step === 'drawn') left = '<button type="button" class="do-place"' + (sel.length === 1 ? '' : ' disabled') + '>⬇ Into the row</button>';
      else if (v.matched) left = '<button type="button" class="do-done">✔ Done</button>';
      else left = '<button type="button" class="do-draw">🂠 Draw</button>';
      html += '<div class="dm-actions">' + left + (v.step === 'bonus' ? '<span></span>' : '<button type="button" class="primary do-match"' + (can ? '' : ' disabled') + '>' +
        (bonus === 2 ? '🌈 Double colour match!' : bonus === 1 ? '🎨 Colour match' : cards.length === 2 ? 'Double match' : 'Match') + '</button>') + '</div>';
      html += '<p class="dm-help">Same number, or two that add up to it. ★ is any number. Matching the colour puts a bonus card into the row.</p>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'double-match', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'dm-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || !prev || prev.n !== v.n || prev.step !== v.step) { sel = []; spot = null; }
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; sel = []; spot = null; },
  });
})();
