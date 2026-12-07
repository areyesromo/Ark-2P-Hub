// Bomb Cards cards for the TV and the phones. Sets window.ArkBomb.
(function () {
  const ICON = { bomb: '💣', defuse: '✂️', skip: '⏭️', attack: '⚔️', peek: '👀', shuffle: '🔀', favour: '🎁', sock: '🧦', duck: '🦆', pizza: '🍕', hat: '🎩' };
  const NAMES = { bomb: 'Bomb', defuse: 'Defuse', skip: 'Skip', attack: 'Attack', peek: 'Peek', shuffle: 'Shuffle', favour: 'Favour', sock: 'Odd sock', duck: 'Rubber duck', pizza: 'Cold pizza', hat: 'Magic hat' };
  const HELP = {
    defuse: 'Saves you from the bomb (used by itself)',
    skip: 'End your turn without drawing',
    attack: 'End your turn; they take two',
    peek: 'See the top three cards',
    shuffle: 'Shuffle the deck',
    favour: 'They give you a card of their choice',
  };
  const ODD = ['sock', 'duck', 'pizza', 'hat'];

  /** A card ('skip'), or a back (null). */
  function card(c, cls, attr) {
    if (!c) return '<span class="bc-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><i>💣</i></span>';
    const kind = ODD.indexOf(c) >= 0 ? 'odd' : c;
    return '<span class="bc-card k-' + kind + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><i>' + ICON[c] + '</i><small>' + NAMES[c] + '</small></span>';
  }

  window.ArkBomb = { ICON: ICON, NAMES: NAMES, HELP: HELP, ODD: ODD, card: card };
})();
