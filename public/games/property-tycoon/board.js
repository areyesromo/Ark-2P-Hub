// Property Tycoon's board and labels, shared by the TV and the phones
// (server/games/property-tycoon.js). The 40 spaces run round an 11 × 11 grid, Start in the bottom
// right corner, with the middle left for whatever the screen puts there.
(function () {
  const COLOURS = { brown: '#8b5a2b', sky: '#7cc6ec', pink: '#d9539b', orange: '#f08a24', red: '#d7263d', yellow: '#f2d22e', green: '#2a9d4b', navy: '#2b4ea2' };
  const HOUSE = { brown: 50, sky: 50, pink: 100, orange: 100, red: 150, yellow: 150, green: 200, navy: 200 };
  // [name, kind, group or icon, price]
  const SPACES = [
    ['Start', 'corner', '➡️'], ['Mill Lane', 'street', 'brown', 60], ['Fortune', 'card', '💰'], ['Ferry Row', 'street', 'brown', 60],
    ['Harbour Tax', 'tax', '🧾', 200], ['North Station', 'station', '🚉', 200], ['Bramble Road', 'street', 'sky', 100], ['Luck', 'card', '❓'],
    ['Kite Street', 'street', 'sky', 100], ['Orchard Way', 'street', 'sky', 120], ['Jail', 'corner', '🔒'], ['Lantern Walk', 'street', 'pink', 140],
    ['Power Works', 'works', '💡', 150], ['Willow Lane', 'street', 'pink', 140], ['Clocktower Row', 'street', 'pink', 160], ['East Station', 'station', '🚉', 200],
    ['Copper Street', 'street', 'orange', 180], ['Fortune', 'card', '💰'], ['Bakers Row', 'street', 'orange', 180], ['Market Square', 'street', 'orange', 200],
    ['Town Park', 'corner', '🌳'], ['Harbour Road', 'street', 'red', 220], ['Luck', 'card', '❓'], ['Anchor Street', 'street', 'red', 220],
    ['Lighthouse Hill', 'street', 'red', 240], ['South Station', 'station', '🚉', 200], ['Sunflower Way', 'street', 'yellow', 260], ['Meadow Lane', 'street', 'yellow', 260],
    ['Water Works', 'works', '🚰', 150], ['Golden Mile', 'street', 'yellow', 280], ['Go to Jail', 'corner', '👮'], ['Oak Avenue', 'street', 'green', 300],
    ['Pine Crescent', 'street', 'green', 300], ['Fortune', 'card', '💰'], ['Cedar Park', 'street', 'green', 320], ['West Station', 'station', '🚉', 200],
    ['Luck', 'card', '❓'], ['Castle Gate', 'street', 'navy', 350], ['Luxury Tax', 'tax', '💎', 100], ['Crown Heights', 'street', 'navy', 400],
  ];

  /** Where space i sits on the 11 × 11 grid: [row, column], 1-based. */
  function cell(i) {
    if (i <= 10) return [11, 11 - i];
    if (i <= 20) return [21 - i, 1];
    if (i <= 30) return [1, i - 19];
    return [i - 29, 11];
  }

  const money = function (n) { return (n < 0 ? '−' : '') + '₮' + Math.abs(Math.round(n)); };

  /** The board, with `middle` HTML in the centre. opts.mark: a space to ring. */
  function board(v, middle, opts) {
    opts = opts || {};
    const out = ['<div class="pt-board">'];
    SPACES.forEach(function (sp, i) {
      const rc = cell(i);
      const side = i < 10 ? 'b' : i < 20 ? 'l' : i < 30 ? 't' : 'r';
      const o = v.owner[i];
      const cls = 'pt-cell ' + sp[1] + ' side-' + side + (o !== null && o !== undefined ? ' own p' + (o + 1) : '') + (v.mortgaged[i] ? ' mort' : '') + (opts.mark === i ? ' mark' : '');
      let inner = '';
      if (sp[1] === 'street') inner += '<i class="pt-strip" style="background:' + COLOURS[sp[2]] + '"></i>';
      else inner += '<span class="pt-icon">' + sp[2] + '</span>';
      inner += '<span class="pt-name">' + sp[0] + '</span>';
      const h = v.houses[i];
      if (h) inner += '<span class="pt-houses">' + (h === 5 ? '🏨' : '🏠'.repeat(h)) + '</span>';
      else if (sp[3] && (o === null || o === undefined) && sp[1] !== 'tax') inner += '<span class="pt-price">' + money(sp[3]) + '</span>';
      if (v.mortgaged[i]) inner += '<span class="pt-mort">M</span>';
      const here = [0, 1].filter(function (s) { return v.pos[s] === i; });
      if (here.length) inner += '<span class="pt-tokens">' + here.map(function (s) { return '<b class="pt-token p' + (s + 1) + (v.inJail[s] ? ' jailed' : '') + '"></b>'; }).join('') + '</span>';
      out.push('<div class="' + cls + '" style="grid-row:' + rc[0] + ';grid-column:' + rc[1] + '">' + inner + '</div>');
    });
    out.push('<div class="pt-middle">' + (middle || '') + '</div></div>');
    return out.join('');
  }

  const name = function (i) { return SPACES[i][0]; };

  /** A move's label. */
  function action(a, v) {
    const p = a.id.split(':');
    const i = Number(p[1]);
    if (p[0] === 'roll') return v && v.inJail[v.turn] ? '🎲 Roll for doubles' : '🎲 Roll';
    if (p[0] === 'buy') return '🏷️ Buy ' + name(v.pos[v.turn]) + ' for ' + money(SPACES[v.pos[v.turn]][3]);
    if (p[0] === 'pass') return 'Leave it';
    if (p[0] === 'end') return 'End turn ➡️';
    if (p[0] === 'free') return '🎫 Use Get out of Jail free';
    if (p[0] === 'fine') return '🔓 Pay ' + money(50) + ' to leave Jail';
    if (p[0] === 'build') return '🏠 Build on ' + name(i) + ' (' + money(HOUSE[SPACES[i][2]]) + ')';
    if (p[0] === 'sell') return 'Sell a house on ' + name(i) + ' (+' + money(HOUSE[SPACES[i][2]] / 2) + ')';
    if (p[0] === 'mortgage') return 'Mortgage ' + name(i) + ' (+' + money(SPACES[i][3] / 2) + ')';
    if (p[0] === 'unmortgage') return 'Pay off ' + name(i) + ' (' + money(Math.ceil(SPACES[i][3] / 2 * 1.1)) + ')';
    if (p[0] === 'buyout') return '🤝 Buy out ' + name(i) + ' (' + money(SPACES[i][3] * 2) + ')';
    return a.id;
  }

  function logLine(l, nameOf) {
    const who = nameOf(l.slot);
    switch (l.ev) {
      case 'buy': return who + ' bought ' + name(l.space);
      case 'rent': return who + ' paid ' + money(l.n) + ' rent on ' + name(l.space);
      case 'tax': return who + ' paid ' + money(l.n) + ' tax';
      case 'build': return who + ' built on ' + name(l.space) + (l.n === 5 ? ' (a hotel!)' : '');
      case 'sell': return who + ' sold a house on ' + name(l.space);
      case 'mortgage': return who + ' mortgaged ' + name(l.space);
      case 'unmortgage': return who + ' paid off ' + name(l.space);
      case 'buyout': return who + ' bought out ' + name(l.space) + ' for ' + money(l.n);
      case 'jail': return who + ' went to Jail';
      case 'speeding': return who + ' rolled three doubles';
      case 'free': return who + ' used a Get out of Jail card';
      case 'fine': return who + ' paid ' + money(50) + ' to leave Jail';
      case 'card': return who + ' took a ' + (l.deck === 'luck' ? 'Luck' : 'Fortune') + ' card';
      case 'bankrupt': return who + ' went bust!';
      default: return '';
    }
  }

  function dice(v) {
    if (!v.dice) return '';
    const faces = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    return '<span class="pt-dice">' + faces[v.dice.d[0]] + faces[v.dice.d[1]] + '</span> <b>' + v.dice.n + '</b>' + (v.dice.double ? ' doubles!' : '');
  }

  window.ArkTycoon = { SPACES, COLOURS, HOUSE, board, action, logLine, dice, money, name };
})();
