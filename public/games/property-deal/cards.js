// Property Deal's cards for the TV and the phones (the card ids are explained in
// server/games/property-deal-cards.js; the colours are the properties' own). Sets window.ArkDeal.
(function () {
  const COLOURS = {
    brown: { size: 2, rent: [1, 2], value: 1, hex: '#8b5a2b', name: 'Brown' },
    sky: { size: 3, rent: [1, 2, 3], value: 1, hex: '#7fd3f7', name: 'Sky' },
    pink: { size: 3, rent: [1, 2, 4], value: 2, hex: '#e05fae', name: 'Pink' },
    orange: { size: 3, rent: [1, 3, 5], value: 2, hex: '#f08a24', name: 'Orange' },
    red: { size: 3, rent: [2, 3, 6], value: 3, hex: '#e23b3b', name: 'Red' },
    yellow: { size: 3, rent: [2, 4, 6], value: 3, hex: '#f2d21b', name: 'Yellow' },
    green: { size: 3, rent: [2, 4, 7], value: 4, hex: '#2fa35a', name: 'Green' },
    navy: { size: 2, rent: [3, 8], value: 4, hex: '#2b4ea8', name: 'Navy' },
    station: { size: 4, rent: [1, 2, 3, 4], value: 2, hex: '#3a3a3a', name: 'Station' },
    utility: { size: 2, rent: [1, 2], value: 2, hex: '#b8c4cc', name: 'Utility' },
  };
  const LIST = Object.keys(COLOURS);
  const WILDS = { 'sky/brown': 1, 'pink/orange': 2, 'red/yellow': 3, 'green/navy': 4, 'station/utility': 2, 'green/station': 4 };
  const ACTIONS = {
    bonus: { value: 1, name: 'Bonus Draw', icon: '🃏', help: 'Draw two more cards' },
    debt: { value: 3, name: 'Collect Debt', icon: '💼', help: 'They pay you 5' },
    party: { value: 2, name: 'Party', icon: '🎉', help: 'They pay you 2' },
    swipe: { value: 3, name: 'Swipe', icon: '🫳', help: 'Take one of their properties (not from a full set)' },
    swap: { value: 3, name: 'Swap', icon: '🔁', help: 'Trade one of yours for one of theirs (not from full sets)' },
    grab: { value: 5, name: 'Set Grab', icon: '🏴', help: 'Take one of their full sets' },
    no: { value: 4, name: 'No Deal', icon: '🚫', help: 'Cancel an action played on you' },
    double: { value: 1, name: 'Double Rent', icon: '✖️2', help: 'Play with a rent card to double it' },
    house: { value: 3, name: 'House', icon: '🏠', help: 'On a full set: +3 rent' },
    hotel: { value: 4, name: 'Hotel', icon: '🏨', help: 'On a full set with a house: +4 rent' },
  };

  function info(id) {
    const parts = id.split(':');
    const t = parts[0];
    const what = parts[1];
    if (t === 'P') return { type: 'prop', colours: [what], value: COLOURS[what].value };
    if (t === 'W') return { type: 'wild', colours: what === 'any' ? LIST : what.split('/'), any: what === 'any', value: what === 'any' ? 0 : WILDS[what] };
    if (t === 'M') return { type: 'money', value: Number(what) };
    if (t === 'A') return { type: 'action', action: what, value: ACTIONS[what].value };
    return { type: 'rent', colours: what === 'any' ? LIST : what.split('/'), any: what === 'any', value: what === 'any' ? 3 : 1 };
  }
  const value = function (id) { return info(id).value; };

  function band(colours) {
    if (colours.length > 2) return 'background: conic-gradient(' + LIST.map(function (c, i) { return COLOURS[c].hex + ' ' + i * 36 + 'deg ' + (i + 1) * 36 + 'deg'; }).join(', ') + ')';
    if (colours.length === 2) return 'background: linear-gradient(90deg, ' + COLOURS[colours[0]].hex + ' 50%, ' + COLOURS[colours[1]].hex + ' 50%)';
    return 'background: ' + COLOURS[colours[0]].hex;
  }

  /** A card (its id), or a back (null). `as`: the colour a wild is standing as. */
  function card(id, cls, attr, as) {
    if (!id) return '<span class="pd-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '></span>';
    const i = info(id);
    const c = cls ? ' ' + cls : '';
    const v = i.value ? '<em>' + i.value + '</em>' : '';
    if (i.type === 'money') return '<span class="pd-card money' + c + '"' + (attr || '') + '><b>' + i.value + '</b><small>money</small></span>';
    if (i.type === 'prop' || i.type === 'wild') {
      const shown = as && i.type === 'wild' ? [as] : i.colours;
      return '<span class="pd-card prop' + c + '"' + (attr || '') + '><span class="band" style="' + band(i.colours) + '"></span>' + v +
        '<small>' + (i.any ? 'Any colour' : shown.map(function (x) { return COLOURS[x].name; }).join(' / ')) + (i.type === 'wild' ? '<br>wild' : '') + '</small></span>';
    }
    if (i.type === 'rent') return '<span class="pd-card rent' + c + '"' + (attr || '') + '><span class="band" style="' + band(i.colours) + '"></span>' + v + '<b>💸</b><small>Rent' + (i.any ? ' (any)' : '') + '</small></span>';
    const a = ACTIONS[i.action];
    return '<span class="pd-card act a-' + i.action + c + '"' + (attr || '') + '>' + v + '<b>' + a.icon + '</b><small>' + a.name + '</small></span>';
  }

  /** One player's property piles, by colour (`attrFor(id)` adds attributes to a card). */
  function piles(props, builds, attrFor, clsFor) {
    const out = LIST.filter(function (c) { return props[c].length; }).map(function (c) {
      const full = props[c].length >= COLOURS[c].size;
      return '<span class="pd-pile' + (full ? ' full' : '') + '" data-colour="' + c + '"><span class="pd-stack">' +
        props[c].map(function (id) { return card(id, clsFor ? clsFor(id) : '', attrFor ? attrFor(id) : '', c); }).join('') +
        (builds[c] || []).map(function (id) { return card(id, clsFor ? clsFor(id) : '', attrFor ? attrFor(id) : ''); }).join('') +
        '</span><small>' + props[c].length + '/' + COLOURS[c].size + (full ? ' ✓' : '') + '</small></span>';
    });
    return out.length ? out.join('') : '<span class="pd-none">No properties yet</span>';
  }

  const bankTotal = function (bank) { return bank.reduce(function (t, id) { return t + value(id); }, 0); };

  window.ArkDeal = { COLOURS: COLOURS, LIST: LIST, ACTIONS: ACTIONS, info: info, value: value, card: card, piles: piles, bankTotal: bankTotal };
})();
