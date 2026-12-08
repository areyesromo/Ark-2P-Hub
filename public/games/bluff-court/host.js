(function () {
  Ark.loadCss('/games/bluff-court/style.css');
  const ready = Ark.loadScript('/games/bluff-court/court.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';

  /** What the waiting player is deciding. */
  function waitingFor(v) {
    if (v.phase === 'action') return 'Choosing an action';
    if (v.phase === 'respond') return 'Let it go, block or call the bluff?';
    if (v.phase === 'blockRespond') return 'Accept the block or call the bluff?';
    if (v.phase === 'lose') return 'Choosing a card to lose';
    if (v.phase === 'exchange') return 'Swapping cards with the court';
    return '';
  }

  function side(v, s) {
    const C = ArkCourt;
    const e = v.event;
    const tokens = '⚜️'.repeat(v.scores[s]) + '<span style="opacity:.3">' + '⚜️'.repeat(Math.max(0, v.winsNeeded - v.scores[s])) + '</span>';
    const fresh = e && e.kind === 'lose' && e.by === s ? e.role : null;
    const cards = v.cards[s].map(function (c) { return C.card(c, c.up && c.role === fresh ? 'new' : ''); }).join('');
    const claims = Array.from(new Set(v.claims[s])).map(function (r) { return '<span>' + C.ROLES[r].icon + ' ' + C.ROLES[r].name + '?</span>'; }).join('');
    const waiting = v.waiting === s;
    return '<section class="bc-side p' + (s + 1) + (waiting ? ' turn' : '') + '"><header>' + nameOf(v, s) + '<span>' + tokens + '</span></header>' +
      '<div class="bc-cards">' + cards + '</div><div class="bc-coins">🪙 ' + v.coins[s] + '</div>' +
      '<div class="bc-claims">' + (claims ? 'Claims: ' + claims : '') + '</div>' +
      '<div class="bc-wait">' + (waiting ? waitingFor(v) + (v.timed && v.timeLeftMs ? ' · ⏱ <span class="bc-clock">' + secsLeft() + 's</span>' : '') : '') + '</div></section>';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const C = ArkCourt;
    let say;
    if (v.phase === 'over') say = '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    else if (v.phase === 'handEnd') say = nameOf(v, v.handWinner) + ' wins the hand!';
    else say = C.say(v, function (s) { return nameOf(v, s); });
    // The claim in play: its card (a claim, not a card shown).
    let act = '';
    const a = v.act;
    if (a && C.ACTS[a.kind].role && v.phase !== 'handEnd' && v.phase !== 'over') act += C.card({ role: C.ACTS[a.kind].role }, '', ' style="opacity:.92;--k:' + C.ROLES[C.ACTS[a.kind].role].col + '"');
    if (v.block) act += '<span style="font-size:2rem">🛡️</span>' + C.card({ role: v.block.role });
    const mid = '<div class="bc-mid"><div>Hand <b>' + v.hand + '</b> · first to ' + v.winsNeeded + ' · court ' + v.deck + ' cards</div>' +
      '<div class="bc-act">' + act + '</div><div class="bc-say">' + say + '</div></div>';
    root.innerHTML = '<div class="bc-table">' + side(v, 0) + mid + side(v, 1) + '</div>';
  }

  Ark.register('host', 'bluff-court', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'handEnd' && prev.phase !== 'handEnd') return ['reveal'];
      if (v.n > prev.n && v.event) {
        const k = v.event.kind;
        if (k === 'challenge') return [v.event.truth ? 'wrong' : 'correct'];
        if (k === 'lose') return ['boom'];
        if (k === 'block') return ['lock'];
        return ['whoosh'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'bc-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.bc-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
