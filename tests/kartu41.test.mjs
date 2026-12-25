import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD41_TARGET,
  points41,
  bestSuit41,
  score41,
  scoreBySuit,
  createKartu41Match,
  kartu41Action,
  kartu41View,
  finishKartu41Round,
  nextKartu41Round,
  resetKartu41Match,
} from '../js/kartu41-rules.js';
import { chooseKartu41BotAction } from '../js/kartu41-bot.js';

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makePlayers(count = 3) {
  return Array.from({ length: count }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1), isBot: i > 0 }));
}

function makeState(overrides = {}) {
  const state = createKartu41Match(makePlayers(3), 100, seeded(42));
  state.hands = {
    p1: ['S2', 'S3', 'H4', 'H5'],
    p2: ['C2', 'C3', 'D4', 'D5'],
    p3: ['S6', 'S7', 'H8', 'H9'],
  };
  state.discard = ['C10'];
  state.deck = ['SA', 'SK', 'SQ', 'SJ', 'HA', 'HK', 'D2', 'D3'];
  state.turn = 'p1';
  state.drawn = false;
  state.phase = 'playing';
  state.round = 1;
  state.lastRound = null;
  state.log = [];
  state.lastDraw = null;
  state.lastDiscard = null;
  return Object.assign(state, overrides);
}

test('nilai kartu: As 11, J/Q/K 10, angka sesuai nilai; skor satu kembang tertinggi', () => {
  assert.equal(points41('SA'), 11);
  assert.equal(points41('HK'), 10);
  assert.equal(points41('DQ'), 10);
  assert.equal(points41('CJ'), 10);
  assert.equal(points41('S7'), 7);
  assert.equal(points41('D10'), 10);

  assert.equal(score41([]), 0);
  assert.equal(score41(['SK', 'SQ', 'SJ']), 30);
  assert.equal(score41(['SK', 'SQ', 'SJ', 'SA']), 41);
  // Kembang berbeda mengurangi kembang utama.
  assert.equal(score41(['SK', 'SQ', 'SJ', 'SA', 'C2']), 39);
  assert.equal(score41(['S2', 'S3', 'H4', 'H5']), 4);
  assert.equal(score41(['H2', 'H3', 'D10', 'D9', 'CA']), 3);
  assert.equal(score41(['S10', 'H10', 'D10', 'C10']), -20);
  assert.deepEqual(scoreBySuit(['S2', 'S3', 'H4', 'H5']), { S: 5, H: 9, D: 0, C: 0 });
  assert.deepEqual(bestSuit41(['SK', 'SQ', 'H2', 'H3']), { suit: 'S', gross: 20, penalty: 5, net: 15 });
  assert.deepEqual(bestSuit41(['SK', 'SQ', 'SJ', 'SA']), { suit: 'S', gross: 41, penalty: 0, net: 41 });
});

test('pembagian awal: 4 kartu per pemain, 1 buangan, sisa deck sesuai jumlah pemain', () => {
  for (const count of [2, 3, 4, 5, 6]) {
    const state = createKartu41Match(makePlayers(count), 100, seeded(count));
    assert.equal(state.phase, 'playing');
    assert.equal(state.round, 1);
    assert.equal(state.turn, 'p1');
    assert.equal(state.drawn, false);
    assert.equal(state.lastRound, null);
    for (const p of state.players) {
      assert.equal(state.hands[p.id].length, 4);
      assert.equal(p.score, 0);
    }
    assert.equal(state.discard.length, 1);
    assert.equal(state.deck.length, 52 - count * 4 - 1);
    const all = [...state.deck, ...state.discard, ...Object.values(state.hands).flat()];
    assert.equal(new Set(all).size, 52);
  }
  assert.throws(() => createKartu41Match(makePlayers(1)), /2.6/);
  assert.throws(() => createKartu41Match(makePlayers(7)), /2.6/);
});

