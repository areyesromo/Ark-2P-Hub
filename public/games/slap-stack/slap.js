// Slap Stack: what the TV and phones share (cards and what just happened).
(function () {
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const NAME = { J: 'Jack', Q: 'Queen', K: 'King', A: 'Ace' };
  const rank = (c) => c.slice(0, -1);
  const suit = (c) => c.slice(-1);

  function card(c, cls, style) {
    const red = suit(c) === 'h' || suit(c) === 'd';
    return '<span class="ss-card' + (red ? ' red' : '') + (cls ? ' ' + cls : '') + '"' + (style ? ' style="' + style + '"' : '') + '><b>' + rank(c) + '</b><i>' + SUIT[suit(c)] + '</i></span>';
  }

  /** The top of the pile, fanned (newest on top). */
  function pile(v) {
    if (!v.top.length) return '<div class="ss-pile empty"><span>Empty</span></div>';
    return '<div class="ss-pile">' + v.top.map(function (c, k) {
      const off = k - (v.top.length - 1);
      return card(c, k === v.top.length - 1 ? 'new' : '', 'transform: translate(' + off * 26 + '%, ' + off * 4 + '%) rotate(' + off * 7 + 'deg)');
    }).join('') + '</div>';
  }

  /** The challenge, in words (name: who has to answer). */
  function challenge(v, name) {
    const ch = v.challenge;
    if (!ch) return '';
    return name(1 - ch.by) + ' needs a face card: ' + ch.left + (ch.left === 1 ? ' chance' : ' chances') + ' left';
  }

  window.ArkSlap = { card, pile, challenge, NAME, rank };
})();
