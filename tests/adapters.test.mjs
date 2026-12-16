import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, GAME_LIST, DEFAULT_GAME_ID } from '../js/games/index.js';
import * as sevenSekop from '../js/games/seven-sekop.js';
import * as uno from '../js/games/uno.js';
import * as ludo from '../js/games/ludo.js';
import { viewForPlayer, playCard } from '../js/rules.js';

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
  assert.equal(GAME_LIST.length, 3);
  assert.deepEqual(Object.keys(GAMES).sort(), ['ludo', 'seven-sekop', 'uno']);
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
  assert.deepEqual(uno.defaultSettings(), { target: 500 });
  assert.deepEqual(uno.normalizeSettings({ target: 1 }), { target: 50 });
  assert.deepEqual(uno.normalizeSettings({ target: 99999 }), { target: 2000 });
  assert.deepEqual(uno.normalizeSettings({}), { target: 500 });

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
  assert.ok(rolledView.dice >= 1 && rolledView.dice <= 6);
  assert.equal(ludo.handleAction(state, 'p2', { type: 'roll' }).ok, false);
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
