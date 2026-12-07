// Palace Letters cards for the TV and the phones: a card id like 'wizard:2' becomes a little card
// (its number, picture, name and what it does). Sets window.ArkLetters.
(function () {
  const KINDS = ['guard', 'seer', 'duelist', 'healer', 'wizard', 'king', 'duchess', 'princess'];
  const COUNTS = { guard: 5, seer: 2, duelist: 2, healer: 2, wizard: 2, king: 1, duchess: 1, princess: 1 };
  const INFO = {
    guard: { icon: '🛡️', name: 'Guard', text: 'Name a card: if they hold it, they’re out' },
    seer: { icon: '🔮', name: 'Seer', text: 'Look at their card' },
    duelist: { icon: '⚔️', name: 'Duelist', text: 'Compare cards: the lower is out' },
    healer: { icon: '🌿', name: 'Healer', text: 'Safe until your next turn' },
    wizard: { icon: '🧙', name: 'Wizard', text: 'A player throws their card away and draws' },
    king: { icon: '👑', name: 'King', text: 'Swap cards with them' },
    duchess: { icon: '💎', name: 'Duchess', text: 'Must be played with the King or a Wizard' },
    princess: { icon: '👸', name: 'Princess', text: 'Play or lose her and you’re out' },
  };
  const kindOf = function (c) { return c.split(':')[0]; };
  const rankOf = function (c) { return KINDS.indexOf(kindOf(c)) + 1; };

  /** A card ('king:1'), or its back (null). `big` adds the line saying what it does. */
  function card(c, cls, attr, big) {
    if (!c) return '<span class="pl-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><i>💌</i></span>';
    const k = kindOf(c);
    const info = INFO[k];
    return '<span class="pl-card k-' + k + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><b>' + rankOf(c) + '</b><i>' + info.icon + '</i><small>' + info.name + '</small>' +
      (big ? '<em>' + info.text + '</em>' : '') + '</span>';
  }

  window.ArkLetters = { KINDS: KINDS, COUNTS: COUNTS, INFO: INFO, kindOf: kindOf, rankOf: rankOf, card: card };
})();
