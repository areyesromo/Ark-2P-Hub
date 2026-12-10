// Slots Duel: the reels and pay table, for the TV and phones. The strips match REELS in server/games/slots.js.
(function () {
  const REELS = [
    'CLBGSCL7BLCDSBLCGBL7SC',
    'LCSB7LCGBDLSCBL7CGSLBC',
    'BLC7SLGBCLDBSCL7BGCLSC',
  ].map(function (s) { return s.split(''); });
  const FACE = { D: '💎', 7: '<b class="sl-7">7</b>', S: '⭐', B: '🔔', L: '🍋', C: '🍒', G: '🎁' };
  const PAYS = [['DDD', 200], ['777', 100], ['SSS', 50], ['BBB', 30], ['LLL', 20], ['CCC', 15], ['CC', 5], ['C', 2], ['GGG', '🎁 Bonus']];

  const sym = function (x) { return '<span class="sl-sym">' + FACE[x] + '</span>'; };

  /**
   * One reel's window: three rows, the middle one on the pay line. `spin` (ms) rolls it in from
   * further up the strip; 0 shows it standing still.
   */
  function reel(r, stop, spin, cls) {
    const strip = REELS[r];
    const n = strip.length;
    if (!spin) {
      const rows = [-1, 0, 1].map(function (d) { return sym(strip[(stop + d + n) % n]); }).join('');
      return '<div class="sl-reel' + (cls ? ' ' + cls : '') + '"><div class="sl-col">' + rows + '</div></div>';
    }
    // Three copies of the strip; land on the third, having started on the first.
    const all = strip.concat(strip, strip);
    const to = 2 * n + stop - 1; // the row above the pay line
    const from = n + stop - 1; // a full turn of the strip before landing
    const col = '<div class="sl-col spin" style="--from:' + -from + ';--to:' + -to + ';--dur:' + spin + 'ms">' + all.map(sym).join('') + '</div>';
    return '<div class="sl-reel' + (cls ? ' ' + cls : '') + '">' + col + '</div>';
  }

  function payTable() {
    return '<div class="sl-pays">' + PAYS.map(function (p) {
      return '<span><i>' + p[0].split('').map(function (x) { return FACE[x]; }).join('') + '</i><b>' + p[1] + '</b></span>';
    }).join('') + '</div>';
  }

  window.ArkSlots = { REELS: REELS, FACE: FACE, reel: reel, payTable: payTable };
})();
