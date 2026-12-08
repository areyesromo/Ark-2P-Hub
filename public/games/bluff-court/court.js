// Bluff Court cards and words for the TV and the phones. Sets window.ArkCourt.
(function () {
  const ROLES = {
    banker: { icon: '🏦', name: 'Banker', text: 'Take 3 coins · blocks Aid', col: '#b8860b' },
    rogue: { icon: '🗡️', name: 'Rogue', text: 'Pay 3: they lose a card', col: '#8e2a2a' },
    pirate: { icon: '🏴‍☠️', name: 'Pirate', text: 'Steal 2 · blocks stealing', col: '#2c5a8f' },
    envoy: { icon: '📜', name: 'Envoy', text: 'Swap cards with the court · blocks stealing', col: '#2f7a4f' },
    lady: { icon: '👑', name: 'Lady', text: 'Blocks the Rogue', col: '#6d3b9c' },
  };
  const ACTS = {
    income: { name: 'Income', text: 'Take 1 coin', icon: '🪙' },
    aid: { name: 'Aid', text: 'Take 2 coins (the Banker blocks it)', icon: '🤲' },
    coup: { name: 'Overthrow', text: 'Pay 7: they lose a card', icon: '⚔️' },
    tax: { name: 'Banker', text: 'Take 3 coins', icon: '🏦', role: 'banker' },
    rogue: { name: 'Rogue', text: 'Pay 3: they lose a card', icon: '🗡️', role: 'rogue' },
    steal: { name: 'Pirate', text: 'Steal 2 coins', icon: '🏴‍☠️', role: 'pirate' },
    exchange: { name: 'Envoy', text: 'Swap cards with the court', icon: '📜', role: 'envoy' },
  };

  /** A card: { role, up } (role null: face down, unseen). */
  function card(c, cls, attr) {
    if (!c.role) return '<span class="bc-card back' + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><i>⚜️</i></span>';
    const r = ROLES[c.role];
    return '<span class="bc-card' + (c.up ? ' up' : '') + (cls ? ' ' + cls : '') + '" style="--k:' + r.col + '"' + (attr || '') + '><i>' + r.icon + '</i><b>' + r.name + '</b><small>' + r.text + '</small></span>';
  }

  /** What just happened, in words. `name(slot)` gives a player's name (as HTML). */
  function say(v, name) {
    const e = v.event;
    if (!e) return name(v.turn) + ' starts';
    const who = name(e.by);
    if (e.kind === 'action') {
      const a = ACTS[e.act];
      if (e.act === 'income') return who + ' takes Income: 1 coin' + (e.late ? ' (out of time)' : '');
      if (e.act === 'coup') return who + ' pays 7 to Overthrow!';
      if (e.act === 'aid') return who + ' asks for Aid: 2 coins';
      return who + ' claims the <b>' + a.name + '</b>: ' + a.text.toLowerCase();
    }
    if (e.kind === 'allow') return who + ' lets it go';
    if (e.kind === 'block') return who + ' blocks with the <b>' + ROLES[e.role].name + '</b>';
    if (e.kind === 'blocked') return 'Blocked by the ' + ROLES[e.role].name;
    if (e.kind === 'challenge') {
      return who + ' calls the bluff… ' + (e.truth ? name(e.claimer) + ' <b>had the ' + ROLES[e.role].name + '</b>!' : '<b>caught!</b> No ' + ROLES[e.role].name);
    }
    if (e.kind === 'lose') return who + ' loses the ' + (e.role ? ROLES[e.role].name : 'card') + (e.why === 'coup' ? ' to the Overthrow' : e.why === 'rogue' ? ' to the Rogue' : '');
    if (e.kind === 'done') {
      if (e.act === 'steal') return who + ' steals ' + e.took + ' coin' + (e.took === 1 ? '' : 's');
      if (e.act === 'exchange') return who + ' swaps cards with the court';
      if (e.act === 'tax') return who + ' takes 3 coins';
      if (e.act === 'aid') return who + ' takes 2 coins';
    }
    return '';
  }

  window.ArkCourt = { ROLES: ROLES, ACTS: ACTS, card: card, say: say };
})();
