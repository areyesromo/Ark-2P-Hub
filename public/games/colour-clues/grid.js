// Colour Clues: the colour chart, for the TV and phones. The colours match cellColour in
// server/games/colour-clues-words.js: 20 hues round the wheel by 8 shades, light at the top.
(function () {
  const COLS = 20;
  const ROWS = 8;
  const cellColour = function (c, r) { return 'hsl(' + c * 18 + ', ' + (r < 2 ? 70 : 78) + '%, ' + (88 - r * 9) + '%)'; };

  /**
   * The chart. `marks` is a list of { at: [c, r], cls, label }; `pick` makes the cells buttons.
   */
  function chart(marks, pick, selected) {
    let html = '<div class="cc-chart' + (pick ? ' pick' : '') + '">';
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const here = (marks || []).filter(function (m) { return m.at && m.at[0] === c && m.at[1] === r; });
        const sel = selected && selected[0] === c && selected[1] === r;
        html += '<' + (pick ? 'button type="button"' : 'span') + ' class="cc-cell' + (sel ? ' sel' : '') + '" data-c="' + c + '" data-r="' + r + '" style="background:' + cellColour(c, r) + '">' +
          here.map(function (m) { return '<i class="cc-mark ' + m.cls + '">' + (m.label || '') + '</i>'; }).join('') + '</' + (pick ? 'button' : 'span') + '>';
      }
    }
    return html + '</div>';
  }

  window.ArkColours = { COLS: COLS, ROWS: ROWS, cellColour: cellColour, chart: chart };
})();
