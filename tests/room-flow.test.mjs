import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOT_TAKEOVER_GAME_IDS,
  canKickPlayer,
  kickModeForGame,
  applyKickToGameState,
  planReturnToLobby,
} from '../js/room-flow.js';
import { createMatch } from '../js/rules.js';
import { createLudoMatch } from '../js/ludo-rules.js';
import { createBlackjackMatch } from '../js/blackjack-rules.js';
import { createCapsaMatch } from '../js/capsa-rules.js';
import { createKartu41Match } from '../js/kartu41-rules.js';
import { createMonopolyMatch } from '../js/monopoli-rules.js';
import { createTebakKataMatch } from '../js/tebak-kata-rules.js';
import { createTrufMatch } from '../js/truf-rules.js';
import { createUnoMatch } from '../js/uno-rules.js';

function rng(seed = 42) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

const PLAYERS = [
  { id: 'p1', name: 'Host', isBot: false },
  { id: 'p2', name: 'Tamu', isBot: false },
  { id: 'p3', name: 'Bot Sari', isBot: true },
  { id: 'p4', name: 'Bot Budi', isBot: true },
];

test('otoritas kick: hanya host, hanya manusia non-host, bukan diri sendiri', () => {
  const human = { id: 'p2', name: 'Tamu', isBot: false };
  assert.equal(canKickPlayer({ role: 'host', hostId: 'p1', target: human }), true);
  assert.equal(canKickPlayer({ role: 'guest', hostId: 'p1', target: human }), false);
  assert.equal(canKickPlayer({ role: 'host', hostId: 'p1', target: { id: 'p1', isHost: true } }), false);
  assert.equal(canKickPlayer({ role: 'host', hostId: 'p1', target: { id: 'p3', isBot: true } }), false);
  assert.equal(canKickPlayer({ role: 'host', hostId: 'p1', target: null }), false);
});

test('mode kick: bot takeover hanya Seven Sekop dan Ludo', () => {
  assert.deepEqual([...BOT_TAKEOVER_GAME_IDS].sort(), ['ludo', 'seven-sekop']);
  assert.equal(kickModeForGame('seven-sekop'), 'bot-takeover');
  assert.equal(kickModeForGame('ludo'), 'bot-takeover');
  for (const gameId of ['blackjack', 'capsa', 'kartu41', 'monopoli', 'tebak-kata', 'truf', 'uno']) {
    assert.equal(kickModeForGame(gameId), 'remove', gameId);
  }
});

test('Seven Sekop: kursi yang di-kick diambil alih bot, tangan dan giliran utuh', () => {
  const state = createMatch(structuredClone(PLAYERS), 100, rng());
  state.turn = 'p2';
  const handBefore = state.hands.p2.slice();
  const result = applyKickToGameState('seven-sekop', state, 'p2', { minPlayers: 2 });
  assert.equal(result.ok, true);
  assert.equal(result.mode, 'bot-takeover');
  assert.equal(result.endedToLobby, false);
  assert.equal(state.players.length, 4);
  const seat = state.players.find((p) => p.id === 'p2');
  assert.equal(seat.isBot, true);
  assert.equal(seat.name, 'Bot Tamu');
  assert.deepEqual(state.hands.p2, handBefore);
  assert.equal(state.turn, 'p2');
});

test('Ludo: kursi yang di-kick diambil alih bot, pion dan giliran utuh', () => {
  const state = createLudoMatch(structuredClone(PLAYERS));
  state.turn = 'p2';
  state.tokens.p2 = [5, 12, -1, 40];
  const result = applyKickToGameState('ludo', state, 'p2', { minPlayers: 2 });
  assert.equal(result.ok, true);
  assert.equal(result.mode, 'bot-takeover');
  assert.equal(state.players.find((p) => p.id === 'p2').isBot, true);
  assert.deepEqual(state.tokens.p2, [5, 12, -1, 40]);
  assert.equal(state.turn, 'p2');
});

test('Blackjack: kick saat giliran meneruskan ke pemain playing berikutnya tanpa bot', () => {
  const state = createBlackjackMatch(structuredClone(PLAYERS), 100, rng());
  state.statuses = { p1: 'stand', p2: 'playing', p3: 'playing', p4: 'bust' };
  state.turn = 'p2';
  const result = applyKickToGameState('blackjack', state, 'p2', { minPlayers: 2 });
  assert.equal(result.ok, true);
  assert.equal(result.mode, 'remove');
  assert.deepEqual(state.players.map((p) => p.id), ['p1', 'p3', 'p4']);
  assert.equal(state.hands.p2, undefined);
  assert.equal(state.turn, 'p3');
});

