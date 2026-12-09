import {
  DIRECTION_PRIORITY,
  DIRECTION_VECTORS,
  OPPOSITE,
  type Direction,
  type GameState,
  type Ghost,
  type GhostId,
  type Vec,
} from '../models/game.models';
import {
  COLS,
  DOOR_FRONT,
  FRUIT_TILE,
  GHOST_RELEASE_TIMES,
  GHOST_SPAWNS,
  HOUSE_CENTER,
  PAC_SPAWN,
  SCATTER_TARGETS,
  TUNNEL_ROW,
  isWalkable,
  parseMaze,
  tileKey,
  type WalkOptions,
} from './maze';

/**
 * Motor del juego: lógica pura, sin Angular ni DOM.
 * Recibe el estado y el tiempo transcurrido, y lo actualiza.
 * Así se puede probar con tests unitarios rápidos y deterministas.
 */

export const READY_TIME = 1.8;
export const DEATH_TIME = 1.4;
export const LEVEL_COMPLETE_TIME = 1.6;
export const EXTRA_LIFE_SCORE = 10_000;
export const GHOST_SCORES: readonly number[] = [200, 400, 800, 1600];
export const FRUIT_SCORES: readonly number[] = [100, 300, 500, 700, 1000, 2000, 3000, 5000];
export const FRUIT_THRESHOLDS: readonly number[] = [60, 130];
export const FRUIT_DURATION = 9;

/** Duración (s) de cada fase dispersión/persecución, como en el arcade. */
export const MODE_SCHEDULE: readonly number[] = [7, 20, 7, 20, 5, 20, 5, Number.POSITIVE_INFINITY];

const EPSILON = 1e-6;

export function pacSpeed(level: number): number {
  return 7.4 + 0.12 * Math.min(level - 1, 6);
}

export function ghostSpeed(level: number): number {
  return 6.9 + 0.18 * Math.min(level - 1, 6);
}

export function frightenedDuration(level: number): number {
  return Math.max(2, 6.5 - (level - 1) * 0.7);
}

export function isFrightenedActive(state: GameState): boolean {
  return state.frightenedUntil > state.levelTime;
}

function createGhosts(): Ghost[] {
  const ids: GhostId[] = ['blinky', 'pinky', 'inky', 'clyde'];
  return ids.map((id) => ({
    id,
    pos: { ...GHOST_SPAWNS[id] },
    dir: 'left',
    mode: id === 'blinky' ? 'scatter' : 'house',
    releaseAt: GHOST_RELEASE_TIMES[id],
    mustReverse: false,
  }));
}

function resetPositions(state: GameState): void {
  state.pac = {
    pos: { ...PAC_SPAWN },
    dir: 'left',
    desiredDir: 'left',
    mouthPhase: 0,
    moving: false,
  };
  state.ghosts = createGhosts();
  state.globalMode = 'scatter';
  state.modeIndex = 0;
  state.modeEndsAt = MODE_SCHEDULE[0];
  state.frightenedUntil = 0;
  state.frightenedChain = 0;
  state.levelTime = 0;
  state.fruit = null;
  state.popups = [];
}

function resetLevel(state: GameState): void {
  const { pellets, powerPellets } = parseMaze();
  state.pellets = pellets;
  state.powerPellets = powerPellets;
  state.pelletsEaten = 0;
  state.fruitSpawned = 0;
  resetPositions(state);
}

export function createGame(): GameState {
  const state: GameState = {
    status: 'ready',
    time: 0,
    levelTime: 0,
    level: 1,
    score: 0,
    lives: 3,
    extraLifeAwarded: false,
    pellets: new Set(),
    powerPellets: new Set(),
    pelletsEaten: 0,
    pac: { pos: { ...PAC_SPAWN }, dir: 'left', desiredDir: 'left', mouthPhase: 0, moving: false },
    ghosts: [],
    globalMode: 'scatter',
    modeIndex: 0,
    modeEndsAt: MODE_SCHEDULE[0],
    frightenedUntil: 0,
    frightenedChain: 0,
    fruit: null,
    fruitSpawned: 0,
    popups: [],
    statusEndsAt: READY_TIME,
    events: [],
  };
  resetLevel(state);
  return state;
}

