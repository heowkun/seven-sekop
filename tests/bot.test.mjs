import test from 'node:test';
import assert from 'node:assert/strict';
import { SUITS, createMatch, playCard, discardCard, passTurn, legalMoves } from '../js/rules.js';
import { chooseBotAction } from '../js/bot.js';

function makeState(overrides = {}) {
  const table = {};
  for (const s of SUITS) table[s] = { opened: false, low: 7, high: 7, lowClosed: false, highClosed: false, closed: false };
  if (overrides.table) for (const s of Object.keys(overrides.table)) table[s] = { ...table[s], ...overrides.table[s] };
  const players = overrides.players || [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }];
  const hands = {};
  const dead = {};
  const scores = {};
  for (const p of players) {
    hands[p.id] = (overrides.hands && overrides.hands[p.id]) || [];
    dead[p.id] = [];
    scores[p.id] = 0;
  }
  return {
    phase: 'playing',
    round: 1,
    target: 100,
    players,
    scores,
    hands,
    dead,
    table,
    aceMode: overrides.aceMode ?? null,
    turn: 'p1',
    starterId: 'p1',
    log: [],
    lastRound: null,
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => !['table', 'players', 'hands', 'aceMode'].includes(k))),
  };
}

test('bot memainkan kartu legal dengan prioritas nilai tinggi', () => {
  const state = makeState({ table: { H: { opened: true } }, hands: { p1: ['H8', 'H6', 'C3'], p2: ['C5'] } });
  const action = chooseBotAction(state, 'p1');
  assert.equal(action.type, 'play');
  assert.equal(action.card, 'H8');
  assert.equal(playCard(state, 'p1', action.card, action.aceSide).ok, true);
});

test('bot membuka suit baru dengan kartu 7', () => {
  const state = makeState({ table: { S: { opened: true } }, hands: { p1: ['H7', 'C3'], p2: ['C5'] } });
  const action = chooseBotAction(state, 'p1');
  assert.equal(action.type, 'play');
  assert.equal(action.card, 'H7');
  assert.equal(playCard(state, 'p1', action.card, action.aceSide).ok, true);
});

test('bot membuang kartu mati bernilai terendah dan bukan 6/8', () => {
  const state = makeState({ table: { S: { opened: true } }, hands: { p1: ['C9', 'D4', 'C6', 'C8'], p2: ['D5'] } });
  const action = chooseBotAction(state, 'p1');
  assert.equal(action.type, 'discard');
  assert.equal(action.card, 'D4');
  assert.equal(discardCard(state, 'p1', action.card).ok, true);
});

test('bot melewati giliran saat hanya tersisa 6/8 yang tidak bisa dimainkan', () => {
  const state = makeState({ table: { S: { opened: true } }, hands: { p1: ['C6', 'D8'], p2: ['D5'] } });
  const action = chooseBotAction(state, 'p1');
  assert.deepEqual(action, { type: 'pass' });
  assert.equal(passTurn(state, 'p1').ok, true);
});

test('bot memilih sisi As yang valid', () => {
  const state = makeState({
    table: { H: { opened: true, high: 13, low: 2 } },
    hands: { p1: ['HA'], p2: ['C5'] },
  });
  const action = chooseBotAction(state, 'p1');
  assert.equal(action.type, 'play');
  assert.ok(action.aceSide === 'high' || action.aceSide === 'low');
  assert.equal(playCard(state, 'p1', action.card, action.aceSide).ok, true);
});

test('bot menghindari mengunci As tinggi jika masih memegang As lain', () => {
  const state = makeState({
    table: { H: { opened: true, high: 13, low: 2 }, S: { opened: true, high: 13, low: 2 } },
    hands: { p1: ['HA', 'SA'], p2: ['C5'] },
  });
  const action = chooseBotAction(state, 'p1');
  assert.equal(action.type, 'play');
  assert.equal(action.aceSide, 'low');
  assert.equal(playCard(state, 'p1', action.card, action.aceSide).ok, true);
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('simulasi putaran penuh 4 bot tidak pernah menghasilkan aksi ilegal', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const rng = mulberry32(seed);
    const players = [1, 2, 3, 4].map((i) => ({ id: 'p' + i, name: 'Bot ' + i, isBot: true }));
    const state = createMatch(players, 100, rng);
    let guard = 0;
    while (state.phase === 'playing' && guard < 4000) {
      guard++;
      const action = chooseBotAction(state, state.turn);
      assert.ok(action, `seed ${seed}: bot tidak punya aksi`);
      let res;
      if (action.type === 'play') res = playCard(state, state.turn, action.card, action.aceSide);
      else if (action.type === 'discard') res = discardCard(state, state.turn, action.card);
      else res = passTurn(state, state.turn);
      assert.equal(res.ok, true, `seed ${seed}: ${JSON.stringify(action)} -> ${res.error}`);
    }
    assert.notEqual(state.phase, 'playing', `seed ${seed}: putaran tidak selesai`);
    assert.ok(state.lastRound, `seed ${seed}: hasil putaran tidak ada`);
  }
});

test('bot tidak memilih aksi saat bukan gilirannya', () => {
  const state = makeState({ table: { H: { opened: true } }, hands: { p1: ['H8'], p2: ['H6'] }, turn: 'p2' });
  assert.deepEqual(legalMoves(state, 'p1').plays, []);
  assert.equal(chooseBotAction(state, 'p1'), null);
});
