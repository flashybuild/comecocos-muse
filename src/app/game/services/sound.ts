import { Service, signal } from '@angular/core';

import type { GameEvent } from '../models/game.models';

const MUTED_KEY = 'comecocos-muse:muted';

/**
 * Efectos de sonido con WebAudio: sin ficheros de audio.
 * El contexto se crea/reanuda tras un gesto del usuario (requisito del navegador).
 */
@Service()
export class SoundService {
  private context: AudioContext | null = null;
  private wakaFlip = false;

  readonly muted = signal(readMutedPreference());

  toggleMute(): void {
    this.muted.update((value) => !value);
    try {
      localStorage.setItem(MUTED_KEY, this.muted() ? '1' : '0');
    } catch {
      // El almacenamiento puede no estar disponible; el juego sigue sin persistencia.
    }
  }

  /** Llamar desde un gesto del usuario para desbloquear el audio. */
  unlock(): void {
    this.ensureContext();
  }

  play(event: GameEvent): void {
    if (this.muted()) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    switch (event) {
      case 'pellet':
        this.wakaFlip = !this.wakaFlip;
        this.tone(this.wakaFlip ? 520 : 380, 0.05, 'square', 0, this.wakaFlip ? 300 : 520);
        break;
      case 'powerPellet':
        this.tone(180, 0.22, 'sawtooth', 0, 640);
        break;
      case 'ghostEaten':
        [300, 450, 600, 900].forEach((freq, i) => this.tone(freq, 0.09, 'square', i * 0.07));
        break;
      case 'fruit':
        this.tone(700, 0.09, 'sine', 0);
        this.tone(1050, 0.14, 'sine', 0.09);
        break;
      case 'death':
        this.tone(600, 0.7, 'sawtooth', 0, 70);
        break;
      case 'extraLife':
        [500, 650, 800, 1000].forEach((freq, i) => this.tone(freq, 0.1, 'sine', i * 0.09));
        break;
      case 'levelComplete':
        [523, 659, 784, 1046].forEach((freq, i) => this.tone(freq, 0.12, 'triangle', i * 0.1));
        break;
      case 'gameOver':
        [400, 320, 240, 160].forEach((freq, i) => this.tone(freq, 0.16, 'triangle', i * 0.14));
        break;
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined') {
      return null;
    }
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') {
      void this.context.resume();
    }
    return this.context;
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    delay: number,
    slideTo?: number,
  ): void {
    const ctx = this.context;
    if (!ctx) {
      return;
    }
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    }
    gain.gain.setValueAtTime(0.07, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
}

function readMutedPreference(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}
