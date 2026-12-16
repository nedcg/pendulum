import './style.css';
import * as Phaser from 'phaser';
import { loadSavedLocale } from './game/storage';
import { i18n } from './i18n/i18n';
import { createGame } from './phaser/createGame';
import { OrientationGuard } from './ui/orientationGuard';

void i18n.init(loadSavedLocale());
const game = createGame('app');
const orientationGuard = new OrientationGuard({
  onActiveChange: (active) => {
    game.events.emit('orientation-prompt', active);
    if (!active) {
      game.scale.refresh();
    }
  },
});

game.events.once(Phaser.Core.Events.DESTROY, () => {
  orientationGuard.destroy();
});