export function startGame(state: GameState): void {
  state.level = 1;
  state.score = 0;
  state.lives = 3;
  state.extraLifeAwarded = false;
  resetLevel(state);
  state.status = 'ready';
  state.statusEndsAt = state.time + READY_TIME;
}

export function togglePause(state: GameState): void {
  if (state.status === 'playing') {
    state.status = 'paused';
  } else if (state.status === 'paused') {
    state.status = 'playing';
  }
}

export function setDirection(state: GameState, dir: Direction): void {
  state.pac.desiredDir = dir;
  // Inversión inmediata, como en el arcade: no hay que esperar a una intersección.
  if (OPPOSITE[dir] === state.pac.dir && state.status === 'playing') {
    state.pac.dir = dir;
  }
}

export function tileOf(pos: Vec): Vec {
  return { x: Math.round(pos.x), y: Math.round(pos.y) };
}

/**
 * Casilla objetivo en modo persecución según la personalidad de cada fantasma.
 * Incluye el clásico desbordamiento al mirar hacia arriba (Pinky e Inky).
 */
export function chaseTarget(
  id: GhostId,
  pacTile: Vec,
  pacDir: Direction,
  blinkyTile: Vec,
  ghostTile: Vec,
): Vec {
  const vec = DIRECTION_VECTORS[pacDir];
  const ahead = (tiles: number): Vec => {
    const upQuirk = pacDir === 'up' ? tiles : 0;
    return { x: pacTile.x + vec.x * tiles - upQuirk, y: pacTile.y + vec.y * tiles };
  };
  switch (id) {
    case 'blinky':
      return pacTile;
    case 'pinky':
      return ahead(4);
    case 'inky': {
      const pivot = ahead(2);
      return { x: pivot.x * 2 - blinkyTile.x, y: pivot.y * 2 - blinkyTile.y };
    }
    case 'clyde': {
      const distance = Math.hypot(ghostTile.x - pacTile.x, ghostTile.y - pacTile.y);
      return distance > 8 ? pacTile : SCATTER_TARGETS.clyde;
    }
  }
}

export function ghostTarget(state: GameState, ghost: Ghost): Vec {
  if (ghost.mode === 'eyes' || ghost.mode === 'entering') {
    return DOOR_FRONT;
  }
  if (ghost.mode === 'scatter') {
    return SCATTER_TARGETS[ghost.id];
  }
  const blinky = state.ghosts.find((g) => g.id === 'blinky');
  return chaseTarget(
    ghost.id,
    tileOf(state.pac.pos),
    state.pac.dir,
    blinky ? tileOf(blinky.pos) : tileOf(state.pac.pos),
    tileOf(ghost.pos),
  );
}

/** Elige la dirección en una intersección: la que más acerca a la casilla objetivo. */
export function chooseGhostDirection(
  ghost: Ghost,
  target: Vec | null,
  rng: () => number = Math.random,
): Direction {
  const tile = tileOf(ghost.pos);
  const candidates = DIRECTION_PRIORITY.filter((dir) => {
    if (dir === OPPOSITE[ghost.dir]) {
      return false;
    }
    const vec = DIRECTION_VECTORS[dir];
    return isWalkable(tile.x + vec.x, tile.y + vec.y);
  });
  if (candidates.length === 0) {
    return OPPOSITE[ghost.dir];
  }
  if (target === null) {
    // Modo asustado: elección pseudoaleatoria entre las salidas válidas.
    return candidates[Math.floor(rng() * candidates.length)] ?? candidates[0];
  }
  let best: Direction = candidates[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const dir of candidates) {
    const vec = DIRECTION_VECTORS[dir];
    const distance = Math.hypot(tile.x + vec.x - target.x, tile.y + vec.y - target.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = dir;
    }
  }
  return best;
}

interface MoveResult {
  readonly pos: Vec;
  readonly dir: Direction;
  readonly moving: boolean;
}

function snapToCenter(pos: Vec): Vec {
  return {
    x: Math.abs(pos.x - Math.round(pos.x)) < 1e-6 ? Math.round(pos.x) : pos.x,
    y: Math.abs(pos.y - Math.round(pos.y)) < 1e-6 ? Math.round(pos.y) : pos.y,
  };
}

function isAtCenter(pos: Vec): boolean {
  return (
    Math.abs(pos.x - Math.round(pos.x)) < EPSILON && Math.abs(pos.y - Math.round(pos.y)) < EPSILON
  );
}

