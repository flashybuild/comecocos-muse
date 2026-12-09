import { describe, expect, it } from 'vitest';

import { DIRECTION_VECTORS, type GameState } from '../models/game.models';
import { decideBot } from './bot';
import { createGame } from './engine';
import { isWalkable } from './maze';

function playingState(): GameState {
  const state = createGame();
  state.status = 'playing';
  return state;
}

function ghost(state: GameState, id: string) {
  const found = state.ghosts.find((g) => g.id === id);
  if (!found) {
    throw new Error(`fantasma no encontrado: ${id}`);
  }
  return found;
}

describe('decideBot', () => {
  it('nunca elige una dirección hacia un muro', () => {
    const state = playingState();
    const decision = decideBot(state);
    const vec = DIRECTION_VECTORS[decision.direction];
    const next = { x: Math.round(state.pac.pos.x) + vec.x, y: Math.round(state.pac.pos.y) + vec.y };
    expect(isWalkable(next.x, next.y)).toBe(true);
  });

  it('huye de un fantasma que viene de frente por el pasillo', () => {
    const state = playingState();
    state.pac.pos = { x: 8, y: 16 };
    const blinky = ghost(state, 'blinky');
    blinky.pos = { x: 8, y: 14 };
    blinky.dir = 'down';
    blinky.mode = 'chase';
    const decision = decideBot(state);
    expect(decision.direction).not.toBe('up');
    expect(decision.path.some((t) => t.x === 8 && t.y === 15)).toBe(false);
  });

  it('no entra en la casilla pegada a un fantasma aunque tenga un punto', () => {
    const state = playingState();
    state.pac.pos = { x: 1, y: 4 };
    const blinky = ghost(state, 'blinky');
    blinky.pos = { x: 3, y: 4 };
    blinky.dir = 'left';
    blinky.mode = 'chase';
    const decision = decideBot(state);
    expect(decision.direction).not.toBe('right');
  });

  it('caza un fantasma asustado cercano con tiempo de sobra', () => {
    const state = playingState();
    state.pac.pos = { x: 9, y: 16 };
    state.levelTime = 10;
    state.frightenedUntil = 16;
    const blinky = ghost(state, 'blinky');
    blinky.pos = { x: 11, y: 16 };
    blinky.mode = 'frightened';
    const decision = decideBot(state);
    expect(decision.direction).toBe('right');
    expect(decision.target).toEqual({ x: 11, y: 16 });
  });

  it('no caza un fantasma asustado si el modo asustado está a punto de acabar', () => {
    const state = playingState();
    state.pac.pos = { x: 9, y: 16 };
    state.levelTime = 10;
    state.frightenedUntil = 10.4;
    const blinky = ghost(state, 'blinky');
    blinky.pos = { x: 11, y: 16 };
    blinky.mode = 'frightened';
    const decision = decideBot(state);
    expect(decision.target).not.toEqual({ x: 11, y: 16 });
  });

  it('en modo supervivencia no caza un fantasma asustado lejano', () => {
    const state = playingState();
    state.pac.pos = { x: 9, y: 16 };
    state.levelTime = 10;
    state.frightenedUntil = 16;
    const blinky = ghost(state, 'blinky');
    blinky.pos = { x: 1, y: 16 };
    blinky.mode = 'frightened';
    const decision = decideBot(state);
    expect(decision.target).not.toEqual({ x: 1, y: 16 });
  });

  it('la ruta empieza en una casilla vecina transitable y llega al objetivo', () => {
    const state = playingState();
    const decision = decideBot(state);
    expect(decision.target).not.toBeNull();
    expect(decision.path.length).toBeGreaterThan(0);
    const last = decision.path[decision.path.length - 1];
    expect(last).toEqual(decision.target);
    for (const tile of decision.path) {
      expect(isWalkable(tile.x, tile.y)).toBe(true);
    }
  });

  it('marca como peligrosas las casillas cercanas a un fantasma en persecución', () => {
    const state = playingState();
    const blinky = ghost(state, 'blinky');
    blinky.pos = { x: 8, y: 14 };
    blinky.mode = 'chase';
    const decision = decideBot(state);
    expect(decision.dangerTiles.some((t) => t.x === 8 && t.y === 14)).toBe(true);
    expect(decision.dangerTiles.some((t) => t.x === 8 && t.y === 15)).toBe(true);
  });
});
