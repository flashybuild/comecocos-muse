import { Component, computed, input } from '@angular/core';

import type { HudState } from '../models/game.models';

@Component({
  selector: 'app-hud',
  templateUrl: './hud.html',
  styleUrl: './hud.css',
})
export class Hud {
  readonly hud = input.required<HudState>();

  protected readonly livesList = computed(() =>
    Array.from({ length: Math.min(this.hud().lives, 5) }, (_, i) => i),
  );
}
