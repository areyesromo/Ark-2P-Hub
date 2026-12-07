// Card Golf's grids and scorecard for the TV and the phones. Sets window.ArkCardGolf.
(function () {
  function value(c) {
    const r = c.slice(0, -1);
    return r === 'A' ? 1 : r === '2' ? -2 : r === 'K' ? 0 : r === 'J' || r === 'Q' ? 10 : Number(r);
  }

  /** The columns that pair up (both up, same rank). */
  function pairs(grid) {
    const out = [];
    for (let c = 0; c < 3; c++) if (grid[c] && grid[c + 3] && grid[c].slice(0, -1) === grid[c + 3].slice(0, -1)) out.push(c);
    return out;
  }

  /** What the face-up cards add up to so far (pairs cancel). */
  function showing(grid) {
    const p = pairs(grid);
    let t = 0;
    grid.forEach(function (c, i) { if (c && p.indexOf(i % 3) < 0) t += value(c); });
    return t;
  }

  /** A 2x3 grid of cards; `button` makes each a button with data-at (and `can(i)` says which work). */
  function grid(g, opts) {
    opts = opts || {};
    const p = pairs(g);
    let html = '<div class="cg-grid">';
    g.forEach(function (c, i) {
      const cls = 'cg-slot' + (p.indexOf(i % 3) >= 0 ? ' paired' : '') + (opts.fresh === i ? ' fresh' : '');
      const card = ArkBJ.card(c);
      if (opts.button) html += '<button type="button" class="' + cls + '" data-at="' + i + '"' + (opts.can && opts.can(i) ? '' : ' disabled') + '>' + card + '</button>';
      else html += '<div class="' + cls + '">' + card + '</div>';
    });
    return html + '</div>';
  }

  /** The scorecard: one row per hole, and the totals. */
  function scorecard(v, names) {
    let html = '<table class="cg-card"><tr><th>Hole</th><th>' + names[0] + '</th><th>' + names[1] + '</th></tr>';
    for (let h = 0; h < Math.max(v.holes, v.cards.length); h++) {
      const row = v.cards[h];
      html += '<tr' + (h + 1 === v.hole && !row ? ' class="now"' : '') + '><td>' + (h + 1) + '</td><td>' + (row ? row[0] : '') + '</td><td>' + (row ? row[1] : '') + '</td></tr>';
    }
    return html + '<tr class="total"><td>Total</td><td>' + v.totals[0] + '</td><td>' + v.totals[1] + '</td></tr></table>';
  }

  window.ArkCardGolf = { value: value, pairs: pairs, showing: showing, grid: grid, scorecard: scorecard };
})();
