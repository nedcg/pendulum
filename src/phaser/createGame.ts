import * as Phaser from 'phaser';
import { VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from '../game/config';
import { PlayScene } from './scenes/PlayScene';
import { TitleScene } from './scenes/TitleScene';

export function createGame(parent: string | HTMLElement): Phaser.Game {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    width: VIEWPORT_WIDTH,
    height: VIEWPORT_HEIGHT,
    backgroundColor: '#11100e',
    render: {
      antialias: true,
      roundPixels: true,
    },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: VIEWPORT_WIDTH,
      height: VIEWPORT_HEIGHT,
    },
    input: {
      activePointers: 4,
    },
    scene: [TitleScene, PlayScene],
  };

  const game = new Phaser.Game(config);

  if (typeof window !== 'undefined') {
    const handleRefresh = (): void => {
      game.scale.refresh();
    };
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', handleRefresh);
    window.addEventListener('orientationchange', handleRefresh);
    game.events.once(Phaser.Core.Events.DESTROY, () => {
      visualViewport?.removeEventListener('resize', handleRefresh);
      window.removeEventListener('orientationchange', handleRefresh);
    });
  }

  return game;
}
