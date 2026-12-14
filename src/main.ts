import './style.css';
import { loadOptions } from './game/storage';
import { i18n } from './i18n/i18n';
import { createGame } from './phaser/createGame';

void i18n.init(loadOptions().locale);
createGame('app');
