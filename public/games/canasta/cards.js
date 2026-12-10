// Canasta: the cards and the meld rules, for the TV and phones (the same rules as
// server/games/canasta.js).
(function () {
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const FACE = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
  const isJoker = (c) => c === 'X';
  const rankOf = (c) => (isJoker(c) ? 0 : Number(c.slice(0, -1)));
  const suitOf = (c) => (isJoker(c) ? null : c.slice(-1));
  const isWild = (c) => isJoker(c) || rankOf(c) === 2;
  const isRed3 = (c) => rankOf(c) === 3 && (suitOf(c) === 'h' || suitOf(c) === 'd');
  function value(c) {
    if (isJoker(c)) return 50;
    const r = rankOf(c);
    if (r === 2 || r === 1) return 20;
    if (r === 3) return isRed3(c) ? 100 : 5;
    return r >= 8 ? 10 : 5;
  }
  function meldOk(rank, cards) {
    if (rank === 3 || rank === 2 || rank < 1 || rank > 13) return false;
    let nat = 0;
    let wild = 0;
    for (const c of cards) {
      if (isWild(c)) wild++;
      else if (rankOf(c) === rank) nat++;
      else return false;
    }
    return cards.length >= 3 && nat >= 2 && wild <= 3;
  }
  function rankFor(cards) {
    const nat = cards.filter((c) => !isWild(c));
    if (!nat.length) return null;
    const r = rankOf(nat[0]);
    return nat.every((c) => rankOf(c) === r) ? r : null;
  }
  const rankText = (r) => FACE[r] || String(r);

  function card(c, cls) {
    if (!c) return '<span class="cn-card back' + (cls ? ' ' + cls : '') + '"></span>';
    const w = isWild(c) ? ' wild' : '';
    if (isJoker(c)) return '<span class="cn-card joker' + w + (cls ? ' ' + cls : '') + '"><b>🃏</b></span>';
    const s = suitOf(c);
    return '<span class="cn-card s-' + s + w + (cls ? ' ' + cls : '') + '"><b>' + rankText(rankOf(c)) + '</b><i>' + SUIT[s] + '</i></span>';
  }
  // A meld: its cards fanned, the count, and red (natural) or black (mixed) once it's a canasta.
  function meld(m, attr) {
    const can = m.cards.length >= 7;
    const natural = !m.cards.some(isWild);
    return '<span class="cn-meld' + (can ? (natural ? ' natural' : ' mixed') : '') + '"' + (attr || '') + '>' +
      // (wilds underneath, so a natural card shows its rank on top)
      m.cards.slice().sort(function (a, b) { return (isWild(b) ? 1 : 0) - (isWild(a) ? 1 : 0); }).map(function (c) { return card(c); }).join('') + '<em>' + m.cards.length + '</em></span>';
  }

  window.ArkCanasta = { card, meld, value, meldOk, rankFor, rankText, isWild, rankOf };
})();