test('Blackjack: kick pemain playing terakhir menyelesaikan putaran', () => {
  const state = createBlackjackMatch(structuredClone(PLAYERS), 100, rng());
  state.statuses = { p1: 'stand', p2: 'playing', p3: 'bust', p4: 'blackjack' };
  state.turn = 'p2';
  const result = applyKickToGameState('blackjack', state, 'p2', { minPlayers: 2 });
  assert.equal(result.roundEnded, true);
  assert.ok(state.phase === 'roundEnd' || state.phase === 'gameEnd');
  assert.equal(state.lastRound.rows.some((row) => row.playerId === 'p2'), false);
});

test('Capsa: kick pemimpin meja membersihkan meja, giliran tetap di pemain saat ini', () => {
  const state = createCapsaMatch(structuredClone(PLAYERS), 100, rng());
  state.mustIncludeOpening = false;
  state.tablePlay = { playerId: 'p2', cards: ['S5'], combo: { size: 1, label: '5' } };
  state.passed = ['p4'];
  state.passCount = 1;
  state.turn = 'p3';
  applyKickToGameState('capsa', state, 'p2', { minPlayers: 2 });
  assert.deepEqual(state.players.map((p) => p.id), ['p1', 'p3', 'p4']);
  assert.equal(state.tablePlay, null);
  assert.deepEqual(state.passed, []);
  assert.equal(state.turn, 'p3');
});

test('Capsa: kick starter opening menggugurkan kewajiban kartu pembuka', () => {
  const state = createCapsaMatch(structuredClone(PLAYERS), 100, rng());
  state.starterId = 'p2';
  state.turn = 'p2';
  state.mustIncludeOpening = true;
  applyKickToGameState('capsa', state, 'p2', { minPlayers: 2 });
  assert.equal(state.mustIncludeOpening, false);
  assert.equal(state.turn, 'p3');
});

test('Capsa: kick penanggap terakhir membersihkan trik ke pemimpin', () => {
  const state = createCapsaMatch(structuredClone(PLAYERS), 100, rng());
  state.mustIncludeOpening = false;
  state.tablePlay = { playerId: 'p1', cards: ['S5'], combo: { size: 1, label: '5' } };
  state.passed = ['p2', 'p3'];
  state.passCount = 2;
  state.turn = 'p4';
  applyKickToGameState('capsa', state, 'p4', { minPlayers: 2 });
  assert.equal(state.tablePlay, null);
  assert.equal(state.turn, 'p1');
});

test('Kartu 41: kick saat sudah mengambil kartu meneruskan giliran dan mengembalikan kartu ke dek', () => {
  const state = createKartu41Match(structuredClone(PLAYERS), 100, rng());
  state.turn = 'p2';
  state.drawn = true;
  state.lastDraw = { playerId: 'p2', card: state.hands.p2[0], from: 'deck' };
  const deckBefore = state.deck.length;
  const handCount = state.hands.p2.length;
  applyKickToGameState('kartu41', state, 'p2', { minPlayers: 2 });
  assert.deepEqual(state.players.map((p) => p.id), ['p1', 'p3', 'p4']);
  assert.equal(state.hands.p2, undefined);
  assert.equal(state.deck.length, deckBefore + handCount);
  assert.equal(state.turn, 'p3');
  assert.equal(state.drawn, false);
  assert.equal(state.lastDraw, null);
});

test('Monopoli: kick melepas properti dan meneruskan giliran ke pemain aktif', () => {
  const state = createMonopolyMatch(structuredClone(PLAYERS), {}, rng());
  const owned = Object.keys(state.properties)[0];
  state.properties[owned] = { ownerId: 'p2', level: 2 };
  state.turn = 'p2';
  state.turnPhase = 'buy';
  applyKickToGameState('monopoli', state, 'p2', { minPlayers: 2 });
  assert.deepEqual(state.players.map((p) => p.id), ['p1', 'p3', 'p4']);
  assert.deepEqual(state.properties[owned], { ownerId: null, level: 0 });
  assert.equal(state.turn, 'p3');
  assert.equal(state.turnPhase, 'roll');
});

test('Monopoli: kick hingga tersisa satu pemain aktif mengakhiri permainan', () => {
  const state = createMonopolyMatch(structuredClone(PLAYERS), {}, rng());
  state.players.find((p) => p.id === 'p3').bankrupt = true;
  state.players.find((p) => p.id === 'p4').bankrupt = true;
  const result = applyKickToGameState('monopoli', state, 'p2', { minPlayers: 2 });
  assert.equal(result.gameEnded, true);
  assert.equal(state.phase, 'gameEnd');
  assert.equal(state.winnerId, 'p1');
});

