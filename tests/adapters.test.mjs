import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, GAME_LIST, DEFAULT_GAME_ID } from '../js/games/index.js';
import * as sevenSekop from '../js/games/seven-sekop.js';
import * as uno from '../js/games/uno.js';
import * as ludo from '../js/games/ludo.js';
import * as truf from '../js/games/truf.js';
import * as kartu41 from '../js/games/kartu41.js';
import * as tebakKata from '../js/games/tebak-kata.js';
import * as blackjack from '../js/games/blackjack.js';
import * as capsa from '../js/games/capsa.js';
import { viewForPlayer, playCard } from '../js/rules.js';
import { isRoyalRank, playingCardFaceHtml } from '../js/card-art.js';

const REQUIRED = [
  'defaultSettings',
  'normalizeSettings',
  'renderSettings',
  'createState',
  'nextRound',
  'reset',
  'handleAction',
  'botAction',
  'viewForPlayer',
  'resultsKey',
  'render',
  'openResults',
  'openHistory',
  'openRules',
  'resetViewState',
];

test('registry game: default Seven Sekop, id unik, kontrak adapter lengkap', () => {
  assert.equal(DEFAULT_GAME_ID, 'seven-sekop');
  assert.equal(GAME_LIST.length, 9);
  assert.deepEqual(Object.keys(GAMES).sort(), ['blackjack', 'capsa', 'kartu41', 'ludo', 'monopoli', 'seven-sekop', 'tebak-kata', 'truf', 'uno']);
  const ids = new Set();
  for (const game of GAME_LIST) {
    const { meta } = game;
    assert.ok(meta.id && meta.title && meta.tagline && meta.icon);
    assert.equal(typeof meta, 'object');
    assert.equal(ids.has(meta.id), false);
    ids.add(meta.id);
    assert.ok(meta.minPlayers >= 2);
    assert.ok(meta.maxPlayers > meta.minPlayers);
    assert.equal(GAMES[meta.id], game);
    for (const key of REQUIRED) {
      assert.equal(typeof game[key], 'function', `${meta.id}.${key} harus fungsi`);
    }
  }
});

