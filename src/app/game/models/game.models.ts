/**
 * Tipos del dominio del juego. Sin dependencias de Angular:
 * el motor es TypeScript puro y se puede probar de forma aislada.
 */

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Vec {
  readonly x: number;
  readonly y: number;
}

export const DIRECTION_VECTORS: Readonly<Record<Direction, Vec>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const OPPOSITE: Readonly<Record<Direction, Direction>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

/** Orden de desempate clásico al elegir dirección en una intersección. */
export const DIRECTION_PRIORITY: readonly Direction[] = ['up', 'left', 'down', 'right'];

export type GhostId = 'blinky' | 'pinky' | 'inky' | 'clyde';

export type GhostMode =
  | 'house' // esperando dentro de la casa
  | 'exiting' // saliendo por la puerta
  | 'scatter' // dispersión hacia su esquina
  | 'chase' // persecución según su personalidad
  | 'frightened' // asustado (comestible)
  | 'eyes' // ojos de vuelta a casa
  | 'entering'; // entrando de nuevo en la casa

export type GlobalMode = 'scatter' | 'chase';

export type GameStatus =
  | 'ready' // cuenta atrás inicial
  | 'playing'
  | 'paused'
  | 'dying' // animación de muerte
  | 'levelComplete'
  | 'gameOver';

export type GameEvent =
  | 'pellet'
  | 'powerPellet'
  | 'ghostEaten'
  | 'fruit'
  | 'death'
  | 'extraLife'
  | 'levelComplete'
  | 'gameOver';

export interface Ghost {
  readonly id: GhostId;
  pos: Vec;
  dir: Direction;
  mode: GhostMode;
  /** Segundo (tiempo de nivel) en el que sale de la casa. */
  readonly releaseAt: number;
  /** Debe invertir su dirección en el siguiente centro de casilla. */
  mustReverse: boolean;
}

export interface Pac {
  pos: Vec;
  dir: Direction;
  desiredDir: Direction;
  /** Fase de la animación de la boca (solo visual). */
  mouthPhase: number;
  moving: boolean;
}

export interface ScorePopup {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly expiresAt: number;
}

export interface GameState {
  status: GameStatus;
  /** Tiempo total de partida (s). */
  time: number;
  /** Tiempo dentro del nivel actual (s), para salidas y modos. */
  levelTime: number;
  level: number;
  score: number;
  lives: number;
  extraLifeAwarded: boolean;
  pellets: Set<string>;
  powerPellets: Set<string>;
  pelletsEaten: number;
  pac: Pac;
  ghosts: Ghost[];
  globalMode: GlobalMode;
  modeIndex: number;
  modeEndsAt: number;
  frightenedUntil: number;
  frightenedChain: number;
  fruit: { readonly expiresAt: number } | null;
  fruitSpawned: number;
  popups: ScorePopup[];
  /** Marca de tiempo en la que termina el estado transitorio actual. */
  statusEndsAt: number;
  events: GameEvent[];
}

/** Resumen reactivo que consume la interfaz (se actualiza solo cuando cambia). */
export interface HudState {
  readonly score: number;
  readonly highScore: number;
  readonly lives: number;
  readonly level: number;
  readonly status: GameStatus;
  readonly pelletsLeft: number;
}