test('alur giliran: ambil lalu buang, giliran berpindah, aksi ilegal ditolak', () => {
  const state = makeState();
  const first = state.turn;
  assert.equal(first, 'p1');

  assert.equal(kartu41Action(state, 'p2', { type: 'draw' }).ok, false);
  assert.equal(kartu41Action(state, 'p1', { type: 'discard', card: 'S2' }).ok, false);
  assert.equal(kartu41Action(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(kartu41Action(state, 'p1', null).ok, false);

  const deckBefore = state.deck.length;
  assert.equal(kartu41Action(state, 'p1', { type: 'draw' }).ok, true);
  assert.equal(state.hands.p1.length, 5);
  assert.equal(state.deck.length, deckBefore - 1);
  assert.equal(state.drawn, true);
  const drawn = state.hands.p1[4];
  assert.equal(drawn, 'D3');
  assert.equal(kartu41Action(state, 'p1', { type: 'draw' }).ok, false);
  assert.equal(kartu41Action(state, 'p1', { type: 'knock' }).ok, false);
  assert.equal(kartu41Action(state, 'p1', { type: 'discard', card: 'XX' }).ok, false);

  const view = kartu41View(state, 'p1');
  assert.equal(view.drawn, true);
  assert.equal(view.drawnCard, 'D3');

  assert.equal(kartu41Action(state, 'p1', { type: 'discard', card: 'D3' }).ok, true);
  assert.equal(state.hands.p1.length, 4);
  assert.equal(state.drawn, false);
  assert.equal(state.turn, 'p2');
  assert.equal(state.discard[state.discard.length - 1], 'D3');
  assert.equal(state.log[state.log.length - 1].type, 'discard');
  assert.equal(state.log[state.log.length - 1].card, 'D3');

  assert.equal(kartu41Action(state, 'p2', { type: 'draw' }).ok, true);
  assert.equal(kartu41Action(state, 'p2', { type: 'discard', card: state.hands.p2[4] }).ok, true);
  assert.equal(state.turn, 'p3');
  assert.equal(kartu41Action(state, 'p3', { type: 'draw' }).ok, true);
  assert.equal(kartu41Action(state, 'p3', { type: 'discard', card: state.hands.p3[4] }).ok, true);
  assert.equal(state.turn, 'p1');
});

test('ambil kartu teratas buangan: pengganti ambil dari tumpukan, hanya kartu paling atas', () => {
  const state = makeState({ discard: ['C10', 'D9'] });
  const before = kartu41View(state, 'p1');
  assert.equal(before.canTakeDiscard, true);
  assert.equal(before.top, 'D9');
  assert.equal(before.drawnFrom, null);
  const beforeP2 = kartu41View(state, 'p2');
  assert.equal(beforeP2.canTakeDiscard, false);
  assert.equal(beforeP2.top, 'D9');
  assert.equal('hands' in beforeP2, false);

  assert.equal(kartu41Action(state, 'p2', { type: 'takeDiscard' }).ok, false);
  assert.equal(kartu41Action(state, 'p1', { type: 'discard', card: 'S2' }).ok, false);

  const res = kartu41Action(state, 'p1', { type: 'takeDiscard' });
  assert.equal(res.ok, true);
  assert.deepEqual(state.hands.p1, ['S2', 'S3', 'H4', 'H5', 'D9']);
  assert.equal(state.drawn, true);
  assert.deepEqual(state.discard, ['C10']);
  assert.deepEqual(state.lastDraw, { playerId: 'p1', card: 'D9', from: 'discard' });
  assert.equal(state.log[state.log.length - 1].type, 'takeDiscard');
  assert.equal(state.log[state.log.length - 1].card, 'D9');
  assert.equal(state.log[state.log.length - 1].playerId, 'p1');

  const afterTake = kartu41View(state, 'p1');
  assert.equal(afterTake.drawn, true);
  assert.equal(afterTake.drawnCard, 'D9');
  assert.equal(afterTake.drawnFrom, 'discard');
  assert.equal(afterTake.hand.length, 5);
  assert.equal(afterTake.top, 'C10');
  assert.equal(afterTake.canTakeDiscard, false);
  assert.equal(kartu41Action(state, 'p1', { type: 'takeDiscard' }).ok, false);
  assert.equal(kartu41Action(state, 'p1', { type: 'draw' }).ok, false);
  assert.equal(state.discard.length, 1);
  assert.equal(state.hands.p1.length, 5);

  assert.equal(kartu41Action(state, 'p1', { type: 'discard', card: 'D9' }).ok, true);
  assert.deepEqual(state.discard, ['C10', 'D9']);
  assert.deepEqual(state.lastDiscard, { playerId: 'p1', card: 'D9' });
  assert.equal(state.turn, 'p2');
  assert.equal(state.drawn, false);
  assert.equal(kartu41View(state, 'p1').canTakeDiscard, false);
  assert.equal(kartu41View(state, 'p2').canTakeDiscard, true);
  assert.equal(kartu41View(state, 'p2').top, 'D9');

  assert.equal(kartu41Action(state, 'p2', { type: 'takeDiscard' }).ok, true);
  assert.equal(state.hands.p2[state.hands.p2.length - 1], 'D9');
  assert.deepEqual(state.discard, ['C10']);
  assert.equal(kartu41View(state, 'p2').drawnFrom, 'discard');
});

test('ambil buangan: tolak tumpukan kosong dan kartu buangan sendiri', () => {
  const empty = makeState({ discard: [] });
  assert.equal(kartu41View(empty, 'p1').canTakeDiscard, false);
  const emptyRes = kartu41Action(empty, 'p1', { type: 'takeDiscard' });
  assert.equal(emptyRes.ok, false);
  assert.equal(empty.deck.length, 8);
  assert.equal(empty.drawn, false);

  const own = makeState({ discard: ['C10', 'D3'], lastDiscard: { playerId: 'p1', card: 'D3' } });
  assert.equal(kartu41View(own, 'p1').canTakeDiscard, false);
  assert.equal(kartu41View(own, 'p1').top, 'D3');
  const ownRes = kartu41Action(own, 'p1', { type: 'takeDiscard' });
  assert.equal(ownRes.ok, false);
  assert.deepEqual(own.discard, ['C10', 'D3']);
  assert.equal(kartu41View(own, 'p2').canTakeDiscard, false);
  const nextTurn = { ...own, turn: 'p2' };
  assert.equal(kartu41View(nextTurn, 'p1').canTakeDiscard, false);
  assert.equal(kartu41View(nextTurn, 'p2').canTakeDiscard, true);
});

test('ambil kartu teratas buangan lalu membuang kartu lain hingga 41 → menang putaran', () => {
  const state = makeState({
    discard: ['C10', 'SA'],
    hands: {
      p1: ['SK', 'SQ', 'SJ', 'C2'],
      p2: ['C2', 'C3', 'D4', 'D5'],
      p3: ['S6', 'S7', 'H8', 'H9'],
    },
  });
  assert.equal(kartu41Action(state, 'p1', { type: 'takeDiscard' }).ok, true);
  assert.deepEqual(state.hands.p1, ['SK', 'SQ', 'SJ', 'C2', 'SA']);
  const res = kartu41Action(state, 'p1', { type: 'discard', card: 'C2' });
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, '41');
  assert.equal(state.lastRound.knocker, 'p1');
  assert.deepEqual(state.lastRound.winners, ['p1']);
  assert.equal(state.lastRound.scores.p1, 41);
});

test('ambil buangan saat tumpukan kartu habis tidak mengakhiri putaran sebelum membuang', () => {
  const state = makeState({
    deck: [],
    discard: ['C10', 'D9'],
    hands: {
      p1: ['S2', 'S3', 'H4', 'H5'],
      p2: ['C2', 'C3', 'D4', 'D5'],
      p3: ['S6', 'S7', 'H8', 'H9'],
    },
  });
  assert.equal(kartu41Action(state, 'p1', { type: 'takeDiscard' }).ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.deck.length, 0);
  const res = kartu41Action(state, 'p1', { type: 'discard', card: 'D9' });
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, 'stockOut');
  assert.equal(state.lastRound.scores.p1, 4);
});