test('adapter Seven Sekop: settings, state, view, dan hasil', () => {
  assert.deepEqual(sevenSekop.defaultSettings(), { target: 100 });
  assert.deepEqual(sevenSekop.normalizeSettings({ target: 5 }), { target: 50 });
  assert.deepEqual(sevenSekop.normalizeSettings({ target: 9999 }), { target: 1000 });
  assert.deepEqual(sevenSekop.normalizeSettings({}), { target: 100 });

  const players = [
    { id: 'p1', name: 'A', isBot: false },
    { id: 'p2', name: 'B', isBot: true },
  ];
  const state = sevenSekop.createState(players, { target: 200 });
  assert.equal(state.target, 200);
  assert.equal(state.phase, 'playing');

  const view = sevenSekop.viewForPlayer(state, 'p1', { connected: { p1: true, p2: false }, extra: { code: 'ABCD', hostId: 'p1', gameId: 'seven-sekop' } });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'ABCD');
  assert.equal(view.players.find((p) => p.id === 'p2').connected, false);
  assert.equal(view.hand.length, state.hands.p1.length);
  assert.equal(view.hand.length, 26 - (state.starterId === 'p1' ? 1 : 0));
  assert.equal(state.table.S.opened, true);
  assert.equal(sevenSekop.resultsKey(view), null);

  assert.equal(sevenSekop.handleAction(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(sevenSekop.handleAction(state, 'p1', null).ok, false);
  assert.equal(sevenSekop.handleAction(state, 'p2', { type: 'play', card: view.hand[0] }).ok, false);

  const card = view.hand[0];
  const res = sevenSekop.handleAction(state, 'p1', { type: 'play', card, aceSide: 'low' });
  assert.equal(typeof res.ok, 'boolean');
});

test('adapter Kartu Warna: settings, state, view, dan aksi', () => {
  assert.deepEqual(uno.defaultSettings(), { target: 500, ruleset: 'classic' });
  assert.deepEqual(uno.normalizeSettings({ target: 1 }), { target: 50, ruleset: 'classic' });
  assert.deepEqual(uno.normalizeSettings({ target: 99999, ruleset: 'noMercy' }), { target: 2000, ruleset: 'noMercy' });
  assert.deepEqual(uno.normalizeSettings({ ruleset: 'ngawur' }), { target: 500, ruleset: 'classic' });
  assert.deepEqual(uno.normalizeSettings({}), { target: 500, ruleset: 'classic' });
  assert.equal(uno.meta.minPlayers, 2);
  assert.equal(uno.meta.maxPlayers, Infinity);

  const players = [1, 2, 3].map((i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 1 }));
  const state = uno.createState(players, { target: 300 });
  assert.equal(state.target, 300);
  assert.equal(state.phase, 'playing');

  const view = uno.viewForPlayer(state, 'p1', { connected: { p1: true, p2: true, p3: false }, extra: { code: 'WXYZ', hostId: 'p1', gameId: 'uno' } });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'WXYZ');
  assert.equal(view.gameId, 'uno');
  assert.equal(view.myId && view.hand.length >= 7, true);
  assert.equal(view.players.find((p) => p.id === 'p3').connected, false);
  assert.equal('hands' in view, false);
  assert.equal(uno.resultsKey(view), null);

  assert.equal(uno.handleAction(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(uno.handleAction(state, 'p1', null).ok, false);
  assert.equal(uno.handleAction(state, view.turn === 'p1' ? 'p2' : 'p1', { type: 'draw' }).ok, false);

  // bot tidak boleh mengembalikan aksi ilegal
  let guard = 0;
  while (state.phase === 'playing' && guard < 2000) {
    guard++;
    const action = uno.botAction(state, state.turn);
    assert.ok(action && typeof action.type === 'string');
    const res = uno.handleAction(state, state.turn, action);
    assert.equal(res.ok, true, `aksi bot gagal: ${JSON.stringify(action)} -> ${res.error || ''}`);
  }
  assert.equal(guard < 2000, true, 'simulasi bot adapter tidak selesai');
  const doneView = uno.viewForPlayer(state, 'p1', {});
  assert.ok(uno.resultsKey(doneView));
  const next = state.phase === 'roundEnd' ? uno.nextRound(state) : uno.reset(state);
  assert.equal(next.ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.ruleset, 'classic');
});

test('adapter Kartu Warna: aksi playMany meneruskan semua kartu dan warna ke engine', () => {
  const state = uno.createState(
    [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }],
    { target: 500, ruleset: 'noMercy' }
  );
  state.hands.p1 = ['W+6', 'W+10', 'G1'];
  state.hands.p2 = ['Y1', 'Y2'];
  state.discard = ['R5'];
  state.color = 'R';
  state.turn = 'p1';
  state.deck = ['B1', 'B2', 'B3', 'B4'];
  state.drawStack = null;
  const bad = uno.handleAction(state, 'p1', { type: 'playMany', cards: 'W+6', color: 'G' });
  assert.equal(bad.ok, false);
  const res = uno.handleAction(state, 'p1', { type: 'playMany', cards: ['W+6', 'W+10'], color: 'G' });
  assert.equal(res.ok, true);
  assert.equal(res.multi, 2);
  assert.deepEqual(state.drawStack, { total: 16, last: 10 });
  assert.equal(state.color, 'G');
  assert.equal(state.turn, 'p2');
  assert.deepEqual(state.hands.p1, ['G1']);
});

