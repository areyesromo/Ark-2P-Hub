(function () {
  Ark.loadCss('/games/palace-letters/style.css');
  const ready = Ark.loadScript('/games/palace-letters/cards.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  const kindName = (k) => ArkLetters.INFO[k].name;

  function side(v, s) {
    const ended = v.phase === 'roundEnd' || v.phase === 'over';
    const L = ArkLetters;
    const tokens = '💌'.repeat(v.scores[s]) + '<span style="opacity:.3">' + '💌'.repeat(Math.max(0, v.winsNeeded - v.scores[s])) + '</span>';
    // Face down while the round is on; shown at the end.
    let hand = '';
    if (ended && v.hands) hand = v.hands[s].map(function (c) { return L.card(c); }).join('');
    else for (let i = 0; i < v.handSizes[s]; i++) hand += L.card(null);
    const m = v.lastMove;
    return '<section class="pl-side p' + (s + 1) + (v.turn === s && v.phase === 'play' ? ' turn' : '') + '"><header>' + nameOf(v, s) + '<span class="pl-tokens">' + tokens + '</span></header>' +
      '<div class="pl-hand">' + hand + '</div>' +
      (v.safe[s] && !ended ? '<span class="pl-safe">🌿 Safe</span>' : '') +
      (v.phase === 'play' && v.turn === s && v.timed && v.timeLeftMs ? '<div>⏱ <span class="pl-clock">' + secsLeft() + 's</span></div>' : '') +
      '<small>Played</small><div class="pl-played">' + v.played[s].map(function (c, i) {
        return L.card(c, m && i === v.played[s].length - 1 && v.n === m.n ? 'new' : '');
      }).join('') + '</div></section>';
  }

  function say(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    if (v.phase === 'roundEnd' && v.result) {
      const r = v.result;
      if (r.winner === null) return 'A tie: no token this round';
      return nameOf(v, r.winner) + ' takes the token' + (r.how === 'deck' ? ' with the higher card' : '');
    }
    const m = v.lastMove;
    if (!m) return nameOf(v, v.turn) + ' starts';
    const who = nameOf(v, m.by);
    const them = nameOf(v, 1 - m.by);
    const k = ArkLetters.kindOf(m.card);
    const late = m.late ? ' (out of time)' : '';
    if (m.blocked) return who + '’s ' + kindName(k) + ' bounces off the Healer' + late;
    if (k === 'guard') return who + ' guesses ' + kindName(m.guess) + '… ' + (m.hit ? '<span class="hit">right! ' + them + ' is out</span>' : 'wrong') + late;
    if (k === 'seer') return who + ' looks at ' + them + '’s card' + late;
    if (k === 'duelist') return who + ' duels ' + them + ': ' + (m.tie ? 'a tie' : '<span class="hit">' + nameOf(v, m.loser) + ' is out</span>') + late;
    if (k === 'healer') return who + ' is safe until their next turn' + late;
    if (k === 'wizard') {
      const t = nameOf(v, m.target);
      return who + '’s Wizard: ' + t + ' throws away the ' + kindName(ArkLetters.kindOf(m.dropped)) +
        (ArkLetters.kindOf(m.dropped) === 'princess' ? ' <span class="hit">and is out</span>' : ' and draws') + late;
    }
    if (k === 'king') return who + ' swaps cards with ' + them + late;
    if (k === 'duchess') return who + ' plays the Duchess' + late;
    if (k === 'princess') return who + ' lets the Princess go <span class="hit">and is out</span>';
    return '';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const L = ArkLetters;
    const m = v.lastMove;
    const ended = v.phase === 'roundEnd' || v.phase === 'over';
    const mid = '<div class="pl-mid"><div>Round <b>' + v.round + '</b> · first to ' + v.winsNeeded + '</div>' +
      '<div class="pl-deck">' + L.card(null) + '<span>Deck <b>' + v.deck + '</b></span></div>' +
      '<div><small>Face up, out of the game</small><div class="pl-up">' + v.faceUp.map(function (c) { return L.card(c); }).join('') + '</div></div>' +
      '<div class="pl-last">' + (m && !ended ? L.card(m.card, 'new', '', true) : ended && v.aside ? '<small>Set aside</small><br>' + L.card(v.aside) : '') + '</div>' +
      '<div class="pl-say">' + say(v) + '</div></div>';
    root.innerHTML = '<div class="pl-table">' + side(v, 0) + mid + side(v, 1) + '</div>';
  }

  Ark.register('host', 'palace-letters', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['reveal'];
      if (v.n > prev.n) return ['whoosh'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'pl-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.pl-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
