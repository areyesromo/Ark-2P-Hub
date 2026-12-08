// Road Race cards and rules for the TV and the phones (what can be played is checked as the server
// does, to light up the cards). Sets window.ArkRoad.
(function () {
  const INFO = {
    d25: { icon: '🐌', name: '25 km', kind: 'distance' },
    d50: { icon: '🚲', name: '50 km', kind: 'distance' },
    d75: { icon: '🛵', name: '75 km', kind: 'distance' },
    d100: { icon: '🚗', name: '100 km', kind: 'distance' },
    d200: { icon: '🏎️', name: '200 km', kind: 'distance' },
    stop: { icon: '🛑', name: 'Red Light', kind: 'hazard' },
    limit: { icon: '🐢', name: 'Speed Limit', kind: 'hazard' },
    gas: { icon: '⛽', name: 'Empty Tank', kind: 'hazard' },
    flat: { icon: '🛞', name: 'Flat Tyre', kind: 'hazard' },
    crash: { icon: '💥', name: 'Crash', kind: 'hazard' },
    go: { icon: '🟢', name: 'Green Light', kind: 'remedy' },
    unlimit: { icon: '🐇', name: 'End of Limit', kind: 'remedy' },
    fuel: { icon: '⛽', name: 'Fuel', kind: 'remedy' },
    spare: { icon: '🛞', name: 'Spare Tyre', kind: 'remedy' },
    repair: { icon: '🔧', name: 'Repair', kind: 'remedy' },
    sirens: { icon: '🚨', name: 'Emergency Vehicle', kind: 'safety' },
    tank: { icon: '🛢️', name: 'Big Tank', kind: 'safety' },
    tough: { icon: '🛡️', name: 'Tough Tyres', kind: 'safety' },
    ace: { icon: '🎖️', name: 'Ace Driver', kind: 'safety' },
  };
  const FIX = { stop: 'go', limit: 'unlimit', gas: 'fuel', flat: 'spare', crash: 'repair' };
  const SAFE = { stop: 'sirens', limit: 'sirens', gas: 'tank', flat: 'tough', crash: 'ace' };
  const km = function (c) { return c[0] === 'd' ? Number(c.slice(1)) : 0; };

  function card(c, cls, attr) {
    const i = INFO[c];
    return '<span class="rr-card ' + i.kind + (cls ? ' ' + cls : '') + '"' + (attr || '') + '><i>' + i.icon + '</i><b>' + i.name + '</b></span>';
  }

  const rolling = function (car) { return !car.hazard && (!car.needGo || car.safeties.indexOf('sirens') >= 0); };
  /** As the server's canPlay. */
  function canPlay(c, car, them) {
    const k = INFO[c].kind;
    if (k === 'safety') return true;
    if (k === 'distance') {
      const d = km(c);
      if (!rolling(car) || car.km + d > 1000) return false;
      if (car.limit && car.safeties.indexOf('sirens') < 0 && d > 50) return false;
      return !(d === 200 && car.twoHundreds >= 2);
    }
    if (k === 'remedy') {
      if (c === 'unlimit') return car.limit;
      if (c === 'go') return car.hazard === 'stop' || (!car.hazard && car.needGo && car.safeties.indexOf('sirens') < 0);
      return !!car.hazard && FIX[car.hazard] === c;
    }
    if (them.safeties.indexOf(SAFE[c]) >= 0) return false;
    if (c === 'limit') return !them.limit;
    return rolling(them);
  }

  /** A car's state in a few words. */
  function status(car) {
    if (car.hazard) return INFO[car.hazard].icon + ' ' + INFO[car.hazard].name;
    if (car.needGo && car.safeties.indexOf('sirens') < 0) return '🛑 Waiting for a Green Light';
    return '🟢 Rolling' + (car.limit && car.safeties.indexOf('sirens') < 0 ? ' · 🐢 limit 50' : '');
  }

  window.ArkRoad = { INFO: INFO, card: card, canPlay: canPlay, status: status, km: km };
})();