test('adapter Kartu Warna: mode No Mercy, unlimited pemain, swapWith, takeDraw, dan roundEnd', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1), isBot: i > 0 }));
  const state = uno.createState(players, { target: 250, ruleset: 'noMercy' });
  assert.equal(state.target, 250);
  assert.equal(state.ruleset, 'noMercy');
  assert.equal(state.phase, 'playing');
  assert.equal(state.players.length, 8);
  for (const p of players) assert.equal(state.hands[p.id].length, 7);
  assert.equal(state.discard.length, 1);
  assert.equal(/^[RYGB][12345689]$/.test(state.discard[0]), true);

  const view = uno.viewForPlayer(state, 'p1', { extra: { code: 'NMRC', hostId: 'p1', gameId: 'uno' } });
  assert.equal(view.ruleset, 'noMercy');
  assert.deepEqual(view.eliminated, []);
  assert.equal(view.drawStack, null);
  assert.equal(view.code, 'NMRC');

  let guard = 0;
  while (state.phase !== 'gameEnd' && guard < 60000) {
    guard++;
    if (state.phase === 'roundEnd') {
      const nxt = uno.nextRound(state);
      assert.equal(nxt.ok, true);
      continue;
    }
    const actor = state.turn;
    const action = uno.botAction(state, actor);
    assert.ok(action && typeof action.type === 'string', `bot tidak punya aksi pada guard ${guard}`);
    const res = uno.handleAction(state, actor, action);
    assert.equal(res.ok, true, `aksi bot gagal: ${JSON.stringify(action)} -> ${res.error || ''}`);
  }
  assert.equal(guard < 60000, true, 'simulasi bot adapter No Mercy tidak selesai');
  assert.equal(state.phase, 'gameEnd');
  assert.equal(state.players.some((p) => uno.viewForPlayer(state, p.id, {}).ruleset === 'noMercy'), true);

  const s2 = uno.createState(
    [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B', isBot: true }],
    { target: 500, ruleset: 'noMercy' },
    () => 0.42
  );
  s2.hands.p1 = ['R7', 'G2'];
  s2.hands.p2 = ['Y1', 'Y3'];
  s2.discard = ['R5'];
  s2.color = 'R';
  s2.turn = 'p1';
  assert.equal(uno.handleAction(s2, 'p1', { type: 'play', card: 'R7' }).ok, false);
  assert.equal(uno.handleAction(s2, 'p1', { type: 'play', card: 'R7', swapWith: 'p1' }).ok, false);
  const swapRes = uno.handleAction(s2, 'p1', { type: 'play', card: 'R7', swapWith: 'p2' });
  assert.equal(swapRes.ok, true);
  assert.deepEqual(s2.hands.p1, ['Y1', 'Y3']);
  assert.deepEqual(s2.hands.p2, ['G2']);
  assert.equal(s2.turn, 'p2');

  s2.hands.p1 = ['R+2', 'G2'];
  s2.hands.p2 = ['Y+4', 'G1'];
  s2.discard = ['R5'];
  s2.color = 'R';
  s2.turn = 'p1';
  s2.deck = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'];
  assert.equal(uno.handleAction(s2, 'p1', { type: 'play', card: 'R+2' }).ok, true);
  assert.equal(s2.turn, 'p2');
  assert.equal(uno.handleAction(s2, 'p2', { type: 'play', card: 'G1' }).ok, false);
  assert.equal(uno.handleAction(s2, 'p2', { type: 'play', card: 'Y+4' }).ok, true);
  assert.equal(s2.drawStack.total, 6);
  assert.equal(s2.turn, 'p1');
  assert.equal(uno.handleAction(s2, 'p2', { type: 'pass' }).ok, false);
  const take = uno.handleAction(s2, 'p1', { type: 'pass' });
  assert.equal(take.ok, true);
  assert.equal(take.drawn, 6);
  assert.equal(s2.drawStack, null);
  assert.equal(s2.hands.p1.length, 7);
  assert.equal(s2.turn, 'p2');
  assert.equal(s2.players.some((p) => p.id === 'p2'), true);
});

