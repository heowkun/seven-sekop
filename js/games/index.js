import * as sevenSekop from './seven-sekop.js';
import * as uno from './uno.js';
import * as ludo from './ludo.js';
import * as truf from './truf.js';
import * as kartu41 from './kartu41.js';
import * as tebakKata from './tebak-kata.js';
import * as blackjack from './blackjack.js';
import * as capsa from './capsa.js';
import * as monopoli from './monopoli.js';

export const GAME_LIST = [sevenSekop, uno, ludo, truf, kartu41, tebakKata, blackjack, capsa, monopoli];

export const GAMES = Object.fromEntries(GAME_LIST.map((game) => [game.meta.id, game]));

export const DEFAULT_GAME_ID = sevenSekop.meta.id;
