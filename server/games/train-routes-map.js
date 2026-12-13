// Train Routes' map: a made-up country of 19 towns and the railway routes between them, and the
// tickets (two towns to link). Positions are on a 1000 × 620 board.

export const CITIES = {
  westmarch: { name: 'Westmarch', x: 90, y: 120 },
  ashford: { name: 'Ashford', x: 260, y: 105 },
  northgate: { name: 'Northgate', x: 500, y: 60 },
  pinecrest: { name: 'Pinecrest', x: 720, y: 90 },
  queensport: { name: 'Queensport', x: 920, y: 120 },
  glenrock: { name: 'Glenrock', x: 150, y: 270 },
  millbrook: { name: 'Millbrook', x: 380, y: 220 },
  kingsbridge: { name: 'Kingsbridge', x: 590, y: 230 },
  eastwick: { name: 'Eastwick', x: 800, y: 250 },
  harbourtown: { name: 'Harbourtown', x: 60, y: 430 },
  oakridge: { name: 'Oakridge', x: 280, y: 370 },
  lakeside: { name: 'Lakeside', x: 480, y: 385 },
  ironvale: { name: 'Ironvale', x: 680, y: 395 },
  redcliff: { name: 'Redcliff', x: 850, y: 390 },
  cobblehill: { name: 'Cobble Hill', x: 180, y: 555 },
  dunmore: { name: 'Dunmore', x: 380, y: 530 },
  stonebridge: { name: 'Stonebridge', x: 590, y: 550 },
  fairhaven: { name: 'Fairhaven', x: 770, y: 540 },
  juniper: { name: 'Juniper', x: 945, y: 560 },
};

export const COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'];

// [town, town, length, colour ('grey' takes any one colour)]
export const ROUTES = [
  ['westmarch', 'ashford', 2, 'red'],
  ['westmarch', 'glenrock', 2, 'grey'],
  ['westmarch', 'harbourtown', 5, 'blue'],
  ['ashford', 'northgate', 3, 'blue'],
  ['ashford', 'millbrook', 2, 'green'],
  ['ashford', 'glenrock', 2, 'yellow'],
  ['northgate', 'pinecrest', 3, 'orange'],
  ['northgate', 'kingsbridge', 3, 'black'],
  ['northgate', 'millbrook', 2, 'grey'],
  ['pinecrest', 'queensport', 3, 'white'],
  ['pinecrest', 'eastwick', 2, 'purple'],
  ['pinecrest', 'kingsbridge', 3, 'red'],
  ['queensport', 'eastwick', 2, 'grey'],
  ['queensport', 'redcliff', 4, 'green'],
  ['queensport', 'juniper', 6, 'black'],
  ['glenrock', 'millbrook', 3, 'purple'],
  ['glenrock', 'harbourtown', 3, 'orange'],
  ['glenrock', 'oakridge', 2, 'white'],
  ['millbrook', 'kingsbridge', 3, 'yellow'],
  ['millbrook', 'oakridge', 2, 'grey'],
  ['millbrook', 'lakeside', 3, 'blue'],
  ['kingsbridge', 'eastwick', 3, 'green'],
  ['kingsbridge', 'lakeside', 2, 'orange'],
  ['kingsbridge', 'ironvale', 3, 'white'],
  ['eastwick', 'ironvale', 2, 'black'],
  ['eastwick', 'redcliff', 2, 'yellow'],
  ['harbourtown', 'oakridge', 3, 'black'],
  ['harbourtown', 'cobblehill', 2, 'green'],
  ['oakridge', 'lakeside', 3, 'red'],
  ['oakridge', 'cobblehill', 2, 'blue'],
  ['oakridge', 'dunmore', 2, 'orange'],
  ['lakeside', 'ironvale', 3, 'purple'],
  ['lakeside', 'dunmore', 2, 'white'],
  ['lakeside', 'stonebridge', 3, 'green'],
  ['ironvale', 'redcliff', 3, 'blue'],
  ['ironvale', 'stonebridge', 2, 'grey'],
  ['ironvale', 'fairhaven', 2, 'red'],
  ['redcliff', 'juniper', 2, 'white'],
  ['redcliff', 'fairhaven', 2, 'orange'],
  ['cobblehill', 'dunmore', 3, 'yellow'],
  ['dunmore', 'stonebridge', 3, 'black'],
  ['stonebridge', 'fairhaven', 3, 'purple'],
  ['fairhaven', 'juniper', 3, 'grey'],
];

const PAIRS = [
  ['westmarch', 'juniper'], ['harbourtown', 'queensport'], ['northgate', 'stonebridge'], ['ashford', 'redcliff'],
  ['glenrock', 'fairhaven'], ['cobblehill', 'pinecrest'], ['millbrook', 'juniper'], ['westmarch', 'kingsbridge'],
  ['harbourtown', 'lakeside'], ['oakridge', 'eastwick'], ['dunmore', 'queensport'], ['ashford', 'dunmore'],
  ['glenrock', 'ironvale'], ['northgate', 'cobblehill'], ['pinecrest', 'fairhaven'], ['kingsbridge', 'juniper'],
  ['lakeside', 'queensport'], ['millbrook', 'stonebridge'], ['harbourtown', 'ironvale'], ['westmarch', 'dunmore'],
  ['eastwick', 'stonebridge'], ['oakridge', 'redcliff'], ['cobblehill', 'fairhaven'], ['ashford', 'eastwick'],
  ['westmarch', 'pinecrest'], ['glenrock', 'juniper'], ['northgate', 'redcliff'], ['harbourtown', 'stonebridge'],
];

/** Fewest train cars between two towns on the whole map (Dijkstra). */
export function shortest(a, b) {
  const dist = { [a]: 0 };
  const todo = new Set(Object.keys(CITIES));
  while (todo.size) {
    let u = null;
    for (const c of todo) if (dist[c] !== undefined && (u === null || dist[c] < dist[u])) u = c;
    if (u === null) break;
    todo.delete(u);
    if (u === b) return dist[u];
    for (const [p, q, len] of ROUTES) {
      const v = p === u ? q : q === u ? p : null;
      if (v && todo.has(v) && (dist[v] === undefined || dist[u] + len < dist[v])) dist[v] = dist[u] + len;
    }
  }
  return Infinity;
}

// A ticket is worth the length of the shortest line between its towns.
export const TICKETS = PAIRS.map(([a, b]) => ({ a, b, pts: shortest(a, b) }));