test('adapter Ludo: state, view, aksi, bot, dan reset', () => {
  assert.deepEqual(ludo.defaultSettings(), {});
  assert.deepEqual(ludo.normalizeSettings({ anything: true }), {});

  const players = [1, 2, 3].map((i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 1 }));
  const state = ludo.createState(players, {});
  assert.equal(state.phase, 'playing');
  assert.deepEqual(state.players.map((p) => p.color), ['R', 'G', 'Y']);

  const view = ludo.viewForPlayer(state, 'p1', {
    connected: { p1: true, p2: true, p3: false },
    extra: { code: 'LUDO', hostId: 'p1', gameId: 'ludo' },
  });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'LUDO');
  assert.equal(view.gameId, 'ludo');
  assert.equal(view.players.find((p) => p.id === 'p3').connected, false);
  assert.equal(view.boardTokens.length, 12);
  assert.equal(view.legalTokens.length, 0);
  assert.equal(ludo.resultsKey(view), null);

  assert.equal(ludo.handleAction(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(ludo.handleAction(state, 'p1', null).ok, false);
  assert.equal(ludo.handleAction(state, 'p1', { type: 'roll' }).ok, true);
  const rolledView = ludo.viewForPlayer(state, 'p1', {});
  assert.ok(rolledView.lastDice >= 1 && rolledView.lastDice <= 6);
  const otherTurn = rolledView.turn === 'p1' ? 'p2' : 'p1';
  assert.equal(ludo.handleAction(state, otherTurn, { type: 'roll' }).ok, false);
  ludo.reset(state);
  assert.equal(state.phase, 'playing');

  let guard = 0;
  while (state.phase === 'playing' && guard < 20000) {
    guard++;
    const action = ludo.botAction(state, state.turn);
    assert.ok(action && typeof action.type === 'string');
    const res = ludo.handleAction(state, state.turn, action);
    assert.equal(res.ok, true, `aksi bot Ludo gagal: ${JSON.stringify(action)} -> ${res.error || ''}`);
  }
  assert.equal(guard < 20000, true, 'simulasi bot adapter Ludo tidak selesai');
  const doneView = ludo.viewForPlayer(state, 'p1', {});
  assert.ok(ludo.resultsKey(doneView));
  const next = ludo.reset(state);
  assert.equal(next.ok, true);
  assert.equal(state.phase, 'playing');
  const nextRound = ludo.nextRound(state);
  assert.equal(nextRound.ok, true);
  assert.equal(state.phase, 'playing');
});

test('kartu royal J, Q, K menampilkan ilustrasi sekaligus huruf J, Q, K yang jelas', () => {
  assert.equal(isRoyalRank(10), false);
  assert.equal(isRoyalRank(11), true);
  assert.equal(isRoyalRank(12), true);
  assert.equal(isRoyalRank(13), true);
  assert.equal(isRoyalRank(14), false);

  for (const [card, letter] of [['SJ', 'J'], ['HQ', 'Q'], ['DK', 'K']]) {
    const full = playingCardFaceHtml(card, { mini: false });
    assert.ok(full.includes('c-royal-svg'), `${card} harus punya SVG ilustrasi`);
    assert.ok(full.includes(`>${letter}<`), `${card} harus menampilkan huruf ${letter}`);
    const mini = playingCardFaceHtml(card, { mini: true });
    assert.ok(mini.includes('c-royal-svg'), `${card} mini harus punya SVG ilustrasi`);
    assert.ok(mini.includes(`>${letter}<`), `${card} mini harus menampilkan huruf ${letter}`);
  }
});

test('adapter Truf: settings, state, bid, trik, bot, dan reset', () => {
  assert.deepEqual(truf.defaultSettings(), { target: 100 });
  assert.deepEqual(truf.normalizeSettings({ target: 10 }), { target: 50 });
  assert.deepEqual(truf.normalizeSettings({ target: 9999 }), { target: 500 });

  const players = [1, 2, 3, 4].map((i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 1 }));
  const state = truf.createState(players, { target: 100 });
  assert.equal(state.phase, 'bidding');
  assert.equal(truf.resultsKey(truf.viewForPlayer(state, 'p1')), null);

  let guard = 0;
  while ((state.phase === 'bidding' || state.phase === 'playing') && guard < 200) {
    guard++;
    const actor = state.phase === 'bidding'
      ? state.players.find((p) => state.bidCards[p.id] === null).id
      : state.turn;
    const action = truf.botAction(state, actor);
    assert.ok(action);
    const res = truf.handleAction(state, actor, action);
    assert.equal(res.ok, true, `aksi Truf gagal: ${res.error || ''}`);
  }
  assert.ok(state.phase === 'roundEnd' || state.phase === 'gameEnd');
  const doneView = truf.viewForPlayer(state, 'p1');
  assert.ok(truf.resultsKey(doneView));
  const next = state.phase === 'roundEnd' ? truf.nextRound(state) : truf.reset(state);
  assert.equal(next.ok, true);
  assert.equal(state.phase, 'bidding');
});

