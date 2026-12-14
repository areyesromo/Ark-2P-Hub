// Outbreak's world: 24 cities in four regions, each region home to one of the four strains, and the
// flight routes between them. x and y are where a city sits on the map (0–100 across, 0–100 down).

export const STRAINS = ['teal', 'amber', 'violet', 'crimson'];
export const STRAIN_NAMES = { teal: 'Teal', amber: 'Amber', violet: 'Violet', crimson: 'Crimson' };

export const CITIES = [
  // Teal: North and Central America
  { name: 'Vancouver', strain: 'teal', x: 10, y: 26 },
  { name: 'Los Angeles', strain: 'teal', x: 11, y: 38 },
  { name: 'Chicago', strain: 'teal', x: 21, y: 29 },
  { name: 'New York', strain: 'teal', x: 28, y: 31 },
  { name: 'Mexico City', strain: 'teal', x: 18, y: 45 },
  { name: 'Bogotá', strain: 'teal', x: 26, y: 55 },
  // Amber: South America and Africa
  { name: 'Lima', strain: 'amber', x: 23, y: 66 },
  { name: 'São Paulo', strain: 'amber', x: 34, y: 71 },
  { name: 'Buenos Aires', strain: 'amber', x: 30, y: 82 },
  { name: 'Lagos', strain: 'amber', x: 49, y: 53 },
  { name: 'Kinshasa', strain: 'amber', x: 54, y: 62 },
  { name: 'Johannesburg', strain: 'amber', x: 56, y: 78 },
  // Violet: Europe, Russia and North Africa
  { name: 'London', strain: 'violet', x: 44, y: 22 },
  { name: 'Paris', strain: 'violet', x: 49, y: 30 },
  { name: 'Madrid', strain: 'violet', x: 43, y: 36 },
  { name: 'Berlin', strain: 'violet', x: 54, y: 25 },
  { name: 'Moscow', strain: 'violet', x: 62, y: 18 },
  { name: 'Cairo', strain: 'violet', x: 57, y: 41 },
  // Crimson: Asia and Australia
  { name: 'Mumbai', strain: 'crimson', x: 68, y: 49 },
  { name: 'Delhi', strain: 'crimson', x: 70, y: 38 },
  { name: 'Beijing', strain: 'crimson', x: 81, y: 30 },
  { name: 'Tokyo', strain: 'crimson', x: 90, y: 34 },
  { name: 'Jakarta', strain: 'crimson', x: 81, y: 61 },
  { name: 'Sydney', strain: 'crimson', x: 91, y: 80 },
];

const id = (name) => CITIES.findIndex((c) => c.name === name);

const ROUTES = [
  ['Vancouver', 'Los Angeles'], ['Vancouver', 'Chicago'], ['Vancouver', 'Tokyo'],
  ['Los Angeles', 'Chicago'], ['Los Angeles', 'Mexico City'], ['Los Angeles', 'Sydney'],
  ['Chicago', 'New York'], ['Chicago', 'Mexico City'],
  ['New York', 'London'], ['New York', 'Madrid'], ['New York', 'Bogotá'],
  ['Mexico City', 'Bogotá'], ['Mexico City', 'Lima'],
  ['Bogotá', 'Lima'], ['Bogotá', 'São Paulo'],
  ['Lima', 'Buenos Aires'],
  ['São Paulo', 'Buenos Aires'], ['São Paulo', 'Lagos'], ['São Paulo', 'Madrid'],
  ['Buenos Aires', 'Johannesburg'],
  ['Lagos', 'Kinshasa'], ['Lagos', 'Cairo'], ['Lagos', 'Madrid'],
  ['Kinshasa', 'Johannesburg'], ['Kinshasa', 'Cairo'],
  ['Johannesburg', 'Mumbai'],
  ['London', 'Paris'], ['London', 'Berlin'], ['London', 'Madrid'],
  ['Paris', 'Madrid'], ['Paris', 'Berlin'], ['Paris', 'Cairo'],
  ['Berlin', 'Moscow'],
  ['Moscow', 'Cairo'], ['Moscow', 'Delhi'],
  ['Cairo', 'Mumbai'],
  ['Mumbai', 'Delhi'], ['Mumbai', 'Jakarta'],
  ['Delhi', 'Beijing'],
  ['Beijing', 'Tokyo'], ['Beijing', 'Jakarta'],
  ['Tokyo', 'Jakarta'],
  ['Jakarta', 'Sydney'],
];

/** Each city's neighbours (by index). */
export const LINKS = CITIES.map(() => []);
for (const [a, b] of ROUTES) {
  LINKS[id(a)].push(id(b));
  LINKS[id(b)].push(id(a));
}

/** Routes that run off one edge of the map and back on at the other (drawn as two stubs). */
export const WRAPS = [[id('Vancouver'), id('Tokyo')], [id('Los Angeles'), id('Sydney')]];

/** Steps between every two cities (breadth-first), for the computer player and the tests. */
export const DIST = CITIES.map((_, from) => {
  const d = CITIES.map(() => Infinity);
  d[from] = 0;
  const queue = [from];
  while (queue.length) {
    const c = queue.shift();
    for (const n of LINKS[c]) if (d[n] === Infinity) { d[n] = d[c] + 1; queue.push(n); }
  }
  return d;
});

export const START_CITY = id('London');
