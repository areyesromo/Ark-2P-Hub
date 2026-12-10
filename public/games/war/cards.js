// War: the cards, for the TV and phones. A plain deck, Ace high.
(function () {
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const FACE = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  function card(c, cls) {
    if (!c) return '<span class="wr-card back' + (cls ? ' ' + cls : '') + '"></span>';
    const r = Number(c.slice(0, -1));
    const s = c.slice(-1);
    return '<span class="wr-card s-' + s + (cls ? ' ' + cls : '') + '"><b>' + (FACE[r] || r) + '</b><i>' + SUIT[s] + '</i></span>';
  }
  window.ArkWar = { card };
})();