test('adapter Kartu 41: settings, state, view, aksi, bot, dan reset', () => {
  assert.deepEqual(kartu41.defaultSettings(), { target: 100 });
  assert.deepEqual(kartu41.normalizeSettings({ target: 5 }), { target: 41 });
  assert.deepEqual(kartu41.normalizeSettings({ target: 9999 }), { target: 1000 });
  assert.deepEqual(kartu41.normalizeSettings({}), { target: 100 });
  assert.equal(kartu41.meta.id, 'kartu41');
  assert.equal(kartu41.meta.minPlayers, 2);
  assert.equal(kartu41.meta.maxPlayers, 6);

  const players = [1, 2, 3].map((i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 1 }));
  const state = kartu41.createState(players, { target: 120 });
  assert.equal(state.target, 120);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 'p1');

  const view = kartu41.viewForPlayer(state, 'p1', {
    connected: { p1: true, p2: true, p3: false },
    extra: { code: 'KAR4', hostId: 'p1', gameId: 'kartu41' },
  });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'KAR4');
  assert.equal(view.gameId, 'kartu41');
  assert.equal(view.hand.length, 4);
  assert.equal(view.players.find((p) => p.id === 'p3').connected, false);
  assert.equal('hands' in view, false);
  assert.equal(kartu41.resultsKey(view), null);

  assert.equal(kartu41.handleAction(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(kartu41.handleAction(state, 'p1', null).ok, false);
  assert.equal(kartu41.handleAction(state, 'p2', { type: 'draw' }).ok, false);
  assert.equal(kartu41.handleAction(state, 'p1', { type: 'discard', card: view.hand[0] }).ok, false);
  assert.equal(view.canTakeDiscard, true);
  assert.equal(kartu41.handleAction(state, 'p1', { type: 'draw' }).ok, true);
  const drawnView = kartu41.viewForPlayer(state, 'p1', {});
  assert.equal(drawnView.drawn, true);
  assert.equal(drawnView.drawnFrom, 'deck');
  assert.equal(drawnView.hand.length, 5);
  const discardCard = drawnView.hand[drawnView.hand.length - 1];
  const discardRes = kartu41.handleAction(state, 'p1', { type: 'discard', card: discardCard });
  assert.equal(discardRes.ok, true);
  assert.equal(state.turn, 'p2');

  const p2View = kartu41.viewForPlayer(state, 'p2', {});
  assert.equal(p2View.canTakeDiscard, true);
  assert.equal(p2View.top, discardCard);
  assert.equal(kartu41.handleAction(state, 'p2', { type: 'takeDiscard' }).ok, true);
  const p2Drawn = kartu41.viewForPlayer(state, 'p2', {});
  assert.equal(p2Drawn.drawn, true);
  assert.equal(p2Drawn.drawnFrom, 'discard');
  assert.equal(p2Drawn.drawnCard, discardCard);
  assert.equal(p2Drawn.hand.length, 5);
  assert.equal(kartu41.handleAction(state, 'p2', { type: 'discard', card: discardCard }).ok, true);
  assert.equal(state.turn, 'p3');
  assert.equal(kartu41.botDelayMs(state, { type: 'draw' }) > 0, true);
  assert.equal(kartu41.botDelayMs(state, { type: 'discard' }) > 0, true);

  let guard = 0;
  while (state.phase !== 'gameEnd' && guard < 20000) {
    guard += 1;
    if (state.phase === 'roundEnd') {
      const next = kartu41.nextRound(state);
      assert.equal(next.ok, true);
      continue;
    }
    const actor = state.turn;
    const action = kartu41.botAction(state, actor);
    assert.ok(action && typeof action.type === 'string');
    const res = kartu41.handleAction(state, actor, action);
    assert.equal(res.ok, true, `aksi bot Kartu 41 gagal: ${JSON.stringify(action)} -> ${res.error || ''}`);
  }
  assert.equal(guard < 20000, true, 'simulasi bot adapter Kartu 41 tidak selesai');
  assert.equal(state.phase, 'gameEnd');
  const doneView = kartu41.viewForPlayer(state, 'p1', { extra: { code: 'KAR4', hostId: 'p1', gameId: 'kartu41' } });
  assert.ok(kartu41.resultsKey(doneView));
  const resetRes = kartu41.reset(state);
  assert.equal(resetRes.ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 1);
  assert.equal(state.players.every((p) => p.score === 0), true);
});

