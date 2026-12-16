import * as sevenSekop from './seven-sekop.js';
import * as uno from './uno.js';
import * as ludo from './ludo.js';

export const GAME_LIST = [sevenSekop, uno, ludo];

export const GAMES = Object.fromEntries(GAME_LIST.map((game) => [game.meta.id, game]));

export const DEFAULT_GAME_ID = sevenSekop.meta.id;