test('membuang kartu hingga skor 41 langsung memenangkan putaran', () => {
  const state = makeState({
    hands: {
      p1: ['SK', 'SQ', 'SJ', 'SA', 'C2'],
      p2: ['C2', 'C3', 'D4', 'D5'],
      p3: ['S6', 'S7', 'H8', 'H9'],
    },
    drawn: true,
    lastDraw: { playerId: 'p1', card: 'C2' },
  });
  const res = kartu41Action(state, 'p1', { type: 'discard', card: 'C2' });
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, '41');
  assert.equal(state.lastRound.knocker, 'p1');
  assert.deepEqual(state.lastRound.winners, ['p1']);
  assert.equal(state.lastRound.scores.p1, 41);
  assert.equal(state.players.find((p) => p.id === 'p1').score, 41);
  assert.equal(state.log.some((e) => e.type === 'discard' && e.fortyOne === true), true);
});

test('knock 41 maupun Tutup (PD) sebelum ambil kartu mengakhiri putaran', () => {
  // Tutup (PD) di bawah 41 tetap sah sebelum ambil kartu, pemenang ditentukan skor net tertinggi.
  const pdState = makeState({
    hands: {
      p1: ['SK', 'SQ', 'SJ', 'H2'], // 30 - 2 = 28
      p2: ['C2', 'C3', 'C4', 'C5'], // 14
      p3: ['D2', 'D3', 'D4', 'D5'], // 14
    },
  });
  assert.equal(kartu41Action(pdState, 'p2', { type: 'knock' }).ok, false);
  const pdRes = kartu41Action(pdState, 'p1', { type: 'knock' });
  assert.equal(pdRes.ok, true);
  assert.equal(pdRes.roundEnded, true);
  assert.equal(pdState.phase, 'roundEnd');
  assert.equal(pdState.lastRound.reason, 'pd');
  assert.equal(pdState.lastRound.knocker, 'p1');
  assert.deepEqual(pdState.lastRound.winners, ['p1']);
  assert.equal(pdState.lastRound.scores.p1, 28);

  // Jika PD tapi ternyata lawan lebih tinggi, lawan yang menang dan yang PD minus sesuai angka kartunya.
  const pdLose = makeState({
    hands: {
      p1: ['SK', 'H2', 'H3', 'H4'], // 10 - 9 = 1 -> gagal PD jadi -1
      p2: ['CA', 'CK', 'CQ', 'CJ'], // 41
      p3: ['D2', 'D3', 'D4', 'D5'], // 14
    },
  });
  assert.equal(kartu41Action(pdLose, 'p1', { type: 'knock' }).ok, true);
  assert.equal(pdLose.lastRound.reason, 'pd');
  assert.equal(pdLose.lastRound.pdFailed, true);
  assert.equal(pdLose.lastRound.scores.p1, -1);
  assert.equal(pdLose.players.find((p) => p.id === 'p1').score, -1);
  assert.deepEqual(pdLose.lastRound.winners, ['p2']);

  // Knock tepat 41 tetap pakai reason 'knock'.
  const state = makeState({
    hands: {
      p1: ['HK', 'HQ', 'HJ', 'HA'],
      p2: ['C2', 'C3', 'C4', 'C5'],
      p3: ['D2', 'D3', 'D4', 'D5'],
    },
  });
  assert.equal(kartu41Action(state, 'p2', { type: 'knock' }).ok, false);
  const res = kartu41Action(state, 'p1', { type: 'knock' });
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, 'knock');
  assert.equal(state.lastRound.knocker, 'p1');
  assert.deepEqual(state.lastRound.winners, ['p1']);
  assert.equal(state.log.some((e) => e.type === 'knock'), true);
});

