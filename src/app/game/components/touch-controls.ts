import { Component, output } from '@angular/core';

import type { Direction } from '../models/game.models';

@Component({
  selector: 'app-touch-controls',
  templateUrl: './touch-controls.html',
  styleUrl: './touch-controls.css',
})
export class TouchControls {
  readonly direction = output<Direction>();

  protected press(dir: Direction, event: PointerEvent): void {
    event.preventDefault();
    this.direction.emit(dir);
  }
}
