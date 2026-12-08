(function () {
  Ark.loadCss('/games/ten-phases/style.css');
  const ready = Ark.loadScript('/games/ten-phases/phases.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let sel = []; // the cards picked (hand indices)

  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand;

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.from) return api.send({ type: 'draw', from: b.dataset.from });
    if (v.step !== 'act') return;
    if (b.dataset.i !== undefined) {
      const i = Number(b.dataset.i);
      sel = sel.includes(i) ? sel.filter((x) => x !== i) : sel.concat(i);
      api.vibrate(6);
      return render();
    }
    if (b.dataset.g !== undefined && sel.length === 1) {
      api.send({ type: 'hit', i: sel[0], g: Number(b.dataset.g) });
    } else if (b.classList.contains('lay')) api.send({ type: 'lay', cards: sel.slice() });
    else if (b.classList.contains('toss') && sel.length === 1) api.send({ type: 'discard', i: sel[0] });
    else return;
    sel = [];
    api.vibrate(14);
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'handEnd') {
      const r = v.result.rows[me];
      return (r.laid ? 'Phase done ✅ on to the next' : 'Phase not done: again next hand') + ' · ' + r.points + ' pts left in hand';
    }
    if (!myGo(v)) return 'Their turn…';
    if (v.step === 'draw') return '<strong>Your turn:</strong> draw a card';
    if (!v.laid[me]) return sel.length ? sel.length + ' picked' : 'Pick the cards for your phase, or one to throw away';
    return sel.length === 1 ? 'Tap a group to add it, or throw it away' : 'Add cards to the groups, then throw one away';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const P = ArkPhases;
    const me = v.you;
    const o = 1 - me;
    const go = myGo(v);
    const done = v.at[me] >= v.list.length;
    const p = v.list[Math.min(v.at[me], v.list.length - 1)];
    let html = '<div class="tp-ptop"><span>Hand <b>' + v.round + '</b></span><span>You <b>' + v.totals[me] + '</b> pts</span><span>Them <b>' + v.totals[o] + '</b> pts</span></div>';
    html += '<div class="tp-goal">' + (done ? 'All phases done!' : 'Phase ' + (p + 1) + ' of ' + v.list.length + ': ' + P.phaseText(p) + (v.laid[me] ? ' ✅' : '')) +
      '<small>Them: phase ' + (Math.min(v.at[o], v.list.length - 1) + 1) + (v.laid[o] ? ' ✅' : '') + ' · ' + v.handSizes[o] + ' cards</small></div>';
    html += '<p class="tp-msg">' + message(v) + '</p>';
    if (v.groups.length) {
      const one = go && v.step === 'act' && v.laid[me] && sel.length === 1 ? v.hand[sel[0]] : null;
      html += '<div class="tp-pgroups">' + v.groups.map(function (g, k) {
        const ok = one && P.canHit(one, g);
        return '<button type="button" data-g="' + k + '"' + (ok ? ' class="ok"' : ' disabled') + '><div class="tp-group"><header>' + (g.owner === me ? 'You' : 'Them') + ' · ' + P.groupLabel(g) + '</header><div class="cards">' +
          g.cards.map(function (c) { return P.card(c); }).join('') + '</div></div></button>';
      }).join('') + '</div>';
    }
    if (go && v.step === 'draw') {
      const top = v.discardTop;
      html += '<div class="tp-draw"><button type="button" class="primary" data-from="deck">' + P.card('', 'back') + 'Deck</button>' +
        '<button type="button" data-from="discard"' + (top && !P.isSkip(top) ? '' : ' disabled') + '>' + (top ? P.card(top) : '') + 'Take it</button></div>';
    }
    html += '<div class="tp-hand">' + (v.hand || []).map(function (c, i) {
      return '<button type="button" data-i="' + i + '" class="' + (sel.includes(i) ? 'on' : '') + (v.drew === i ? ' drew' : '') + '">' + P.card(c) + '</button>';
    }).join('') + '</div>';
    if (go && v.step === 'act') {
      const cards = sel.map(function (i) { return v.hand[i]; });
      const canLay = !v.laid[me] && sel.length && P.canLay(cards, p);
      html += '<div class="tp-actions">' + (v.laid[me] ? '<span></span>' : '<button type="button" class="primary lay"' + (canLay ? '' : ' disabled') + '>⬇ Lay down phase</button>') +
        '<button type="button" class="toss"' + (sel.length === 1 ? '' : ' disabled') + '>🗑️ Throw away</button></div>';
      html += '<p class="tp-help">' + (v.laid[me] ? 'Out of cards first wins the hand.' : 'Wilds stand in for any card. A skip thrown away makes them miss a turn.') + '</p>';
    }
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'ten-phases', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'tp-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || !prev || prev.n !== v.n) sel = [];
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; sel = []; },
  });
})();
