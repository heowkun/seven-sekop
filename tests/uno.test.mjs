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
  playUnoCards,
  drawUnoCard,
  passUnoTurn,
  takeDrawStack,
  drawValue,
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
    ruleset: overrides.ruleset || 'classic',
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
    drawStack: overrides.drawStack ? { ...overrides.drawStack } : null,
    eliminated: { ...(overrides.eliminated || {}) },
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

test('pembagian awal 7 kartu, kartu atas bukan W+4, dan pemain tanpa batas', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 12, 30]) {
    const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1) }));
    const state = createUnoMatch(players, 500);
    const drawnExtra = Object.values(state.hands).reduce((sum, h) => sum + h.length, 0) - 7 * n;
    assert.ok(drawnExtra === 0 || drawnExtra === 2, 'ekstra awal hanya dari kartu +2');
    for (const p of players) assert.ok(state.hands[p.id].length >= 7);
    assert.equal(topCard(state) === 'W+4', false);
    const copies = Math.max(1, Math.ceil((n * 7 + 12) / 108));
    assert.equal(state.deck.length, copies * 108 - 7 * n - 1 - drawnExtra);
    assert.ok(state.deck.length > 0);
    assert.ok(COLORS.includes(state.color));
  }
  assert.throws(() => createUnoMatch([{ id: 'p1', name: 'A' }], 500));
  assert.throws(() => createUnoMatch([], 500));
});

test('No Mercy: dek 168 kartu sesuai komposisi resmi dan kartu atas angka biasa', () => {
  const deck = makeUnoDeck('noMercy');
  assert.equal(deck.length, 168);
  for (const color of ['R', 'Y', 'G', 'B']) {
    for (const n of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']) {
      assert.equal(deck.filter((x) => x === color + n).length, 2);
    }
    for (const v of ['X', 'V', '+2', 'D']) assert.equal(deck.filter((x) => x === color + v).length, 3);
    for (const v of ['+4', 'E']) assert.equal(deck.filter((x) => x === color + v).length, 2);
  }
  assert.equal(deck.filter((x) => x === 'WR4').length, 8);
  assert.equal(deck.filter((x) => x === 'WRO').length, 8);
  assert.equal(deck.filter((x) => x === 'W+6').length, 4);
  assert.equal(deck.filter((x) => x === 'W+10').length, 4);
  assert.equal(deck.filter((x) => x === 'W' || x === 'W+4').length, 0);
  assert.equal(drawValue('R+2'), 2);
  assert.equal(drawValue('W+4'), 4);
  assert.equal(drawValue('WR4'), 4);
  assert.equal(drawValue('W+6'), 6);
  assert.equal(drawValue('W+10'), 10);
  assert.equal(drawValue('WRO'), 0);

  for (let seed = 0; seed < 40; seed++) {
    const rng = mulberry32(seed + 1);
    const players = Array.from({ length: 2 + (seed % 6) }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1) }));
    const s = createUnoMatch(players, 500, rng, 'noMercy');
    assert.equal(s.ruleset, 'noMercy');
    assert.equal(/^[RYGB][12345689]$/.test(topCard(s)), true, `top=${topCard(s)}`);
    assert.equal(s.turn, s.starterId);
    assert.equal(s.direction, 1);
    for (const p of players) assert.equal(s.hands[p.id].length, 7);
  }
  const many = Array.from({ length: 20 }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1) }));
  const big = createUnoMatch(many, 500, mulberry32(7), 'noMercy');
  for (const p of many) assert.equal(big.hands[p.id].length, 7);
  assert.ok(big.deck.length > 0);
  assert.equal(/^[RYGB][12345689]$/.test(topCard(big)), true);
});

test('No Mercy: kartu 7 wajib tukar tangan dengan pemain aktif pilihan', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['R7', 'G2'], p2: ['Y1', 'Y2', 'Y3'], p3: ['B4'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R7').ok, false);
  assert.equal(playUnoCard(state, 'p1', 'R7', null, Math.random, false, { swapWith: 'p1' }).ok, false);
  assert.equal(playUnoCard(state, 'p1', 'R7', null, Math.random, false, { swapWith: 'p9' }).ok, false);
  assert.equal(state.hands.p1.length, 2);
  assert.equal(playUnoCard(state, 'p1', 'R7', null, Math.random, false, { swapWith: 'p2' }).ok, true);
  assert.deepEqual(state.hands.p1, ['Y1', 'Y2', 'Y3']);
  assert.deepEqual(state.hands.p2, ['G2']);
  assert.equal(topCard(state), 'R7');
  assert.equal(state.turn, 'p2');
  assert.equal(state.log.some((e) => e.type === 'swapHands' && e.targetId === 'p2'), true);

  const end = makeState({
    ruleset: 'noMercy',
    players: [{ id: 'p1' }, { id: 'p2' }],
    hands: { p1: ['R7'], p2: ['Y1', 'Y2'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(end, 'p1', 'R7').ok, true);
  assert.equal(end.phase, 'roundEnd');
  assert.equal(end.lastRound.winnerId, 'p1');
  assert.equal(end.lastRound.points.p1, 3);
});

test('No Mercy: kartu 0 memutar semua tangan searah permainan', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['R0', 'G2'], p2: ['Y1', 'Y2'], p3: ['B4'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R0').ok, true);
  assert.deepEqual(state.hands.p1, ['B4']);
  assert.deepEqual(state.hands.p2, ['G2']);
  assert.deepEqual(state.hands.p3, ['Y1', 'Y2']);
  assert.equal(state.turn, 'p2');
  assert.equal(state.log.some((e) => e.type === 'passZero'), true);

  const rev = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['R0', 'G2'], p2: ['Y1'], p3: ['B4'] },
    discard: ['R5'],
    color: 'R',
    direction: -1,
    turn: 'p1',
  });
  assert.equal(playUnoCard(rev, 'p1', 'R0').ok, true);
  assert.deepEqual(rev.hands.p1, ['Y1']);
  assert.deepEqual(rev.hands.p3, ['G2']);
  assert.deepEqual(rev.hands.p2, ['B4']);
  assert.equal(rev.turn, 'p3');
});

