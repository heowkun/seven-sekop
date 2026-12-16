import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLORS,
  makeUnoDeck,
  createUnoMatch,
  startNextUnoRound,
  resetUnoMatch,
  legalMoves,
  isPlayable,
  playUnoCard,
  drawUnoCard,
  passUnoTurn,
  callUno,
  cardPoints,
  unoViewForPlayer,
  topCard,
} from '../js/uno-rules.js';
import { chooseUnoBotAction, chooseUnoColor } from '../js/uno-bot.js';

function makeState(overrides = {}) {
  const players = overrides.players || [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }];
  const hands = {};
  const scores = {};
  for (const p of players) {
    hands[p.id] = overrides.hands && overrides.hands[p.id] ? overrides.hands[p.id].slice() : [];
    scores[p.id] = (overrides.scores && overrides.scores[p.id]) || 0;
  }
  return {
    phase: 'playing',
    round: 1,
    target: overrides.target || 500,
    players,
    scores,
    hands,
    deck: (overrides.deck || ['R1', 'R2', 'R3', 'R4', 'R5']).slice(),
    discard: (overrides.discard || ['R5']).slice(),
    color: overrides.color || 'R',
    direction: overrides.direction || 1,
    turn: overrides.turn || 'p1',
    starterId: overrides.starterId || 'p1',
    nextStarter: null,
    drawnCard: null,
    log: [],
    lastRound: null,
    unoCalled: { ...(overrides.unoCalled || {}) },
    unoPending: (overrides.unoPending || []).slice(),
  };
}

test('dek Uno 108 kartu sesuai komposisi', () => {
  const deck = makeUnoDeck();
  assert.equal(deck.length, 108);
  for (const c of ['R', 'Y', 'G', 'B']) {
    assert.equal(deck.filter((x) => x === c + '0').length, 1);
    for (let n = 1; n <= 9; n++) assert.equal(deck.filter((x) => x === c + n).length, 2);
    for (const v of ['X', 'V', '+2']) assert.equal(deck.filter((x) => x === c + v).length, 2);
  }
  assert.equal(deck.filter((x) => x === 'W').length, 4);
  assert.equal(deck.filter((x) => x === 'W+4').length, 4);
});

test('pembagian awal 7 kartu, kartu atas bukan W+4', () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1) }));
    const state = createUnoMatch(players, 500);
    const drawnExtra = Object.values(state.hands).reduce((sum, h) => sum + h.length, 0) - 7 * n;
    assert.ok(drawnExtra === 0 || drawnExtra === 2, 'ekstra awal hanya dari kartu +2');
    for (const p of players) assert.ok(state.hands[p.id].length >= 7);
    assert.equal(topCard(state) === 'W+4', false);
    assert.equal(state.deck.length, 108 - 7 * n - 1 - drawnExtra);
    assert.ok(state.deck.length > 0);
    assert.ok(COLORS.includes(state.color));
  }
  assert.throws(() => createUnoMatch([{ id: 'p1', name: 'A' }], 500));
  assert.throws(() => createUnoMatch([1, 2, 3, 4, 5, 6, 7].map((i) => ({ id: 'p' + i, name: 'P' + i })), 500));
});

test('kecocokan kartu: warna, nilai, dan wild', () => {
  const state = makeState({ discard: ['R5'], color: 'R' });
  assert.equal(isPlayable(state, 'R9'), true);
  assert.equal(isPlayable(state, 'B5'), true);
  assert.equal(isPlayable(state, 'G7'), false);
  assert.equal(isPlayable(state, 'W'), true);
  assert.equal(isPlayable(state, 'W+4'), true);
  state.color = 'B';
  assert.equal(isPlayable(state, 'G7'), false);
  assert.equal(isPlayable(state, 'B2'), true);
  state.discard = ['RX'];
  state.color = 'R';
  assert.equal(isPlayable(state, 'BX'), true);
  assert.equal(isPlayable(state, 'B5'), false);
});

