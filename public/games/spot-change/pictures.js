// Spot the Change's pictures, drawn for the TV and the phones (server/games/spot-change.js):
// window.ArkSpot = { svg(view, which, opts), cellAt(svgEl, event, view), status(view, nameOf) }
(function () {
  const CELL = 100;
  // The shapes' colours are the thing itself (a red heart is red), so they're literal.
  const FILL = { red: '#ef4444', orange: '#f97316', yellow: '#facc15', green: '#22c55e', blue: '#3b82f6', purple: '#a855f7', pink: '#ec4899', white: '#f8fafc' };
  // Each picture's backdrop: sky and ground.
  const SCENES = [['#7dd3fc', '#4ade80'], ['#fde68a', '#fcd34d'], ['#1e3a8a', '#334155'], ['#fdba74', '#d6a35c'], ['#e0f2fe', '#f1f5f9'], ['#f9a8d4', '#7c3aed']];

  function poly(points) {
    return points.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
  }

  function shape(o, x, y) {
    const r = o.big ? 34 : 21;
    const fill = FILL[o.colour] || '#fff';
    const attrs = ' fill="' + fill + '" stroke="rgba(0,0,0,0.45)" stroke-width="3" stroke-linejoin="round"';
    switch (o.shape) {
      case 'circle': return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"' + attrs + '/>';
      case 'square': return '<rect x="' + (x - r * 0.85) + '" y="' + (y - r * 0.85) + '" width="' + r * 1.7 + '" height="' + r * 1.7 + '" rx="4"' + attrs + '/>';
      case 'triangle': return '<polygon points="' + poly([[x, y - r], [x + r * 0.95, y + r * 0.75], [x - r * 0.95, y + r * 0.75]]) + '"' + attrs + '/>';
      case 'diamond': return '<polygon points="' + poly([[x, y - r], [x + r * 0.75, y], [x, y + r], [x - r * 0.75, y]]) + '"' + attrs + '/>';
      case 'star': {
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const d = i % 2 ? r * 0.45 : r;
          pts.push([x + d * Math.cos(a), y + d * Math.sin(a)]);
        }
        return '<polygon points="' + poly(pts) + '"' + attrs + '/>';
      }
      case 'cross': {
        const a = r * 0.34;
        return '<polygon points="' + poly([[x - a, y - r], [x + a, y - r], [x + a, y - a], [x + r, y - a], [x + r, y + a], [x + a, y + a], [x + a, y + r], [x - a, y + r], [x - a, y + a], [x - r, y + a], [x - r, y - a], [x - a, y - a]]) + '"' + attrs + '/>';
      }
      case 'heart': {
        const s = r / 30;
        return '<path transform="translate(' + x + ' ' + y + ') scale(' + s.toFixed(3) + ')" d="M0 26 C -40 0 -30 -30 0 -14 C 30 -30 40 0 0 26 Z"' + attrs.replace('stroke-width="3"', 'stroke-width="' + (3 / s).toFixed(2) + '"') + '/>';
      }
      case 'moon': return '<path d="M' + (x + r * 0.2) + ' ' + (y - r) + ' A ' + r + ' ' + r + ' 0 1 0 ' + (x + r * 0.2) + ' ' + (y + r) + ' A ' + r * 0.75 + ' ' + r + ' 0 1 1 ' + (x + r * 0.2) + ' ' + (y - r) + ' Z"' + attrs + '/>';
      default: return '';
    }
  }

  /**
   * One picture as SVG: which is 'left' (the first) or 'right' (the copy). opts.cursors is a list of
   * { cell, slot } for controller players; opts.locked lists the slots locked out after a miss.
   */
  function svg(v, which, opts) {
    opts = opts || {};
    const w = v.cols * CELL;
    const h = v.rows * CELL;
    const scene = SCENES[v.scene % SCENES.length];
    let out = '<svg class="sc-pic" viewBox="0 0 ' + w + ' ' + h + '" data-which="' + which + '">' +
      '<rect width="' + w + '" height="' + h + '" fill="' + scene[0] + '"/>' +
      '<rect y="' + h * 0.55 + '" width="' + w + '" height="' + h * 0.45 + '" fill="' + scene[1] + '"/>';
    v[which].forEach(function (o, i) {
      if (!o) return;
      const x = (i % v.cols) * CELL + CELL / 2 + o.dx * CELL;
      const y = Math.floor(i / v.cols) * CELL + CELL / 2 + o.dy * CELL;
      out += shape(o, Math.round(x), Math.round(y));
    });
    const centre = function (cell) { return [(cell % v.cols) * CELL + CELL / 2, Math.floor(cell / v.cols) * CELL + CELL / 2]; };
    v.changes.forEach(function (c) {
      const p = centre(c.cell);
      out += '<circle class="sc-ring ' + (c.by === null ? 'missed' : 'p' + (c.by + 1)) + '" cx="' + p[0] + '" cy="' + p[1] + '" r="46"/>';
    });
    // A miss shows as a cross where it was tapped while that player waits.
    if (v.lastMiss && (opts.locked || []).indexOf(v.lastMiss.slot) >= 0) {
      const p = centre(v.lastMiss.cell);
      out += '<path class="sc-miss" d="M' + (p[0] - 22) + ' ' + (p[1] - 22) + ' L' + (p[0] + 22) + ' ' + (p[1] + 22) + ' M' + (p[0] + 22) + ' ' + (p[1] - 22) + ' L' + (p[0] - 22) + ' ' + (p[1] + 22) + '"/>';
    }
    (opts.cursors || []).forEach(function (cur) {
      const p = centre(cur.cell);
      out += '<rect class="sc-cursor p' + (cur.slot + 1) + '" x="' + (p[0] - 48) + '" y="' + (p[1] - 48) + '" width="96" height="96" rx="12"/>';
    });
    return out + '</svg>';
  }

  /** Which square of the picture a tap or click landed on, or -1. */
  function cellAt(el, e, v) {
    const box = el.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    if (x < 0 || x >= 1 || y < 0 || y >= 1) return -1;
    return Math.floor(y * v.rows) * v.cols + Math.floor(x * v.cols);
  }

  /** How many are left to find. */
  function left(v) {
    return v.count - v.found[0] - v.found[1];
  }

  window.ArkSpot = { svg: svg, cellAt: cellAt, left: left };
})();
