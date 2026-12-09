import {
  DIRECTION_PRIORITY,
  DIRECTION_VECTORS,
  type Direction,
  type GameState,
  type Vec,
} from '../models/game.models';
import { tileOf } from './engine';
import { COLS, DOOR_FRONT, FRUIT_TILE, TUNNEL_ROW, isWalkable, tileKey } from './maze';

/**
 * Piloto automático (modo depuración).
 *
 * Lee el estado del motor directamente —sin capturas ni visión— y decide
 * la dirección con búsquedas BFS sobre el laberinto:
 *
 * 1. Calcula a cuántas casillas está cada fantasma peligroso de cada
 *    casilla (mapa de peligro).
 * 2. Busca desde el comecocos evitando las casillas a las que un fantasma
 *    pueda llegar antes o a la vez que él.
 * 3. Elige objetivo: fantasma asustado alcanzable a tiempo, fruta, o el
 *    punto (de energía si hay amenaza cerca) más cercano por ruta segura.
 * 4. Si no hay ruta segura, huye hacia la casilla con más margen.
 *
 * Es TypeScript puro, como el motor: se prueba sin Angular ni DOM.
 */

export interface BotDecision {
  /** Dirección deseada para el comecocos. */
  readonly direction: Direction;
  /** Ruta elegida (casillas desde la siguiente hasta el objetivo). */
  readonly path: readonly Vec[];
  /** Casilla objetivo actual, si la hay. */
  readonly target: Vec | null;
  /** Casillas peligrosas cercanas a fantasmas (para el overlay). */
  readonly dangerTiles: readonly Vec[];
}

/** Margen de seguridad (estrategia de supervivencia): una casilla es
 *  peligrosa si el fantasma llega como mucho esta cantidad de casillas
 *  después que el comecocos. Amplio a propósito: sobrevivir manda. */
const SAFETY_MARGIN = 2;
/** Radio (en casillas BFS) del peligro que se pinta en el overlay. */
const DANGER_RADIUS = 3;
/** Segundos de margen para cazar un fantasma asustado antes de que se acabe. */
const HUNT_TIME_MARGIN = 1.5;
/** Distancia máxima (casillas) para cazar un fantasma asustado: solo si
 *  está muy cerca y es seguro; nada de persecuciones arriesgadas. */
const HUNT_MAX_DISTANCE = 5;

interface BfsResult {
  readonly dist: Map<string, number>;
  readonly parent: Map<string, string>;
}

function neighbors(tile: Vec): Vec[] {
  const result: Vec[] = [];
  for (const dir of DIRECTION_PRIORITY) {
    const vec = DIRECTION_VECTORS[dir];
    let x = tile.x + vec.x;
    const y = tile.y + vec.y;
    if (y === TUNNEL_ROW) {
      if (x < 0) {
        x = COLS - 1;
      } else if (x >= COLS) {
        x = 0;
      }
    }
    if (isWalkable(x, y)) {
      result.push({ x, y });
    }
  }
  return result;
}

function bfs(from: Vec, blocked?: ReadonlySet<string>): BfsResult {
  const dist = new Map<string, number>();
  const parent = new Map<string, string>();
  const startKey = tileKey(from.x, from.y);
  dist.set(startKey, 0);
  const queue: Vec[] = [from];
  // La cola crece durante el recorrido: for-of la sigue hasta agotarla.
  for (const tile of queue) {
    const tileDist = dist.get(tileKey(tile.x, tile.y)) ?? 0;
    for (const next of neighbors(tile)) {
      const key = tileKey(next.x, next.y);
      if (dist.has(key) || (blocked !== undefined && blocked.has(key))) {
        continue;
      }
      dist.set(key, tileDist + 1);
      parent.set(key, tileKey(tile.x, tile.y));
      queue.push(next);
    }
  }
  return { dist, parent };
}

function reconstructPath(parent: ReadonlyMap<string, string>, from: Vec, to: Vec): Vec[] {
  const path: Vec[] = [];
  let key = tileKey(to.x, to.y);
  const startKey = tileKey(from.x, from.y);
  while (key !== startKey) {
    const [x, y] = key.split(',').map(Number);
    path.push({ x, y });
    const prev = parent.get(key);
    if (prev === undefined) {
      return [];
    }
    key = prev;
  }
  path.reverse();
  return path;
}

function directionToward(from: Vec, to: Vec): Direction {
  if (to.x === from.x && to.y === from.y) {
    return 'left';
  }
  // Salto del túnel: de un extremo al otro se sigue en la misma dirección.
  if (from.y === TUNNEL_ROW && to.y === TUNNEL_ROW) {
    if (from.x === 0 && to.x === COLS - 1) {
      return 'left';
    }
    if (from.x === COLS - 1 && to.x === 0) {
      return 'right';
    }
  }
  if (to.x > from.x) {
    return 'right';
  }
  if (to.x < from.x) {
    return 'left';
  }
  return to.y > from.y ? 'down' : 'up';
}

