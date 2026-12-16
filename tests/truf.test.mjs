import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRUF_HAND_SIZE,
  bidValueOfCard,
  createTrufMatch,
  startNextTrufRound,
  resetTrufMatch,
  placeTrufBid,
  legalTrufCards,
  resolveTrickWinner,
  playTrufCard,
  trufViewForPlayer,
} from '../js/truf-rules.js';
import { chooseTrufBotAction } from '../js/truf-bot.js';

function players(n) {
  return Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1), isBot: i > 0 }));
}

function seeded(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('deal Truf: 2-4 pemain masing-masing 13 kartu, fase awal bidding', () => {
  for (const n of [2, 3, 4]) {
    const state = createTrufMatch(players(n), 100, seeded(10 + n));
    assert.equal(state.phase, 'bidding');
    assert.equal(state.players.length, n);
    const seen = new Set();
    for (const p of state.players) {
      assert.equal(state.hands[p.id].length, TRUF_HAND_SIZE);
      for (const c of state.hands[p.id]) {
        assert.equal(seen.has(c), false);
        seen.add(c);
      }
    }
  }
  assert.throws(() => createTrufMatch(players(1)));
  assert.throws(() => createTrufMatch(players(5)));
});

test('bid tertutup: As=1, pemenang bid menentukan Truf & tie-breaker Sekop > Hati > Wajik > Keriting', () => {
  assert.equal(bidValueOfCard('SA'), 1);
  assert.equal(bidValueOfCard('H7'), 7);
  assert.equal(bidValueOfCard('DK'), 13);

  const state = createTrufMatch(players(2), 100, seeded(1));
  state.hands.p1 = ['C7', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'SJ', 'SQ', 'SK'];
  state.hands.p2 = ['H7', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'DJ', 'DQ', 'DK'];

  // p1 bid 7 keriting — belum terungkap ke p2
  assert.equal(placeTrufBid(state, 'p1', 'C7').ok, true);
  assert.equal(state.phase, 'bidding');
  const p2View = trufViewForPlayer(state, 'p2');
  assert.equal(p2View.players.find((p) => p.id === 'p1').hasBid, true);
  assert.equal(p2View.players.find((p) => p.id === 'p1').bid, null);
  assert.equal(placeTrufBid(state, 'p1', 'S2').ok, false); // tidak boleh bid dua kali

  // p2 bid 7 hati — angka sama 7, hati > keriting -> p2 menang bid, truf = H
  const rev = placeTrufBid(state, 'p2', 'H7');
  assert.equal(rev.ok, true);
  assert.equal(rev.revealed, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.bidWinnerId, 'p2');
  assert.equal(state.trufSuit, 'H');
  assert.equal(state.turn, 'p2');
  // Kartu bid tetap berada di tangan (13 kartu utuh)
  assert.equal(state.hands.p1.length, 13);
  assert.equal(state.hands.p2.length, 13);
});

test('aturan ikut kembang, potong truf, dan penentuan pemenang trik', () => {
  assert.equal(
    resolveTrickWinner(
      [
        { playerId: 'p1', card: 'DA' },
        { playerId: 'p2', card: 'S2' },
        { playerId: 'p3', card: 'DK' },
      ],
      'S'
    ),
    'p2'
  );
  assert.equal(
    resolveTrickWinner(
      [
        { playerId: 'p1', card: 'D9' },
        { playerId: 'p2', card: 'CA' },
        { playerId: 'p3', card: 'DQ' },
      ],
      'S'
    ),
    'p3'
  );

  const state = createTrufMatch(players(2), 100, seeded(2));
  state.phase = 'playing';
  state.trufSuit = 'S';
  state.turn = 'p1';
  state.trickNumber = 1;
  state.bids = { p1: 5, p2: 5 };
  state.hands.p1 = ['D10', 'H2'];
  state.hands.p2 = ['D2', 'SA'];

  assert.equal(playTrufCard(state, 'p1', 'D10').ok, true);
  // p2 punya D2 sehingga wajib ikut kembang D, tidak boleh langsung main SA
  assert.deepEqual(legalTrufCards(state, 'p2'), ['D2']);
  assert.equal(playTrufCard(state, 'p2', 'SA').ok, false);
  const res = playTrufCard(state, 'p2', 'D2');
  assert.equal(res.ok, true);
  assert.equal(res.trickComplete, true);
  assert.equal(res.winnerId, 'p1');
  assert.equal(state.tricksWon.p1, 1);
  assert.equal(state.turn, 'p1');
});

test('simulasi penuh Truf 2-4 pemain sampai gameEnd + nextRound + reset', () => {
  for (const n of [2, 3, 4]) {
    const state = createTrufMatch(players(n), 50, seeded(400 + n));
    let guard = 0;
    while (state.phase !== 'gameEnd' && guard < 2500) {
      guard++;
      if (state.phase === 'roundEnd') {
        assert.equal(startNextTrufRound(state, seeded(500 + guard)).ok, true);
        continue;
      }
      const actor = state.phase === 'bidding'
        ? state.players.find((p) => state.bidCards[p.id] === null).id
        : state.turn;
      const action = chooseTrufBotAction(state, actor);
      assert.ok(action, `bot ${n}p harus punya aksi di fase ${state.phase}`);
      const res = action.type === 'bid'
        ? placeTrufBid(state, actor, action.card)
        : playTrufCard(state, actor, action.card);
      assert.equal(res.ok, true, `${JSON.stringify(action)} -> ${res.error || ''}`);
    }
    assert.equal(state.phase, 'gameEnd', `Truf ${n}p tidak selesai`);
    assert.ok(state.lastRound && state.lastRound.winnerId);
    assert.equal(resetTrufMatch(state, seeded(99)).ok, true);
    assert.equal(state.round, 1);
    assert.equal(state.phase, 'bidding');
  }
});
