import { Service, inject, signal } from '@angular/core';

import { decideBot, type BotDecision } from '../engine/bot';
import { createGame, setDirection, startGame, step, togglePause } from '../engine/engine';
import type { Direction, GameState, HudState } from '../models/game.models';
import { SoundService } from './sound';

const HIGH_SCORE_KEY = 'comecocos-muse:high-score';

/**
 * Puente entre el motor (mutable, a 60 fps) y Angular (signals).
 *
 * El estado de alta frecuencia vive fuera del grafo reactivo; solo se
 * publica un resumen `hud` cuando alguno de sus valores cambia. Así la
 * interfaz no se repinta en cada fotograma y el canvas dibuja libremente.
 */
@Service()
export class GameStore {
  private readonly sound = inject(SoundService);
  private readonly state: GameState = createGame();

  readonly started = signal(false);
  readonly muted = this.sound.muted;
  readonly hud = signal<HudState>(this.snapshot(readHighScore()));
  /** Piloto automático (modo depuración): el bot decide dentro del navegador. */
  readonly botEnabled = signal(false);
  /** Tiempo de la última decisión del bot, en milisegundos. */
  readonly botDecisionMs = signal(0);

  private lastBotDecision: BotDecision | null = null;

  /** Estado completo para el renderizador (solo lectura). */
  get gameState(): GameState {
    return this.state;
  }

  /** Última decisión del bot para el overlay de depuración. */
  get botDebug(): BotDecision | null {
    return this.botEnabled() ? this.lastBotDecision : null;
  }

  toggleBot(): void {
    this.botEnabled.update((value) => !value);
    if (!this.botEnabled()) {
      this.lastBotDecision = null;
    }
  }

  start(): void {
    this.sound.unlock();
    startGame(this.state);
    this.started.set(true);
    this.syncHud();
  }

  togglePause(): void {
    if (!this.started() || this.state.status === 'gameOver') {
      this.start();
      return;
    }
    togglePause(this.state);
    this.syncHud();
  }

  pauseIfPlaying(): void {
    if (this.state.status === 'playing') {
      togglePause(this.state);
      this.syncHud();
    }
  }

  setDirection(dir: Direction): void {
    this.sound.unlock();
    // Entrada manual: el jugador retoma el control y el piloto se apaga.
    if (this.botEnabled()) {
      this.toggleBot();
    }
    setDirection(this.state, dir);
  }

  toggleMute(): void {
    this.sound.toggleMute();
  }

  /** Avanza un fotograma. Lo llama el bucle de renderizado. */
  frame(dt: number): void {
    if (!this.started()) {
      return;
    }
    if (this.botEnabled() && this.state.status === 'playing') {
      const startedAt = performance.now();
      const decision = decideBot(this.state);
      const elapsed = performance.now() - startedAt;
      this.lastBotDecision = decision;
      setDirection(this.state, decision.direction);
      const rounded = Math.round(elapsed * 100) / 100;
      if (rounded !== this.botDecisionMs()) {
        this.botDecisionMs.set(rounded);
      }
    }
    step(this.state, dt);
    for (const event of this.state.events) {
      this.sound.play(event);
    }
    this.state.events = [];
    this.syncHud();
  }

  private snapshot(highScore: number): HudState {
    return {
      score: this.state.score,
      highScore: Math.max(highScore, this.state.score),
      lives: this.state.lives,
      level: this.state.level,
      status: this.state.status,
      pelletsLeft: this.state.pellets.size + this.state.powerPellets.size,
    };
  }

  private syncHud(): void {
    const current = this.hud();
    const next = this.snapshot(current.highScore);
    if (next.highScore !== current.highScore) {
      persistHighScore(next.highScore);
    }
    if (
      next.score !== current.score ||
      next.highScore !== current.highScore ||
      next.lives !== current.lives ||
      next.level !== current.level ||
      next.status !== current.status ||
      next.pelletsLeft !== current.pelletsLeft
    ) {
      this.hud.set(next);
    }
  }
}

function readHighScore(): number {
  try {
    const value = Number(localStorage.getItem(HIGH_SCORE_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function persistHighScore(value: number): void {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(value));
  } catch {
    // Sin almacenamiento disponible, el récord vive solo en memoria.
  }
}
