// Double Match: the cards and the matching rule, for the TV and phones (the same rule as
// server/games/double-match.js).
(function () {
  const isWild = (c) => c[1] === '*';
  const colourOf = (c) => c[0];
  const numOf = (c) => (isWild(c) ? 0 : Number(c.slice(1)));

  function fits(row, cards) {
    if (cards.length === 1) return isWild(row) || isWild(cards[0]) || numOf(cards[0]) === numOf(row);
    if (cards.length !== 2) return false;
    const a = cards[0];
    const b = cards[1];
    const wilds = (isWild(a) ? 1 : 0) + (isWild(b) ? 1 : 0);
    if (isWild(row)) return wilds > 0 || numOf(a) + numOf(b) <= 10;
    const t = numOf(row);
    if (wilds === 2) return t >= 2;
    if (wilds === 1) return numOf(isWild(a) ? b : a) < t;
    return numOf(a) + numOf(b) === t;
  }
  const colourBonus = (row, cards) => (cards.every((c) => colourOf(c) === colourOf(row)) ? cards.length : 0);

  function card(c, cls) {
    if (!c) return '<span class="dm-card back' + (cls ? ' ' + cls : '') + '"></span>';
    const face = isWild(c) ? '★<small>Wild</small>' : '<b>' + numOf(c) + '</b>';
    return '<span class="dm-card c-' + colourOf(c) + (isWild(c) ? ' wild' : '') + (cls ? ' ' + cls : '') + '">' + face + '</span>';
  }

  window.ArkDouble = { fits, colourBonus, card, isWild, numOf };
})();
