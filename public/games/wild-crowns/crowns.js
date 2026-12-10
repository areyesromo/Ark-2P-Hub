// Wild Crowns: the cards, for the TV and phones. Five suits, 3 to King, and jokers; the hand's
// wild rank and the jokers wear a crown.
(function () {
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣', t: '★' };
  const FACE = { 11: 'J', 12: 'Q', 13: 'K' };
  const isJoker = (c) => c === 'X';
  const rankOf = (c) => (isJoker(c) ? 0 : Number(c.slice(0, -1)));
  const suitOf = (c) => (isJoker(c) ? null : c.slice(-1));
  const isWild = (c, wild) => isJoker(c) || rankOf(c) === wild;
  const rankText = (r) => FACE[r] || String(r);

  function card(c, wild, cls) {
    if (!c) return '<span class="wc-card back' + (cls ? ' ' + cls : '') + '"></span>';
    const w = isWild(c, wild) ? ' wild' : '';
    if (isJoker(c)) return '<span class="wc-card joker' + w + (cls ? ' ' + cls : '') + '"><b>🃏</b><small>Joker</small></span>';
    const s = suitOf(c);
    return '<span class="wc-card s-' + s + w + (cls ? ' ' + cls : '') + '"><b>' + rankText(rankOf(c)) + '</b><i>' + SUIT[s] + '</i>' + (w ? '<em>👑</em>' : '') + '</span>';
  }

  window.ArkCrowns = { card, rankText, isWild, SUIT };
})();
