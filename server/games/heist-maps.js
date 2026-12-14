// Heist's buildings. Each row is a string of cells:
//   #  wall          .  floor          S  where the thief starts      E  the way out
//   D  a locked door (the hacker opens it: 2 power)    V  a vault door (4 power)
//   $  the loot
// Guards walk round their waypoints for ever (the shortest way between each, through any door: they
// have keys). Cameras sweep between the directions listed (0 up, 1 right, 2 down, 3 left), turning
// every 3 ticks.

export const MAPS = {
  bank: {
    name: 'The Bank',
    rows: [
      '#######################',
      '#.....#.........#.....#',
      '#.S...#.........#..$..#',
      '#.....D.........V.....#',
      '#.....#.........#.....#',
      '###D###.........#######',
      '#.....#####D#####.....#',
      '#.....................#',
      '#.....................#',
      '#####.#########.#######',
      '#.........#...........#',
      'E.........#...........#',
      '#######################',
    ],
    guards: [
      [[8, 1], [14, 1], [14, 5], [8, 5]],
      [[2, 7], [20, 8]],
      [[12, 10], [20, 11]],
    ],
    cameras: [
      { x: 9, y: 4, dirs: [0, 1] },
      { x: 11, y: 7, dirs: [3, 2, 1] },
      { x: 1, y: 10, dirs: [1, 2] },
    ],
  },
  museum: {
    name: 'The Museum',
    rows: [
      '#######################',
      '#.....#.........#.....#',
      '#.....#..#...#..#.....#',
      '#.....D.........D.....#',
      '#.....#..#...#..#.....#',
      '#.....#.........#.....#',
      'E.....####V######.....#',
      '#.....#.......$.#.....#',
      '#.....#.........#.....#',
      '#.....#.........#.....#',
      '#.....###V#######.....#',
      '#..S..................#',
      '#######################',
    ],
    guards: [
      [[7, 1], [15, 1], [15, 5], [7, 5]],
      [[19, 1], [19, 11]],
      [[8, 7], [14, 9]],
      [[2, 1], [2, 9]],
    ],
    cameras: [
      { x: 11, y: 3, dirs: [3, 2, 1] },
      { x: 7, y: 11, dirs: [1, 0] },
      { x: 21, y: 6, dirs: [3, 2] },
    ],
  },
};

export const MAP_LIST = Object.keys(MAPS);
