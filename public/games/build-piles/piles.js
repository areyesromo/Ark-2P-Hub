// Build Piles cards for the TV and the phones: 1 to 12 in three colours by range, and the wild.
// Sets window.ArkPiles.
(function () {
  /** A card (0 is the wild, null its back); `as` shows what a wild stands for on a build pile. */
  function card(c, cls, attr, as) {
    if (c === null || c === undefined) return '<span class="bp-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><i>★</i></span>';
    const band = c === 0 ? 'wild' : c <= 4 ? 'lo' : c <= 8 ? 'mid' : 'hi';
    const face = c === 0 ? '★' : String(c);
    return '<span class="bp-card ' + band + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><b>' + face + '</b>' +
      (c === 0 ? '<small>' + (as ? as : 'WILD') + '</small>' : '<small>' + c + '</small>') + '</span>';
  }
  /** An empty place. */
  function slot(text, cls, attr) {
    return '<span class="bp-card empty' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><small>' + (text || '') + '</small></span>';
  }
  window.ArkPiles = { card: card, slot: slot };
})();