test('No Mercy: Buang Semua membuang kartu sewarna dan bisa langsung menang', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }];
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['RD', 'R2', 'R5', 'G3', 'WRO'], p2: ['Y1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'RD').ok, true);
  assert.deepEqual(state.hands.p1, ['G3', 'WRO']);
  assert.equal(topCard(state), 'RD');
  assert.equal(state.color, 'R');
  assert.equal(state.discard.includes('R2'), true);
  assert.equal(state.turn, 'p2');

  const win = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['RD', 'R2', 'R5'], p2: ['Y1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(win, 'p1', 'RD').ok, true);
  assert.equal(win.phase, 'roundEnd');
  assert.equal(win.lastRound.winnerId, 'p1');
  assert.equal(win.lastRound.points.p1, 1);
});

test('No Mercy: Lewati Semua membuat pemain main lagi', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['RE', 'G2'], p2: ['Y1'], p3: ['B4'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'RE').ok, true);
  assert.equal(state.turn, 'p1');
  assert.equal(topCard(state), 'RE');
});

test('No Mercy: tumpukan kartu tarik sama/lebih tinggi dan pengambilan penalti', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const deck = [];
  for (let i = 0; i < 30; i++) deck.push('B' + ((i % 9) + 1));
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: {
      p1: ['R+2', 'W+6', 'G2'],
      p2: ['Y+2', 'Y+4', 'G1', 'G9'],
      p3: ['W+6', 'B3', 'W+10'],
    },
    deck,
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'R+2').ok, true);
  assert.deepEqual(state.drawStack, { total: 2, last: 2 });
  assert.equal(state.turn, 'p2');
  assert.deepEqual(legalMoves(state, 'p2').plays.sort(), ['Y+2', 'Y+4']);
  assert.equal(legalMoves(state, 'p2').canTake, true);
  assert.equal(playUnoCard(state, 'p2', 'G1').ok, false);
  assert.equal(playUnoCard(state, 'p2', 'Y+4').ok, true);
  assert.deepEqual(state.drawStack, { total: 6, last: 4 });
  assert.equal(state.turn, 'p3');
  assert.deepEqual(legalMoves(state, 'p3').plays.sort(), ['W+10', 'W+6']);
  assert.equal(playUnoCard(state, 'p3', 'B3').ok, false);
  assert.equal(playUnoCard(state, 'p3', 'W+10', 'G').ok, true);
  assert.equal(state.color, 'G');
  assert.deepEqual(state.drawStack, { total: 16, last: 10 });
  assert.equal(state.turn, 'p1');
  assert.deepEqual(legalMoves(state, 'p1').plays, []);
  assert.equal(takeDrawStack(state, 'p2').ok, false);
  const before = state.hands.p1.length;
  const res = takeDrawStack(state, 'p1');
  assert.equal(res.ok, true);
  assert.equal(res.drawn, 16);
  assert.equal(state.drawStack, null);
  assert.equal(state.hands.p1.length, before + 16);
  assert.equal(state.turn, 'p2');
  assert.equal(state.log.some((e) => e.type === 'takeDraw' && e.total === 16), true);
});

test('No Mercy: +4 Balik membalik arah, dan dengan 2 pemain kembali ke diri sendiri', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const s3 = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['WR4', 'G2'], p2: ['Y1'], p3: ['B4'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(s3, 'p1', 'WR4', 'G').ok, true);
  assert.equal(s3.direction, -1);
  assert.equal(s3.color, 'G');
  assert.deepEqual(s3.drawStack, { total: 4, last: 4 });
  assert.equal(s3.turn, 'p3');

  const s2 = makeState({
    ruleset: 'noMercy',
    players: [{ id: 'p1' }, { id: 'p2' }],
    hands: { p1: ['WR4', 'G+4', 'G2'], p2: ['Y1', 'Y2'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(s2, 'p1', 'WR4', 'G').ok, true);
  assert.equal(s2.direction, -1);
  assert.deepEqual(s2.drawStack, { total: 4, last: 4 });
  assert.equal(s2.turn, 'p1');
  assert.deepEqual(legalMoves(s2, 'p1').plays, ['G+4']);
  assert.equal(playUnoCard(s2, 'p1', 'G+4', null).ok, true);
  assert.deepEqual(s2.drawStack, { total: 8, last: 4 });
  assert.equal(s2.turn, 'p2');
  assert.equal(legalMoves(s2, 'p2').canTake, true);
  assert.equal(playUnoCard(s2, 'p2', 'Y1').ok, false);
});

test('No Mercy: Warna Roulette menarik sampai muncul kartu non-wild berwarna pilihan', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }];
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['WRO', 'G2'], p2: ['Y1'] },
    deck: ['G1', 'W', 'R4', 'W+6'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'WRO', 'G').ok, true);
  assert.equal(state.color, 'G');
  assert.deepEqual(state.hands.p2.slice().sort(), ['G1', 'R4', 'W', 'W+6', 'Y1'].sort());
  assert.equal(state.turn, 'p1');
  const entry = state.log.find((e) => e.type === 'roulette');
  assert.equal(entry.count, 4);
  assert.equal(entry.color, 'G');
  assert.equal(entry.targetId, 'p2');
});

