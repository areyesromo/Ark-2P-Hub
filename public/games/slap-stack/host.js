(function () {
  Ark.loadCss('/games/slap-stack/style.css');
  const ready = Ark.loadScript('/games/slap-stack/slap.js');
  const esc = Ark.escapeHtml;

  let root = null;
  let view = null;
  let loaded = false;

  const nameOf = (v, s) => '<span class="p' + (s + 1) + '-text">' + esc(v.players[s].name) + '</span>';

  function side(v, s) {
    const on = v.turn === s && v.phase === 'play';
    return '<section class="ss-side p' + (s + 1) + (on ? ' turn' : '') + '"><header>' + nameOf(v, s) + '</header>' +
      '<div class="ss-stack' + (v.counts[s] ? '' : ' none') + '"></div><div class="count">' + v.counts[s] + '</div><div>' + (on ? 'to flip' : v.counts[s] ? 'cards' : 'out of cards: slap back in!') + '</div></section>';
  }

  function say(v) {
    const m = v.lastMove;
    if (v.phase === 'over') return '<span class="ark-result won">🏆 ' + nameOf(v, v.winner) + ' wins every card!</span>';
    if (v.phase === 'claim') return nameOf(v, v.claimer) + ' wins the challenge…';
    if (!m) return nameOf(v, v.turn) + ' flips first';
    if (m.kind === 'slap') return '<span class="big">SLAP!</span>' + nameOf(v, m.by) + ' takes ' + m.got + ' on a ' + m.why;
    if (m.kind === 'collect') return nameOf(v, m.by) + ' takes ' + m.got + ' cards';
    if (m.kind === 'bad') return '<span class="big">✋ Wrong!</span>' + nameOf(v, m.by) + ' puts a card under the pile';
    if (v.challenge) return ArkSlap.challenge(v, function (s) { return nameOf(v, s); });
    return '';
  }

  function render() {
    if (!root || !view || !loaded) return;
    const v = view;
    root.innerHTML = side(v, 0) + '<div class="ss-mid">' + ArkSlap.pile(v) +
      '<div class="ss-info">Pile ' + v.pileSize + ' · slap a double' + (v.rule === 'both' ? ' or a sandwich' : '') + '</div>' +
      '<div class="ss-say">' + say(v) + '</div></div>' + side(v, 1);
  }

  Ark.register('host', 'slap-stack', {
    sounds: function (prev, v) {
      if (v.phase === 'over' && prev.phase !== 'over') return ['fanfare'];
      const m = v.lastMove;
      if (!m || (prev.lastMove && prev.lastMove.at === m.at && prev.lastMove.kind === m.kind && prev.pileSize === v.pileSize)) return [];
      if (m.kind === 'slap') return ['knock'];
      if (m.kind === 'bad') return ['wrong'];
      if (m.kind === 'collect') return ['point'];
      if (m.kind === 'flip' && v.n !== prev.n) return ['drop'];
      return [];
    },
    mount: function (el) {
      root = document.createElement('div');
      root.className = 'ss-host';
      el.appendChild(root);
      ready.then(function () { loaded = true; render(); });
    },
    update: function (v) { view = v; render(); },
    unmount: function () { root = view = null; },
  });
})();
