import { describe, expect, it } from 'vitest';

import type { GameState } from '../models/game.models';
import {
  DEATH_TIME,
  LEVEL_COMPLETE_TIME,
  chaseTarget,
  chooseGhostDirection,
  createGame,
  isFrightenedActive,
  setDirection,
  step,
} from './engine';
import { FRUIT_TILE, PAC_SPAWN, isWalkable, parseMaze, tileKey } from './maze';

/** Partida en curso con los fantasmas aparcados en la casa para aislar cada prueba. */
function playingState(): GameState {
  const state = createGame();
  state.status = 'playing';
  for (const ghost of state.ghosts) {
    ghost.mode = 'house';
    ghost.pos = { x: 9, y: 10 };
  }
  return state;
}

describe('laberinto', () => {
  it('tiene 175 puntos y 4 puntos de energía', () => {
    const { pellets, powerPellets } = parseMaze();
    expect(pellets.size).toBe(175);
    expect(powerPellets.size).toBe(4);
  });

  it('todos los puntos son alcanzables desde la salida del comecocos', () => {
    const { pellets, powerPellets } = parseMaze();
    const seen = new Set<string>([tileKey(PAC_SPAWN.x, PAC_SPAWN.y)]);
    const queue = [{ ...PAC_SPAWN }];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) {
        break;
      }
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        let nx = current.x + dx;
        const ny = current.y + dy;
        if (ny === 10 && nx < -1) {
          nx = 19;
        }
        if (ny === 10 && nx > 19) {
          nx = -1;
        }
        const key = tileKey(nx, ny);
        if (!seen.has(key) && isWalkable(nx, ny)) {
          seen.add(key);
          queue.push({ x: nx, y: ny });
        }
      }
    }
    for (const key of [...pellets, ...powerPellets]) {
      expect(seen.has(key), `punto inalcanzable en ${key}`).toBe(true);
    }
  });
});

describe('movimiento del comecocos', () => {
  it('se detiene ante un muro', () => {
    const state = playingState();
    state.pac.pos = { x: 1, y: 1 };
    state.pac.dir = 'up';
    state.pac.desiredDir = 'up';
    step(state, 0.1);
    expect(state.pac.pos.y).toBe(1);
    expect(state.pac.moving).toBe(false);
  });

  it('gira en una intersección cuando la dirección deseada es transitable', () => {
    const state = playingState();
    state.pac.pos = { x: 4, y: 16 };
    state.pac.dir = 'left';
    state.pac.desiredDir = 'up';
    step(state, 0.05);
    expect(state.pac.dir).toBe('up');
    expect(state.pac.pos.y).toBeLessThan(16);
  });

  it('invierte la dirección al instante sin esperar a una intersección', () => {
    const state = playingState();
    state.pac.dir = 'right';
    setDirection(state, 'left');
    expect(state.pac.dir).toBe('left');
  });

  it('cruza el túnel y reaparece por el otro lado', () => {
    const state = playingState();
    state.pac.pos = { x: 0, y: 10 };
    state.pac.dir = 'left';
    state.pac.desiredDir = 'left';
    step(state, 0.2);
    expect(state.pac.pos.x).toBeGreaterThan(18);
  });

  it('come un punto y suma 10', () => {
    const state = playingState();
    state.pac.pos = { x: 2, y: 1 };
    state.pac.dir = 'right';
    state.pac.desiredDir = 'right';
    step(state, 0.01);
    expect(state.score).toBe(10);
    expect(state.pelletsEaten).toBe(1);
    expect(state.events).toContain('pellet');
  });
});

describe('puntos de energía y fantasmas asustados', () => {
  it('activa el modo asustado y pone a los fantasmas en fuga', () => {
    const state = playingState();
    const blinky = state.ghosts[0];
    blinky.mode = 'chase';
    blinky.pos = { x: 17, y: 1 };
    state.pac.pos = { x: 1, y: 3 };
    state.pac.dir = 'right';
    state.pac.desiredDir = 'right';
    step(state, 0.01);
    expect(state.score).toBe(50);
    expect(isFrightenedActive(state)).toBe(true);
    expect(blinky.mode).toBe('frightened');
  });

  it('comer fantasmas suma 200 y luego 400 en la misma racha', () => {
    const state = playingState();
    state.pellets = new Set(['1,1']);
    state.powerPellets.clear();
    state.frightenedUntil = 5;
    const [blinky, pinky] = state.ghosts;
    blinky.mode = 'frightened';
    blinky.pos = { ...state.pac.pos };
    step(state, 0.01, () => 0);
    expect(state.score).toBe(200);
    expect(blinky.mode).toBe('eyes');

    pinky.mode = 'frightened';
    pinky.pos = { ...state.pac.pos };
    step(state, 0.01, () => 0);
    expect(state.score).toBe(600);
    expect(pinky.mode).toBe('eyes');
  });

  it('los ojos vuelven a la casa y el fantasma revive', () => {
    const state = playingState();
    const blinky = state.ghosts[0];
    blinky.mode = 'eyes';
    blinky.pos = { x: 9, y: 8 };
    step(state, 0.01);
    expect(blinky.mode).toBe('entering');
    step(state, 0.6);
    expect(blinky.mode).toBe('exiting');
  });

  it('los ojos que llegan a la puerta a mitad de frame entran y reviven', () => {
    const state = playingState();
    state.pellets = new Set(['1,1', '17,1']);
    state.powerPellets.clear();
    // Los demás fantasmas se quedan como ojos dentro de la casa (sin salidas
    // transitables se quedan quietos): si salieran podrían atrapar al
    // comecocos y el reinicio de posiciones falsearía la prueba.
    for (const ghost of state.ghosts.slice(1)) {
      ghost.mode = 'eyes';
    }
    const blinky = state.ghosts[0];
    blinky.mode = 'eyes';
    blinky.pos = { x: 7, y: 8 };
    blinky.dir = 'right';
    // A velocidad real de juego (60 fps) los ojos cruzan el centro de la
    // puerta a mitad de frame: deben detenerse ahí y entrar a la primera,
    // no orbitar la casa hasta que un frame acabe justo en el centro.
    // Llegar a la puerta lleva ~0,2 s; en 1 s ya deben estar entrando.
    for (let frame = 0; frame < 60; frame += 1) {
      step(state, 1 / 60, () => 0);
    }
    expect(['entering', 'exiting', 'scatter', 'chase']).toContain(blinky.mode);
  });
});