function distanceToNextCenter(pos: Vec, dir: Direction): number {
  switch (dir) {
    case 'right':
      return Math.floor(pos.x + EPSILON) + 1 - pos.x;
    case 'left':
      return pos.x - (Math.ceil(pos.x - EPSILON) - 1);
    case 'down':
      return Math.floor(pos.y + EPSILON) + 1 - pos.y;
    case 'up':
      return pos.y - (Math.ceil(pos.y - EPSILON) - 1);
  }
}

function wrapTunnel(pos: Vec): Vec {
  if (Math.round(pos.y) !== TUNNEL_ROW) {
    return pos;
  }
  if (pos.x < -1) {
    return { x: pos.x + COLS + 1, y: pos.y };
  }
  if (pos.x > COLS) {
    return { x: pos.x - COLS - 1, y: pos.y };
  }
  return pos;
}

/**
 * Mueve una entidad casilla a casilla: en cada centro de casilla
 * `decide` puede cambiar la dirección; si hay muro delante, se detiene.
 */
function moveEntity(
  startPos: Vec,
  startDir: Direction,
  speed: number,
  dt: number,
  decide: (tile: Vec, dir: Direction) => Direction,
  options: WalkOptions & { readonly stopAt?: Vec } = {},
): MoveResult {
  let pos = snapToCenter(startPos);
  let dir = startDir;
  let remaining = speed * dt;
  let moving = false;
  while (remaining > EPSILON) {
    if (isAtCenter(pos)) {
      pos = snapToCenter(pos);
      const tile = tileOf(pos);
      // Parada en la casilla objetivo: sin esto, la entidad la atravesaría
      // a mitad de frame y la llegada nunca se registraría (ojos que
      // orbitan la casa sin revivir).
      if (options.stopAt && tile.x === options.stopAt.x && tile.y === options.stopAt.y) {
        break;
      }
      dir = decide(tile, dir);
      const vec = DIRECTION_VECTORS[dir];
      if (!isWalkable(tile.x + vec.x, tile.y + vec.y, options)) {
        break;
      }
    }
    const stepSize = Math.min(remaining, Math.max(distanceToNextCenter(pos, dir), EPSILON));
    const vec = DIRECTION_VECTORS[dir];
    pos = wrapTunnel({ x: pos.x + vec.x * stepSize, y: pos.y + vec.y * stepSize });
    remaining -= stepSize;
    moving = true;
  }
  return { pos: snapToCenter(pos), dir, moving };
}

/** Movimiento por ejes hacia un punto (salida/entrada de la casa). */
function moveToward(pos: Vec, target: Vec, speed: number, dt: number): Vec {
  const stepSize = speed * dt;
  if (Math.abs(pos.x - target.x) > EPSILON) {
    const delta = Math.sign(target.x - pos.x) * Math.min(stepSize, Math.abs(target.x - pos.x));
    return { x: pos.x + delta, y: pos.y };
  }
  if (Math.abs(pos.y - target.y) > EPSILON) {
    const delta = Math.sign(target.y - pos.y) * Math.min(stepSize, Math.abs(target.y - pos.y));
    return { x: pos.x, y: pos.y + delta };
  }
  return pos;
}

function addPopup(state: GameState, x: number, y: number, text: string): void {
  state.popups.push({ x, y, text, expiresAt: state.time + 1.1 });
}

function checkExtraLife(state: GameState): void {
  if (!state.extraLifeAwarded && state.score >= EXTRA_LIFE_SCORE) {
    state.extraLifeAwarded = true;
    state.lives += 1;
    state.events.push('extraLife');
    addPopup(state, state.pac.pos.x, state.pac.pos.y - 1, '1UP');
  }
}

function startFrightened(state: GameState): void {
  state.frightenedUntil = state.levelTime + frightenedDuration(state.level);
  state.frightenedChain = 0;
  for (const ghost of state.ghosts) {
    if (ghost.mode === 'scatter' || ghost.mode === 'chase') {
      ghost.mode = 'frightened';
      ghost.mustReverse = true;
    }
  }
}

