import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUITS,
  makeDeck,
  createMatch,
  legalMoves,
  playCard,
  discardCard,
  passTurn,
  cardPoints,
  startNextRound,
  resetMatch,
  finishRound,
  cardRank,
  playOptionsForCard,
} from '../js/rules.js';

function makeState(overrides = {}) {
  const table = {};
  for (const s of SUITS) table[s] = { opened: false, low: 7, high: 7, lowClosed: false, highClosed: false, closed: false };
  if (overrides.table) for (const s of Object.keys(overrides.table)) table[s] = { ...table[s], ...overrides.table[s] };
  const players = overrides.players || [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }];
  const hands = { p1: [], p2: [], p3: [], p4: [] };
  const dead = { p1: [], p2: [], p3: [], p4: [] };
  const scores = { p1: 0, p2: 0, p3: 0, p4: 0 };
  for (const p of players) {
    hands[p.id] = [];
    dead[p.id] = [];
    scores[p.id] = 0;
  }
  if (overrides.hands) for (const id of Object.keys(overrides.hands)) hands[id] = overrides.hands[id].slice();
  if (overrides.dead) for (const id of Object.keys(overrides.dead)) dead[id] = overrides.dead[id].slice();
  if (overrides.scores) for (const id of Object.keys(overrides.scores)) scores[id] = overrides.scores[id];
  return {
    phase: 'playing',
    round: 1,
    target: 100,
    players,
    scores,
    hands,
    dead,
    table,
    aceMode: null,
    turn: 'p1',
    starterId: 'p1',
    log: [],
    lastRound: null,
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => !['table', 'players', 'hands', 'dead', 'scores'].includes(k))),
  };
}

test('dek 52 kartu unik', () => {
  const deck = makeDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck).size, 52);
  assert.equal(deck.filter((c) => c[0] === 'S').length, 13);
});

test('pembagian kartu 2, 3, 4 pemain dan pembuka 7 sekop', () => {
  for (const n of [2, 3, 4]) {
    const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1) }));
    const state = createMatch(players, 100);
    const counts = players.map((p) => state.hands[p.id].length).sort((a, b) => a - b);
    if (n === 2) assert.deepEqual(counts, [25, 26]);
    if (n === 3) assert.ok(counts.reduce((a, b) => a + b, 0) === 51 && counts[2] - counts[0] <= 2);
    if (n === 4) assert.deepEqual(counts, [12, 13, 13, 13]);
    assert.equal(state.table.S.opened, true);
    assert.equal(state.table.S.low, 7);
    assert.equal(state.table.S.high, 7);
    const allHands = players.flatMap((p) => state.hands[p.id]);
    assert.equal(allHands.includes('S7'), false);
    assert.equal(allHands.length, 51);
    assert.notEqual(state.turn, state.starterId);
    const starterIdx = players.findIndex((p) => p.id === state.starterId);
    assert.equal(state.turn, players[(starterIdx + 1) % n].id);
  }
});

test('validasi jumlah pemain dan target skor', () => {
  assert.throws(() => createMatch([{ id: 'p1', name: 'A' }], 100));
  assert.throws(() => createMatch([1, 2, 3, 4, 5].map((i) => ({ id: 'p' + i, name: 'P' + i })), 100));
  assert.throws(() => createMatch([{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }], 49));
  assert.throws(() => createMatch([{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }], 1001));
});

test('berurutan naik dan turun dari 7', () => {
  const state = makeState({ table: { H: { opened: true } }, hands: { p1: ['H8', 'H6', 'H10'], p2: ['C3'] }, turn: 'p1' });
  const moves = legalMoves(state, 'p1');
  assert.deepEqual(moves.plays.map((p) => p.card).sort(), ['H6', 'H8']);
  assert.equal(discardCard(state, 'p1', 'H10').ok, false);
  assert.equal(playCard(state, 'p1', 'H8').ok, true);
  assert.equal(state.table.H.high, 8);
  assert.equal(state.turn, 'p2');
  state.turn = 'p1';
  assert.equal(playCard(state, 'p1', 'H6').ok, true);
  assert.equal(state.table.H.low, 6);
  state.turn = 'p1';
  assert.equal(playCard(state, 'p1', 'H10').ok, false);
});

test('harus main kalau bisa', () => {
  const state = makeState({ table: { H: { opened: true } }, hands: { p1: ['H8', 'C3', 'D4'] }, turn: 'p1' });
  const moves = legalMoves(state, 'p1');
  assert.equal(moves.plays.length, 1);
  assert.equal(moves.discards.length, 0);
  assert.equal(moves.canPass, false);
  assert.equal(discardCard(state, 'p1', 'C3').ok, false);
  assert.equal(passTurn(state, 'p1').ok, false);
});

