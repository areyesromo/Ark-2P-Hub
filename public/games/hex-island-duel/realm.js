// Hex Island Duel's pieces, drawn for the TV and the phones (server/games/hex-island-duel.js):
// window.ArkIsland = { RES_ICON, cardIcon, cost, effect, realm, card, event, action }
(function () {
  const esc = Ark.escapeHtml;
  const RES_ICON = { grain: '🌾', wool: '🐑', timber: '🪵', brick: '🧱', ore: '⛰️', gold: '🪙' };
  const CARD_ICON = {
    mill: '🌾', weavery: '🐑', sawmill: '🪚', brickworks: '🧱', foundry: '⚒️', market: '⚖️', post: '📦',
    guildhall: '🏛️', squire: '🛡️', knight: '⚔️', champion: '🏆', chapel: '⛪', library: '📚', watchtower: '🗼',
  };

  function cardIcon(kind) {
    return CARD_ICON[kind] || '🏠';
  }

  /** A cost as resource icons: 🌾🌾⛰️⛰️ */
  function cost(c) {
    return Object.keys(c).map(function (r) { return '<span class="hi-cost-res">' + RES_ICON[r].repeat(c[r]) + '</span>'; }).join('');
  }

  function effect(c) {
    const out = [];
    if (c.boost) out.push(RES_ICON[c.boost] + ' lands make 2');
    if (c.pts) out.push('⭐ +' + c.pts);
    if (c.strength) out.push('⚔️ +' + c.strength);
    if (c.trade) out.push('⚖️ +' + c.trade);
    if (c.market) out.push('bank 2:1');
    if (c.watch) out.push('no bandits');
    return out.join(' · ');
  }

  function card(v, kind, extra) {
    const c = v.cards[kind];
    return '<div class="hi-card ' + (extra || '') + '"><div class="hi-card-name">' + cardIcon(kind) + ' ' + esc(c.name) + '</div>' +
      '<div class="hi-card-fx">' + effect(c) + '</div><div class="hi-card-cost">' + cost(c.cost) + '</div></div>';
  }

  function land(l, rolled) {
    let pips = '';
    for (let i = 0; i < 3; i++) pips += '<i class="' + (i < l.stock ? 'on' : '') + '"></i>';
    return '<div class="hi-land hi-' + l.res + (rolled === l.num ? ' rolled' : '') + '"><span class="hi-land-num">' + l.num + '</span>' +
      '<span class="hi-land-res">' + RES_ICON[l.res] + '</span><span class="hi-pips">' + pips + '</span></div>';
  }

  /** One realm: its villages left to right, each with its lands above and its buildings below. */
  function realm(v, slot, opts) {
    opts = opts || {};
    const r = v.realms[slot];
    const rolled = v.dice ? v.dice.prod : null;
    const villages = r.villages.map(function (vl) {
      const slots = vl.slots.map(function (k) {
        return k ? '<div class="hi-slot full">' + cardIcon(k) + (opts.compact ? '' : ' <span>' + esc(v.cards[k].name) + '</span>') + '</div>' : '<div class="hi-slot"></div>';
      }).join('');
      return '<div class="hi-village"><div class="hi-lands">' + vl.lands.map(function (l) { return land(l, rolled); }).join('') + '</div>' +
        '<div class="hi-home">' + (vl.town ? '🏰' : '🏠') + '</div><div class="hi-slots">' + slots + '</div></div>';
    }).join('<div class="hi-road">' + '</div>');
    const spare = r.roads ? '<div class="hi-road spare" title="a spare road">🛤️</div>' : '';
    return '<div class="hi-realm n' + Math.min(r.villages.length, 6) + '">' + villages + spare + '</div>';
  }

  function stats(v, slot) {
    const r = v.realms[slot];
    const b = v.banners;
    return '<span class="hi-pts">⭐ ' + r.points + '<small>/' + v.goal + '</small></span>' +
      '<span class="' + (b.strength === slot ? 'hi-banner' : '') + '">⚔️ ' + r.strength + '</span>' +
      '<span class="' + (b.trade === slot ? 'hi-banner' : '') + '">⚖️ ' + r.trade + '</span>';
  }

  /** What the event die did, in words (names already escaped by the caller's nameOf). */
  function event(v, nameOf) {
    if (!v.dice) return '';
    const d = v.dice;
    const what = { quiet: 'a quiet day', bandits: '🦹 bandits', winds: '⛵ trade winds', tournament: '🏇 a tournament' }[d.what];
    const lines = (d.lines || []).map(function (l) {
      if (l.ev === 'bandits') return nameOf(l.slot) + ' −' + l.n;
      return nameOf(l.slot) + ' +' + RES_ICON[l.res];
    });
    return '🎲 <b>' + d.prod + '</b> makes · ' + what + (lines.length ? ': ' + lines.join(', ') : '');
  }

  /** A move from the list, as a button's inside. */
  function action(a) {
    const [what, arg] = a.id.split(':');
    if (what === 'give') return 'Trade ' + a.rate + ' ' + RES_ICON[arg] + ' to the bank';
    if (what === 'get' || what === 'pick') return 'Take ' + RES_ICON[arg] + ' ' + arg;
    return esc(a.label) + (a.cost ? ' <span class="hi-cost">' + cost(a.cost) + '</span>' : '');
  }

  window.ArkIsland = { RES_ICON: RES_ICON, cardIcon: cardIcon, cost: cost, effect: effect, realm: realm, card: card, stats: stats, event: event, action: action };
})();