function maybeSpawnFruit(state: GameState): void {
  if (state.fruit !== null || state.fruitSpawned >= FRUIT_THRESHOLDS.length) {
    return;
  }
  if (state.pelletsEaten >= FRUIT_THRESHOLDS[state.fruitSpawned]) {
    state.fruit = { expiresAt: state.levelTime + FRUIT_DURATION };
    state.fruitSpawned += 1;
  }
}

function movePac(state: GameState, dt: number): void {
  const pac = state.pac;
  const result = moveEntity(pac.pos, pac.dir, pacSpeed(state.level), dt, (tile, dir) => {
    const vec = DIRECTION_VECTORS[pac.desiredDir];
    return isWalkable(tile.x + vec.x, tile.y + vec.y) ? pac.desiredDir : dir;
  });
  pac.pos = result.pos;
  pac.dir = result.dir;
  pac.moving = result.moving;
  pac.mouthPhase += dt * (result.moving ? 16 : 4);

  const tile = tileOf(pac.pos);
  if (Math.hypot(pac.pos.x - tile.x, pac.pos.y - tile.y) > 0.35) {
    return;
  }
  const key = tileKey(tile.x, tile.y);
  if (state.pellets.delete(key)) {
    state.score += 10;
    state.pelletsEaten += 1;
    state.events.push('pellet');
    maybeSpawnFruit(state);
    checkExtraLife(state);
  }
  if (state.powerPellets.delete(key)) {
    state.score += 50;
    state.pelletsEaten += 1;
    state.events.push('powerPellet');
    startFrightened(state);
    checkExtraLife(state);
  }
  if (state.fruit !== null && tile.x === FRUIT_TILE.x && tile.y === FRUIT_TILE.y) {
    const points = FRUIT_SCORES[Math.min(state.level - 1, FRUIT_SCORES.length - 1)];
    state.score += points;
    state.fruit = null;
    state.events.push('fruit');
    addPopup(state, tile.x, tile.y, String(points));
    checkExtraLife(state);
  }
  if (state.pellets.size === 0 && state.powerPellets.size === 0) {
    state.status = 'levelComplete';
    state.statusEndsAt = state.time + LEVEL_COMPLETE_TIME;
    state.events.push('levelComplete');
  }
}

function ghostSpeedFor(state: GameState, ghost: Ghost): number {
  switch (ghost.mode) {
    case 'eyes':
      return 11;
    case 'frightened':
      return 4.4;
    case 'exiting':
    case 'entering':
      return 4.5;
    default: {
      const inTunnel =
        Math.round(ghost.pos.y) === TUNNEL_ROW && (ghost.pos.x < 5 || ghost.pos.x > 13);
      return inTunnel ? 4.2 : ghostSpeed(state.level);
    }
  }
}

function moveGhost(state: GameState, ghost: Ghost, dt: number, rng: () => number): void {
  switch (ghost.mode) {
    case 'house':
      if (state.levelTime >= ghost.releaseAt) {
        ghost.mode = 'exiting';
      }
      return;
    case 'exiting': {
      ghost.pos = moveToward(ghost.pos, DOOR_FRONT, ghostSpeedFor(state, ghost), dt);
      if (
        isAtCenter(ghost.pos) &&
        tileOf(ghost.pos).x === DOOR_FRONT.x &&
        tileOf(ghost.pos).y === DOOR_FRONT.y
      ) {
        ghost.mode = isFrightenedActive(state) ? 'frightened' : state.globalMode;
        ghost.dir = ghost.id === 'clyde' ? 'right' : 'left';
      }
      return;
    }
    case 'entering': {
      ghost.pos = moveToward(ghost.pos, HOUSE_CENTER, ghostSpeedFor(state, ghost), dt);
      if (
        isAtCenter(ghost.pos) &&
        tileOf(ghost.pos).x === HOUSE_CENTER.x &&
        tileOf(ghost.pos).y === HOUSE_CENTER.y
      ) {
        ghost.mode = 'exiting';
      }
      return;
    }
    case 'eyes': {
      if (
        isAtCenter(ghost.pos) &&
        tileOf(ghost.pos).x === DOOR_FRONT.x &&
        tileOf(ghost.pos).y === DOOR_FRONT.y
      ) {
        ghost.mode = 'entering';
        return;
      }
      const result = moveEntity(
        ghost.pos,
        ghost.dir,
        ghostSpeedFor(state, ghost),
        dt,
        () => chooseGhostDirection(ghost, DOOR_FRONT, rng),
        { stopAt: DOOR_FRONT },
      );
      ghost.pos = result.pos;
      ghost.dir = result.dir;
      return;
    }
    default: {
      const result = moveEntity(ghost.pos, ghost.dir, ghostSpeedFor(state, ghost), dt, () => {
        if (ghost.mustReverse) {
          ghost.mustReverse = false;
          return OPPOSITE[ghost.dir];
        }
        const target = ghost.mode === 'frightened' ? null : ghostTarget(state, ghost);
        return chooseGhostDirection(ghost, target, rng);
      });
      ghost.pos = result.pos;
      ghost.dir = result.dir;
    }
  }
}