test('tumpukan habis mengakhiri putaran dan skor tertinggi menang', () => {
  const state = makeState({
    hands: {
      p1: ['S2', 'S3', 'S4', 'S5'],
      p2: ['C2', 'C3', 'D4', 'D5'],
      p3: ['S6', 'S7', 'H8', 'H9'],
    },
    deck: ['H2'],
  });
  assert.equal(kartu41Action(state, 'p1', { type: 'draw' }).ok, true);
  assert.equal(state.deck.length, 0);
  assert.equal(state.phase, 'playing');
  assert.equal(kartu41Action(state, 'p1', { type: 'discard', card: 'H2' }).ok, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, 'stockOut');
  assert.equal(state.lastRound.scores.p1, 14);
  assert.equal(state.lastRound.scores.p2, 4);
  assert.equal(state.lastRound.scores.p3, 4);
  assert.deepEqual(state.lastRound.winners, ['p1']);

  const emptyDeck = makeState({ deck: [], hands: { p1: ['S2', 'S3', 'H4', 'H5'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] } });
  const res = kartu41Action(emptyDeck, 'p1', { type: 'draw' });
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(emptyDeck.phase, 'roundEnd');
  assert.equal(emptyDeck.lastRound.reason, 'stockOut');
});

test('akhir putaran menambah skor semua pemain; target terlampaui → gameEnd dengan total tertinggi juara', () => {
  const state = makeState({
    target: 100,
    hands: {
      p1: ['SK', 'SQ', 'H2', 'H3'],
      p2: ['HA', 'HK', 'C2', 'C3'],
      p3: ['D2', 'D3', 'C4', 'C5'],
    },
    players: [
      { id: 'p1', name: 'P1', score: 85 },
      { id: 'p2', name: 'P2', score: 90 },
      { id: 'p3', name: 'P3', score: 10 },
    ],
  });
  const res = finishKartu41Round(state, { reason: 'stockOut' });
  assert.equal(res.ok, true);
  assert.equal(state.phase, 'gameEnd');
  // p1: 20 - 5 = 15, p2: 21 - 5 = 16, p3: 9 - 5 = 4
  assert.deepEqual(state.lastRound.scores, { p1: 15, p2: 16, p3: 4 });
  assert.deepEqual(state.lastRound.totals, { p1: 100, p2: 106, p3: 14 });
  assert.deepEqual(state.lastRound.winners, ['p2']);
  assert.equal(state.lastRound.championId, 'p2');
  assert.equal(state.lastRound.championTotal, 106);
  assert.equal(state.players.find((p) => p.id === 'p1').score, 100);
  assert.equal(state.players.find((p) => p.id === 'p2').score, 106);

  const mid = makeState({
    target: 100,
    hands: {
      p1: ['SK', 'SQ', 'H2', 'H3'],
      p2: ['HA', 'HK', 'C2', 'C3'],
      p3: ['D2', 'D3', 'C4', 'C5'],
    },
  });
  finishKartu41Round(mid, { reason: 'stockOut' });
  assert.equal(mid.phase, 'roundEnd');
  assert.equal(mid.lastRound.championId, null);
  assert.deepEqual(mid.lastRound.winners, ['p2']);
  assert.equal(mid.players.find((p) => p.id === 'p2').score, 16);
});

