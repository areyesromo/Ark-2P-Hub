// Number Tiles' tiles for the TV and the phones, and the set rule (the same as the server's
// number-tiles-rules.js) so a phone can mark its sets whole or not. Sets window.ArkNumTiles.
(function () {
  const COLOURS = ['R', 'B', 'O', 'K'];
  const isJoker = function (t) { return t[0] === 'J'; };
  const colourOf = function (t) { return t[0]; };
  const numberOf = function (t) { return parseInt(t.slice(1), 10); };

  /** A tile ('R7a', 'J1'), or a face-down one (null). */
  function tile(t, cls, attr) {
    if (!t) return '<span class="nt-tile back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '></span>';
    return '<span class="nt-tile c' + t[0] + (cls ? ' ' + cls : '') + '"' + (attr || '') + '>' + (isJoker(t) ? '☺' : numberOf(t)) + '</span>';
  }

  /** Is this a set? null if not, else { kind, tiles (in order), values }. */
  function checkSet(tiles) {
    if (tiles.length < 3 || tiles.length > 13) return null;
    const jokers = tiles.filter(isJoker);
    const real = tiles.filter(function (t) { return !isJoker(t); });
    if (!real.length) return null;
    const n0 = numberOf(real[0]);
    const cols = {};
    real.forEach(function (t) { cols[colourOf(t)] = true; });
    if (tiles.length <= 4 && real.every(function (t) { return numberOf(t) === n0; }) && Object.keys(cols).length === real.length) {
      const g = real.slice().sort(function (a, b) { return COLOURS.indexOf(colourOf(a)) - COLOURS.indexOf(colourOf(b)); }).concat(jokers);
      return { kind: 'group', tiles: g, values: g.map(function () { return n0; }) };
    }
    const col = colourOf(real[0]);
    if (!real.every(function (t) { return colourOf(t) === col; })) return null;
    const sorted = real.slice().sort(function (a, b) { return numberOf(a) - numberOf(b); });
    for (let i = 1; i < sorted.length; i++) if (numberOf(sorted[i]) === numberOf(sorted[i - 1])) return null;
    const lo = numberOf(sorted[0]);
    const hi = numberOf(sorted[sorted.length - 1]);
    const gaps = hi - lo + 1 - sorted.length;
    if (gaps > jokers.length) return null;
    let spare = jokers.length - gaps;
    const top = Math.min(13, hi + spare);
    spare -= top - hi;
    const bottom = lo - spare;
    if (bottom < 1) return null;
    const out = [];
    const values = [];
    const js = jokers.slice();
    let k = 0;
    for (let v = bottom; v <= top; v++) {
      if (k < sorted.length && numberOf(sorted[k]) === v) out.push(sorted[k++]);
      else out.push(js.pop());
      values.push(v);
    }
    return { kind: 'run', tiles: out, values: values };
  }

  const sortBy = {
    colour: function (a, b) { return (isJoker(a) ? 1 : 0) - (isJoker(b) ? 1 : 0) || COLOURS.indexOf(colourOf(a)) - COLOURS.indexOf(colourOf(b)) || numberOf(a) - numberOf(b); },
    number: function (a, b) { return (isJoker(a) ? 1 : 0) - (isJoker(b) ? 1 : 0) || numberOf(a) - numberOf(b) || COLOURS.indexOf(colourOf(a)) - COLOURS.indexOf(colourOf(b)); },
  };

  window.ArkNumTiles = { tile: tile, checkSet: checkSet, isJoker: isJoker, numberOf: numberOf, sortBy: sortBy };
})();
