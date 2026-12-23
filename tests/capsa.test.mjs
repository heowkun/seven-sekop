import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPSA_DEFAULT_TARGET,
  clampCapsaTarget,
  capsaRank,
  capsaSuit,
  capsaCardPower,
  penaltyMultiplier,
  capsaPenalty,
  classifyCapsaHand,
  canBeatCapsa,
  createCapsaMatch,
  capsaAction,
  nextCapsaRound,
  resetCapsaMatch,
  capsaView,
} from '../js/capsa-rules.js';
import { chooseCapsaBotAction } from '../js/capsa-bot.js';

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('urutan angka dan kembang Capsa Banting', () => {
  assert.equal(capsaRank('D3'), 0);
  assert.equal(capsaRank('SA'), 11);
  assert.equal(capsaRank('D2'), 12);
  assert.equal(capsaSuit('D3') < capsaSuit('C3'), true);
  assert.equal(capsaSuit('C3') < capsaSuit('H3'), true);
  assert.equal(capsaSuit('H3') < capsaSuit('S3'), true);
  assert.equal(capsaCardPower('D3'), 0);
  assert.equal(capsaCardPower('S2'), 51);
  assert.equal(clampCapsaTarget(5), 30);
  assert.equal(clampCapsaTarget(999), 500);
  assert.equal(clampCapsaTarget('bad'), CAPSA_DEFAULT_TARGET);
});

test('pengali penalti sisa kartu', () => {
  assert.equal(penaltyMultiplier(0), 0);
  assert.equal(penaltyMultiplier(1), 1);
  assert.equal(penaltyMultiplier(7), 1);
  assert.equal(penaltyMultiplier(8), 2);
  assert.equal(penaltyMultiplier(9), 2);
  assert.equal(penaltyMultiplier(10), 3);
  assert.equal(penaltyMultiplier(12), 3);
  assert.equal(penaltyMultiplier(13), 4);
  assert.equal(capsaPenalty(13), 52);
});

test('klasifikasi semua kombinasi Capsa dan perbandingannya', () => {
  const singleLow = classifyCapsaHand(['D3']);
  const singleHigh = classifyCapsaHand(['S2']);
  assert.equal(singleLow.type, 'single');
  assert.equal(canBeatCapsa(singleHigh, singleLow), true);
  assert.equal(canBeatCapsa(singleLow, singleHigh), false);

  const pair3 = classifyCapsaHand(['D3', 'C3']);
  const pair2 = classifyCapsaHand(['H2', 'S2']);
  assert.equal(pair3.type, 'pair');
  assert.equal(canBeatCapsa(pair2, pair3), true);
  assert.equal(canBeatCapsa(pair3, singleLow), false, 'jumlah kartu harus sama');

  const triple = classifyCapsaHand(['D7', 'C7', 'H7']);
  assert.equal(triple.type, 'triple');
  assert.equal(classifyCapsaHand(['D7', 'C7', 'H8']), null);

  const straightLow = classifyCapsaHand(['DA', 'C2', 'H3', 'S4', 'D5']);
  const straightMid = classifyCapsaHand(['D3', 'C4', 'H5', 'S6', 'D7']);
  const straightHigh = classifyCapsaHand(['D10', 'CJ', 'HQ', 'SK', 'DA']);
  const flush = classifyCapsaHand(['H3', 'H6', 'H9', 'HJ', 'HK']);
  const fullHouse = classifyCapsaHand(['D4', 'C4', 'H4', 'S9', 'D9']);
  const fullHouseHigher = classifyCapsaHand(['D6', 'C6', 'H6', 'S3', 'D3']);
  const quad = classifyCapsaHand(['D8', 'C8', 'H8', 'S8', 'D3']);
  const straightFlush = classifyCapsaHand(['C5', 'C6', 'C7', 'C8', 'C9']);
  const royalFlush = classifyCapsaHand(['S10', 'SJ', 'SQ', 'SK', 'SA']);

  assert.equal(straightLow.type, 'straight');
  assert.equal(straightMid.type, 'straight');
  assert.equal(straightHigh.type, 'straight');
  assert.equal(flush.type, 'flush');
  assert.equal(fullHouse.type, 'fullHouse');
  assert.equal(quad.type, 'fourOfAKind');
  assert.equal(straightFlush.type, 'straightFlush');
  assert.equal(royalFlush.type, 'royalFlush');

  assert.equal(canBeatCapsa(straightMid, straightLow), true);
  assert.equal(canBeatCapsa(straightHigh, straightMid), true);
  assert.equal(canBeatCapsa(flush, straightHigh), true);
  assert.equal(canBeatCapsa(fullHouse, flush), true);
  assert.equal(canBeatCapsa(fullHouseHigher, fullHouse), true);
  assert.equal(canBeatCapsa(quad, fullHouseHigher), true);
  assert.equal(canBeatCapsa(straightFlush, quad), true);
  assert.equal(canBeatCapsa(royalFlush, straightFlush), true);
  assert.equal(classifyCapsaHand(['D3', 'C4', 'H5', 'S6', 'D8']), null);
  assert.equal(classifyCapsaHand(['D3', 'D3']), null);
});