test('putaran berikutnya: pemenang memulai, kartu dibagi ulang; reset menghapus skor', () => {
  const state = makeState();
  finishKartu41Round(state, { reason: 'stockOut' });
  assert.equal(state.phase, 'roundEnd');
  assert.deepEqual(state.lastRound.winners, ['p1', 'p2', 'p3']);

  const next = nextKartu41Round(state, seeded(9));
  assert.equal(next.ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.phase, 'playing');
  assert.equal(state.lastRound, null);
  assert.equal(state.turn, 'p1');
  assert.equal(state.drawn, false);
  for (const p of state.players) {
    assert.equal(state.hands[p.id].length, 4);
  }
  assert.equal(state.players.find((p) => p.id === 'p2').score, 4);
  assert.equal(state.deck.length, 52 - 12 - 1);
  assert.equal(nextKartu41Round(state).ok, false);

  const resetRes = resetKartu41Match(state, seeded(11));
  assert.equal(resetRes.ok, true);
  assert.equal(state.round, 1);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 'p1');
  assert.equal(state.lastRound, null);
  for (const p of state.players) {
    assert.equal(p.score, 0);
    assert.equal(state.hands[p.id].length, 4);
  }
  assert.equal(state.log.some((e) => e.type === 'round' && e.round === 1), true);
});

test('view pemain menyembunyikan tangan lawan dan menampilkan skor kembang', () => {
  const state = makeState();
  const view = kartu41View(state, 'p1', {
    connected: { p1: true, p2: false, p3: true },
    extra: { code: 'K41X', hostId: 'p1', gameId: 'kartu41' },
  });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'K41X');
  assert.equal(view.gameId, 'kartu41');
  assert.deepEqual(view.hand, ['S2', 'S3', 'H4', 'H5']);
  assert.deepEqual(view.suitScores, { S: 5, H: 9, D: 0, C: 0 });
  assert.deepEqual(view.bestSuit, { suit: 'H', gross: 9, penalty: 5, net: 4 });
  assert.equal(view.myScore, 4);
  assert.equal(view.top, 'C10');
  assert.equal(view.deckCount, 8);
  assert.equal(view.target, 100);
  assert.equal(view.canTakeDiscard, true);
  assert.equal(view.drawnFrom, null);
  assert.equal('hands' in view, false);
  const p2 = view.players.find((p) => p.id === 'p2');
  assert.equal(p2.connected, false);
  assert.equal(p2.cardCount, 4);
  assert.equal(JSON.stringify(view).includes('"C2"'), false);
});

