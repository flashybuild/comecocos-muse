import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';

import type { Direction } from '../models/game.models';
import { drawGame } from '../rendering/renderer';
import { GameStore } from '../services/game-store';

const KEY_DIRECTIONS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right',
};

@Component({
  selector: 'app-game-canvas',
  templateUrl: './game-canvas.html',
  styleUrl: './game-canvas.css',
  host: {
    '(window:keydown)': 'onKeydown($event)',
    '(window:blur)': 'onBlur()',
  },
})
export class GameCanvas {
  private readonly store = inject(GameStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private swipeStart: { x: number; y: number } | null = null;

  constructor() {
    afterNextRender(() => this.startRenderLoop());
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const dir = KEY_DIRECTIONS[event.key];
    if (dir) {
      event.preventDefault();
      this.store.setDirection(dir);
      return;
    }
    if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
      this.store.togglePause();
    } else if (event.key === 'm' || event.key === 'M') {
      this.store.toggleMute();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.store.togglePause();
    }
  }

  protected onBlur(): void {
    this.store.pauseIfPlaying();
  }

  protected onPointerDown(event: PointerEvent): void {
    this.swipeStart = { x: event.clientX, y: event.clientY };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected onPointerUp(event: PointerEvent): void {
    if (!this.swipeStart) {
      return;
    }
    const dx = event.clientX - this.swipeStart.x;
    const dy = event.clientY - this.swipeStart.y;
    this.swipeStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) {
      // Toque simple: empezar o reanudar.
      this.store.togglePause();
      return;
    }
    this.store.setDirection(
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up',
    );
  }

  private startRenderLoop(): void {
    const canvas = this.canvasRef().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    let view = { width: 0, height: 0 };
    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || (width === view.width && height === view.height)) {
        return;
      }
      view = { width, height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    let raf = 0;
    let last = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      this.store.frame(dt);
      if (view.width > 0) {
        drawGame(ctx, this.store.gameState, view.width, view.height, now / 1000);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    });
  }
}