test('membuka suit baru dengan 7 dan 7 selalu bisa dimainkan', () => {
  const state = makeState({ hands: { p1: ['D7', 'H6'] }, turn: 'p1' });
  const moves = legalMoves(state, 'p1');
  assert.deepEqual(moves.plays, [{ card: 'D7', aceSide: null }]);
  assert.equal(discardCard(state, 'p1', 'H6').ok, false);
  assert.equal(playCard(state, 'p1', 'D7').ok, true);
  assert.equal(state.table.D.opened, true);
  assert.equal(state.table.D.low, 7);
  assert.equal(state.table.D.high, 7);
});

test('6 dan 8 tidak boleh dibuang mati, boleh lewati giliran', () => {
  const state = makeState({ hands: { p1: ['H6', 'C8'], p2: ['D3'] }, turn: 'p1' });
  const moves = legalMoves(state, 'p1');
  assert.equal(moves.plays.length, 0);
  assert.equal(moves.discards.length, 0);
  assert.equal(moves.canPass, true);
  assert.equal(discardCard(state, 'p1', 'H6').ok, false);
  assert.equal(discardCard(state, 'p1', 'C8').ok, false);
  assert.equal(passTurn(state, 'p1').ok, true);
  assert.equal(state.turn, 'p2');
});

test('buang mati hanya saat tidak bisa main dan tersembunyi di log', () => {
  const state = makeState({ hands: { p1: ['H6', 'C3', 'D8', 'SQ'] }, turn: 'p1' });
  const moves = legalMoves(state, 'p1');
  assert.equal(moves.plays.length, 0);
  assert.deepEqual(moves.discards.slice().sort(), ['C3', 'SQ']);
  assert.equal(moves.canPass, false);
  assert.equal(discardCard(state, 'p1', 'H6').ok, false);
  assert.equal(discardCard(state, 'p1', 'C3').ok, true);
  assert.deepEqual(state.dead.p1, ['C3']);
  assert.equal(state.hands.p1.includes('C3'), false);
  assert.deepEqual(state.log[state.log.length - 1], { type: 'kill', playerId: 'p1' });
});

test('kartu mati memblokir deret secara alami', () => {
  const state = makeState({ table: { S: { opened: true } }, hands: { p1: ['S9'], p2: ['S8', 'S10'] }, turn: 'p1' });
  assert.equal(discardCard(state, 'p1', 'S9').ok, true);
  assert.equal(state.turn, 'p2');
  const moves = legalMoves(state, 'p2');
  assert.deepEqual(moves.plays, [{ card: 'S8', aceSide: null }]);
  assert.equal(playCard(state, 'p2', 'S8').ok, true);
  state.turn = 'p2';
  assert.equal(legalMoves(state, 'p2').plays.length, 0);
  assert.equal(playCard(state, 'p2', 'S10').ok, false);
});

test('As di atas nilai 15 dan menutup seluruh suit (sisa kartu jadi mati)', () => {
  const state = makeState({
    table: { S: { opened: true, low: 5, high: 13 } },
    hands: { p1: ['SA', 'S4'], p2: ['S6', 'S8', 'C3'] },
    turn: 'p1',
  });
  assert.deepEqual(playOptionsForCard(state, 'SA'), ['high']);
  assert.equal(playCard(state, 'p1', 'SA', 'high').ok, true);
  assert.equal(state.aceMode, 'high');
  assert.equal(state.table.S.high, 14);
  assert.equal(state.table.S.highClosed, true);
  assert.equal(state.table.S.closed, true);
  assert.equal(cardPoints('SA', state.aceMode), 15);
  assert.deepEqual(playOptionsForCard(state, 'S4'), []);
  assert.deepEqual(playOptionsForCard(state, 'C3'), []);
  assert.equal(state.turn, 'p2');
  const p2Moves = legalMoves(state, 'p2');
  assert.equal(p2Moves.plays.length, 0);
  assert.ok(p2Moves.discards.includes('S6'));
  assert.ok(p2Moves.discards.includes('S8'));
  assert.ok(p2Moves.discards.includes('C3'));
  state.turn = 'p1';
  assert.ok(legalMoves(state, 'p1').discards.includes('S4'));
  assert.equal(discardCard(state, 'p1', 'S4').ok, true);
  assert.deepEqual(state.dead.p1, ['S4']);
  const state3 = makeState({ table: { H: { opened: true, low: 2, high: 13 } }, hands: { p2: ['HA', 'H3'] }, aceMode: 'high', turn: 'p2' });
  assert.deepEqual(playOptionsForCard(state3, 'HA'), ['high']);
  assert.equal(playCard(state3, 'p2', 'HA', 'high').ok, true);
  assert.equal(state3.table.H.closed, true);
  assert.deepEqual(playOptionsForCard(state3, 'H3'), []);
});