test('bot: knock saat 41, ambil saat belum, buang kartu yang memaksimalkan skor', () => {
  const knockState = makeState({
    hands: { p1: ['SK', 'SQ', 'SJ', 'SA'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] },
    drawn: false,
  });
  assert.deepEqual(chooseKartu41BotAction(knockState, 'p1'), { type: 'knock' });

  const drawState = makeState({ discard: ['C10', 'C4'] });
  assert.deepEqual(chooseKartu41BotAction(drawState, 'p1'), { type: 'draw' });

  const perfect = makeState({
    hands: { p1: ['SK', 'SQ', 'SJ', 'SA', 'C2'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] },
    drawn: true,
  });
  assert.deepEqual(chooseKartu41BotAction(perfect, 'p1'), { type: 'discard', card: 'C2' });

  const mixed = makeState({
    hands: { p1: ['SK', 'SQ', 'C3', 'D4', 'H2'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] },
    drawn: true,
  });
  // Buang D4 mengurangi penalti kembang berbeda paling besar (20 - 5 = 15).
  assert.deepEqual(chooseKartu41BotAction(mixed, 'p1'), { type: 'discard', card: 'D4' });
});

test('bot: ambil buangan bila meningkatkan skor, selain itu ambil dari tumpukan', () => {
  const take = makeState({
    hands: { p1: ['SK', 'SQ', 'SJ', 'C2'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] },
    discard: ['C10', 'SA'],
  });
  assert.deepEqual(chooseKartu41BotAction(take, 'p1'), { type: 'takeDiscard' });
  assert.equal(kartu41Action(take, 'p1', { type: 'takeDiscard' }).ok, true);
  assert.deepEqual(chooseKartu41BotAction(take, 'p1'), { type: 'discard', card: 'C2' });

  const draw = makeState({
    hands: { p1: ['SK', 'SQ', 'SJ', 'C2'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] },
    discard: ['C10', 'H3'],
  });
  assert.deepEqual(chooseKartu41BotAction(draw, 'p1'), { type: 'draw' });

  const knock = makeState({
    hands: { p1: ['SK', 'SQ', 'SJ', 'SA'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] },
    discard: ['C10', 'HA'],
  });
  assert.deepEqual(chooseKartu41BotAction(knock, 'p1'), { type: 'knock' });

  const own = makeState({
    hands: { p1: ['SK', 'SQ', 'SJ', 'C2'], p2: ['C2', 'C3', 'D4', 'D5'], p3: ['S6', 'S7', 'H8', 'H9'] },
    discard: ['C10', 'SA'],
    lastDiscard: { playerId: 'p1', card: 'SA' },
  });
  assert.deepEqual(chooseKartu41BotAction(own, 'p1'), { type: 'draw' });
});

test('simulasi bot penuh 2–6 pemain sampai game selesai tanpa aksi ilegal', () => {
  for (const count of [2, 3, 4, 5, 6]) {
    for (const seedBase of [1, 2]) {
      const rng = seeded(seedBase * 97 + count);
      const players = makePlayers(count).map((p) => ({ ...p, isBot: true }));
      const state = createKartu41Match(players, 100, rng);
      let guard = 0;
      let rounds = 1;
      while (state.phase !== 'gameEnd' && guard < 20000) {
        guard += 1;
        if (state.phase === 'roundEnd') {
          const next = nextKartu41Round(state, rng);
          assert.equal(next.ok, true);
          rounds += 1;
          continue;
        }
        const actor = state.turn;
        const action = chooseKartu41BotAction(state, actor);
        assert.ok(action && typeof action.type === 'string');
        const res = kartu41Action(state, actor, action);
        assert.equal(res.ok, true, `aksi bot gagal (${count}p): ${JSON.stringify(action)} -> ${res.error || ''}`);
      }
      assert.equal(state.phase, 'gameEnd', `simulasi ${count} pemain tidak selesai`);
      assert.ok(guard < 20000);
      assert.equal(rounds, state.round);
      assert.ok(state.players.some((p) => p.score >= state.target));
      assert.equal(CARD41_TARGET, 41);
    }
  }
});