test('Tebak Kata: kick pemain aktif terakhir menutup putaran bila sisanya sudah salah', () => {
  const state = createTebakKataMatch(structuredClone(PLAYERS), {}, rng(), 1000);
  state.roundStatus = { p1: 'wrong', p2: 'active', p3: 'wrong', p4: 'wrong' };
  const result = applyKickToGameState('tebak-kata', state, 'p2', { minPlayers: 2 });
  assert.equal(result.roundEnded, true);
  assert.ok(state.phase === 'roundEnd' || state.phase === 'gameEnd');
  assert.equal(state.roundStatus.p2, undefined);
  assert.equal(state.lastRound.rows.some((row) => row.playerId === 'p2'), false);
});

test('Truf: kick saat bidding membuka bid bila pemain tersisa sudah siap', () => {
  const state = createTrufMatch(structuredClone(PLAYERS), 100, rng());
  for (const id of ['p1', 'p3', 'p4']) {
    state.bidCards[id] = state.hands[id][0];
    state.bids[id] = 5;
  }
  state.bidCards.p2 = null;
  state.bids.p2 = null;
  applyKickToGameState('truf', state, 'p2', { minPlayers: 2 });
  assert.equal(state.phase, 'playing');
  assert.deepEqual(state.players.map((p) => p.id), ['p1', 'p3', 'p4']);
  assert.equal(state.revealedBids.some((b) => b.playerId === 'p2'), false);
  assert.ok(['p1', 'p3', 'p4'].includes(state.turn));
});

test('Truf: kick penanggap terakhir menyelesaikan trik untuk pemain tersisa', () => {
  const state = createTrufMatch(structuredClone(PLAYERS), 100, rng());
  state.phase = 'playing';
  state.trufSuit = 'S';
  state.trickNumber = 1;
  state.trick = [
    { playerId: 'p1', card: 'H5' },
    { playerId: 'p3', card: 'H9' },
    { playerId: 'p4', card: 'H3' },
  ];
  state.turn = 'p2';
  applyKickToGameState('truf', state, 'p2', { minPlayers: 2 });
  assert.deepEqual(state.trick, []);
  assert.equal(state.trickNumber, 2);
  assert.equal(state.turn, 'p3');
  assert.equal(state.tricksWon.p3, 1);
  assert.equal(state.hands.p2, undefined);
});

test('Uno: kick saat giliran meneruskan sesuai arah dan mempertahankan drawStack', () => {
  const state = createUnoMatch(structuredClone(PLAYERS), 500, rng());
  state.turn = 'p2';
  state.direction = -1;
  state.drawStack = { total: 4, last: 4 };
  const deckBefore = state.deck.length;
  const handCount = state.hands.p2.length;
  applyKickToGameState('uno', state, 'p2', { minPlayers: 2 });
  assert.deepEqual(state.players.map((p) => p.id), ['p1', 'p3', 'p4']);
  assert.equal(state.turn, 'p1');
  assert.deepEqual(state.drawStack, { total: 4, last: 4 });
  assert.equal(state.deck.length, deckBefore + handCount);
  assert.equal(state.hands.p2, undefined);
});

test('Uno No Mercy: kick hingga tersisa satu pemain aktif menyelesaikan putaran', () => {
  const state = createUnoMatch(structuredClone(PLAYERS), 500, rng(), 'noMercy');
  state.eliminated = { p3: true, p4: true };
  state.turn = 'p2';
  const result = applyKickToGameState('uno', state, 'p2', { minPlayers: 2 });
  assert.equal(result.roundEnded, true);
  assert.ok(state.phase === 'roundEnd' || state.phase === 'gameEnd');
  assert.equal(state.lastRound.winnerId, 'p1');
  assert.equal(state.lastRound.rows, undefined);
});

test('kick hingga pemain tersisa di bawah minimum ditandai kembali ke lobby', () => {
  const state = createBlackjackMatch(structuredClone(PLAYERS.slice(0, 2)), 100, rng());
  const result = applyKickToGameState('blackjack', state, 'p2', { minPlayers: 2 });
  assert.equal(result.ok, true);
  assert.equal(result.remainingPlayers, 1);
  assert.equal(result.endedToLobby, true);
});

test('rencana kembali ke lobby mempertahankan kode dan roster, membuang state game', () => {
  const plan = planReturnToLobby({ code: 'ABCD', hostPlayers: PLAYERS });
  assert.equal(plan.code, 'ABCD');
  assert.deepEqual(plan.playerIds, ['p1', 'p2', 'p3', 'p4']);
  assert.equal(plan.keepConnections, true);
  assert.equal(plan.keepTokens, true);
  assert.equal(plan.clearHostState, true);
  assert.equal(plan.clearView, true);
  assert.equal(plan.clearTimers, true);
});
