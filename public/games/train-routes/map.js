// Train Routes' map, drawn for the TV and the phones (server/games/train-routes.js):
// window.ArkTrains = { map(view, opts), CARD, cardHtml(colour, n) }
(function () {
  // The card and route colours are the thing itself (a red route takes red cards).
  const CARD = { red: '#dc2626', orange: '#f97316', yellow: '#facc15', green: '#16a34a', blue: '#2563eb', purple: '#9333ea', black: '#27272a', white: '#f1f5f9', grey: '#9ca3af', wild: 'conic-gradient(#dc2626, #facc15, #16a34a, #2563eb, #9333ea, #dc2626)' };
  const esc = Ark.escapeHtml;

  function cardHtml(colour, n, extra) {
    return '<span class="tr-card ' + colour + (extra ? ' ' + extra : '') + '" style="background:' + CARD[colour] + '">' + (n !== undefined ? '<b>' + n + '</b>' : '') + '</span>';
  }

  /**
   * The map as SVG. opts: mark (town keys to ring, e.g. your tickets'), pick (a route index to light
   * up), linkedRoutes (route indices to show as part of a finished ticket).
   */
  function map(v, opts) {
    opts = opts || {};
    const C = v.cities;
    let out = '<svg class="tr-map" viewBox="0 0 1000 620">';
    v.routes.forEach(function (r, i) {
      const a = C[r[0]];
      const b = C[r[1]];
      const len = r[2];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const ux = dx / d;
      const uy = dy / d;
      const inset = 20;
      const span = d - inset * 2;
      const gap = 5;
      const car = (span - gap * (len - 1)) / len;
      const ang = Math.atan2(dy, dx) * 180 / Math.PI;
      const owner = v.owner[i];
      const cls = 'tr-route' + (owner !== null ? ' owned p' + (owner + 1) : '') + (opts.pick === i ? ' pick' : '');
      out += '<g class="' + cls + '" data-r="' + i + '">';
      out += '<line class="tr-hit" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
      for (let k = 0; k < len; k++) {
        const s = inset + k * (car + gap) + car / 2;
        const cx = a.x + ux * s;
        const cy = a.y + uy * s;
        out += '<rect class="tr-car" x="' + (cx - car / 2).toFixed(1) + '" y="' + (cy - 7).toFixed(1) + '" width="' + car.toFixed(1) + '" height="14" rx="3" transform="rotate(' + ang.toFixed(1) + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')"' +
          (owner === null ? ' style="fill:' + CARD[r[3]] + '"' : '') + '/>';
      }
      out += '</g>';
    });
    Object.keys(C).forEach(function (k) {
      const c = C[k];
      const ring = opts.mark && opts.mark.indexOf(k) >= 0;
      out += '<circle class="tr-town' + (ring ? ' mark' : '') + '" cx="' + c.x + '" cy="' + c.y + '" r="13"/>' +
        '<text class="tr-name" x="' + c.x + '" y="' + (c.y + (c.y > 580 ? -20 : 30)) + '">' + esc(c.name) + '</text>';
    });
    return out + '</svg>';
  }

  window.ArkTrains = { map: map, CARD: CARD, cardHtml: cardHtml };
})();
