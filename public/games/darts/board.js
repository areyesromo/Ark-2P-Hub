// The dartboard (SVG) and the hand's sway, shared by the TV and the phone. The sway is the same
// sum as the server's (server/games/darts.js swayAt), so the hand you see is where the dart goes.
(function () {
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const R = { bull: 0.037, outer: 0.094, trebleIn: 0.582, trebleOut: 0.629, doubleIn: 0.953 };

  function swayAmount(ms) {
    if (ms < 4000) return 0.09;
    return Math.min(0.3, 0.09 + ((ms - 4000) / 6000) * 0.21);
  }
  function swayAt(t, t0, seed) {
    const a = swayAmount(t - t0);
    return [a * Math.sin(t / 170 + seed * 1.7), a * 0.8 * Math.sin(t / 240 + seed * 2.3)];
  }

  // A ring slice from r1 to r2 across segment i.
  function slice(i, r1, r2, fill) {
    const a1 = ((i * 18 - 9) * Math.PI) / 180;
    const a2 = ((i * 18 + 9) * Math.PI) / 180;
    const p = function (r, a) { return (r * Math.sin(a)).toFixed(4) + ' ' + (-r * Math.cos(a)).toFixed(4); };
    return '<path d="M' + p(r1, a1) + 'L' + p(r2, a1) + 'A' + r2 + ' ' + r2 + ' 0 0 1 ' + p(r2, a2) + 'L' + p(r1, a2) + 'A' + r1 + ' ' + r1 + ' 0 0 0 ' + p(r1, a1) + 'Z" fill="' + fill + '"/>';
  }

  let cached = null;
  /** The board, drawn in board units (the double ring's outside is 1), numbers round the edge. */
  function boardSvg() {
    if (cached) return cached;
    let s = '<circle r="1.32" fill="#1b1b1b"/>';
    ORDER.forEach(function (n, i) {
      const dark = i % 2 === 0;
      const single = dark ? '#1c1c1c' : '#efe3c2';
      const ring = dark ? '#d1262b' : '#16884a';
      s += slice(i, R.outer, R.trebleIn, single) + slice(i, R.trebleIn, R.trebleOut, ring) +
        slice(i, R.trebleOut, R.doubleIn, single) + slice(i, R.doubleIn, 1, ring);
      const a = (i * 18 * Math.PI) / 180;
      s += '<text x="' + (1.14 * Math.sin(a)).toFixed(3) + '" y="' + (-1.14 * Math.cos(a) + 0.055).toFixed(3) + '" class="db-num">' + n + '</text>';
    });
    s += '<circle r="' + R.outer + '" fill="#16884a"/><circle r="' + R.bull + '" fill="#d1262b"/>';
    s += '<circle r="1" fill="none" stroke="#b9b9b9" stroke-width="0.006"/>';
    cached = s;
    return s;
  }

  window.ArkDartboard = { ORDER: ORDER, swayAt: swayAt, boardSvg: boardSvg };
})();