export function decideBot(state: GameState): BotDecision {
  const pacTile = tileOf(state.pac.pos);
  const frightenedRemaining = Math.max(0, state.frightenedUntil - state.levelTime);

  // Mapa de peligro: distancia BFS del fantasma peligroso más cercano.
  const ghostDist = new Map<string, number>();
  const preyTiles: Vec[] = [];
  for (const ghost of state.ghosts) {
    if (ghost.mode === 'frightened') {
      preyTiles.push(tileOf(ghost.pos));
      continue;
    }
    if (ghost.mode !== 'scatter' && ghost.mode !== 'chase' && ghost.mode !== 'exiting') {
      continue;
    }
    const origin = ghost.mode === 'exiting' ? DOOR_FRONT : tileOf(ghost.pos);
    const extra = ghost.mode === 'exiting' ? 1 : 0;
    const { dist } = bfs(origin);
    for (const [key, value] of dist) {
      const total = value + extra;
      if (total < (ghostDist.get(key) ?? Number.POSITIVE_INFINITY)) {
        ghostDist.set(key, total);
      }
    }
  }

  const dangerTiles: Vec[] = [];
  for (const [key, value] of ghostDist) {
    if (value <= DANGER_RADIUS) {
      const [x, y] = key.split(',').map(Number);
      dangerTiles.push({ x, y });
    }
  }

  const pacBfs = bfs(pacTile);
  const blocked = new Set<string>();
  for (const [key, pacValue] of pacBfs.dist) {
    const ghostValue = ghostDist.get(key);
    if (ghostValue !== undefined && ghostValue <= pacValue + SAFETY_MARGIN) {
      blocked.add(key);
    }
  }
  blocked.delete(tileKey(pacTile.x, pacTile.y));

  const safeBfs = bfs(pacTile, blocked);
  const pacSpeedTiles = 7.4;

  interface Candidate {
    readonly tile: Vec;
    readonly score: number;
  }
  const candidates: Candidate[] = [];
  const nearestThreat = ghostDist.get(tileKey(pacTile.x, pacTile.y)) ?? Number.POSITIVE_INFINITY;

  for (const prey of preyTiles) {
    const dist = safeBfs.dist.get(tileKey(prey.x, prey.y));
    if (
      dist !== undefined &&
      dist <= HUNT_MAX_DISTANCE &&
      dist / pacSpeedTiles < frightenedRemaining - HUNT_TIME_MARGIN
    ) {
      candidates.push({ tile: prey, score: dist * 0.2 });
    }
  }
  if (state.fruit !== null) {
    const dist = safeBfs.dist.get(tileKey(FRUIT_TILE.x, FRUIT_TILE.y));
    if (dist !== undefined) {
      candidates.push({ tile: FRUIT_TILE, score: dist * 0.8 });
    }
  }
  for (const key of state.powerPellets) {
    const dist = safeBfs.dist.get(key);
    if (dist !== undefined) {
      const [x, y] = key.split(',').map(Number);
      const bonus = nearestThreat <= 7 ? 2.5 : 0;
      candidates.push({ tile: { x, y }, score: dist - bonus });
    }
  }
  for (const key of state.pellets) {
    const dist = safeBfs.dist.get(key);
    if (dist !== undefined) {
      const [x, y] = key.split(',').map(Number);
      candidates.push({ tile: { x, y }, score: dist });
    }
  }

  if (candidates.length > 0) {
    // Penalización por riesgo: las rutas que pasan cerca de un fantasma
    // pierden frente a rutas tranquilas aunque el objetivo esté más lejos.
    const scored = candidates.map((candidate) => {
      const path = reconstructPath(safeBfs.parent, pacTile, candidate.tile);
      let minGhost = Number.POSITIVE_INFINITY;
      for (const step of path) {
        minGhost = Math.min(minGhost, ghostDist.get(tileKey(step.x, step.y)) ?? 99);
      }
      const riskPenalty = minGhost <= 3 ? (3 - minGhost) * 3 : 0;
      const exits = neighbors(candidate.tile).length;
      const exitBonus = exits >= 3 ? -0.25 : exits <= 1 ? 1.5 : 0;
      return { tile: candidate.tile, score: candidate.score + riskPenalty + exitBonus };
    });
    scored.sort((a, b) => a.score - b.score);
    const target = scored[0].tile;
    const path = reconstructPath(safeBfs.parent, pacTile, target);
    const direction =
      path.length > 0 ? directionToward(pacTile, path[0]) : state.pac.dir;
    return { direction, path, target, dangerTiles };
  }

  // Sin ruta segura: huir maximizando el margen frente al fantasma más cercano.
  let best: Vec | null = null;
  let bestMargin = Number.NEGATIVE_INFINITY;
  for (const next of neighbors(pacTile)) {
    const ghostValue = ghostDist.get(tileKey(next.x, next.y)) ?? 99;
    const pelletBonus =
      state.pellets.has(tileKey(next.x, next.y)) ||
      state.powerPellets.has(tileKey(next.x, next.y))
        ? 0.5
        : 0;
    const margin = ghostValue + pelletBonus;
    if (margin > bestMargin) {
      bestMargin = margin;
      best = next;
    }
  }
  if (best !== null) {
    return {
      direction: directionToward(pacTile, best),
      path: [best],
      target: null,
      dangerTiles,
    };
  }
  return { direction: state.pac.dir, path: [], target: null, dangerTiles };
}
