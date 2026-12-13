// Hex Island's board: 19 land hexes in a big hexagon, their corners (where villages go) and sides
// (where roads go), and the nine harbours on the coast. Positions are in hex units (pointy-top,
// side 1, centred on 0, 0); the screens scale them.

export const RES = ['timber', 'brick', 'wool', 'grain', 'ore'];
const SQ3 = Math.sqrt(3);

// The fixed island, in board order (rows top to bottom, left to right): a balanced layout.
const FIXED_LANDS = ['ore', 'wool', 'timber', 'grain', 'brick', 'wool', 'brick', 'grain', 'timber', 'desert', 'timber', 'ore', 'timber', 'ore', 'grain', 'wool', 'brick', 'grain', 'wool'];
const FIXED_NUMS = [10, 2, 9, 12, 6, 4, 10, 9, 11, 0, 3, 8, 8, 3, 4, 5, 5, 6, 11];
const NUMS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const LANDS = ['timber', 'timber', 'timber', 'timber', 'brick', 'brick', 'brick', 'wool', 'wool', 'wool', 'wool', 'grain', 'grain', 'grain', 'grain', 'ore', 'ore', 'ore', 'desert'];
const HARBOURS = ['any', 'grain', 'any', 'ore', 'wool', 'any', 'brick', 'any', 'timber'];

/** How many of the 36 rolls of two dice make each number (the dots under it). */
export const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

/** The shape of the island: hexes, corners and sides, and which touch which. */
export function geometry() {
  const hexes = [];
  for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) if (Math.abs(q + r) <= 2) hexes.push({ q, r, x: SQ3 * (q + r / 2), y: 1.5 * r });
  const verts = [];
  const vkey = new Map();
  const corner = (h, i) => {
    const a = (Math.PI / 180) * (60 * i - 90);
    const x = h.x + Math.cos(a);
    const y = h.y + Math.sin(a);
    const k = Math.round(x * 100) + ',' + Math.round(y * 100);
    if (!vkey.has(k)) { vkey.set(k, verts.length); verts.push({ x, y, hexes: [], adj: [], edges: [] }); }
    return vkey.get(k);
  };
  const edges = [];
  const ekey = new Map();
  hexes.forEach((h, hi) => {
    h.corners = [];
    for (let i = 0; i < 6; i++) h.corners.push(corner(h, i));
    h.corners.forEach((v) => verts[v].hexes.push(hi));
    for (let i = 0; i < 6; i++) {
      const a = h.corners[i];
      const b = h.corners[(i + 1) % 6];
      const k = Math.min(a, b) + '-' + Math.max(a, b);
      if (!ekey.has(k)) {
        ekey.set(k, edges.length);
        edges.push({ a: Math.min(a, b), b: Math.max(a, b), hexes: [] });
        verts[a].adj.push(b);
        verts[b].adj.push(a);
        verts[a].edges.push(edges.length - 1);
        verts[b].edges.push(edges.length - 1);
      }
      edges[ekey.get(k)].hexes.push(hi);
    }
  });
  return { hexes, verts, edges };
}

export const GEO = geometry();

/** Whether two hexes are next to each other. */
function touching(a, b) {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) === 2;
}

/** No 6 or 8 next to another 6 or 8. */
export function fair(nums) {
  const hot = (n) => n === 6 || n === 8;
  for (let i = 0; i < GEO.hexes.length; i++) {
    for (let j = i + 1; j < GEO.hexes.length; j++) if (hot(nums[i]) && hot(nums[j]) && touching(GEO.hexes[i], GEO.hexes[j])) return false;
  }
  return true;
}

/** An island: the fixed one, or a fresh random one (numbers dealt so no 6 or 8 touch). */
export function makeIsland(random, rng) {
  let lands = FIXED_LANDS.slice();
  let nums = FIXED_NUMS.slice();
  if (random) {
    const shuffle = (list) => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    };
    lands = shuffle(LANDS.slice());
    for (let tries = 0; tries < 500; tries++) {
      const dealt = shuffle(NUMS.slice());
      nums = lands.map((l) => (l === 'desert' ? 0 : dealt.pop()));
      if (fair(nums)) break;
    }
  }
  // Harbours: nine coast sides spread evenly round the island.
  const coast = GEO.edges.map((e, i) => i).filter((i) => GEO.edges[i].hexes.length === 1);
  const angle = (i) => {
    const e = GEO.edges[i];
    return Math.atan2((GEO.verts[e.a].y + GEO.verts[e.b].y) / 2, (GEO.verts[e.a].x + GEO.verts[e.b].x) / 2);
  };
  coast.sort((p, q) => angle(p) - angle(q));
  const harbours = HARBOURS.map((kind, k) => ({ edge: coast[Math.round((k * coast.length) / HARBOURS.length) + 1], kind }));
  return { lands, nums, harbours };
}