test('No Mercy: Mercy 25 kartu menyingkirkan pemain, bonus 250, dan giliran melewatinya', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const handP2 = Array.from({ length: 23 }, (_, i) => 'B' + ((i % 9) + 1));
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['W+6', 'G2'], p2: handP2, p3: ['Y1', 'G3'] },
    deck: ['G4', 'G5'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'W+6', 'R').ok, true);
  assert.equal(state.color, 'R');
  assert.equal(state.turn, 'p2');
  const res = takeDrawStack(state, 'p2', () => 0.1);
  assert.equal(res.ok, true);
  assert.equal(res.eliminated, true);
  assert.equal(state.eliminated.p2, true);
  assert.deepEqual(state.hands.p2, []);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 'p3');
  assert.equal(state.drawStack, null);
  assert.equal(state.log.some((e) => e.type === 'mercy' && e.playerId === 'p2'), true);

  const sContinue = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['R1', 'G2'], p2: ['Y1'], p3: ['B2'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
    eliminated: { p2: true },
  });
  assert.equal(playUnoCard(sContinue, 'p1', 'R1').ok, true);
  assert.equal(sContinue.turn, 'p3');

  const finish = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['R8'], p2: [], p3: ['G2', 'B3'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
    eliminated: { p2: true },
  });
  assert.equal(playUnoCard(finish, 'p1', 'R8').ok, true);
  assert.equal(finish.phase, 'roundEnd');
  assert.equal(finish.lastRound.winnerId, 'p1');
  assert.equal(finish.lastRound.points.p3, 5);
  assert.equal(finish.lastRound.points.p2, 0);
  assert.equal(finish.lastRound.bonus, 250);
  assert.equal(finish.lastRound.points.p1, 255);
  assert.deepEqual(finish.lastRound.eliminatedIds, ['p2']);
  assert.equal(finish.scores.p1, 255);
});

test('No Mercy: dua pemain, tumpukan penalti menyingkirkan korban → lawan menang +250', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }];
  const big = Array.from({ length: 17 }, (_, i) => 'B' + ((i % 9) + 1));
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['W+10', 'G2'], p2: big },
    deck: ['G1', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'R1', 'R2'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCard(state, 'p1', 'W+10', 'R').ok, true);
  assert.equal(state.color, 'R');
  assert.equal(state.turn, 'p2');
  const res = takeDrawStack(state, 'p2');
  assert.equal(res.ok, true);
  assert.equal(res.eliminated, true);
  assert.equal(res.roundEnded, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.winnerId, 'p1');
  assert.equal(state.lastRound.bonus, 250);
  assert.equal(state.scores.p1, 250);
});

test('No Mercy: tarik kartu yang membuat tangan 25 menyingkirkan pemain', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const almost = Array.from({ length: 24 }, (_, i) => 'B' + ((i % 9) + 1));
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: almost, p2: ['Y1'], p3: ['G3'] },
    deck: ['G7'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const res = drawUnoCard(state, 'p1');
  assert.equal(res.ok, true);
  assert.equal(res.eliminated, true);
  assert.equal(state.eliminated.p1, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 'p2');
  assert.equal(state.hands.p1.length, 0);
});

test('No Mercy: putaran baru mengembalikan pemain tersingkir dan mempertahankan skor', () => {
  const players = [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }, { id: 'p3', name: 'C' }];
  const state = createUnoMatch(players, 500, mulberry32(11), 'noMercy');
  state.phase = 'roundEnd';
  state.scores.p1 = 100;
  state.eliminated = { p2: true };
  state.nextStarter = 'p1';
  assert.equal(startNextUnoRound(state, mulberry32(12)).ok, true);
  assert.equal(state.ruleset, 'noMercy');
  assert.deepEqual(state.eliminated, {});
  for (const p of players) assert.equal(state.hands[p.id].length, 7);
  assert.equal(state.scores.p1, 100);
  assert.equal(state.starterId, 'p1');
  assert.equal(state.turn, 'p1');
  assert.equal(state.drawStack, null);
});

test('No Mercy: bot memprioritaskan kartu tarik tertinggi saat ada tumpukan', () => {
  const state = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['Y+2', 'Y+4', 'G1'], p2: ['G2'] },
    discard: ['R+2'],
    color: 'G',
    turn: 'p1',
    drawStack: { total: 2, last: 2 },
  });
  const action = chooseUnoBotAction(state, 'p1', () => 0.5);
  assert.equal(action.type, 'play');
  assert.equal(action.card, 'Y+4');
});

