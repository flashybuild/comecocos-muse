import { Component } from '@angular/core';

import { GamePage } from './game/game-page';

@Component({
  imports: [GamePage],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {}
