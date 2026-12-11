// Fireworks Show: the cards and the shared bits, for the TV and the phones.
(function () {
  const NAMES = { red: 'red', yellow: 'yellow', green: 'green', blue: 'blue', white: 'white' };
  const ICONS = { red: '♥', yellow: '★', green: '♣', blue: '♦', white: '●' }; // (a shape too, not just the colour)

  /** A face-up card. */
  function face(c, v, extra) {
    return '<div class="fw-card fw-' + c + (extra ? ' ' + extra : '') + '"><b>' + v + '</b><i>' + ICONS[c] + '</i></div>';
  }
  /** A card seen from behind: what its owner knows (its colour if hinted, its number if hinted). */
  function back(k, extra) {
    return '<div class="fw-card fw-back' + (k.c ? ' fw-' + k.c : '') + (extra ? ' ' + extra : '') + '"><b>' + (k.v || '?') + '</b><i>' + (k.c ? ICONS[k.c] : '') + '</i></div>';
  }
  function said(v, nameOf) {
    const l = v.last;
    if (!l) return '';
    const who = nameOf(l.by);
    if (l.type === 'hint') {
      const what = l.kind === 'colour' ? 'the ' + NAMES[l.value] + ' ' + ICONS[l.value] : 'the ' + l.value + 's';
      return who + ' 💡 pointed out ' + what + ' (' + l.touched.length + (l.touched.length === 1 ? ' card' : ' cards') + ')';
    }
    const card = 'a ' + NAMES[l.card.c] + ' ' + l.card.v;
    if (l.type === 'discard') return who + ' threw away ' + card;
    return l.ok ? who + ' played ' + card + ' 🎆' : '💥 ' + who + '\'s ' + card + ' didn\'t fit!';
  }
  function fuses(v) { return new Array(v.fuses + 1).join('🔥') + new Array(v.maxFuses - v.fuses + 1).join('💥'); }
  function stars(n) { return n ? new Array(n + 1).join('⭐') : 'No stars'; }

  window.ArkFireworks = { face: face, back: back, said: said, fuses: fuses, stars: stars, ICONS: ICONS, NAMES: NAMES };
})();
