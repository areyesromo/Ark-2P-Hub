// Lineup: what the TV and phones share (cards, the board, where a card can go).
(function () {
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const rank = (c) => c.slice(0, -1);
  const suit = (c) => c.slice(-1);
  const red = (c) => suit(c) === 'h' || suit(c) === 'd';
  const isWildJack = (c) => c === 'Jd' || c === 'Jc';
  const isRemoveJack = (c) => c === 'Jh' || c === 'Js';

  /** A card in the hand (Jacks say what they do). */
  function card(c, cls, attr) {
    const tag = isWildJack(c) ? '<small>Wild</small>' : isRemoveJack(c) ? '<small>Remove</small>' : '';
    return '<span class="lu-card' + (red(c) ? ' red' : '') + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><b>' + rank(c) + '</b><i>' + SUIT[suit(c)] + '</i>' + tag + '</span>';
  }

  /** Where card c can go (the same rule as the server). */
  function spotsFor(v, c, me) {
    const out = [];
    v.board.forEach(function (b, i) {
      if (isWildJack(c)) { if (v.chips[i] === -1 && b !== 'free') out.push(i); }
      else if (isRemoveJack(c)) { if (v.chips[i] === 1 - me && !v.locked[i]) out.push(i); }
      else if (b === c && v.chips[i] === -1) out.push(i);
    });
    return out;
  }

  /** The board. opts: targets (cells to tap), last (the cell just played). */
  function board(v, opts) {
    opts = opts || {};
    const t = opts.targets || [];
    let html = '<div class="lu-board">';
    v.board.forEach(function (b, i) {
      const chip = v.chips[i];
      let cls = 'cell';
      if (b === 'free') cls += ' free';
      else if (red(b)) cls += ' red';
      if (t.includes(i)) cls += ' target';
      if (opts.last === i) cls += ' last';
      const face = b === 'free' ? '★' : '<b>' + rank(b) + '</b><i>' + SUIT[suit(b)] + '</i>';
      const dot = chip >= 0 ? '<span class="chip p' + (chip + 1) + (v.locked[i] ? ' locked' : '') + '"></span>' : '';
      html += '<button type="button" class="' + cls + '" data-cell="' + i + '"' + (t.includes(i) ? '' : ' tabindex="-1"') + '>' + face + dot + '</button>';
    });
    return html + '</div>';
  }

  const SUIT_NAME = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
  const name = (c) => {
    const r = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack' }[rank(c)] || rank(c);
    return r + ' of ' + SUIT_NAME[suit(c)];
  };

  window.ArkLineup = { card, board, spotsFor, isWildJack, isRemoveJack, name };
})();
