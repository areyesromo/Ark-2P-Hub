// Expeditions cards for the TV and the phones: each expedition its own colour and picture (the
// colours are the cards' own). Sets window.ArkTrek.
(function () {
  const COLOURS = ['Y', 'G', 'B', 'W', 'R'];
  const NAMES = { Y: 'Desert', G: 'Jungle', B: 'Ocean', W: 'Peaks', R: 'Volcano' };
  const ICON = { Y: '🏜️', G: '🌴', B: '🌊', W: '🏔️', R: '🌋' };
  const value = function (c) { return parseInt(c.slice(1), 10); };

  /** A card ('Y7', 'R0b'), or a back (null). */
  function card(c, cls, attr) {
    if (!c) return '<span class="ex-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '></span>';
    const v = value(c);
    return '<span class="ex-card c' + c[0] + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><b>' + (v ? v : '🤝') + '</b><i>' + ICON[c[0]] + '</i></span>';
  }

  /** One player's five rows: a column per expedition, its cards stacked, its score below. */
  function rows(v, s, flip) {
    return '<div class="ex-rows' + (flip ? ' flip' : '') + '">' + COLOURS.map(function (col, i) {
      const r = v.rows[s][col];
      const score = v.running[s][i];
      return '<div class="ex-col"><div class="ex-stack">' + r.map(function (c) { return card(c); }).join('') + '</div>' +
        '<small class="' + (score > 0 ? 'up' : score < 0 ? 'down' : '') + '">' + (r.length ? (score > 0 ? '+' : '') + score : '·') + '</small></div>';
    }).join('') + '</div>';
  }

  /** The five discard piles (just the top card of each). `takeable`: colours that can be drawn (data-from). */
  function discards(v, takeable) {
    return '<div class="ex-discards">' + COLOURS.map(function (col) {
      const pile = v.discards[col];
      const t = takeable && takeable[col];
      return '<div class="ex-pile c' + col + (t ? ' take' : '') + '"' + (t ? ' data-from="' + col + '"' : '') + '>' +
        (pile.length ? card(pile[pile.length - 1]) : '<span class="ex-card empty">' + ICON[col] + '</span>') + '<small>' + NAMES[col] + '</small></div>';
    }).join('') + '</div>';
  }

  window.ArkTrek = { card: card, rows: rows, discards: discards, COLOURS: COLOURS, NAMES: NAMES, ICON: ICON, value: value };
})();