test('As di bawah nilai 1 dan menutup seluruh suit', () => {
  const state = makeState({
    table: { S: { opened: true, low: 2, high: 13 } },
    hands: { p1: ['SA'], p2: ['HA'] },
    turn: 'p1',
  });
  assert.equal(playCard(state, 'p1', 'SA', 'low').ok, true);
  assert.equal(state.aceMode, 'low');
  assert.equal(state.table.S.low, 1);
  assert.equal(state.table.S.lowClosed, true);
  assert.equal(state.table.S.closed, true);
  assert.equal(cardPoints('SA', state.aceMode), 1);
  state.table.H = { opened: true, low: 2, high: 13, lowClosed: false, highClosed: false, closed: false };
  state.turn = 'p2';
  assert.deepEqual(playOptionsForCard(state, 'HA'), ['low']);
  assert.equal(playCard(state, 'p2', 'HA', 'low').ok, true);
  assert.equal(state.table.H.low, 1);
  assert.equal(state.table.H.closed, true);
});

test('As mati tanpa konvensi bernilai 1', () => {
  assert.equal(cardPoints('CA', null), 1);
  assert.equal(cardPoints('CA', 'low'), 1);
  assert.equal(cardPoints('CA', 'high'), 15);
});

test('giliran melewati pemain yang kartunya habis', () => {
  const state = makeState({
    players: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }, { id: 'p3', name: 'C' }],
    table: { H: { opened: true } },
    hands: { p1: ['H8'], p2: [], p3: ['H9'] },
    turn: 'p1',
  });
  assert.equal(playCard(state, 'p1', 'H8').ok, true);
  assert.equal(state.turn, 'p3');
});

test('akhir putaran: jumlah kartu mati, akumulasi skor, dan terbakar', () => {
  const state = makeState({
    table: { H: { opened: true } },
    hands: { p1: ['H8'], p2: [] },
    dead: { p1: ['H10', 'DJ'], p2: ['CA', 'C2'] },
    aceMode: 'high',
    target: 50,
    turn: 'p1',
  });
  assert.equal(playCard(state, 'p1', 'H8').ok, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.roundPoints.p1, 21);
  assert.equal(state.lastRound.roundPoints.p2, 17);
  assert.deepEqual(state.lastRound.totals, { p1: 21, p2: 17 });
  assert.deepEqual(state.lastRound.burned, []);
  state.scores.p1 = 45;
  state.phase = 'playing';
  state.hands = { p1: [], p2: [], p3: [], p4: [] };
  state.dead = { p1: ['D9'], p2: [], p3: [], p4: [] };
  finishRound(state);
  assert.equal(state.phase, 'gameEnd');
  assert.equal(state.scores.p1, 54);
  assert.deepEqual(state.lastRound.burned.sort(), ['p1']);
});

test('hitung ulang target setelah skor lampaui batas', () => {
  const state = makeState({
    players: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }],
    hands: { p1: [], p2: [] },
    dead: { p1: ['C8'], p2: ['D7'] },
    scores: { p1: 45, p2: 40 },
    target: 50,
  });
  finishRound(state);
  assert.equal(state.phase, 'gameEnd');
  assert.equal(state.scores.p1, 53);
  assert.equal(state.scores.p2, 47);
  assert.deepEqual(state.lastRound.burned, ['p1']);
});

test('putaran berikutnya mempertahankan skor dan reset skor', () => {
  const players = [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }];
  const state = createMatch(players, 100);
  state.phase = 'roundEnd';
  state.scores.p1 = 12;
  state.scores.p2 = 30;
  const ok = startNextRound(state);
  assert.equal(ok.ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.phase, 'playing');
  assert.equal(state.scores.p1, 12);
  assert.equal(state.scores.p2, 30);
  assert.equal(state.table.S.opened, true);
  resetMatch(state);
  assert.equal(state.round, 1);
  assert.equal(state.scores.p1, 0);
  assert.equal(state.scores.p2, 0);
});

test('kartu dengan rank terbaca dengan benar', () => {
  assert.equal(cardRank('SJ'), 11);
  assert.equal(cardRank('HQ'), 12);
  assert.equal(cardRank('DK'), 13);
  assert.equal(cardRank('CA'), 14);
  assert.equal(cardRank('S10'), 10);
  assert.equal(cardRank('C2'), 2);
});
