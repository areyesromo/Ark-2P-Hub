(function () {
  Ark.loadCss('/games/palace-letters/style.css');
  const ready = Ark.loadScript('/games/palace-letters/cards.js');

  let root = null;
  let api = null;
  let view = null;
  let loaded = false;
  let pick = null; // the card chosen, waiting for a guess (Guard) or a target (Wizard)

  const kindOf = (c) => c.split(':')[0];
  const mustDuchess = (hand) => hand.some((c) => kindOf(c) === 'duchess') && hand.some((c) => kindOf(c) === 'king' || kindOf(c) === 'wizard');
  const myGo = (v) => v.phase === 'play' && v.turn === v.you && v.hand && v.hand.length === 2;
  const playable = (v, c) => kindOf(c) !== 'princess' && (!mustDuchess(v.hand) || kindOf(c) === 'duchess');

  function send(move) {
    api.send(move);
    api.vibrate(14);
    pick = null;
  }

  function onClick(e) {
    if (!view) return;
    const v = view;
    if (e.target.closest('.rematch')) return api.send({ type: 'rematch' });
    if (!myGo(v)) return;
    const c = e.target.closest('[data-card]');
    if (c && !c.disabled) {
      const card = c.getAttribute('data-card');
      const k = kindOf(card);
      // A Guard or Wizard asks one more thing; the rest go straight away.
      if (k === 'guard' || k === 'wizard') { pick = pick === card ? null : card; api.vibrate(6); return render(); }
      return send({ type: 'play', card: card });
    }
    const g = e.target.closest('[data-guess]');
    if (g && pick) return send({ type: 'play', card: pick, guess: g.getAttribute('data-guess') });
    const t = e.target.closest('[data-target]');
    if (t && pick) return send({ type: 'play', card: pick, target: t.getAttribute('data-target') });
    if (e.target.closest('.back-out')) { pick = null; render(); }
  }

  function message(v) {
    const me = v.you;
    if (v.phase === 'over') return v.winner === me ? '<span class="won big ark-result">You win! 🏆</span>' : '<span class="lost big ark-result">You lose</span>';
    if (v.phase === 'roundEnd' && v.result) {
      const r = v.result;
      if (r.winner === null) return 'A tie: no token';
      const how = r.how === 'deck' ? ' (the higher card)' : '';
      return r.winner === me ? '<span class="won">You take the token' + how + '</span>' : '<span class="lost">They take the token' + how + '</span>';
    }
    if (v.phase !== 'play' || v.turn !== me) return 'Their turn…';
    if (pick && kindOf(pick) === 'guard') return '<strong>Name their card</strong> (not a Guard)';
    if (pick) return '<strong>Who throws their card away?</strong>';
    if (mustDuchess(v.hand)) return '<strong>The Duchess must go</strong> (she’s with the King or a Wizard)';
    return '<strong>Your turn:</strong> play a card, keep the other';
  }

  /** What you've learned: a look, a duel, a swap, or that they've seen yours. */
  function notes(v) {
    const L = ArkLetters;
    const out = [];
    const s = v.seen;
    if (s && v.lastMove && s.n === v.lastMove.n) {
      const name = L.INFO[kindOf(s.card)].name;
      if (s.why === 'seer') out.push('🔮 Their card is the <b>' + name + '</b>');
      if (s.why === 'duel') out.push('⚔️ They had the <b>' + name + '</b>');
      if (s.why === 'king') out.push('👑 You got the <b>' + name + '</b> in the swap');
    }
    if (v.known && !out.length) out.push('You know their card: the <b>' + L.INFO[kindOf(v.known)].name + '</b>');
    if (v.exposed) out.push('👀 They know you hold the ' + L.INFO[kindOf(v.exposed)].name);
    if (v.safe[1 - v.you] && v.phase === 'play') out.push('🌿 They’re under the Healer: your cards can’t touch them');
    return out.map(function (t) { return '<p class="pl-note">' + t + '</p>'; }).join('');
  }

  /** The cards still about that you haven't seen (what they might hold). */
  function left(v) {
    const L = ArkLetters;
    const n = Object.assign({}, L.COUNTS);
    v.played[0].concat(v.played[1], v.faceUp, v.hand || []).forEach(function (c) { n[kindOf(c)]--; });
    return '<div class="pl-left">' + L.KINDS.filter(function (k) { return n[k] > 0; }).map(function (k) {
      return L.INFO[k].icon + ' ' + L.INFO[k].name + ' <b>' + n[k] + '</b>';
    }).join('') + '</div>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const L = ArkLetters;
    const me = v.you;
    const go = myGo(v);
    let html = '<div class="pl-ptop"><span>Round <b>' + v.round + '</b></span><span>You <b>' + v.scores[me] + '</b></span><span>Them <b>' + v.scores[1 - me] + '</b></span><span>Deck <b>' + v.deck + '</b></span></div>' +
      '<p class="pl-msg">' + message(v) + '</p>';
    const hand = (v.phase === 'roundEnd' || v.phase === 'over') && v.hands ? v.hands[me] : v.hand || [];
    html += '<div class="pl-mine">' + hand.map(function (c) {
      const ok = go && playable(v, c);
      return '<button type="button" data-card="' + c + '"' + (ok ? '' : ' disabled') + '>' +
        L.card(c, (pick === c ? 'on' : '') + (go && !ok ? ' dim' : ''), '', true) + '</button>';
    }).join('') + '</div>';
    if (go && pick && kindOf(pick) === 'guard') {
      html += '<div class="pl-guess">' + L.KINDS.slice(1).map(function (k) {
        return '<button type="button" data-guess="' + k + '"><i>' + L.INFO[k].icon + '</i>' + L.INFO[k].name + '<small>' + (L.KINDS.indexOf(k) + 1) + '</small></button>';
      }).join('') + '</div>';
    }
    if (go && pick && kindOf(pick) === 'wizard') {
      const safe = v.safe[1 - me];
      html += '<div class="pl-actions"><button type="button" class="primary" data-target="them"' + (safe ? ' disabled' : '') + '>Them</button>' +
        '<button type="button" data-target="me">Me</button></div>';
    }
    html += notes(v);
    if (v.phase === 'play') html += left(v);
    if (v.phase === 'over') html += '<button class="primary rematch">Rematch</button>';
    root.innerHTML = html;
  }

  Ark.register('player', 'palace-letters', {
    mount: function (el, a) {
      api = a;
      root = document.createElement('div');
      root.className = 'pl-phone';
      root.addEventListener('click', onClick);
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) {
      const prev = view;
      view = v;
      if (!myGo(v) || !v.hand.includes(pick)) pick = null;
      if (prev && myGo(v) && !myGo(prev)) api.vibrate(40);
      render();
      Ark.phoneClock(myGo(v) && v.timed ? v.timeLeftMs : 0);
    },
    unmount: function () { Ark.phoneClock(0); root = view = null; pick = null; },
  });
})();