test('pembukaan wajib 3♦, pass membersihkan meja, dan privasi view', () => {
  const players = [
    { id: 'p1', name: 'Ayu' },
    { id: 'p2', name: 'Budi' },
    { id: 'p3', name: 'Cici' },
    { id: 'p4', name: 'Dodi' },
  ];
  const s = createCapsaMatch(players, 100, lcg(42));
  assert.equal(s.openingCard, 'D3');
  assert.equal(s.hands[s.turn].includes('D3'), true);

  const v1 = capsaView(s, 'p1');
  const other = v1.players.find((p) => p.id !== 'p1');
  assert.equal(other.cardCount, 13);
  assert.equal(other.remainingCards, null, 'kartu lawan tidak bocor saat bermain');
  assert.equal('hands' in v1, false);

  const starter = s.turn;
  assert.equal(capsaAction(s, starter, { type: 'pass' }).ok, false, 'pemimpin tidak boleh pass');
  const wrongCard = s.hands[starter].find((c) => c !== 'D3');
  assert.equal(capsaAction(s, starter, { type: 'play', cards: [wrongCard] }).ok, false, 'wajib sertakan 3♦');
  assert.equal(capsaAction(s, starter, { type: 'play', cards: ['D3'] }).ok, true);
  assert.equal(s.mustIncludeOpening, false);

  // Semua pemain lain pass -> meja bersih & starter memimpin lagi
  for (let i = 0; i < 3; i += 1) {
    const cur = s.turn;
    assert.equal(capsaAction(s, cur, { type: 'pass' }).ok, true);
  }
  assert.equal(s.tablePlay, null);
  assert.equal(s.turn, starter);
});

test('akhir putaran, penalti sisa kartu, gameEnd, dan reset', () => {
  const s = createCapsaMatch([{ id: 'p1', name: 'Ayu' }, { id: 'p2', name: 'Budi' }], 30, lcg(99));
  s.players[0].score = 15;
  s.hands.p1 = ['S2'];
  s.hands.p2 = ['D3', 'C4', 'H5', 'S6', 'D7', 'C8', 'H9', 'S10']; // 8 kartu -> 2x = 16
  s.turn = 'p1';
  s.mustIncludeOpening = false;
  s.tablePlay = null;
  const res = capsaAction(s, 'p1', { type: 'play', cards: ['S2'] });
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(s.phase, 'gameEnd');
  assert.equal(s.lastRound.winnerId, 'p1');
  assert.equal(s.lastRound.winnerBonus, 16);
  assert.equal(s.lastRound.championId, 'p1');
  assert.equal(s.players[0].score, 31);

  const doneView = capsaView(s, 'p2');
  assert.equal(doneView.players[1].remainingCards.length, 8);
  assert.equal(nextCapsaRound(s).ok, false);
  assert.equal(resetCapsaMatch(s, lcg(7)).ok, true);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 1);
  assert.equal(s.players.every((p) => p.score === 0), true);
});

test('simulasi bot penuh Capsa 2–4 pemain tanpa aksi ilegal sampai gameEnd', () => {
  for (const count of [2, 3, 4]) {
    const players = Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Bot${i + 1}`, isBot: true }));
    const rng = lcg(1000 + count * 37);
    const s = createCapsaMatch(players, 50, rng);
    let guard = 0;
    while (s.phase !== 'gameEnd' && guard < 8000) {
      guard += 1;
      if (s.phase === 'roundEnd') {
        assert.equal(nextCapsaRound(s, rng).ok, true);
        continue;
      }
      const actor = s.turn;
      const action = chooseCapsaBotAction(s, actor);
      assert.ok(action, `bot ${actor} harus punya aksi`);
      const res = capsaAction(s, actor, action);
      assert.equal(res.ok, true, `aksi ilegal bot Capsa ${count}p: ${JSON.stringify(action)} -> ${res.error || ''}`);
    }
    assert.equal(s.phase, 'gameEnd', `simulasi ${count} pemain harus selesai`);
    assert.ok(s.lastRound.championId);
    assert.ok(s.players.find((p) => p.id === s.lastRound.championId).score >= s.target);
  }
});
