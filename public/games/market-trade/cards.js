// Market Trade cards and tokens for the TV and the phones: each good its own colour and picture
// (the colours are the goods' own). Sets window.ArkMarket.
(function () {
  const GOODS = ['gem', 'gold', 'silver', 'silk', 'spice', 'leather'];
  const PRECIOUS = { gem: true, gold: true, silver: true };
  const NAMES = { gem: 'Gems', gold: 'Gold', silver: 'Silver', silk: 'Silk', spice: 'Spice', leather: 'Leather', camel: 'Camel' };
  const ONE = { gem: 'gem', gold: 'gold', silver: 'silver', silk: 'silk', spice: 'spice', leather: 'leather', camel: 'camel' };
  const ICON = { gem: '💎', gold: '👑', silver: '🥈', silk: '🧵', spice: '🌶️', leather: '👜', camel: '🐫' };
  const HAND_MAX = 7;
  const count = function (list, k) { return list.filter(function (c) { return c === k; }).length; };

  /** A card ('gem', 'camel'), or a back (null). */
  function card(c, cls, attr) {
    if (!c) return '<span class="mt-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '></span>';
    return '<span class="mt-card k-' + c + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><i>' + ICON[c] + '</i><small>' + NAMES[c] + '</small></span>';
  }

  /** Each good's token pile: its picture, then the tokens left (the next one first). */
  function piles(v) {
    return '<div class="mt-piles">' + GOODS.map(function (g) {
      const t = v.tokens[g];
      return '<div class="mt-pile k-' + g + (t.length ? '' : ' gone') + '"><span class="mt-pic">' + ICON[g] + '</span>' +
        (t.length ? t.map(function (x, i) { return '<b class="mt-token' + (i ? '' : ' next') + '">' + x + '</b>'; }).join('') : '<em>sold out</em>') + '</div>';
    }).join('') + '</div>';
  }

  /** Why a move can't be made (the same checks as the server's), or null. */
  function check(move, hand, herd, market) {
    if (move.type === 'take') {
      if (market[move.at] === 'camel') return 'Take camels all at once';
      return hand.length >= HAND_MAX ? 'Your hand is full (7)' : null;
    }
    if (move.type === 'camels') return market.indexOf('camel') >= 0 ? null : 'No camels in the market';
    if (move.type === 'sell') return PRECIOUS[move.good] && move.count < 2 ? 'Gems, gold and silver sell two at a time' : null;
    if (move.type === 'swap') {
      if (move.take.length < 2) return 'Swap two cards or more';
      if (move.camels < 0) return 'Give back no more than you take';
      if (move.camels > herd) return 'Give back as many as you take';
      const taking = move.take.map(function (i) { return market[i]; });
      if (move.give.some(function (g) { return taking.indexOf(g) >= 0; })) return "You can't give back what you take";
      if (hand.length - move.give.length + move.take.length > HAND_MAX) return 'Your hand would be over 7';
      return null;
    }
    return 'bad';
  }

  window.ArkMarket = { GOODS: GOODS, NAMES: NAMES, ONE: ONE, ICON: ICON, PRECIOUS: PRECIOUS, card: card, piles: piles, check: check, count: count };
})();
