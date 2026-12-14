import './style.css';
import { loadSavedLocale } from './game/storage';
import { i18n } from './i18n/i18n';
import { createGame } from './phaser/createGame';

void i18n.init(loadSavedLocale());
createGame('app');
