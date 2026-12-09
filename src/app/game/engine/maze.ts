import type { GhostId, Vec } from '../models/game.models';

/**
 * Laberinto de 19 x 22 casillas.
 *
 * Leyenda:
 *  '#' muro · '.' punto · 'o' punto de energía · '-' puerta de la casa
 *  'G' interior de la casa · 'P' salida del comecocos · 'F' casilla de la fruta
 *  ' ' túnel (transitable, sin puntos)
 *
 * Las coordenadas usan centros de casilla enteros: la casilla (x, y)
 * tiene su centro en (x, y).
 */
export const MAZE_ROWS: readonly string[] = [
  '###################',
  '#........#........#',
  '#.##.###.#.###.##.#',
  '#o##.###.#.###.##o#',
  '#.................#',
  '#.##.#.#####.#.##.#',
  '#....#...#...#....#',
  '####.###.#.###.####',
  '####.#.......#.####',
  '####.#.##-##.#.####',
  '     ..#GGG#..     ',
  '####.#.#####.#.####',
  '####.#...F...#.####',
  '####.#.#####.#.####',
  '#........#........#',
  '#.##.###.#.###.##.#',
  '#o.#.....P.....#.o#',
  '##.#.#.#####.#.#.##',
  '#....#...#...#....#',
  '#.######.#.######.#',
  '#.................#',
  '###################',
];

export const COLS = 19;
export const ROWS = 22;
export const TUNNEL_ROW = 10;

export const PAC_SPAWN: Vec = { x: 9, y: 16 };
export const DOOR_TILE: Vec = { x: 9, y: 9 };
export const DOOR_FRONT: Vec = { x: 9, y: 8 };
export const HOUSE_CENTER: Vec = { x: 9, y: 10 };
export const FRUIT_TILE: Vec = { x: 9, y: 12 };

export const GHOST_SPAWNS: Readonly<Record<GhostId, Vec>> = {
  blinky: { x: 9, y: 8 },
  pinky: { x: 9, y: 10 },
  inky: { x: 8, y: 10 },
  clyde: { x: 10, y: 10 },
};

/** Esquina de dispersión de cada fantasma. */
export const SCATTER_TARGETS: Readonly<Record<GhostId, Vec>> = {
  blinky: { x: 17, y: 1 },
  pinky: { x: 1, y: 1 },
  inky: { x: 17, y: 20 },
  clyde: { x: 1, y: 20 },
};

/** Segundos de nivel tras los que cada fantasma sale de la casa. */
export const GHOST_RELEASE_TIMES: Readonly<Record<GhostId, number>> = {
  blinky: 0,
  pinky: 0.5,
  inky: 4,
  clyde: 9,
};

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function tileAt(x: number, y: number): string {
  if (y === TUNNEL_ROW && (x < 0 || x >= COLS)) {
    return ' ';
  }
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) {
    return '#';
  }
  return MAZE_ROWS[y][x];
}

export interface WalkOptions {
  /** Puede cruzar la puerta y el interior de la casa (fantasmas en tránsito). */
  readonly throughHouse?: boolean;
}

export function isWalkable(x: number, y: number, options: WalkOptions = {}): boolean {
  const tile = tileAt(x, y);
  if (tile === '#') {
    return false;
  }
  if (tile === '-' || tile === 'G') {
    return options.throughHouse === true;
  }
  return true;
}

export interface ParsedMaze {
  readonly pellets: Set<string>;
  readonly powerPellets: Set<string>;
}

export function parseMaze(): ParsedMaze {
  const pellets = new Set<string>();
  const powerPellets = new Set<string>();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const tile = MAZE_ROWS[y][x];
      if (tile === '.') {
        pellets.add(tileKey(x, y));
      } else if (tile === 'o') {
        powerPellets.add(tileKey(x, y));
      }
    }
  }
  return { pellets, powerPellets };
}
