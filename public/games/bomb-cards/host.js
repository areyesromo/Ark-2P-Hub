(function () {
  Ark.loadCss('/games/bomb-cards/style.css');
  const ready = Ark.loadScript('/games/bomb-cards/cards.js');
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

  function side(v, s) {
    const active = (v.phase === 'play' || v.phase === 'defuse') && v.turn === s;
    const giving = v.phase === 'favour' && v.turn !== s;
    let backs = '';
    for (let k = 0; k < v.handSizes[s]; k++) backs += ArkBomb.card(null);
    return '<div class="bc-side p' + (s + 1) + (active || giving ? ' turn' : '') + '"><div class="name">' + nameOf(v, s) + '</div>' +
      '<div class="wins">' + '⭐'.repeat(v.scores[s]) + '<span style="opacity:.3">' + '⭐'.repeat(Math.max(0, v.winsNeeded - v.scores[s])) + '</span></div>' +
      '<div class="backs">' + (backs || '<small>no cards</small>') + '</div><small>' + v.handSizes[s] + ' cards · ✂️ used ' + v.used[s] + '</small>' +
      (active && v.turnsLeft > 1 ? '<div class="twice">Two turns!</div>' : '') +
      ((active || giving) && v.timed && v.timeLeftMs ? '<div>⏱ <span class="bc-secs">' + secsLeft() + 's</span></div>' : '') + '</div>';
  }

  function caption(v) {
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span>';
    if (v.phase === 'roundEnd') return '💥 ' + nameOf(v, v.result.bomb) + ' drew the bomb! ' + nameOf(v, v.result.winner) + ' takes round ' + v.round;
    if (v.phase === 'defuse') return '✂️ ' + nameOf(v, v.turn) + ' defuses the bomb and hides it back in the deck…';
    if (v.phase === 'favour') return '🎁 ' + nameOf(v, 1 - v.turn) + ' picks a card to give';
    const m = v.lastMove;
    if (!m) return 'Somewhere in the deck: one bomb';
    const who = nameOf(v, m.by);
    if (m.kind === 'draw') return who + ' draws a card. Phew';
    if (m.kind === 'placed') return who + ' put the bomb back. Somewhere…';
    if (m.kind === 'gave') return who + ' hands over a card';
    if (m.kind === 'pair') return who + ' plays a pair of ' + ArkBomb.ICON[m.card] + (m.took ? ' and steals a card' : '');
    if (m.kind === 'play') return who + ' plays ' + ArkBomb.ICON[m.card] + ' ' + ArkBomb.NAMES[m.card] + (m.card === 'peek' ? ' and looks at the top three' : m.card === 'attack' ? ': two turns for the other!' : '');
    return '';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    const fresh = v.n !== lastN && lastN >= 0;
    lastN = v.n;
    const m = v.lastMove;
    const shown = v.discard;
    const justPlayed = fresh && m && (m.kind === 'play' || m.kind === 'pair');
    const boom = v.phase === 'roundEnd' || (v.phase === 'over' && m && m.kind === 'boom');
    const defusing = v.phase === 'defuse';
    root.innerHTML = '<div class="bc-head"><span>Round <strong>' + v.round + '</strong></span><span>First to <strong>' + v.winsNeeded + '</strong></span></div>' +
      '<div class="bc-table">' + side(v, 0) + '<div class="bc-mid">' +
      (boom ? '<div class="bc-boom">💥</div>' :
        '<div class="bc-pile"><div class="bc-stack">' + ArkBomb.card(null) + '</div><span>' + v.deck + ' cards</span><span class="odds">' + (defusing ? '✂️ the bomb is out' : '💣 1 in ' + v.deck) + '</span></div>' +
        '<div class="bc-pile">' + (defusing ? ArkBomb.card('bomb', 'new') : shown ? ArkBomb.card(shown, justPlayed ? 'new' : '') : '<span class="bc-card back" style="opacity:.2"></span>') + '<span>' + (defusing ? 'Defused!' : 'Last played') + '</span></div>') +
      '</div>' + side(v, 1) + '</div>' +
      '<div class="bc-caption">' + caption(v) + '</div>';
  }

  Ark.register('host', 'bomb-cards', {
    sounds: function (prev, v) {
      if (prev.phase !== 'over' && v.phase === 'over') return ['bigBoom', 'fanfare'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['bigBoom'];
      if (v.phase === 'defuse' && prev.phase !== 'defuse') return ['close'];
      if (v.n > prev.n) return [v.lastMove && v.lastMove.kind === 'play' && v.lastMove.card === 'shuffle' ? 'whoosh' : 'drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'bc-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.bc-secs').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; lastN = -1; },
  });
})();