test('simulasi bot penuh No Mercy 2–10 pemain sampai game selesai tanpa aksi ilegal', () => {
  let totalRounds = 0;
  for (const n of [2, 3, 4, 5, 6, 7, 10]) {
    for (let seed = 1; seed <= 8; seed++) {
      const rng = mulberry32(seed * 977 + n * 13);
      const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'Bot ' + (i + 1), isBot: true }));
      const state = createUnoMatch(players, 200, rng, 'noMercy');
      let guard = 0;
      while (state.phase !== 'gameEnd' && guard < 40000) {
        guard++;
        if (state.phase === 'roundEnd') {
          totalRounds++;
          const res = startNextUnoRound(state, rng);
          assert.equal(res.ok, true);
          continue;
        }
        const actor = state.turn;
        const action = chooseUnoBotAction(state, actor, rng);
        assert.ok(action, `n=${n} seed=${seed}: bot tidak punya aksi`);
        let res;
        if (action.type === 'play') res = playUnoCard(state, actor, action.card, action.color, rng, !!action.uno, { swapWith: action.swapWith });
        else if (action.type === 'draw') res = drawUnoCard(state, actor, rng);
        else if (action.type === 'takeDraw') res = takeDrawStack(state, actor, rng);
        else if (action.type === 'callUno') res = callUno(state, actor, rng);
        else res = passUnoTurn(state, actor);
        assert.equal(res.ok, true, `n=${n} seed=${seed}: ${JSON.stringify(action)} -> ${res.error}`);
      }
      assert.equal(state.phase, 'gameEnd', `n=${n} seed=${seed}: game tidak selesai`);
      const winners = Object.entries(state.scores).filter(([, v]) => v >= state.target);
      assert.equal(winners.length, 1);
    }
  }
  assert.ok(totalRounds > 0);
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
  // UNO Biasa: kartu tidak langsung masuk ke tangan p2, tapi menunggu tombol Ambil 2 Kartu.
  assert.deepEqual(state.hands.p2, ['Y1']);
  assert.equal(state.turn, 'p2');
  assert.deepEqual(state.drawStack, { total: 2, last: 2 });
  assert.equal(playUnoCard(state, 'p2', 'Y1').ok, false);
  assert.equal(drawUnoCard(state, 'p2').ok, false);
  const mv = legalMoves(state, 'p2');
  assert.equal(mv.canTake, true);
  assert.equal(mv.takeTotal, 2);
  assert.equal(mv.canDraw, false);
  assert.deepEqual(mv.plays, []);
  assert.equal(takeDrawStack(state, 'p2').ok, true);
  assert.deepEqual(state.hands.p2, ['Y1', 'B4', 'B5']);
  assert.equal(state.drawStack, null);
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
  assert.equal(state.hands.p2.length, 1);
  assert.equal(state.turn, 'p2');
  assert.deepEqual(state.drawStack, { total: 4, last: 4 });
  assert.equal(takeDrawStack(state, 'p2').ok, true);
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

