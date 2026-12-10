// Old Maid: the cards, for the TV and phones. A plain deck, and the Old Maid herself.
(function () {
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const FACE = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
  function card(c, cls, attr) {
    const extra = (cls ? ' ' + cls : '') + '"' + (attr || '');
    if (!c) return '<span class="om-card back' + extra + '></span>';
    if (c === 'M') return '<span class="om-card maid' + extra + '><b>👵</b><small>Old Maid</small></span>';
    const r = Number(c.slice(0, -1));
    const s = c.slice(-1);
    return '<span class="om-card s-' + s + extra + '><b>' + (FACE[r] || r) + '</b><i>' + SUIT[s] + '</i></span>';
  }
  window.ArkMaid = { card };
})();