test('main kartu angka: giliran pindah dan warna aktif tetap', () => {
  const state = makeState({ hands: { p1: ['R9', 'G2'], p2: ['G3'] }, discard: ['R5'], color: 'R' });
  assert.equal(playUnoCard(state, 'p2', 'G3').ok, false);
  assert.equal(playUnoCard(state, 'p1', 'G2', null).ok, false);
  assert.equal(playUnoCard(state, 'p1', 'R9', null).ok, true);
  assert.equal(state.color, 'R');
  assert.deepEqual(state.hands.p1, ['G2']);
  assert.equal(topCard(state), 'R9');
  assert.equal(state.turn, 'p2');
  assert.equal(state.discard.includes('R5'), true);
});

test('Skip melewati pemain berikutnya (3 pemain)', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({ players, hands: { p1: ['RX', 'G2'], p2: ['G3'], p3: ['G4'] }, turn: 'p1' });
  assert.equal(playUnoCard(state, 'p1', 'RX').ok, true);
  assert.equal(state.turn, 'p3');
});

test('Reverse membalik arah (3 pemain) dan jadi Skip saat 2 pemain', () => {
  const players3 = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const s3 = makeState({ players: players3, hands: { p1: ['RV', 'G2'], p2: ['G3', 'G5'], p3: ['G4', 'G6'] }, turn: 'p1' });
  assert.equal(playUnoCard(s3, 'p1', 'RV').ok, true);
  assert.equal(s3.direction, -1);
  assert.equal(s3.turn, 'p3');
  assert.equal(playUnoCard(s3, 'p3', 'G4').ok, false);
  s3.color = 'G';
  assert.equal(playUnoCard(s3, 'p3', 'G4').ok, true);
  assert.equal(s3.turn, 'p2');

  const s2 = makeState({ hands: { p1: ['RV', 'G2'], p2: ['G3'] }, turn: 'p1' });
  assert.equal(playUnoCard(s2, 'p1', 'RV').ok, true);
  assert.equal(s2.turn, 'p1');
  assert.equal(s2.direction, 1);
});

test('+2 memberi 2 kartu ke pemain berikut dan melewatinya (3 pemain)', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    players,
    hands: { p1: ['R+2', 'G2'], p2: ['Y1'], p3: ['G4'] },
    deck: ['B9', 'B8', 'B7', 'B6', 'B5', 'B4'],
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R+2').ok, true);
  assert.deepEqual(state.hands.p2, ['Y1', 'B4', 'B5']);
  assert.equal(state.turn, 'p3');
});

test('Wild: wajib pilih warna, W+4 beri 4 kartu dan lewati target', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    players,
    hands: { p1: ['W', 'W+4', 'G2'], p2: ['Y1'], p3: ['G4'] },
    deck: ['B9', 'B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2'],
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'W', null).ok, false);
  assert.equal(playUnoCard(state, 'p1', 'W', 'G').ok, true);
  assert.equal(state.color, 'G');
  assert.equal(state.turn, 'p2');
  assert.equal(playUnoCard(state, 'p2', 'Y1').ok, false);
  state.turn = 'p1';
  assert.equal(playUnoCard(state, 'p1', 'W+4', 'Z').ok, false);
  assert.equal(playUnoCard(state, 'p1', 'W+4', 'B').ok, true);
  assert.equal(state.color, 'B');
  assert.equal(state.hands.p2.length, 5);
  assert.equal(state.turn, 'p3');
});

