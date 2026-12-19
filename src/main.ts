import './style.css';
import { Game } from './Game';

const container = document.getElementById('game-container');
if (!container) {
  throw new Error('Missing #game-container element');
}

const game = new Game(container);
void game.init();
