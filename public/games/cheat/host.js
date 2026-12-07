(function () {
  Ark.loadCss('/games/blackjack/style.css');
  Ark.loadCss('/games/cheat/style.css');
  const ready = Promise.all([Ark.loadScript('/games/blackjack/table.js'), Ark.loadScript('/games/cheat/words.js')]);
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  // The clock counts down between updates.
  let gotAt = 0;
  let tick = null;
  const secsLeft = () => (view ? Math.ceil(Math.max(0, view.timeLeftMs - (Date.now() - gotAt)) / 1000) : 0);

  const nameOf = (v, slot) => '<span class="p' + (slot + 1) + '-text">' + esc(v.players[slot].name) + '</span>';

  function seat(v, s) {
    let backs = '';
    for (let k = 0; k < Math.min(14, v.handSizes[s]); k++) backs += ArkBJ.card(null);
    const active = (v.phase === 'play' || v.phase === 'last') && v.turn === s;
    return '<section class="ch-seat p' + (s + 1) + (active ? ' turn' : '') + '">' +
      '<header>' + nameOf(v, s) + '<span>' + '⭐'.repeat(v.scores[s]) + '<span style="opacity:.3">' + '⭐'.repeat(Math.max(0, v.winsNeeded - v.scores[s])) + '</span></span></header>' +
      '<div class="ch-backs">' + backs + '</div><div class="ch-count">' + v.handSizes[s] + '</div><small>cards in hand</small>' +
      (active && v.timed && v.timeLeftMs ? '<div>⏱ <span class="ch-clock">' + secsLeft() + 's</span></div>' : '') + '</section>';
  }

  function pile(v) {
    let html = '';
    const shown = Math.min(8, v.pile);
    for (let i = 0; i < shown; i++) html += ArkBJ.card(null).replace('class="bj-card back"', 'class="bj-card back" style="transform:translate(-50%,-50%) rotate(' + (((i * 37) % 30) - 15) + 'deg)"');
    return '<div class="ch-pile' + (v.pile ? '' : ' empty') + '">' + html + '<b>' + (v.pile ? v.pile + ' on the pile' : 'An empty pile') + '</b></div>';
  }

  function middle(v) {
    if (v.phase === 'reveal' && v.reveal) {
      const r = v.reveal;
      const cards = r.cards.map(function (c) {
        const card = ArkBJ.card(c);
        return c.slice(0, -1) === r.claim ? card : card.replace('class="bj-card ', 'class="bj-card wrong ');
      }).join('');
      return '<div class="ch-say p' + (r.caller + 1) + '">' + nameOf(v, r.caller) + ': “Cheat!”</div>' +
        '<div class="ch-reveal"><div class="bj-cards">' + cards + '</div>' +
        '<div class="ch-verdict ' + (r.lie ? 'lie' : 'true') + '">' + (r.lie ? 'A lie!' : 'All true!') + '</div>' +
        '<div>' + nameOf(v, r.taker) + ' picks up the pile</div></div>';
    }
    let html = pile(v);
    if (v.last) html += '<div class="ch-say p' + (v.last.by + 1) + '" data-n="' + v.n + '">' + nameOf(v, v.last.by) + ': “' + ArkCheat.claim(v.last.count, v.last.claim) + '”</div>';
    else if (v.lastMove && v.lastMove.kind === 'accept') html += '<div class="ch-say">' + nameOf(v, v.lastMove.by) + ' lets it stand</div>';
    if (v.phase === 'play') html += '<div class="ch-next">' + (v.rank ? 'Next: <b>' + v.claims.map(ArkCheat.rankName).join(', ') + '</b>' : 'Any rank to start the pile') + (v.last ? ' · or call “Cheat!”' : '') + '</div>';
    if (v.phase === 'last') html += '<div class="ch-next"><b>Last cards!</b> ' + nameOf(v, v.turn) + ' calls or lets it stand</div>';
    return html;
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    let over = '';
    if (v.phase === 'over') over = '<div class="ch-over"><span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins the match!</span></div>';
    else if (v.phase === 'roundEnd') over = '<div class="ch-over">' + nameOf(v, v.result.winner) + (v.result.long ? ' has fewer cards after a long round' : ' is out of cards') + ': round ' + v.round + '</div>';
    root.innerHTML = '<div class="ch-table">' + seat(v, 0) + '<div class="ch-middle">' + middle(v) + '</div>' + seat(v, 1) + over + '</div>';
  }

  Ark.register('host', 'cheat', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      if (v.phase === 'reveal' && prev.phase !== 'reveal') return [v.reveal && v.reveal.lie ? 'wrong' : 'correct'];
      if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd') return ['point'];
      if (v.n > prev.n) return ['drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'ch-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
      tick = setInterval(function () {
        if (root) root.querySelectorAll('.ch-clock').forEach(function (c) { c.textContent = secsLeft() + 's'; });
      }, 250);
    },
    update: function (v) { view = v; gotAt = Date.now(); render(); },
    unmount: function () { clearInterval(tick); root = view = null; },
  });
})();
