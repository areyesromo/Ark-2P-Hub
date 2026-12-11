/**
 * The computer for Map Pin (see `bot` in index.js). It has a rough idea where each place is, and
 * puts its pin that far off in a random direction, then locks in:
 *   easy:   often a long way off (a typical miss of about 1500 km), after 5 to 11 seconds;
 *   normal: usually the right region (about 600 km), after 4 to 9 seconds;
 *   hard:   usually close (about 200 km), after 3 to 7 seconds.
 */
import { PLACES } from './map-pin-places.js';
import { MAP, TIMING } from './map-pin.js';

const LEVELS = {
  easy: { miss: 1500, from: 5000, to: 11000 },
  normal: { miss: 600, from: 4000, to: 9000 },
  hard: { miss: 200, from: 3000, to: 7000 },
};

export function mapPinBot(view, level, rng = Math.random) {
  const cfg = LEVELS[level];
  if (!cfg || !view || view.phase !== 'aim' || !view.place || view.locked[view.you]) return null;
  const place = PLACES.find((p) => p.name === view.place.name);
  if (!place) return null;
  // A miss of about `miss` km (more often a bit less, now and then a lot more), any direction.
  const off = cfg.miss * -Math.log(1 - rng() * 0.98);
  const angle = rng() * 2 * Math.PI;
  const lat = Math.max(MAP.bottom, Math.min(MAP.top, place.lat + (off * Math.cos(angle)) / 111));
  const lonKm = 111 * Math.max(0.2, Math.cos((place.lat * Math.PI) / 180));
  let lon = place.lon + (off * Math.sin(angle)) / lonKm;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  const elapsed = TIMING.aimMs - view.leftMs;
  const at = cfg.from + rng() * (cfg.to - cfg.from);
  return { type: 'pin', lat, lon, lock: true, botDelayMs: Math.max(300, at - elapsed), botFor: 'r' + view.round };
}