function updateModeSchedule(state: GameState, dt: number): void {
  if (isFrightenedActive(state)) {
    // El reloj de modos se pausa mientras dura el modo asustado.
    state.modeEndsAt += dt;
    if (state.levelTime >= state.frightenedUntil) {
      state.frightenedUntil = 0;
      state.frightenedChain = 0;
      for (const ghost of state.ghosts) {
        if (ghost.mode === 'frightened') {
          ghost.mode = state.globalMode;
        }
      }
    }
    return;
  }
  if (state.levelTime >= state.modeEndsAt && state.modeIndex < MODE_SCHEDULE.length - 1) {
    state.modeIndex += 1;
    state.globalMode = state.modeIndex % 2 === 0 ? 'scatter' : 'chase';
    state.modeEndsAt = state.levelTime + MODE_SCHEDULE[state.modeIndex];
    for (const ghost of state.ghosts) {
      if (ghost.mode === 'scatter' || ghost.mode === 'chase') {
        ghost.mode = state.globalMode;
        ghost.mustReverse = true;
      }
    }
  }
}

function checkCollisions(state: GameState): void {
  for (const ghost of state.ghosts) {
    if (ghost.mode !== 'scatter' && ghost.mode !== 'chase' && ghost.mode !== 'frightened') {
      continue;
    }
    const distance = Math.hypot(ghost.pos.x - state.pac.pos.x, ghost.pos.y - state.pac.pos.y);
    if (distance >= 0.6) {
      continue;
    }
    if (ghost.mode === 'frightened') {
      const points = GHOST_SCORES[Math.min(state.frightenedChain, GHOST_SCORES.length - 1)];
      state.score += points;
      state.frightenedChain += 1;
      ghost.mode = 'eyes';
      ghost.mustReverse = false;
      state.events.push('ghostEaten');
      addPopup(state, ghost.pos.x, ghost.pos.y, String(points));
      checkExtraLife(state);
    } else {
      state.status = 'dying';
      state.statusEndsAt = state.time + DEATH_TIME;
      state.events.push('death');
      return;
    }
  }
}

/** Avanza la partida `dt` segundos. `rng` se inyecta para tests deterministas. */
export function step(state: GameState, dt: number, rng: () => number = Math.random): void {
  if (state.status === 'paused' || state.status === 'gameOver') {
    return;
  }
  state.time += dt;
  state.popups = state.popups.filter((popup) => popup.expiresAt > state.time);

  switch (state.status) {
    case 'ready':
      if (state.time >= state.statusEndsAt) {
        state.status = 'playing';
      }
      return;
    case 'dying':
      if (state.time >= state.statusEndsAt) {
        state.lives -= 1;
        if (state.lives <= 0) {
          state.status = 'gameOver';
          state.events.push('gameOver');
        } else {
          resetPositions(state);
          state.status = 'ready';
          state.statusEndsAt = state.time + READY_TIME;
        }
      }
      return;
    case 'levelComplete':
      if (state.time >= state.statusEndsAt) {
        state.level += 1;
        resetLevel(state);
        state.status = 'ready';
        state.statusEndsAt = state.time + READY_TIME;
      }
      return;
    case 'playing':
      break;
  }

  state.levelTime += dt;
  updateModeSchedule(state, dt);
  if (state.fruit !== null && state.levelTime >= state.fruit.expiresAt) {
    state.fruit = null;
  }
  movePac(state, dt);
  if (state.status !== 'playing') {
    return;
  }
  for (const ghost of state.ghosts) {
    moveGhost(state, ghost, dt, rng);
  }
  checkCollisions(state);
}