describe('objetivos de persecución', () => {
  it('Blinky apunta directamente al comecocos', () => {
    expect(chaseTarget('blinky', { x: 5, y: 5 }, 'right', { x: 0, y: 0 }, { x: 0, y: 0 })).toEqual({
      x: 5,
      y: 5,
    });
  });

  it('Pinky apunta 4 casillas por delante, con el desbordamiento clásico hacia arriba', () => {
    expect(chaseTarget('pinky', { x: 10, y: 10 }, 'right', { x: 0, y: 0 }, { x: 0, y: 0 })).toEqual(
      {
        x: 14,
        y: 10,
      },
    );
    expect(chaseTarget('pinky', { x: 10, y: 10 }, 'up', { x: 0, y: 0 }, { x: 0, y: 0 })).toEqual({
      x: 6,
      y: 6,
    });
  });

  it('Inky duplica el vector desde Blinky hasta 2 casillas por delante del comecocos', () => {
    expect(chaseTarget('inky', { x: 10, y: 10 }, 'right', { x: 8, y: 10 }, { x: 0, y: 0 })).toEqual(
      {
        x: 16,
        y: 10,
      },
    );
  });

  it('Clyde persigue de lejos y se retira a su esquina de cerca', () => {
    expect(chaseTarget('clyde', { x: 10, y: 10 }, 'right', { x: 0, y: 0 }, { x: 1, y: 1 })).toEqual(
      {
        x: 10,
        y: 10,
      },
    );
    expect(
      chaseTarget('clyde', { x: 10, y: 10 }, 'right', { x: 0, y: 0 }, { x: 9, y: 10 }),
    ).toEqual({
      x: 1,
      y: 20,
    });
  });

  it('en una intersección nunca elige la dirección contraria ni un muro', () => {
    const state = playingState();
    const blinky = state.ghosts[0];
    blinky.pos = { x: 9, y: 8 };
    blinky.dir = 'left';
    // Hacia arriba y hacia abajo hay muro/puerta; desempate clásico: izquierda antes que derecha.
    expect(chooseGhostDirection(blinky, { x: 9, y: 1 })).toBe('left');
  });
});

describe('partida completa', () => {
  it('morir resta una vida y reinicia las posiciones', () => {
    const state = playingState();
    state.pellets = new Set(['1,1']);
    state.powerPellets.clear();
    const blinky = state.ghosts[0];
    blinky.mode = 'chase';
    blinky.pos = { ...state.pac.pos };
    step(state, 0.01, () => 0);
    expect(state.status).toBe('dying');
    step(state, DEATH_TIME + 0.1);
    expect(state.lives).toBe(2);
    expect(state.status).toBe('ready');
    expect(state.pac.pos).toEqual(PAC_SPAWN);
  });

  it('completar el nivel pasa al siguiente y repone los puntos', () => {
    const state = playingState();
    state.pellets = new Set([tileKey(PAC_SPAWN.x, PAC_SPAWN.y)]);
    state.powerPellets.clear();
    step(state, 0.01);
    expect(state.status).toBe('levelComplete');
    step(state, LEVEL_COMPLETE_TIME + 0.1);
    expect(state.level).toBe(2);
    expect(state.status).toBe('ready');
    expect(state.pellets.size).toBe(175);
    expect(state.powerPellets.size).toBe(4);
  });

  it('la fruta aparece al comer 60 puntos y suma 100 en el nivel 1', () => {
    const state = playingState();
    state.pelletsEaten = 59;
    state.pellets = new Set(['1,1', tileKey(PAC_SPAWN.x, PAC_SPAWN.y)]);
    state.powerPellets.clear();
    step(state, 0.01);
    expect(state.fruit).not.toBeNull();
    state.pac.pos = { ...FRUIT_TILE };
    step(state, 0.01);
    expect(state.score).toBe(110);
    expect(state.fruit).toBeNull();
  });

  it('otorga una vida extra al llegar a 10.000 puntos', () => {
    const state = playingState();
    state.score = 9990;
    state.pellets = new Set(['1,1', tileKey(PAC_SPAWN.x, PAC_SPAWN.y)]);
    state.powerPellets.clear();
    step(state, 0.01);
    expect(state.score).toBe(10_000);
    expect(state.lives).toBe(4);
  });

  it('el modo global pasa de dispersión a persecución según el horario', () => {
    const state = playingState();
    state.levelTime = 6.99;
    step(state, 0.02);
    expect(state.globalMode).toBe('chase');
  });
});
