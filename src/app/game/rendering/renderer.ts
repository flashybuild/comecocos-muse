import type { BotDecision } from '../engine/bot';
import { DEATH_TIME } from '../engine/engine';
import { COLS, DOOR_TILE, FRUIT_TILE, MAZE_ROWS, ROWS, tileAt } from '../engine/maze';
import {
  DIRECTION_VECTORS,
  type Direction,
  type GameState,
  type Ghost,
  type GhostId,
} from '../models/game.models';

/**
 * Dibujo del tablero en canvas 2D. Funciones puras de dibujo:
 * reciben el estado y pintan; no guardan estado propio.
 * Las coordenadas del contexto ya vienen escaladas por devicePixelRatio.
 */

export const GHOST_COLORS: Readonly<Record<GhostId, string>> = {
  blinky: '#ff2b2b',
  pinky: '#ff9de2',
  inky: '#00e5ff',
  clyde: '#ffb347',
};

const DIRECTION_ANGLES: Readonly<Record<Direction, number>> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

export function drawGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  width: number,
  height: number,
  nowSeconds: number,
  botDebug: BotDecision | null = null,
  botDecisionMs = 0,
): void {
  const tile = width / COLS;
  ctx.fillStyle = '#050514';
  ctx.fillRect(0, 0, width, height);
  drawMaze(ctx, tile);
  drawPellets(ctx, state, tile, nowSeconds);
  if (botDebug !== null) {
    drawBotDebug(ctx, state, botDebug, tile, botDecisionMs);
  }
  if (state.fruit !== null) {
    drawFruit(ctx, tile, state, nowSeconds);
  }
  for (const ghost of state.ghosts) {
    drawGhost(ctx, state, ghost, tile, nowSeconds);
  }
  drawPac(ctx, state, tile);
  drawPopups(ctx, state, tile);
}

function center(tile: number, x: number, y: number): { cx: number; cy: number } {
  return { cx: (x + 0.5) * tile, cy: (y + 0.5) * tile };
}