test('main satu kartu dari kartu kembar hanya membuang satu salinan', () => {
  const plus = makeState({
    hands: { p1: ['Y+2', 'Y+2', 'G1'], p2: ['B1'] },
    discard: ['R5'],
    color: 'Y',
    turn: 'p1',
  });
  const r1 = playUnoCard(plus, 'p1', 'Y+2');
  assert.equal(r1.ok, true);
  assert.deepEqual(plus.hands.p1, ['Y+2', 'G1']);

  const wild = makeState({
    hands: { p1: ['W', 'W', 'G1'], p2: ['B1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const r2 = playUnoCard(wild, 'p1', 'W', 'G');
  assert.equal(r2.ok, true);
  assert.deepEqual(wild.hands.p1, ['W', 'G1']);
  assert.equal(wild.color, 'G');
});

test('Main semua: kartu angka sama dikelompokkan lintas warna, kecuali kartu ber-efek', () => {
  const classic = makeState({
    hands: { p1: ['R5', 'B5', 'G5', 'R6', 'RX', 'BX', 'W'], p2: ['Y1'] },
    discard: ['G5'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(classic, 'p1').groups, [
    { kind: 'number', value: 5, cards: ['R5', 'B5', 'G5'] },
  ]);

  const classicSeven = makeState({
    hands: { p1: ['R7', 'B7', 'G7', 'Y7', 'R0'], p2: ['Y1'] },
    discard: ['G7'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(classicSeven, 'p1').groups, [
    { kind: 'number', value: 7, cards: ['R7', 'B7', 'G7', 'Y7'] },
  ]);

  const classicZero = makeState({
    hands: { p1: ['R0', 'B0', 'Y0', 'R7'], p2: ['Y1'] },
    discard: ['G0'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(classicZero, 'p1').groups, [
    { kind: 'number', value: 0, cards: ['R0', 'B0', 'Y0'] },
  ]);

  const actions = makeState({
    hands: { p1: ['RX', 'BX', 'GX', 'R+2', 'B+2', 'G+2'], p2: ['Y1'] },
    discard: ['GX'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(actions, 'p1').groups, []);

  const plusSame = makeState({
    hands: { p1: ['RX', 'BX', 'GX', 'R+2', 'B+2', 'G+2'], p2: ['Y1'] },
    discard: ['G+2'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(plusSame, 'p1').groups, [
    { kind: 'plus', value: 2, cards: ['R+2', 'B+2', 'G+2'] },
  ]);

  const noMercy = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R5', 'B5', 'G5', 'R6', 'W'], p2: ['Y1'] },
    discard: ['G5'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(noMercy, 'p1').groups, [
    { kind: 'number', value: 5, cards: ['R5', 'B5', 'G5'] },
  ]);

  const nmSeven = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R7', 'B7', 'G7', 'Y7'], p2: ['Y1'] },
    discard: ['G7'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(nmSeven, 'p1').plays.slice().sort(), ['B7', 'G7', 'R7', 'Y7'].sort());
  assert.equal(legalMoves(nmSeven, 'p1').groups.some((g) => g.kind === 'number'), false);

  const nmZero = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R0', 'R0', 'B0'], p2: ['Y1'] },
    discard: ['G0'],
    color: 'G',
    turn: 'p1',
  });
  assert.equal(legalMoves(nmZero, 'p1').plays.length, 3);
  assert.deepEqual(legalMoves(nmZero, 'p1').groups, []);

  const stacked = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R5', 'B5', 'R+2', 'B+2', 'G+2', 'G+4'], p2: ['Y1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
    drawStack: { total: 2, last: 2 },
  });
  assert.deepEqual(legalMoves(stacked, 'p1').groups, [
    { kind: 'plus', value: 2, cards: ['R+2', 'B+2', 'G+2'] },
  ]);
});

test('Main semua: kartu angka sama dikeluarkan serentak dengan satu warna pilihan', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    players,
    hands: { p1: ['G5', 'R5', 'B5', 'W'], p2: ['Y1'], p3: ['G1'] },
    discard: ['G5'],
    color: 'G',
    turn: 'p1',
  });
  assert.equal(playUnoCards(state, 'p1', ['R5', 'B5'], null).ok, false);
  const res = playUnoCards(state, 'p1', ['G5', 'R5', 'B5'], 'B');
  assert.equal(res.ok, true);
  assert.equal(res.multi, 3);
  assert.equal(state.color, 'B');
  assert.deepEqual(state.hands.p1, ['W']);
  assert.deepEqual(state.hands.p2, ['Y1']);
  assert.equal(state.turn, 'p2');
  assert.equal(topCard(state), 'B5');
  assert.deepEqual(state.discard.slice(-3), ['G5', 'R5', 'B5']);
  assert.equal(state.log.filter((e) => e.type === 'play').length, 3);
  assert.equal(state.log.some((e) => e.type === 'drawStack'), false);

  const sameColor = makeState({
    players,
    hands: { p1: ['R5', 'R5', 'G2'], p2: ['Y1'], p3: ['G1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const r2 = playUnoCards(sameColor, 'p1', ['R5', 'R5'], null);
  assert.equal(r2.ok, true);
  assert.equal(sameColor.color, 'R');
  assert.deepEqual(sameColor.hands.p1, ['G2']);
  assert.equal(sameColor.turn, 'p2');

  const mixed = makeState({
    hands: { p1: ['R+2', 'B+2', 'R5', 'G5', 'W'], p2: ['Y1'] },
    discard: ['R+2'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCards(mixed, 'p1', ['R+2', 'R5'], null).ok, false);
  assert.equal(playUnoCards(mixed, 'p1', ['R5', 'G5'], null).ok, false);
  assert.equal(playUnoCards(mixed, 'p1', ['R5', 'W'], 'G').ok, false);
  assert.equal(playUnoCards(mixed, 'p1', ['R5'], null).ok, false);
  assert.equal(playUnoCards(mixed, 'p1', ['R5', 'R5'], null).ok, false);

  const different = makeState({
    hands: { p1: ['R5', 'R6', 'G5', 'R+2'], p2: ['Y1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCards(different, 'p1', ['R5', 'R6'], null).ok, false);
  assert.equal(playUnoCards(different, 'p1', ['R5', 'R+2'], null).ok, false);

  const win = makeState({
    hands: { p1: ['G5', 'R5', 'B5'], p2: ['Y1', 'Y2'] },
    discard: ['G5'],
    color: 'G',
    turn: 'p1',
    target: 50,
  });
  const rw = playUnoCards(win, 'p1', ['G5', 'R5', 'B5'], 'R');
  assert.equal(rw.ok, true);
  assert.equal(rw.roundEnded, true);
  assert.equal(win.phase, 'roundEnd');
  assert.equal(win.lastRound.winnerId, 'p1');
  assert.deepEqual(win.hands.p2, ['Y1', 'Y2']);
  assert.equal(win.turn, null);
  assert.equal(win.discard[win.discard.length - 1], 'B5');
});

test('No Mercy: kartu angka sama bisa serentak kecuali 0 dan 7 yang ber-efek', () => {
  const state = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['G5', 'R5', 'B5', 'W'], p2: ['Y1'] },
    discard: ['G5'],
    color: 'G',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(state, 'p1').groups, [
    { kind: 'number', value: 5, cards: ['G5', 'R5', 'B5'] },
  ]);
  assert.equal(playUnoCards(state, 'p1', ['G5', 'R5', 'B5'], null).ok, false);
  const res = playUnoCards(state, 'p1', ['G5', 'R5', 'B5'], 'R');
  assert.equal(res.ok, true);
  assert.equal(state.color, 'R');
  assert.deepEqual(state.hands.p1, ['W']);
  assert.equal(state.drawStack, null);
  assert.equal(state.direction, 1);
  assert.equal(state.turn, 'p2');
  assert.equal(state.log.some((e) => e.type === 'drawStack'), false);

  const seven = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R7', 'R7', 'B7', 'W'], p2: ['Y1'] },
    discard: ['G7'],
    color: 'G',
    turn: 'p1',
  });
  assert.equal(playUnoCards(seven, 'p1', ['R7', 'R7'], null).ok, false);
  assert.equal(playUnoCards(seven, 'p1', ['R7', 'B7'], 'B').ok, false);
  assert.equal(legalMoves(seven, 'p1').groups.some((g) => g.kind === 'number'), false);

  const zero = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R0', 'R0', 'B0', 'W'], p2: ['Y1'] },
    discard: ['G0'],
    color: 'G',
    turn: 'p1',
  });
  assert.equal(playUnoCards(zero, 'p1', ['R0', 'R0'], null).ok, false);
  assert.equal(playUnoCards(zero, 'p1', ['R0', 'B0'], 'B').ok, false);
  assert.equal(legalMoves(zero, 'p1').groups.some((g) => g.kind === 'number'), false);
});

test('Main semua: cukup satu kartu angka cocok warna, semua angka sama di tangan bisa keluar serentak', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  // Kartu atas Kuning 5 (warna aktif Y): hanya Y3 yang cocok warna, tapi B3 dan R3 ikut grup angka 3.
  const state = makeState({
    players,
    hands: { p1: ['Y3', 'B3', 'R3', 'Y+2', 'G8'], p2: ['Y1'], p3: ['G1'] },
    discard: ['Y5'],
    color: 'Y',
    turn: 'p1',
  });
  const moves = legalMoves(state, 'p1');
  assert.deepEqual(moves.plays.slice().sort(), ['Y+2', 'Y3'].sort());
  assert.deepEqual(moves.groups, [{ kind: 'number', value: 3, cards: ['Y3', 'B3', 'R3'] }]);
  assert.equal(playUnoCards(state, 'p1', ['Y3', 'B3', 'R3'], null).ok, false);
  assert.equal(playUnoCards(state, 'p1', ['Y3', 'B3'], 'B').ok, false);
  const res = playUnoCards(state, 'p1', ['Y3', 'B3', 'R3'], 'B');
  assert.equal(res.ok, true);
  assert.equal(res.multi, 3);
  assert.equal(state.color, 'B');
  assert.deepEqual(state.hands.p1, ['Y+2', 'G8']);
  assert.equal(state.turn, 'p2');
  assert.equal(topCard(state), 'R3');
  assert.equal(state.drawStack, null);
  assert.equal(state.log.filter((e) => e.type === 'play').length, 3);

  // Tidak ada satu pun kartu angka 3 yang cocok -> tidak ada grup dan tetap tidak bisa dimainkan.
  const locked = makeState({
    hands: { p1: ['B3', 'R3', 'G3', 'W'], p2: ['Y1'] },
    discard: ['Y5'],
    color: 'Y',
    turn: 'p1',
  });
  assert.equal(legalMoves(locked, 'p1').plays.includes('B3'), false);
  assert.equal(legalMoves(locked, 'p1').groups.some((g) => g.kind === 'number'), false);
  assert.equal(playUnoCards(locked, 'p1', ['B3', 'R3', 'G3'], 'R').ok, false);

  // Kartu 7 di mode klasik (tanpa efek) juga ikut aturan yang sama.
  const classicSeven = makeState({
    hands: { p1: ['Y7', 'B7', 'G2'], p2: ['Y1'] },
    discard: ['Y5'],
    color: 'Y',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(classicSeven, 'p1').groups, [
    { kind: 'number', value: 7, cards: ['Y7', 'B7'] },
  ]);
  const r7 = playUnoCards(classicSeven, 'p1', ['Y7', 'B7'], 'Y');
  assert.equal(r7.ok, true);
  assert.equal(classicSeven.color, 'Y');
  assert.deepEqual(classicSeven.hands.p1, ['G2']);

  // No Mercy: 7 dan 0 tetap dikecualikan walau salah satunya cocok warna.
  const nmSeven = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['Y7', 'B7', 'G2'], p2: ['Y1'] },
    discard: ['Y5'],
    color: 'Y',
    turn: 'p1',
  });
  assert.equal(legalMoves(nmSeven, 'p1').plays.includes('Y7'), true);
  assert.equal(legalMoves(nmSeven, 'p1').groups.some((g) => g.kind === 'number'), false);
  assert.equal(playUnoCards(nmSeven, 'p1', ['Y7', 'B7'], 'B').ok, false);
});

test('Main semua: legalMoves mengelompokkan kartu + senilai (warna bebas) dan semua kartu hitam', () => {
  const classic = makeState({
    hands: { p1: ['R+2', 'B+2', 'Y+2', 'R5', 'W', 'W+4'], p2: ['G1'] },
    discard: ['R+2'],
    color: 'R',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(classic, 'p1').groups, [
    { kind: 'plus', value: 2, cards: ['R+2', 'B+2', 'Y+2'] },
    { kind: 'wild', value: 0, cards: ['W', 'W+4'] },
  ]);

  const colorBound = makeState({
    hands: { p1: ['R+2', 'B+2', 'R4', 'W', 'W+4'], p2: ['G1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const m2 = legalMoves(colorBound, 'p1');
  assert.deepEqual(m2.groups, [{ kind: 'wild', value: 0, cards: ['W', 'W+4'] }]);
  assert.equal(m2.plays.includes('B+2'), false);

  const noMercy = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R+2', 'R+4', 'W+6', 'W+10', 'WRO', 'G1'], p2: ['G1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const m3 = legalMoves(noMercy, 'p1');
  assert.equal(m3.groups.some((g) => g.kind === 'plus'), false);
  assert.deepEqual(m3.groups, [{ kind: 'wild', value: 0, cards: ['W+6', 'W+10', 'WRO'] }]);

  const stacked = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['R+2', 'B+2', 'R+4', 'W+6', 'W+10', 'WRO', 'G1'], p2: ['G1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
    drawStack: { total: 4, last: 4 },
  });
  const m4 = legalMoves(stacked, 'p1');
  assert.deepEqual(m4.groups, [{ kind: 'wild', value: 0, cards: ['W+6', 'W+10'] }]);
  assert.deepEqual(m4.plays.sort(), ['R+4', 'W+10', 'W+6'].sort());
});

test('Main semua: kartu +2 warna bebas di mode klasik dibayar total dan melewati target', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    players,
    hands: { p1: ['R+2', 'B+2', 'G2'], p2: ['Y1'], p3: ['G1'] },
    discard: ['R+2'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCards(state, 'p1', ['R+2', 'B+2'], null).ok, false);
  const res = playUnoCards(state, 'p1', ['R+2', 'B+2'], 'B');
  assert.equal(res.ok, true);
  assert.equal(res.stack, 4);
  assert.equal(state.color, 'B');
  assert.deepEqual(state.hands.p1, ['G2']);
  assert.equal(state.hands.p2.length, 1);
  assert.equal(state.turn, 'p2');
  assert.deepEqual(state.drawStack, { total: 4, last: 2 });
  assert.equal(takeDrawStack(state, 'p2').ok, true);
  assert.equal(state.hands.p2.length, 5);
  assert.equal(state.turn, 'p3');
  assert.equal(topCard(state), 'B+2');
  assert.deepEqual(state.discard.slice(-2), ['R+2', 'B+2']);
  assert.equal(state.unoPending.includes('p1'), true);
  assert.equal(state.log.filter((e) => e.type === 'play').length, 2);

  const sameColor = makeState({
    players,
    hands: { p1: ['R+2', 'R+2', 'G2'], p2: ['Y1'], p3: ['G1'] },
    discard: ['R+2'],
    color: 'R',
    turn: 'p1',
  });
  const r2 = playUnoCards(sameColor, 'p1', ['R+2', 'R+2'], null);
  assert.equal(r2.ok, true);
  assert.equal(sameColor.color, 'R');
  assert.equal(sameColor.hands.p2.length, 1);
  assert.equal(sameColor.turn, 'p2');
  assert.equal(takeDrawStack(sameColor, 'p2').ok, true);
  assert.equal(sameColor.hands.p2.length, 5);
  assert.equal(sameColor.turn, 'p3');

  const bad = makeState({
    hands: { p1: ['R+2', 'R+4', 'W', 'G2'], p2: ['Y1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCards(bad, 'p1', ['R+2', 'R+4'], null).ok, false);
  assert.equal(playUnoCards(bad, 'p1', ['R+2', 'W'], 'R').ok, false);
  assert.equal(playUnoCards(bad, 'p1', ['R+2'], null).ok, false);
  assert.equal(playUnoCards(bad, 'p1', ['R+2', 'R+2'], null).ok, false);
});

test('Main semua: kartu hitam klasik digabung dengan satu warna dan total tarikan', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    players,
    hands: { p1: ['W', 'W+4', 'G2'], p2: ['Y1'], p3: ['B1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.equal(playUnoCards(state, 'p1', ['W', 'W+4'], null).ok, false);
  const res = playUnoCards(state, 'p1', ['W', 'W+4'], 'G');
  assert.equal(res.ok, true);
  assert.equal(state.color, 'G');
  assert.equal(state.hands.p2.length, 1);
  assert.equal(state.turn, 'p2');
  assert.deepEqual(state.drawStack, { total: 4, last: 4 });
  assert.equal(takeDrawStack(state, 'p2').ok, true);
  assert.equal(state.hands.p2.length, 5);
  assert.equal(state.turn, 'p3');
  assert.equal(topCard(state), 'W+4');
  assert.deepEqual(state.discard.slice(-2), ['W', 'W+4']);
  assert.equal(state.hands.p1.length, 1);
  assert.equal(state.log.filter((e) => e.type === 'play').every((e) => e.color === 'G'), true);
});

test('Main semua: kartu terakhir yang dikeluarkan sekaligus langsung memenangkan putaran tanpa efek tarik', () => {
  const state = makeState({
    hands: { p1: ['R+2', 'B+2'], p2: ['Y1', 'Y2'] },
    discard: ['R+2'],
    color: 'R',
    turn: 'p1',
    target: 50,
  });
  const res = playUnoCards(state, 'p1', ['R+2', 'B+2'], 'B');
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.winnerId, 'p1');
  assert.deepEqual(state.hands.p2, ['Y1', 'Y2']);
  assert.equal(state.turn, null);
  assert.equal(state.discard[state.discard.length - 1], 'B+2');
});

test('No Mercy: main semua kartu + menambah tumpukan dan kartu hitam ikut menumpuk', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['R+2', 'B+2', 'G2'], p2: ['G+2', 'Y+2', 'B+4', 'W+6', 'G1'], p3: ['B3'] },
    discard: ['R+2'],
    color: 'R',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(state, 'p1').groups, [{ kind: 'plus', value: 2, cards: ['R+2', 'B+2'] }]);
  const res = playUnoCards(state, 'p1', ['R+2', 'B+2'], 'B');
  assert.equal(res.ok, true);
  assert.deepEqual(state.drawStack, { total: 4, last: 2 });
  assert.equal(state.turn, 'p2');
  assert.equal(state.color, 'B');
  assert.deepEqual(state.hands.p1, ['G2']);
  const m2 = legalMoves(state, 'p2');
  assert.deepEqual(m2.groups, [{ kind: 'plus', value: 2, cards: ['G+2', 'Y+2'] }]);
  assert.equal(playUnoCards(state, 'p2', ['G+2', 'Y+2'], null).ok, false);
  const res2 = playUnoCards(state, 'p2', ['G+2', 'Y+2'], 'Y');
  assert.equal(res2.ok, true);
  assert.deepEqual(state.drawStack, { total: 8, last: 2 });
  assert.equal(state.color, 'Y');
  assert.equal(state.turn, 'p3');
  assert.equal(state.log.filter((e) => e.type === 'drawStack').length, 4);

  const wildStack = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['W+6', 'W+10', 'W+4', 'G1'], p2: ['Y1'], p3: ['B1'] },
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
    drawStack: { total: 4, last: 4 },
  });
  const mWild = legalMoves(wildStack, 'p1');
  assert.deepEqual(mWild.groups, [{ kind: 'wild', value: 0, cards: ['W+6', 'W+10', 'W+4'] }]);
  const rWild = playUnoCards(wildStack, 'p1', ['W+6', 'W+10', 'W+4'], 'G');
  assert.equal(rWild.ok, true);
  assert.deepEqual(wildStack.drawStack, { total: 24, last: 10 });
  assert.equal(wildStack.turn, 'p2');
  assert.equal(wildStack.color, 'G');
  assert.equal(wildStack.unoPending.includes('p1'), true);
});

test('No Mercy: main semua kartu hitam menggabungkan tarikan, balik arah, roulette, dan satu warna', () => {
  const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }];
  const state = makeState({
    ruleset: 'noMercy',
    players,
    hands: { p1: ['W+4', 'WR4', 'W+6', 'WRO', 'G2'], p2: ['Y1'], p3: ['B3'] },
    deck: ['G1', 'W', 'R4'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  assert.deepEqual(legalMoves(state, 'p1').groups, [
    { kind: 'wild', value: 0, cards: ['W+4', 'WR4', 'W+6', 'WRO'] },
  ]);
  assert.equal(playUnoCards(state, 'p1', ['W+4', 'WR4', 'W+6', 'WRO'], null).ok, false);
  const res = playUnoCards(state, 'p1', ['W+4', 'WR4', 'W+6', 'WRO'], 'G');
  assert.equal(res.ok, true);
  assert.deepEqual(state.drawStack, { total: 14, last: 6 });
  assert.equal(state.direction, -1);
  assert.equal(state.color, 'G');
  assert.equal(state.turn, 'p3');
  assert.equal(topCard(state), 'WRO');
  assert.equal(state.hands.p3.length, 4);
  assert.deepEqual(state.hands.p3.slice().sort(), ['B3', 'G1', 'R4', 'W'].sort());
  assert.equal(state.unoPending.includes('p1'), true);
  assert.equal(state.log.filter((e) => e.type === 'play').length, 4);
  assert.equal(state.log.filter((e) => e.type === 'drawStack').length, 3);
  const roul = state.log.filter((e) => e.type === 'roulette');
  assert.equal(roul.length, 1);
  assert.equal(roul[0].count, 3);
  assert.equal(roul[0].targetId, 'p3');
  assert.equal(roul[0].color, 'G');

  const s2 = makeState({
    ruleset: 'noMercy',
    hands: { p1: ['WR4', 'WR4', 'G2'], p2: ['Y1'] },
    deck: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
    discard: ['R5'],
    color: 'R',
    turn: 'p1',
  });
  const r2 = playUnoCards(s2, 'p1', ['WR4', 'WR4'], 'B');
  assert.equal(r2.ok, true);
  assert.equal(s2.direction, 1);
  assert.deepEqual(s2.drawStack, { total: 8, last: 4 });
  assert.equal(s2.turn, 'p2');
  assert.equal(s2.color, 'B');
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
        else if (action.type === 'takeDraw') res = takeDrawStack(state, state.turn, rng);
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
