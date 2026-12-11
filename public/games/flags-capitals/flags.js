// Flags and Capitals: each flag drawn from simple shapes (Windows has no flag emoji), 300 × 200.
// Some leave out a fine emblem; none of them look like another one on this list.
(function () {
  const W = 300;
  const H = 200;
  const rect = (x, y, w, h, c) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '"/>';
  const disc = (x, y, r, c) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"/>';
  const poly = (pts, c) => '<polygon points="' + pts.map((p) => p.join(',')).join(' ') + '" fill="' + c + '"/>';
  function bands(colours, weights, across) {
    weights = weights || colours.map(() => 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let at = 0;
    return colours.map((c, i) => {
      const size = ((across ? W : H) * weights[i]) / total;
      const out = across ? rect(at, 0, size + 0.5, H, c) : rect(0, at, W, size + 0.5, c);
      at += size;
      return out;
    }).join('');
  }
  const hz = (c, w) => bands(c, w, false);
  const vt = (c, w) => bands(c, w, true);
  function star(x, y, r, c) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.4 : r;
      pts.push([(x + rr * Math.cos(a)).toFixed(1), (y + rr * Math.sin(a)).toFixed(1)]);
    }
    return poly(pts, c);
  }
  const nordic = (bg, cross, inner) => rect(0, 0, W, H, bg) + rect(84, 0, 40, H, cross) + rect(0, 80, W, 40, cross) +
    (inner ? rect(94, 0, 20, H, inner) + rect(0, 90, W, 20, inner) : '');
  const tri = (c, depth) => poly([[0, 0], [depth, H / 2], [0, H]], c);
  /** A crescent: a disc of radius r with a disc of 0.82 r cut out, dx to the right (opening to the right). */
  function crescent(x, y, r, c, dx) {
    const r2 = r * 0.82;
    const px = (dx * dx + r * r - r2 * r2) / (2 * dx);
    const py = Math.sqrt(r * r - px * px);
    const big = px - dx > 0 ? 1 : 0;
    const top = (x + px).toFixed(1) + ',' + (y - py).toFixed(1);
    const bot = (x + px).toFixed(1) + ',' + (y + py).toFixed(1);
    return '<path d="M' + top + ' A' + r + ',' + r + ' 0 1 0 ' + bot + ' A' + r2.toFixed(1) + ',' + r2.toFixed(1) + ' 0 ' + big + ' 1 ' + top + 'Z" fill="' + c + '"/>';
  }

  const FLAGS = {
    fr: () => vt(['#0055a4', '#fff', '#ef4135']),
    it: () => vt(['#009246', '#fff', '#ce2b37']),
    ie: () => vt(['#169b62', '#fff', '#ff883e']),
    be: () => vt(['#111', '#fdda24', '#ef3340']),
    ro: () => vt(['#002b7f', '#fcd116', '#ce1126']),
    de: () => hz(['#111', '#dd0000', '#ffce00']),
    nl: () => hz(['#ae1c28', '#fff', '#21468b']),
    ru: () => hz(['#fff', '#0039a6', '#d52b1e']),
    at: () => hz(['#ed2939', '#fff', '#ed2939']),
    hu: () => hz(['#cd2a3e', '#fff', '#436f4d']),
    bg: () => hz(['#fff', '#00966e', '#d62612']),
    ee: () => hz(['#0072ce', '#111', '#fff']),
    lt: () => hz(['#fdb913', '#006a44', '#c1272d']),
    lv: () => hz(['#9e3039', '#fff', '#9e3039'], [2, 1, 2]),
    ua: () => hz(['#0057b7', '#ffd700']),
    pl: () => hz(['#fff', '#dc143c']),
    se: () => nordic('#006aa7', '#fecc00'),
    no: () => nordic('#ba0c2f', '#fff', '#00205b'),
    dk: () => nordic('#c8102e', '#fff'),
    fi: () => nordic('#fff', '#002f6c'),
    is: () => nordic('#02529c', '#fff', '#dc1e35'),
    ch: () => rect(0, 0, W, H, '#da291c') + rect(130, 50, 40, 100, '#fff') + rect(100, 80, 100, 40, '#fff'),
    gr: () => hz(['#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf']) + rect(0, 0, 111, 111, '#0d5eaf') + rect(44, 0, 22, 111, '#fff') + rect(0, 44, 111, 22, '#fff'),
    cz: () => hz(['#fff', '#d7141a']) + tri('#11457e', 150),
    gb: () => rect(0, 0, W, H, '#012169') +
      '<path d="M0,0 L300,200 M300,0 L0,200" stroke="#fff" stroke-width="40"/><path d="M0,0 L300,200 M300,0 L0,200" stroke="#c8102e" stroke-width="13"/>' +
      rect(125, 0, 50, H, '#fff') + rect(0, 75, W, 50, '#fff') + rect(135, 0, 30, H, '#c8102e') + rect(0, 85, W, 30, '#c8102e'),
    es: () => hz(['#aa151b', '#f1bf00', '#aa151b'], [1, 2, 1]),
    pt: () => vt(['#006600', '#ff0000'], [2, 3]) + disc(120, 100, 36, '#ffe000') + disc(120, 100, 22, '#ff0000'),
    ge: () => rect(0, 0, W, H, '#fff') + rect(135, 0, 30, H, '#e8112d') + rect(0, 85, W, 30, '#e8112d') +
      [[67, 42], [233, 42], [67, 158], [233, 158]].map((p) => rect(p[0] - 14, p[1] - 5, 28, 10, '#e8112d') + rect(p[0] - 5, p[1] - 14, 10, 28, '#e8112d')).join(''),
    am: () => hz(['#d90012', '#0033a0', '#f2a800']),
    jp: () => rect(0, 0, W, H, '#fff') + disc(150, 100, 60, '#bc002d'),
    bd: () => rect(0, 0, W, H, '#006a4e') + disc(135, 100, 60, '#f42a41'),
    cn: () => rect(0, 0, W, H, '#ee1c25') + star(50, 50, 30, '#ffff00') + star(100, 20, 10, '#ffff00') + star(120, 40, 10, '#ffff00') + star(120, 70, 10, '#ffff00') + star(100, 90, 10, '#ffff00'),
    vn: () => rect(0, 0, W, H, '#da251d') + star(150, 103, 62, '#ffff00'),
    in: () => hz(['#ff9933', '#fff', '#138808']) + disc(150, 100, 26, '#000080') + disc(150, 100, 21, '#fff') + disc(150, 100, 6, '#000080'),
    id: () => hz(['#ce1126', '#fff']),
    th: () => hz(['#a51931', '#f4f5f8', '#2d2a4a', '#f4f5f8', '#a51931'], [1, 1, 2, 1, 1]),
    tr: () => rect(0, 0, W, H, '#e30a17') + crescent(110, 100, 50, '#fff', 13) + star(170, 100, 22, '#fff'),
    la: () => hz(['#ce1126', '#002868', '#ce1126'], [1, 2, 1]) + disc(150, 100, 40, '#fff'),
    ae: () => hz(['#00732f', '#fff', '#111']) + rect(0, 0, 75, H, '#ff0000'),
    lb: () => hz(['#ed1c24', '#fff', '#ed1c24'], [1, 2, 1]) + poly([[150, 58], [190, 140], [110, 140]], '#00a651') + rect(144, 138, 12, 12, '#00a651'),
    ph: () => hz(['#0038a8', '#ce1126']) + poly([[0, 0], [173, 100], [0, 200]], '#fff') + disc(55, 100, 22, '#fcd116'),
    pk: () => rect(0, 0, W, H, '#01411c') + rect(0, 0, 75, H, '#fff') + crescent(190, 100, 55, '#fff', 14) + star(215, 75, 15, '#fff'),
    sg: () => hz(['#ef3340', '#fff']) + crescent(60, 50, 32, '#fff', 12) + [[95, 30], [82, 45], [108, 45], [87, 62], [103, 62]].map((p) => star(p[0], p[1], 6, '#fff')).join(''),
    ng: () => vt(['#008751', '#fff', '#008751']),
    gh: () => hz(['#ce1126', '#fcd116', '#006b3f']) + star(150, 103, 30, '#111'),
    ml: () => vt(['#14b53a', '#fcd116', '#ce1126']),
    sn: () => vt(['#00853f', '#fdef42', '#e31b23']) + star(150, 103, 30, '#00853f'),
    et: () => hz(['#078930', '#fcdd09', '#da121a']) + disc(150, 100, 48, '#0f47af') + star(150, 103, 34, '#fcdd09'),
    eg: () => hz(['#ce1126', '#fff', '#111']) + disc(150, 100, 22, '#c09300'),
    sl: () => hz(['#1eb53a', '#fff', '#0072c6']),
    ga: () => hz(['#009e60', '#fcd116', '#3a75c4']),
    bw: () => hz(['#75aadb', '#fff', '#111', '#fff', '#75aadb'], [9, 1, 4, 1, 9]),
    mu: () => hz(['#ea2839', '#1a206d', '#ffd500', '#00a551']),
    ma: () => rect(0, 0, W, H, '#c1272d') + '<polygon points="150,48 174,128 106,79 194,79 126,128" fill="none" stroke="#006233" stroke-width="9" stroke-linejoin="round"/>',
    ci: () => vt(['#f77f00', '#fff', '#009e60']),
    so: () => rect(0, 0, W, H, '#4189dd') + star(150, 105, 55, '#fff'),
    dz: () => vt(['#006233', '#fff']) + crescent(150, 100, 50, '#d21034', 14) + star(170, 100, 22, '#d21034'),
    tn: () => rect(0, 0, W, H, '#e70013') + disc(150, 100, 58, '#fff') + crescent(145, 100, 42, '#e70013', 11) + star(162, 100, 22, '#e70013'),
    us: () => hz(['#b22234', '#fff', '#b22234', '#fff', '#b22234', '#fff', '#b22234', '#fff', '#b22234', '#fff', '#b22234', '#fff', '#b22234']) + rect(0, 0, 120, 108, '#3c3b6e') +
      Array.from({ length: 30 }, (_, i) => disc(12 + (i % 6) * 19.5, 11 + Math.floor(i / 6) * 21, 3.6, '#fff')).join(''),
    co: () => hz(['#fcd116', '#003893', '#ce1126'], [2, 1, 1]),
    pe: () => vt(['#d91023', '#fff', '#d91023']),
    ar: () => hz(['#74acdf', '#fff', '#74acdf']) + disc(150, 100, 20, '#f6b40e'),
    cl: () => hz(['#fff', '#d52b1e']) + rect(0, 0, 100, 100, '#0039a6') + star(50, 52, 24, '#fff'),
    cu: () => hz(['#002a8f', '#fff', '#002a8f', '#fff', '#002a8f']) + poly([[0, 0], [173, 100], [0, 200]], '#cf142b') + star(58, 102, 30, '#fff'),
    br: () => rect(0, 0, W, H, '#009c3b') + poly([[150, 20], [280, 100], [150, 180], [20, 100]], '#ffdf00') + disc(150, 100, 48, '#002776'),
    jm: () => poly([[0, 0], [300, 0], [150, 100]], '#009b3a') + poly([[0, 200], [300, 200], [150, 100]], '#009b3a') + poly([[0, 0], [150, 100], [0, 200]], '#111') + poly([[300, 0], [150, 100], [300, 200]], '#111') +
      '<path d="M0,0 L300,200 M300,0 L0,200" stroke="#fed100" stroke-width="28"/>',
    hn: () => hz(['#00bce4', '#fff', '#00bce4']) + [[150, 100], [118, 84], [182, 84], [118, 116], [182, 116]].map((p) => star(p[0], p[1], 9, '#00bce4')).join(''),
    mx: () => vt(['#006847', '#fff', '#ce1126']) + disc(150, 100, 24, '#8c5a2b'),
    bs: () => hz(['#00abc9', '#fae042', '#00abc9']) + tri('#111', 130),
  };

  window.ArkFlags = {
    has: (code) => !!FLAGS[code],
    svg: (code) => '<svg class="fc-flag" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid meet">' + (FLAGS[code] ? FLAGS[code]() : rect(0, 0, W, H, '#888')) + '<rect x="0.5" y="0.5" width="299" height="199" fill="none" stroke="rgba(0,0,0,0.25)"/></svg>',
  };
})();