/** Overlay del piloto automático: peligro, ruta elegida, objetivo y coste. */
function drawBotDebug(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  debug: BotDecision,
  tile: number,
  decisionMs: number,
): void {
  ctx.fillStyle = 'rgba(255, 43, 43, 0.20)';
  for (const danger of debug.dangerTiles) {
    ctx.fillRect(danger.x * tile, danger.y * tile, tile, tile);
  }
  if (debug.path.length > 0) {
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.9)';
    ctx.lineWidth = tile * 0.12;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const start = center(tile, state.pac.pos.x, state.pac.pos.y);
    ctx.moveTo(start.cx, start.cy);
    for (const step of debug.path) {
      const point = center(tile, step.x, step.y);
      ctx.lineTo(point.cx, point.cy);
    }
    ctx.stroke();
  }
  if (debug.target !== null) {
    const target = center(tile, debug.target.x, debug.target.y);
    ctx.strokeStyle = '#7df9ff';
    ctx.lineWidth = tile * 0.09;
    ctx.beginPath();
    ctx.arc(target.cx, target.cy, tile * 0.34, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.font = `700 ${Math.round(tile * 0.4)}px ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7df9ff';
  ctx.fillText(`BOT ${decisionMs.toFixed(2)} ms`, tile * 0.3, tile * 0.62);
}

function drawMaze(ctx: CanvasRenderingContext2D, tile: number): void {
  // Relleno interior de los muros para dar profundidad.
  ctx.fillStyle = 'rgba(12, 18, 64, 0.65)';
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (MAZE_ROWS[y][x] === '#') {
        ctx.fillRect(x * tile, y * tile, tile, tile);
      }
    }
  }
  // Contorno neón: línea en cada borde que da a una casilla transitable.
  const passes: readonly { width: number; color: string }[] = [
    { width: tile * 0.18, color: 'rgba(47, 75, 255, 0.30)' },
    { width: tile * 0.07, color: '#4d6bff' },
  ];
  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = pass.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (MAZE_ROWS[y][x] !== '#') {
          continue;
        }
        const left = x * tile;
        const top = y * tile;
        if (tileAt(x, y - 1) !== '#') {
          ctx.moveTo(left, top + tile * 0.12);
          ctx.lineTo(left + tile, top + tile * 0.12);
        }
        if (tileAt(x, y + 1) !== '#') {
          ctx.moveTo(left, top + tile * 0.88);
          ctx.lineTo(left + tile, top + tile * 0.88);
        }
        if (tileAt(x - 1, y) !== '#') {
          ctx.moveTo(left + tile * 0.12, top);
          ctx.lineTo(left + tile * 0.12, top + tile);
        }
        if (tileAt(x + 1, y) !== '#') {
          ctx.moveTo(left + tile * 0.88, top);
          ctx.lineTo(left + tile * 0.88, top + tile);
        }
      }
    }
    ctx.stroke();
  }
  // Puerta de la casa de los fantasmas.
  ctx.strokeStyle = '#ff9de2';
  ctx.lineWidth = tile * 0.12;
  ctx.beginPath();
  ctx.moveTo(DOOR_TILE.x * tile, (DOOR_TILE.y + 0.5) * tile);
  ctx.lineTo((DOOR_TILE.x + 1) * tile, (DOOR_TILE.y + 0.5) * tile);
  ctx.stroke();
}

function drawPellets(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  tile: number,
  nowSeconds: number,
): void {
  ctx.fillStyle = '#ffcf9e';
  for (const key of state.pellets) {
    const [x, y] = key.split(',').map(Number);
    const { cx, cy } = center(tile, x, y);
    ctx.beginPath();
    ctx.arc(cx, cy, tile * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffe3b3';
  const radius = tile * (0.24 + 0.05 * Math.sin(nowSeconds * 6));
  for (const key of state.powerPellets) {
    const [x, y] = key.split(',').map(Number);
    const { cx, cy } = center(tile, x, y);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFruit(
  ctx: CanvasRenderingContext2D,
  tile: number,
  state: GameState,
  nowSeconds: number,
): void {
  const remaining = (state.fruit?.expiresAt ?? 0) - state.levelTime;
  if (remaining < 2 && Math.floor(nowSeconds * 5) % 2 === 0) {
    return;
  }
  const { cx, cy } = center(tile, FRUIT_TILE.x, FRUIT_TILE.y);
  ctx.strokeStyle = '#3ddc84';
  ctx.lineWidth = tile * 0.07;
  ctx.beginPath();
  ctx.moveTo(cx - tile * 0.14, cy + tile * 0.02);
  ctx.quadraticCurveTo(cx, cy - tile * 0.34, cx + tile * 0.2, cy - tile * 0.38);
  ctx.moveTo(cx + tile * 0.16, cy + tile * 0.1);
  ctx.quadraticCurveTo(cx + tile * 0.18, cy - tile * 0.2, cx + tile * 0.2, cy - tile * 0.38);
  ctx.stroke();
  ctx.fillStyle = '#ff2b4e';
  ctx.beginPath();
  ctx.arc(cx - tile * 0.16, cy + tile * 0.16, tile * 0.17, 0, Math.PI * 2);
  ctx.arc(cx + tile * 0.18, cy + tile * 0.24, tile * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(cx - tile * 0.21, cy + tile * 0.1, tile * 0.05, 0, Math.PI * 2);
  ctx.fill();
}

function drawPac(ctx: CanvasRenderingContext2D, state: GameState, tile: number): void {
  const { cx, cy } = center(tile, state.pac.pos.x, state.pac.pos.y);
  const radius = tile * 0.42;
  ctx.fillStyle = '#ffe600';
  if (state.status === 'dying') {
    const progress = 1 - Math.max(0, state.statusEndsAt - state.time) / DEATH_TIME;
    if (progress > 0.82) {
      drawDeathBurst(ctx, cx, cy, tile, progress);
      return;
    }
    const mouth = progress * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, -Math.PI / 2 + mouth, -Math.PI / 2 - mouth + Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    return;
  }
  const base = DIRECTION_ANGLES[state.pac.dir];
  const mouth = 0.1 + 0.24 * Math.abs(Math.sin(state.pac.mouthPhase));
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, radius, base + mouth, base + Math.PI * 2 - mouth);
  ctx.closePath();
  ctx.fill();
}

function drawDeathBurst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tile: number,
  progress: number,
): void {
  ctx.strokeStyle = '#ffe600';
  ctx.lineWidth = tile * 0.06;
  ctx.lineCap = 'round';
  const length = tile * (0.2 + progress * 0.3);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    ctx.moveTo(cx + Math.cos(angle) * tile * 0.08, cy + Math.sin(angle) * tile * 0.08);
    ctx.lineTo(cx + Math.cos(angle) * length, cy + Math.sin(angle) * length);
  }
  ctx.stroke();
}

function drawGhost(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  ghost: Ghost,
  tile: number,
  nowSeconds: number,
): void {
  if (state.status === 'dying') {
    return;
  }
  const index = state.ghosts.indexOf(ghost);
  const bob = ghost.mode === 'house' ? Math.sin(nowSeconds * 4 + index * 1.3) * tile * 0.06 : 0;
  const { cx, cy } = center(tile, ghost.pos.x, ghost.pos.y);
  const y = cy + bob;
  const w = tile * 0.84;
  const h = tile * 0.84;
  const left = cx - w / 2;
  const top = y - h / 2;
  const frightened = ghost.mode === 'frightened';
  const eyesOnly = ghost.mode === 'eyes' || ghost.mode === 'entering';

  if (!eyesOnly) {
    const flashing =
      frightened &&
      state.frightenedUntil - state.levelTime < 2 &&
      Math.floor(nowSeconds * 5) % 2 === 0;
    ctx.fillStyle = frightened ? (flashing ? '#f4f6ff' : '#2438ff') : GHOST_COLORS[ghost.id];
    ctx.beginPath();
    ctx.arc(cx, top + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(left + w, top + h);
    const teeth = 4;
    const wave = Math.floor(nowSeconds * 8) % 2 === 0 ? 0 : 1;
    for (let i = 0; i < teeth; i++) {
      const x1 = left + w - (w / teeth) * i;
      const xMid = x1 - w / teeth / 2;
      const x2 = x1 - w / teeth;
      const lift = (i + wave) % 2 === 0 ? h * 0.14 : h * 0.04;
      ctx.lineTo(xMid, top + h - lift);
      ctx.lineTo(x2, top + h);
    }
    ctx.closePath();
    ctx.fill();
  }

  if (frightened) {
    drawFrightenedFace(ctx, cx, y, tile, state.frightenedUntil - state.levelTime < 2);
    return;
  }
  drawGhostEyes(ctx, cx, y, tile, ghost.dir);
}

function drawGhostEyes(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tile: number,
  dir: Direction,
): void {
  const vec = DIRECTION_VECTORS[dir];
  for (const side of [-1, 1]) {
    const ex = cx + side * tile * 0.16 + vec.x * tile * 0.05;
    const ey = cy - tile * 0.1 + vec.y * tile * 0.05;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, tile * 0.11, tile * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2438ff';
    ctx.beginPath();
    ctx.arc(ex + vec.x * tile * 0.06, ey + vec.y * tile * 0.06, tile * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFrightenedFace(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tile: number,
  flashingSoon: boolean,
): void {
  ctx.fillStyle = flashingSoon ? '#ff2b2b' : '#ffd9a0';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * tile * 0.15, cy - tile * 0.1, tile * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = flashingSoon ? '#ff2b2b' : '#ffd9a0';
  ctx.lineWidth = tile * 0.05;
  ctx.beginPath();
  const mouthY = cy + tile * 0.16;
  ctx.moveTo(cx - tile * 0.24, mouthY);
  for (let i = 0; i < 4; i++) {
    ctx.lineTo(cx - tile * 0.24 + tile * 0.12 * (i + 0.5), mouthY - tile * 0.07);
    ctx.lineTo(cx - tile * 0.24 + tile * 0.12 * (i + 1), mouthY);
  }
  ctx.stroke();
}

function drawPopups(ctx: CanvasRenderingContext2D, state: GameState, tile: number): void {
  ctx.font = `700 ${Math.round(tile * 0.42)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  for (const popup of state.popups) {
    const remaining = popup.expiresAt - state.time;
    const { cx, cy } = center(tile, popup.x, popup.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, remaining));
    ctx.fillStyle = '#7df9ff';
    ctx.fillText(popup.text, cx, cy - tile * (0.4 + (1.1 - remaining) * 0.3));
  }
  ctx.globalAlpha = 1;
}