test('tarik kartu: auto-pas bila tidak cocok, bisa dimainkan bila cocok, atau dilewati', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    players,
    hands: { p1: ['G7'], p2: ['Y1'], p3: ['Y2'] },
    deck: ['Y9', 'B3', 'B4'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const r = drawUnoCard(state, 'p1');
  assert.equal(r.ok, true);
  assert.equal(r.drawnPlayable, false);
  assert.equal(state.hands.p1.includes('B4'), true);
  assert.equal(state.turn, 'p2');
  assert.equal(state.drawnCard, null);

  const s2 = makeState({
    players,
    hands: { p1: ['G7'], p2: ['Y1'], p3: ['Y2'] },
    deck: ['B9', 'B5'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const r2 = drawUnoCard(s2, 'p1');
  assert.equal(r2.drawnPlayable, true);
  assert.equal(s2.turn, 'p1');
  assert.equal(s2.drawnCard, 'B5');
  assert.deepEqual(legalMoves(s2, 'p1').plays, ['B5']);
  assert.equal(legalMoves(s2, 'p1').canDraw, false);
  assert.equal(playUnoCard(s2, 'p1', 'G7').ok, false);
  assert.equal(passUnoTurn(s2, 'p1').ok, true);
  assert.equal(s2.turn, 'p2');
  assert.equal(s2.drawnCard, null);

  const s3 = makeState({
    players,
    hands: { p1: ['G7'], p2: ['Y1'], p3: ['Y2'] },
    deck: ['B9', 'B5'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  drawUnoCard(s3, 'p1');
  assert.equal(playUnoCard(s3, 'p1', 'B5').ok, true);
  assert.equal(s3.color, 'B');
  assert.equal(s3.turn, 'p2');
});

test('deck habis: kartu buangan diacak ulang jadi deck', () => {
  const state = makeState({
    hands: { p1: ['G7'], p2: ['Y1'] },
    deck: [],
    discard: ['R5', 'B2', 'Y3'],
    color: 'R',
    turn: 'p1',
  });
  const r = drawUnoCard(state, 'p1');
  assert.equal(r.ok, true);
  assert.equal(state.discard.length, 1);
  assert.equal(state.discard[0], 'Y3');
  assert.equal(state.hands.p1.length, 2);
  assert.equal(state.deck.length, 1);
  assert.equal(state.deck[0] !== 'Y3', true);
  assert.equal(state.deck.length + state.discard.length + state.hands.p1.length + state.hands.p2.length, 5);
});

test('deck tetap jalan saat buangan hanya kartu atas: fallback dek baru', () => {
  const state = makeState({
    hands: { p1: ['G7'], p2: ['Y1'] },
    deck: [],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const r = drawUnoCard(state, 'p1');
  assert.equal(r.ok, true);
  assert.equal(state.hands.p1.length, 2);
  assert.deepEqual(state.discard, ['R5']);
  assert.equal(state.deck.length, 107);
});

test('UNO: sisa 1 kartu masuk daftar pending, panggil sendiri aman', () => {
  const state = makeState({
    hands: { p1: ['R8', 'G2'], p2: ['G3', 'G4'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R8').ok, true);
  assert.equal(state.hands.p1.length, 1);
  assert.deepEqual(state.unoPending, ['p1']);
  const res = callUno(state, 'p1');
  assert.equal(res.ok, true);
  assert.equal(res.self, true);
  assert.deepEqual(state.unoPending, []);
  assert.equal(state.unoCalled.p1, true);
  assert.equal(callUno(state, 'p2').ok, false);
  assert.equal(state.hands.p1.length, 1);
});

test('UNO: deklarasi saat main kartu (declareUno) mencegah penalti', () => {
  const state = makeState({
    hands: { p1: ['R8', 'G2'], p2: ['G3', 'G4'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R8', null, Math.random, true).ok, true);
  assert.equal(state.hands.p1.length, 1);
  assert.deepEqual(state.unoPending, []);
  assert.equal(state.unoCalled.p1, true);
  assert.equal(callUno(state, 'p2').ok, false);
  assert.equal(state.hands.p1.length, 1);
  assert.equal(playUnoCard(state, 'p1', 'R8', null, Math.random, true).ok, false);
});

test('UNO: lawan menangkap pemain lupa UNO → penalti tarik 3 kartu', () => {
  const state = makeState({
    hands: { p1: ['R8', 'G2'], p2: ['G3', 'G4'] },
    deck: ['B9', 'B8', 'B7', 'B6'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R8').ok, true);
  assert.deepEqual(state.unoPending, ['p1']);
  const res = callUno(state, 'p2');
  assert.equal(res.ok, true);
  assert.equal(res.caught, true);
  assert.equal(res.targetId, 'p1');
  assert.equal(state.hands.p1.length, 4);
  assert.deepEqual(state.unoPending, []);
  assert.equal(state.unoCalled.p1, false);
  assert.equal(state.log.some((e) => e.type === 'unoPenalty' && e.targetId === 'p1'), true);
  assert.equal(callUno(state, 'p2').ok, false);
  assert.equal(state.hands.p1.length, 4);
});

test('UNO: status pending hilang saat kartu bertambah, muncul lagi bila kembali 1', () => {
  const state = makeState({
    hands: { p1: ['R8', 'G2'], p2: ['G3', 'G4'] },
    deck: ['G6', 'R7'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R8').ok, true);
  assert.deepEqual(state.unoPending, ['p1']);
  state.turn = 'p1';
  assert.equal(drawUnoCard(state, 'p1').ok, true);
  assert.deepEqual(state.hands.p1, ['G2', 'R7']);
  assert.deepEqual(state.unoPending, []);
  assert.equal(playUnoCard(state, 'p1', 'R7').ok, true);
  assert.deepEqual(state.hands.p1, ['G2']);
  assert.deepEqual(state.unoPending, ['p1']);
});

test('hitung poin kartu sisa', () => {
  assert.equal(cardPoints('R7'), 7);
  assert.equal(cardPoints('GX'), 20);
  assert.equal(cardPoints('BV'), 20);
  assert.equal(cardPoints('Y+2'), 20);
  assert.equal(cardPoints('W'), 50);
  assert.equal(cardPoints('W+4'), 50);
});

test('putaran selesai: pemenang dapat poin sisa tangan lawan, target tercapai → gameEnd', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    players,
    hands: { p1: ['R8'], p2: ['R5', 'RX', 'W'], p3: ['B2', 'W+4'] },
    discard: ['R5'],
    color: 'R',
    target: 500,
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R8').ok, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.winnerId, 'p1');
  assert.equal(state.lastRound.points.p2, 5 + 20 + 50);
  assert.equal(state.lastRound.points.p3, 2 + 50);
  assert.equal(state.lastRound.points.p1, 127);
  assert.equal(state.scores.p1, 127);
  assert.equal(state.nextStarter, 'p1');
  assert.equal(state.lastRound.handsRevealed.p2.includes('W'), true);

  const s2 = makeState({
    players,
    hands: { p1: ['R8'], p2: ['R5'], p3: ['B2'] },
    scores: { p1: 495, p2: 0, p3: 0 },
    target: 500,
    turn: 'p1',
  });
  playUnoCard(s2, 'p1', 'R8');
  assert.equal(s2.phase, 'gameEnd');
  assert.equal(s2.scores.p1, 502);
});

test('putaran berikutnya mempertahankan skor, winner jadi starter; reset skor', () => {
  const players = [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }, { id: 'p3', name: 'C' }];
  const state = createUnoMatch(players, 500);
  state.phase = 'roundEnd';
  state.scores.p1 = 120;
  state.scores.p2 = 40;
  state.nextStarter = 'p2';
  const res = startNextUnoRound(state);
  assert.equal(res.ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.phase, 'playing');
  assert.equal(state.starterId, 'p2');
  assert.equal(state.scores.p1, 120);
  assert.equal(state.scores.p2, 40);
  for (const p of players) assert.ok(state.hands[p.id].length >= 7);
  resetUnoMatch(state);
  assert.equal(state.round, 1);
  assert.equal(state.scores.p1, 0);
  assert.equal(state.scores.p2, 0);
});

test('view pemain menyembunyikan tangan lawan', () => {
  const players = [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }];
  const state = createUnoMatch(players, 500);
  const view = unoViewForPlayer(state, 'p1', { connected: { p1: true, p2: false }, extra: { code: 'ABCD' } });
  assert.equal(view.hand.length, state.hands.p1.length);
  assert.ok(view.hand.length >= 7);
  assert.equal(view.players.find((p) => p.id === 'p2').cardCount, state.hands.p2.length);
  assert.equal(view.players.find((p) => p.id === 'p2').connected, false);
  assert.equal(view.code, 'ABCD');
  assert.deepEqual(view.unoPending, []);
  assert.equal(view.unoCalled, false);
  assert.equal(view.drawCount, state.deck.length + Math.max(0, state.discard.length - 1));
  assert.equal('hands' in view, false);
  assert.equal(JSON.stringify(view).includes('"hands"'), false);
});

test('bot memilih kartu non-wild lebih dulu dan warna terbanyak untuk wild', () => {
  const state = makeState({
    hands: { p1: ['W', 'R+2', 'G2', 'G5'], p2: ['Y1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const action = chooseUnoBotAction(state, 'p1');
  assert.equal(action.type, 'play');
  assert.equal(action.card, 'R+2');
  assert.equal(chooseUnoColor(['G1', 'G2', 'G3', 'R1', 'W'], () => 0), 'G');

  const s2 = makeState({
    hands: { p1: ['W', 'W+4'], p2: ['Y1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const a2 = chooseUnoBotAction(s2, 'p1');
  assert.equal(a2.type, 'play');
  assert.ok(['W', 'W+4'].includes(a2.card));
  assert.ok(COLORS.includes(a2.color));
});

test('bot hanya menarik jika tidak ada kartu cocok dan memainkan kartu tarikan', () => {
  const state = makeState({
    hands: { p1: ['G7', 'G3'], p2: ['Y1'] },
    deck: ['R2', 'B9'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.deepEqual(chooseUnoBotAction(state, 'p1'), { type: 'draw' });
  const r = drawUnoCard(state, 'p1');
  assert.equal(r.drawnPlayable, false);
  assert.equal(state.turn, 'p2');
  const s2 = makeState({
    hands: { p1: ['G7', 'G3'], p2: ['Y1'] },
    deck: ['B9', 'B5'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const a = chooseUnoBotAction(s2, 'p1');
  assert.deepEqual(a, { type: 'draw' });
  drawUnoCard(s2, 'p1');
  const next = chooseUnoBotAction(s2, 'p1');
  assert.equal(next.type, 'play');
  assert.equal(next.card, 'B5');
});

test('bot memanggil UNO sendiri dan menangkap lawan yang lupa', () => {
  const s = makeState({
    hands: { p1: ['R8', 'G2'], p2: ['G3'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(s, 'p1', 'R8').ok, true);
  assert.deepEqual(chooseUnoBotAction(s, 'p1'), { type: 'callUno' });
  assert.equal(callUno(s, 'p1').ok, true);

  const s2 = makeState({
    hands: { p1: ['R8', 'G2'], p2: ['G3', 'G4'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(s2, 'p1', 'R8').ok, true);
  assert.equal(s2.turn, 'p2');
  assert.deepEqual(chooseUnoBotAction(s2, 'p2'), { type: 'callUno' });
  const caught = callUno(s2, 'p2');
  assert.equal(caught.caught, true);
  assert.equal(s2.hands.p1.length, 4);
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

test('simulasi bot penuh 2–6 pemain sampai game selesai tanpa aksi ilegal', () => {
  let totalRounds = 0;
  for (const n of [2, 3, 4, 5, 6]) {
    for (let seed = 1; seed <= 12; seed++) {
      const rng = mulberry32(seed * 131 + n);
      const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'Bot ' + (i + 1), isBot: true }));
      const state = createUnoMatch(players, 200, rng);
      let guard = 0;
      while (state.phase !== 'gameEnd' && guard < 30000) {
        guard++;
        if (state.phase === 'roundEnd') {
          totalRounds++;
          const res = startNextUnoRound(state, rng);
          assert.equal(res.ok, true);
          continue;
        }
        const action = chooseUnoBotAction(state, state.turn, rng);
        assert.ok(action, `n=${n} seed=${seed}: bot tidak punya aksi`);
        let res;
        if (action.type === 'play') res = playUnoCard(state, state.turn, action.card, action.color, rng, !!action.uno);
        else if (action.type === 'draw') res = drawUnoCard(state, state.turn, rng);
        else if (action.type === 'callUno') res = callUno(state, state.turn, rng);
        else res = passUnoTurn(state, state.turn);
        assert.equal(res.ok, true, `n=${n} seed=${seed}: ${JSON.stringify(action)} -> ${res.error}`);
      }
      assert.equal(state.phase, 'gameEnd', `n=${n} seed=${seed}: game tidak selesai`);
      const winner = Object.entries(state.scores).filter(([, v]) => v >= state.target);
      assert.ok(winner.length >= 1);
      assert.equal(winner.length, 1);
    }
  }
  assert.ok(totalRounds > 0);
});
