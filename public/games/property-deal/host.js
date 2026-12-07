(function () {
  Ark.loadCss('/games/property-deal/style.css');
  const ready = Ark.loadScript('/games/property-deal/cards.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;
  let lastN = -1;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';
  const NAMES = { rent: 'Rent', debt: 'Collect Debt', party: 'Party', swipe: 'Swipe', swap: 'Swap', grab: 'Set Grab', bonus: 'Bonus Draw' };

  /** Whose move it is now (the turn, or whoever must answer). */
  function actor(v) {
    if (v.phase === 'respond') return v.pending.to;
    if (v.phase === 'counter') return v.pending.from;
    return v.turn;
  }

  function area(v, s) {
    const active = ['play', 'discard', 'respond', 'counter'].indexOf(v.phase) >= 0 && actor(v) === s;
    const bank = v.banks[s];
    return '<div class="pd-area p' + (s + 1) + (active ? ' turn' : '') + '"><div class="pd-who"><div class="name">' + nameOf(v, s) + '</div>' +
      '<div class="sets">' + '🏆'.repeat(v.sets[s]) + '<span style="opacity:.3">' + '🏆'.repeat(Math.max(0, 3 - v.sets[s])) + '</span></div>' +
      '<small>' + v.handSizes[s] + ' cards in hand' + (v.winsNeeded > 1 ? ' · games ' + v.scores[s] : '') + '</small>' +
      (active && v.timed && v.timeLeftMs ? '<small>⏱ <span class="pd-secs">' + secsLeft() + 's</span></small>' : '') + '</div>' +
      '<div class="pd-piles">' + ArkDeal.piles(v.props[s], v.builds[s]) + '</div>' +
      '<div class="pd-banked"><span>Bank ' + ArkDeal.bankTotal(bank) + '</span><div class="pd-bank">' + bank.slice(-6).map((id) => ArkDeal.card(id)).join('') + '</div></div></div>';
  }

  function banner(v) {
    const p = v.pending;
    if (v.phase === 'respond' || v.phase === 'counter') {
      const what = p.kind === 'rent' ? 'charges ' + p.amount + ' rent' + (p.double ? ' (doubled!)' : '') + ' on ' + ArkDeal.COLOURS[p.colour].name
        : p.kind === 'debt' || p.kind === 'party' ? (p.kind === 'party' ? 'throws a party: pay ' : 'collects a debt: pay ') + p.amount
          : p.kind === 'grab' ? 'grabs the full ' + ArkDeal.COLOURS[p.colour].name + ' set'
            : p.kind === 'swipe' ? 'swipes a ' + ArkDeal.COLOURS[p.colour].name + ' property' : 'swaps for a ' + ArkDeal.COLOURS[p.colour].name + ' property';
      return '<div class="pd-banner">' + nameOf(v, p.from) + ' ' + what + (p.noes ? ' · 🚫 ×' + p.noes : '') + '</div>';
    }
    if (v.phase === 'play') return '<div class="pd-banner">' + nameOf(v, v.turn) + ': ' + v.plays + ' play' + (v.plays === 1 ? '' : 's') + ' left</div>';
    if (v.phase === 'discard') return '<div class="pd-banner">' + nameOf(v, v.turn) + ' throws away down to 7 cards</div>';
    return '';
  }

  function caption(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins with three full sets!</span>';
    if (v.phase === 'roundEnd') return nameOf(v, v.result.winner) + ' completes three sets and wins game ' + v.round;
    if (v.phase === 'respond') return v.pending.kind === 'rent' || v.pending.kind === 'debt' || v.pending.kind === 'party' ? nameOf(v, v.pending.to) + ' chooses what to pay…' : nameOf(v, v.pending.to) + ' decides…';
    if (v.phase === 'counter') return '🚫 No Deal! Does ' + nameOf(v, v.pending.from) + ' have one too?';
    const m = v.lastMove;
    if (!m) return 'Three full sets of different colours to win';
    const who = nameOf(v, m.by);
    if (m.kind === 'bank') return who + ' banks ' + ArkDeal.value(m.card);
    if (m.kind === 'property') return who + ' lays a ' + ArkDeal.COLOURS[m.colour].name + ' property';
    if (m.kind === 'build') return who + ' builds a ' + (m.card.indexOf('hotel') >= 0 ? 'hotel' : 'house') + ' on ' + ArkDeal.COLOURS[m.colour].name;
    if (m.kind === 'action' && m.action === 'bonus') return who + ' plays Bonus Draw';
    if (m.kind === 'paid') return who + ' pays ' + m.amount + (m.amount < m.asked ? ' (all they had)' : '');
    if (m.kind === 'let') return who + ' lets the ' + NAMES[m.action] + ' happen';
    if (m.kind === 'no') return who + ' says No Deal! 🚫';
    if (m.kind === 'discard') return who + ' throws away ' + m.count;
    if (m.kind === 'end') return who + ' ends their turn';
    return '';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const fresh = v.n !== lastN && lastN >= 0;
    lastN = v.n;
    root.innerHTML = '<div class="pd-table">' + area(v, 1) +
      '<div class="pd-middle"><span>' + ArkDeal.card(null) + '<br>' + v.deck + ' left</span><span>' + (v.discardTop ? ArkDeal.card(v.discardTop, fresh ? 'new' : '') : '') + '</span>' + banner(v) + '</div>' +
      area(v, 0) + '</div>' +
      '<div class="pd-caption">' + caption(v) + '</div>';
  }

  Ark.register('host', 'property-deal', {
    sounds: function (prev, v) {
      if (prev.phase !== 'over' && v.phase === 'over') return ['fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['point'];
      if (v.n > prev.n && v.lastMove) {
        const k = v.lastMove.kind;
        if (k === 'no') return ['wrong'];
        if (k === 'paid' || k === 'let') return ['reveal'];
        if (k === 'action') return ['whoosh'];
        return ['drop'];
      }
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'pd-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.pd-secs').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; lastN = -1; },
  });
})();