test('adapter Tebak Kata: settings, state, view, aksi, timer, bot, dan reset', () => {
  assert.deepEqual(tebakKata.defaultSettings(), { target: 300, duration: 45 });
  assert.deepEqual(tebakKata.normalizeSettings({ target: 10, duration: 45 }), { target: 50, duration: 45 });
  assert.deepEqual(tebakKata.normalizeSettings({ target: 9999, duration: 99 }), { target: 1000, duration: 45 });
  assert.deepEqual(tebakKata.normalizeSettings({}), { target: 300, duration: 45 });
  assert.equal(tebakKata.meta.id, 'tebak-kata');
  assert.equal(tebakKata.meta.minPlayers, 2);
  assert.equal(tebakKata.meta.maxPlayers, 6);

  const players = [1, 2, 3].map((i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 1 }));
  const state = tebakKata.createState(players, { target: 100, duration: 30 }, () => 0.5);
  assert.equal(state.target, 100);
  assert.equal(state.durationMs, 30000);
  assert.equal(state.phase, 'playing');
  assert.ok(state.word && state.scrambled && state.clue);
  assert.notEqual(state.scrambled, state.word);

  const view = tebakKata.viewForPlayer(state, 'p1', {
    connected: { p1: true, p2: true, p3: false },
    extra: { code: 'KATA', hostId: 'p1', gameId: 'tebak-kata' },
  });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'KATA');
  assert.equal(view.gameId, 'tebak-kata');
  assert.equal(view.word, null);
  assert.equal(view.wordLength, state.word.length);
  assert.equal(view.players.find((p) => p.id === 'p3').connected, false);
  assert.equal(tebakKata.resultsKey(view), null);

  assert.equal(tebakKata.handleAction(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(tebakKata.handleAction(state, 'p1', null).ok, false);
  const timer = tebakKata.nextTimer(state);
  assert.ok(timer && timer.ms > 0 && timer.ms <= 30000);
  assert.deepEqual(timer.action, { type: 'timeout' });
  assert.equal(tebakKata.nextBotTurn(state, () => true), 'p2');
  assert.ok(tebakKata.botDelayMs(state) > 0);
  assert.equal(tebakKata.botAction(state, 'p2').type, 'guess');

  assert.equal(tebakKata.handleAction(state, 'p1', { type: 'guess', text: 'ZZZZ' }).ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(tebakKata.handleAction(state, 'p1', { type: 'guess', text: state.word }).ok, false);
  assert.equal(tebakKata.viewForPlayer(state, 'p1', {}).myStatus, 'wrong');

  const botRes = tebakKata.handleAction(state, 'p2', tebakKata.botAction(state, 'p2'));
  assert.equal(botRes.ok, true);
  assert.equal(botRes.correct, true);
  assert.equal(state.phase, 'roundEnd');
  const doneView = tebakKata.viewForPlayer(state, 'p1', { extra: { code: 'KATA', hostId: 'p1', gameId: 'tebak-kata' } });
  assert.equal(doneView.word, state.word);
  assert.equal(doneView.myStatus, 'wrong');
  assert.ok(tebakKata.resultsKey(doneView));
  assert.equal(tebakKata.nextTimer(state), null);
  assert.equal(tebakKata.nextBotTurn(state, () => true), null);
  assert.equal(tebakKata.botDelayMs(state), 850);

  assert.equal(tebakKata.nextRound(state).ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 2);
  assert.ok(tebakKata.nextTimer(state).ms > 0);
  assert.equal(tebakKata.handleAction(state, 'p1', { type: 'timeout' }).ok, true);
  assert.equal(state.lastRound.reason, 'timeout');
  assert.equal(state.players.find((p) => p.id === 'p1').score, -10);
  assert.ok(state.players.find((p) => p.id === 'p2').score > 0);

  let guard = 0;
  while (state.phase !== 'gameEnd' && guard < 60) {
    guard += 1;
    if (state.phase === 'roundEnd') {
      assert.equal(tebakKata.nextRound(state).ok, true);
      continue;
    }
    const res = tebakKata.handleAction(state, 'p1', { type: 'guess', text: ' ' + state.word.toLowerCase() + ' ' });
    assert.equal(res.ok, true);
    assert.equal(res.correct, true);
  }
  assert.equal(guard < 60, true, 'simulasi adapter Tebak Kata tidak selesai');
  assert.equal(state.phase, 'gameEnd');
  assert.ok(tebakKata.resultsKey(tebakKata.viewForPlayer(state, 'p1', {})));
  assert.equal(tebakKata.handleAction(state, 'p2', { type: 'timeout' }).ok, false);
  assert.equal(tebakKata.nextRound(state).ok, false);

  const resetRes = tebakKata.reset(state);
  assert.equal(resetRes.ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 1);
  assert.equal(state.players.every((p) => p.score === 0), true);
  assert.ok(tebakKata.nextTimer(state).ms > 0);
});

test('adapter Blackjack: settings, state, view, aksi, bot, hasil, dan reset', () => {
  assert.deepEqual(blackjack.defaultSettings(), { target: 100 });
  assert.deepEqual(blackjack.normalizeSettings({ target: 5 }), { target: 50 });
  assert.deepEqual(blackjack.normalizeSettings({ target: 9999 }), { target: 1000 });
  assert.deepEqual(blackjack.normalizeSettings({}), { target: 100 });
  assert.equal(blackjack.meta.id, 'blackjack');
  assert.equal(blackjack.meta.title, 'Blackjack');
  assert.equal(blackjack.meta.minPlayers, 2);
  assert.equal(blackjack.meta.maxPlayers, 6);

  let seed = 424242;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const players = [1, 2, 3].map((i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 1 }));
  const state = blackjack.createState(players, { target: 120 }, rng);
  assert.equal(state.target, 120);
  assert.equal(state.phase, 'playing');
  assert.equal(state.players.every((p) => p.score === 0), true);

  const view = blackjack.viewForPlayer(state, 'p1', {
    connected: { p1: true, p2: true, p3: false },
    extra: { code: 'BJKT', hostId: 'p1', gameId: 'blackjack' },
  });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'BJKT');
  assert.equal(view.hostId, 'p1');
  assert.equal(view.gameId, 'blackjack');
  assert.equal(view.myCards.length, 2);
  assert.equal(view.players.length, 3);
  assert.equal(view.players.find((p) => p.id === 'p3').connected, false);
  assert.equal('hands' in view, false);
  assert.equal(view.myResult, null);
  assert.equal(view.lastRound, null);
  assert.equal(view.dealer.cards.length, 1, 'kartu tertutup bandar tidak dikirim selama bermain');
  assert.equal(view.dealer.hidden, 1);
  assert.equal(blackjack.resultsKey(view), null);
  assert.equal(blackjack.resultsDelayMs(view), 0);
  assert.equal(blackjack.botDelayMs(state, { type: 'start' }, null) > 0, true);
  assert.equal(blackjack.botDelayMs(state, { type: 'hit' }, null) > 0, true);
  assert.equal(blackjack.botDelayMs(state, { type: 'stand' }, null) > 0, true);
  assert.equal(blackjack.botDelayMs(state, { type: 'double' }, null) > 0, true);

  assert.equal(blackjack.handleAction(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(blackjack.handleAction(state, 'p1', null).ok, false);
  const actor = state.turn;
  const other = actor === 'p1' ? 'p2' : 'p1';
  assert.equal(blackjack.handleAction(state, other, { type: 'hit' }).ok, false);
  assert.equal(blackjack.botAction(state, other), null);

  let guard = 0;
  let sawRoundEnd = false;
  let sawTurnAction = false;
  while (state.phase !== 'gameEnd' && guard < 6000) {
    guard += 1;
    if (state.phase === 'roundEnd') {
      sawRoundEnd = true;
      const doneView = blackjack.viewForPlayer(state, 'p1', { extra: { code: 'BJKT', hostId: 'p1', gameId: 'blackjack' } });
      assert.ok(blackjack.resultsKey(doneView));
      assert.equal(doneView.phase, 'roundEnd');
      assert.equal(doneView.dealer.hidden, 0);
      assert.equal(doneView.dealer.cards.length >= 2, true);
      assert.ok(doneView.lastRound);
      assert.equal(doneView.myResult, state.results.p1);
      const next = blackjack.nextRound(state, rng);
      assert.equal(next.ok, true);
      assert.equal(state.phase, 'playing');
      continue;
    }
    const turnPlayer = state.turn;
    assert.ok(turnPlayer);
    const action = blackjack.botAction(state, turnPlayer);
    assert.ok(action && typeof action.type === 'string');
    const turnView = blackjack.viewForPlayer(state, turnPlayer, {});
    assert.equal(turnView.phase, 'playing');
    assert.equal(turnView.dealer.cards.length, 1);
    assert.equal(turnView.lastRound, null);
    assert.equal(blackjack.resultsKey(turnView), null);
    const res = blackjack.handleAction(state, turnPlayer, action, rng);
    assert.equal(res.ok, true, `aksi bot Blackjack gagal: ${JSON.stringify(action)} -> ${res.error || ''}`);
    if (action.type === 'double') {
      assert.ok(state.bets[turnPlayer] === 20 || state.phase !== 'playing');
    }
    sawTurnAction = true;
  }
  assert.equal(guard < 6000, true, 'simulasi bot adapter Blackjack tidak selesai');
  assert.equal(state.phase, 'gameEnd');
  assert.equal(sawRoundEnd, true);
  assert.equal(sawTurnAction, true);
  const finalView = blackjack.viewForPlayer(state, 'p1', { extra: { code: 'BJKT', hostId: 'p1', gameId: 'blackjack' } });
  assert.equal(finalView.phase, 'gameEnd');
  assert.ok(finalView.lastRound && finalView.lastRound.championId);
  assert.ok(blackjack.resultsKey(finalView));
  assert.equal(blackjack.nextRound(state).ok, false);
  assert.equal(blackjack.handleAction(state, 'p1', { type: 'hit' }).ok, false);

  const resetRes = blackjack.reset(state);
  assert.equal(resetRes.ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 1);
  assert.equal(state.players.every((p) => p.score === 0), true);
  assert.equal(state.lastRound, null);
  assert.equal(blackjack.resetViewState(), undefined);
});

test('adapter Capsa: settings, state, view, aksi, bot, hasil, dan reset', () => {
  assert.deepEqual(capsa.defaultSettings(), { target: 100 });
  assert.deepEqual(capsa.normalizeSettings({ target: 5 }), { target: 30 });
  assert.deepEqual(capsa.normalizeSettings({ target: 9999 }), { target: 500 });
  assert.equal(capsa.meta.id, 'capsa');
  assert.equal(capsa.meta.minPlayers, 2);
  assert.equal(capsa.meta.maxPlayers, 4);

  const players = [1, 2, 3, 4].map((i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 1 }));
  let seed = 8888;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const state = capsa.createState(players, { target: 50 }, rng);
  assert.equal(state.phase, 'playing');
  assert.equal(state.target, 50);

  const v = capsa.viewForPlayer(state, 'p1', { connected: { p1: true, p2: false }, extra: { code: 'CPSA' } });
  assert.equal(v.code, 'CPSA');
  assert.equal(v.myCards.length, 13);
  assert.equal(v.players.find((p) => p.id === 'p2').connected, false);
  assert.equal(v.players.find((p) => p.id === 'p2').remainingCards, null);
  assert.equal(capsa.resultsKey(v), null);
  assert.equal(capsa.botDelayMs(state, { type: 'start' }) > 0, true);

  let guard = 0;
  while (state.phase !== 'gameEnd' && guard < 6000) {
    guard += 1;
    if (state.phase === 'roundEnd') {
      const done = capsa.viewForPlayer(state, 'p1');
      assert.ok(capsa.resultsKey(done));
      assert.equal(capsa.nextRound(state, rng).ok, true);
      continue;
    }
    const actor = state.turn;
    const act = capsa.botAction(state, actor);
    assert.ok(act);
    assert.equal(capsa.handleAction(state, actor, act).ok, true);
  }
  assert.equal(state.phase, 'gameEnd');
  assert.ok(capsa.resultsKey(capsa.viewForPlayer(state, 'p1')));
  assert.equal(capsa.reset(state, rng).ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 1);
  assert.equal(state.players.every((p) => p.score === 0), true);
  assert.equal(capsa.resetViewState(), undefined);
});

test('engine 7S tetap kompatibel dengan adapter', () => {
  const state = sevenSekop.createState([
    { id: 'p1', name: 'A', isBot: false },
    { id: 'p2', name: 'B', isBot: true },
  ], { target: 100 });
  const view = viewForPlayer(state, 'p1');
  const same = sevenSekop.viewForPlayer(state, 'p1');
  assert.deepEqual(Object.keys(same).sort(), Object.keys(view).sort());
  assert.equal(typeof playCard, 'function');
});
