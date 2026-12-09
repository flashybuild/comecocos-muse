import { Component, computed, inject } from '@angular/core';

import type { Direction } from './models/game.models';
import { GameCanvas } from './components/game-canvas';
import { Hud } from './components/hud';
import { TouchControls } from './components/touch-controls';
import { GameStore } from './services/game-store';

@Component({
  selector: 'app-game-page',
  imports: [GameCanvas, Hud, TouchControls],
  templateUrl: './game-page.html',
  styleUrl: './game-page.css',
})
export class GamePage {
  protected readonly store = inject(GameStore);

  protected readonly overlay = computed(() => {
    const hud = this.store.hud();
    if (!this.store.started()) {
      return { title: 'Comecocos', text: 'Pulsa Jugar o la tecla Enter' };
    }
    switch (hud.status) {
      case 'ready':
        return { title: '¡Preparado!', text: `Nivel ${hud.level}` };
      case 'paused':
        return { title: 'Pausa', text: 'Pulsa Seguir o la tecla P' };
      case 'levelComplete':
        return { title: '¡Nivel completado!', text: `Siguiente: nivel ${hud.level + 1}` };
      case 'gameOver':
        return { title: 'Fin de la partida', text: `Puntuación: ${hud.score}` };
      default:
        return null;
    }
  });

  protected readonly primaryLabel = computed(() => {
    if (!this.store.started()) {
      return 'Jugar';
    }
    switch (this.store.hud().status) {
      case 'playing':
        return 'Pausa';
      case 'paused':
        return 'Seguir';
      case 'gameOver':
        return 'Jugar otra vez';
      default:
        return 'Jugar';
    }
  });

  protected readonly statusMessage = computed(() => {
    const hud = this.store.hud();
    if (!this.store.started()) {
      return 'Partida sin empezar.';
    }
    return `Puntuación ${hud.score}, nivel ${hud.level}, ${hud.lives} vidas, ${hud.pelletsLeft} puntos restantes.`;
  });

  protected onDirection(dir: Direction): void {
    this.store.setDirection(dir);
  }
}
