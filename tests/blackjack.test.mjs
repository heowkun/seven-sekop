import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLACKJACK_BET,
  BLACKJACK_DOUBLE_BET,
  BLACKJACK_DECKS,
  BLACKJACK_BLACKJACK_PAYOUT,
  clampBlackjackTarget,
  handValue,
  isBlackjack,
  formatTotal,
  createBlackjackMatch,
  blackjackAction,
  nextBlackjackRound,
  resetBlackjackMatch,
  blackjackView,
} from '../js/blackjack-rules.js';
import { chooseBlackjackBotAction } from '../js/blackjack-bot.js';

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// State buatan tangan; `deck` ditulis dalam urutan kartu yang akan ditarik (pop dari ujung).
function setupMatch({ ids = ['p1', 'p2'], target = 100, hands = {}, dealer = ['S10', 'H7'], statuses = {}, turn, deck = [], scores = {} } = {}) {
  const players = ids.map((id) => ({ id, name: id.toUpperCase(), isBot: id !== 'p1' }));
  const state = createBlackjackMatch(players, target, lcg(7));
  state.hands = {};
  state.bets = {};
  state.statuses = {};
  state.results = {};
  state.lastRound = null;
  state.log = [];
  state.moveSeq = 0;
  state.dealSeq = 0;
  for (const p of players) {
    const sp = state.players.find((x) => x.id === p.id);
    if (sp && Number.isFinite(scores[p.id])) sp.score = scores[p.id];
    const cards = (hands[p.id] || []).slice();
    state.hands[p.id] = cards;
    state.bets[p.id] = BLACKJACK_BET;
    const v = handValue(cards);
    state.statuses[p.id] = statuses[p.id] || (isBlackjack(cards) ? 'blackjack' : v.total > 21 ? 'bust' : 'playing');
  }
  state.dealer = dealer.slice();
  state.deck = deck.slice().reverse();
  const first = ids.find((id) => state.statuses[id] === 'playing');
  state.turn = turn !== undefined ? turn : first || null;
  state.phase = 'playing';
  return state;
}

function score(state, id) {
  return state.players.find((p) => p.id === id).score;
}

test('nilai tangan: As 1/11, soft, J/Q/K = 10, dan format total', () => {
  assert.deepEqual(handValue([]), { total: 0, soft: false, softAces: 0 });
  assert.deepEqual(handValue(['S10', 'HK']), { total: 20, soft: false, softAces: 0 });
  assert.deepEqual(handValue(['SJ', 'DQ', 'CK']), { total: 30, soft: false, softAces: 0 });
  assert.deepEqual(handValue(['S5', 'H6', 'D2']), { total: 13, soft: false, softAces: 0 });

  const soft17 = handValue(['SA', 'H6']);
  assert.equal(soft17.total, 17);
  assert.equal(soft17.soft, true);
  assert.equal(soft17.softAces, 1);

  const soft16 = handValue(['SA', 'H5']);
  assert.equal(soft16.total, 16);
  assert.equal(soft16.soft, true);

  const hard17 = handValue(['SA', 'H6', 'D5']);
  assert.equal(hard17.total, 12, 'As turun jadi 1 saat total melewati 21');
  assert.equal(hard17.soft, false);

  const twoAces = handValue(['SA', 'HA']);
  assert.equal(twoAces.total, 12);
  assert.equal(twoAces.soft, true);
  assert.equal(twoAces.softAces, 1);

  const blackjack = handValue(['SA', 'HK']);
  assert.equal(blackjack.total, 21);
  assert.equal(blackjack.soft, true);

  const manyAces = handValue(['SA', 'HA', 'DA', 'CA']);
  assert.equal(manyAces.total, 14);
  assert.equal(manyAces.soft, true);

  const bustAces = handValue(['SA', 'HA', 'D9', 'C5']);
  assert.equal(bustAces.total, 16);

  assert.equal(isBlackjack(['SA', 'HK']), true);
  assert.equal(isBlackjack(['S7', 'H7', 'D7']), false, '21 dengan 3 kartu bukan blackjack alami');
  assert.equal(isBlackjack(['S10', 'H9']), false);
  assert.equal(isBlackjack(null), false);

  assert.equal(formatTotal({ total: 17, soft: true }), '7/17');
  assert.equal(formatTotal({ total: 17, soft: false }), '17');
  assert.equal(formatTotal({ total: 21, soft: true }), '21');
  assert.equal(formatTotal({ total: 12, soft: true }), '2/12');
  assert.equal(formatTotal({ total: 8, soft: false }), '8');
});

test('clamp target 50–1000 dan validasi jumlah pemain 2–6', () => {
  assert.equal(clampBlackjackTarget(10), 50);
  assert.equal(clampBlackjackTarget(50), 50);
  assert.equal(clampBlackjackTarget('140.4'), 140);
  assert.equal(clampBlackjackTarget(1000), 1000);
  assert.equal(clampBlackjackTarget(9999), 1000);
  assert.equal(clampBlackjackTarget('abc'), 100);
  assert.equal(clampBlackjackTarget(undefined), 100);
  assert.equal(clampBlackjackTarget(240), 240);

  assert.throws(() => createBlackjackMatch([{ id: 'p1', name: 'A' }], 100, lcg(1)));
  assert.throws(() => createBlackjackMatch(Array.from({ length: 7 }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), 100, lcg(1)));
  const six = createBlackjackMatch(Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, isBot: true })), 9999, lcg(1));
  assert.equal(six.players.length, 6);
  assert.equal(six.target, 1000);
  assert.equal(six.players.every((p) => p.score === 0), true);
  assert.equal(six.round, 1);
});

test('sepatu 6 set (312 kartu) dan kartu terbagi lengkap tanpa duplikat fisik', () => {
  for (const n of [2, 3, 6]) {
    const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, isBot: i > 0 }));
    const state = createBlackjackMatch(players, 100, lcg(99 + n));
    assert.equal(state.deck.length + state.dealer.length, 312 - n * 2, 'sisa sepatu + kartu bandar = 312 - kartu pemain');
    const all = [...state.deck, ...state.dealer];
    for (const p of state.players) all.push(...state.hands[p.id]);
    assert.equal(all.length, 312);
    const counts = {};
    for (const card of all) counts[card] = (counts[card] || 0) + 1;
    assert.equal(Object.keys(counts).length, 52);
    for (const card of Object.keys(counts)) assert.equal(counts[card], 6, `${card} harus muncul 6 kali`);
  }

  // Kartu dibagikan 2 putaran: pemain lalu bandar, dan kartu tidak boleh ada yang sama objeknya.
  const state = createBlackjackMatch([{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }], 100, lcg(3));
  const log = state.log.find((e) => e.type === 'round');
  assert.ok(log);
  for (const p of state.players) assert.equal(state.hands[p.id].length, 2);
  assert.equal(state.dealer.length, 2);
});

test('blackjack alami bayar +15 (3:2) dan menang atas bandar 17', () => {
  // p1 sudah blackjack; p2 sudah stand; pancing resolve lewat p3 yang masih bermain.
  const s = setupMatch({
    ids: ['p1', 'p2', 'p3'],
    hands: { p1: ['SA', 'HK'], p2: ['S9', 'H8'], p3: ['S10', 'H7'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    deck: [],
    turn: 'p3',
  });
  const res = blackjackAction(s, 'p3', { type: 'stand' });
  assert.equal(res.ok, true);
  assert.equal(res.roundEnded, true);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.results.p1, 'blackjack');
  assert.equal(score(s, 'p1'), BLACKJACK_BLACKJACK_PAYOUT);
  assert.equal(score(s, 'p1'), 15);
  assert.equal(s.results.p2, 'push');
  assert.equal(score(s, 'p2'), 0);
  assert.equal(s.results.p3, 'push');
  const row = s.lastRound.rows.find((r) => r.playerId === 'p1');
  assert.equal(row.natural, true);
  assert.equal(row.delta, 15);
  assert.equal(s.lastRound.dealerTotal, 17);
});

test('blackjack alami vs blackjack bandar = push; pemain bust kalah', () => {
  const s = setupMatch({
    hands: { p1: ['SA', 'HK'], p2: ['S10', 'H6'] },
    dealer: ['CA', 'DK'],
    deck: ['D9', 'C5'],
    turn: 'p2',
  });
  const res = blackjackAction(s, 'p2', { type: 'hit' });
  assert.equal(res.ok, true);
  assert.equal(res.bust, true);
  assert.equal(res.roundEnded, true);
  assert.equal(s.lastRound.dealerBlackjack, true);
  assert.equal(s.dealer.length, 2, 'bandar blackjack tidak menarik kartu');
  assert.equal(s.deck.length, 1);
  assert.equal(s.results.p1, 'push');
  assert.equal(score(s, 'p1'), 0);
  assert.equal(s.results.p2, 'bust');
  assert.equal(score(s, 'p2'), -10);
});

test('menang +10, kalah -10 (boleh minus), seri 0', () => {
  // menang: 18 vs bandar 17
  const win = setupMatch({
    hands: { p1: ['S10', 'H8'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(win, 'p1', { type: 'stand' }).ok, true);
  assert.equal(win.results.p1, 'win');
  assert.equal(score(win, 'p1'), 10);
  assert.equal(win.results.p2, 'push');
  assert.equal(score(win, 'p2'), 0);

  // kalah: 16 vs 17, skor mulai 0 menjadi -10
  const lose = setupMatch({
    hands: { p1: ['S10', 'H6'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(lose, 'p1', { type: 'stand' }).ok, true);
  assert.equal(lose.results.p1, 'lose');
  assert.equal(score(lose, 'p1'), -10);
  assert.equal(score(lose, 'p1') < 0, true, 'skor boleh minus');

  // seri: 17 vs 17
  const push = setupMatch({
    hands: { p1: ['S10', 'H7'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(push, 'p1', { type: 'stand' }).ok, true);
  assert.equal(push.results.p1, 'push');
  assert.equal(score(push, 'p1'), 0);
});

test('bandar bust: semua pemain yang tidak bust menang', () => {
  const s = setupMatch({
    hands: { p1: ['S10', 'H6'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H6'],
    deck: ['D10'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(s, 'p1', { type: 'stand' }).ok, true);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.lastRound.dealerBust, true);
  assert.equal(s.lastRound.dealerTotal, 26);
  assert.equal(s.dealer.length, 3);
  assert.equal(s.deck.length, 0);
  assert.equal(s.results.p1, 'win');
  assert.equal(s.results.p2, 'win');
  assert.equal(score(s, 'p1'), 10);
  assert.equal(score(s, 'p2'), 10);
  const draw = s.log.find((e) => e.type === 'dealerDraw');
  assert.ok(draw && draw.total === 26);
  assert.ok(s.log.some((e) => e.type === 'dealerReveal'));
});

test('bandar stand di 17 (termasuk soft 17) dan menarik kartu di soft 16', () => {
  // Soft 17: A + 6 = 17, bandar berhenti walau ada kartu 5 di dek.
  const soft17 = setupMatch({
    hands: { p1: ['S10', 'H8'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['SA', 'H6'],
    deck: ['D5'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(soft17, 'p1', { type: 'stand' }).ok, true);
  assert.equal(soft17.dealer.length, 2);
  assert.equal(soft17.deck.length, 1);
  assert.equal(soft17.lastRound.dealerTotal, 17);
  assert.equal(soft17.lastRound.dealerSoft, true);
  assert.equal(soft17.results.p1, 'win');
  assert.equal(soft17.results.p2, 'push');

  // Soft 16: A + 5 = 16 (soft), bandar wajib menarik kartu.
  const soft16 = setupMatch({
    hands: { p1: ['S10', 'H7'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['SA', 'H5'],
    deck: ['D2', 'C9'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(soft16, 'p1', { type: 'stand' }).ok, true);
  assert.equal(soft16.dealer.length, 3);
  assert.deepEqual(soft16.dealer, ['SA', 'H5', 'D2']);
  assert.equal(soft16.lastRound.dealerTotal, 18);
  assert.equal(soft16.lastRound.dealerSoft, true);
  assert.equal(soft16.results.p1, 'lose');
  assert.equal(score(soft16, 'p1'), -10);

  // Hard 17: 10 + 7, tidak menarik kartu 5 yang ada di dek.
  const hard17 = setupMatch({
    hands: { p1: ['S10', 'H8'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    deck: ['D5'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(hard17, 'p1', { type: 'stand' }).ok, true);
  assert.equal(hard17.dealer.length, 2);
  assert.equal(hard17.deck.length, 1);
  assert.equal(hard17.lastRound.dealerTotal, 17);
});

test('bandar tidak menarik kartu bila tidak ada pemain stand/double', () => {
  const s = setupMatch({
    hands: { p1: ['S10', 'H6'], p2: ['SA', 'HK'] },
    dealer: ['S10', 'H6'],
    deck: ['D9', 'C5'],
    turn: 'p1',
  });
  assert.equal(s.statuses.p2, 'blackjack');
  assert.equal(blackjackAction(s, 'p1', { type: 'hit' }).ok, true);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.dealer.length, 2, 'bandar tidak menarik kartu');
  assert.equal(s.deck.length, 1);
  assert.equal(s.lastRound.dealerTotal, 16);
  assert.equal(s.results.p1, 'bust');
  assert.equal(score(s, 'p1'), -10);
  assert.equal(s.results.p2, 'blackjack');
  assert.equal(score(s, 'p2'), 15);
  assert.equal(s.log.some((e) => e.type === 'dealerDraw'), false);
});

test('bandar blackjack mengalahkan pemain non-natural (20) tanpa menarik kartu', () => {
  const s = setupMatch({
    hands: { p1: ['S10', 'HK'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['CA', 'DK'],
    deck: ['D5'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(s, 'p1', { type: 'stand' }).ok, true);
  assert.equal(s.dealer.length, 2);
  assert.equal(s.deck.length, 1);
  assert.equal(s.lastRound.dealerBlackjack, true);
  assert.equal(s.lastRound.dealerTotal, 21);
  assert.equal(s.results.p1, 'lose');
  assert.equal(score(s, 'p1'), -10);
});

test('double: taruhan lipat 20, dapat 1 kartu, otomatis stand, menang +20', () => {
  const s = setupMatch({
    hands: { p1: ['S5', 'H6'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    deck: ['D10'],
    turn: 'p1',
  });
  const viewBefore = blackjackView(s, 'p1');
  assert.equal(viewBefore.canDouble, true);
  assert.equal(viewBefore.myBet, BLACKJACK_BET);

  const res = blackjackAction(s, 'p1', { type: 'double' });
  assert.equal(res.ok, true);
  assert.equal(res.type, 'double');
  assert.equal(res.bet, BLACKJACK_DOUBLE_BET);
  assert.equal(res.bet, 20);
  assert.equal(res.card, 'D10');
  assert.equal(res.total, 21);
  assert.equal(res.bust, false);
  assert.equal(res.roundEnded, true);

  assert.deepEqual(s.hands.p1, ['S5', 'H6', 'D10']);
  assert.equal(s.statuses.p1, 'double');
  assert.equal(s.bets.p1, 20);
  const row = s.lastRound.rows.find((r) => r.playerId === 'p1');
  assert.equal(row.doubled, true);
  assert.equal(row.bet, 20);
  assert.equal(row.result, 'win');
  assert.equal(row.delta, 20);
  assert.equal(score(s, 'p1'), 20);
  assert.equal(s.results.p2, 'push');
  const entry = s.log.find((e) => e.type === 'double');
  assert.ok(entry && entry.bet === 20 && entry.card === 'D10' && entry.bust === false);
  // p2 17 vs dealer 17 = push; p1 21 vs 17 = win
  assert.equal(s.lastRound.dealerTotal, 17);
});

test('double kalah -20 dan double bust -20', () => {
  const lose = setupMatch({
    hands: { p1: ['S5', 'H6'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    deck: ['D5'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(lose, 'p1', { type: 'double' }).ok, true);
  assert.equal(lose.hands.p1.length, 3);
  assert.equal(lose.statuses.p1, 'double');
  assert.equal(lose.results.p1, 'lose');
  assert.equal(score(lose, 'p1'), -20);

  const bust = setupMatch({
    hands: { p1: ['S10', 'H9'], p2: ['S9', 'H8'] },
    statuses: { p2: 'stand' },
    dealer: ['S10', 'H7'],
    deck: ['D5'],
    turn: 'p1',
  });
  const res = blackjackAction(bust, 'p1', { type: 'double' });
  assert.equal(res.ok, true);
  assert.equal(res.bust, true);
  assert.equal(res.total, 24);
  assert.equal(bust.statuses.p1, 'bust');
  assert.equal(bust.results.p1, 'bust');
  assert.equal(bust.lastRound.rows.find((r) => r.playerId === 'p1').delta, -20);
  assert.equal(score(bust, 'p1'), -20);
});

test('double hanya boleh di 2 kartu pertama pada giliran sendiri', () => {
  const s = setupMatch({
    hands: { p1: ['S2', 'H3', 'D4'], p2: ['S9', 'H8'] },
    statuses: { p2: 'playing' },
    dealer: ['S10', 'H7'],
    deck: ['C5'],
    turn: 'p1',
  });
  const bad = blackjackAction(s, 'p1', { type: 'double' });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /2 kartu pertama/);
  assert.equal(s.hands.p1.length, 3);
  assert.equal(s.bets.p1, 10);
  assert.equal(s.turn, 'p1');
  assert.equal(s.deck.length, 1);

  const s2 = setupMatch({
    hands: { p1: ['S5', 'H6'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    deck: ['D2'],
    turn: 'p1',
  });
  const hitRes = blackjackAction(s2, 'p1', { type: 'hit' });
  assert.equal(hitRes.ok, true);
  assert.equal(hitRes.card, 'D2');
  assert.equal(s2.hands.p1.length, 3);
  assert.equal(s2.statuses.p1, 'playing');
  assert.equal(s2.turn, 'p1', 'setelah hit tanpa bust, giliran tetap di p1');
  const view = blackjackView(s2, 'p1');
  assert.equal(view.canAct, true);
  assert.equal(view.canDouble, false, 'setelah hit, double tidak tersedia lagi');
  assert.equal(view.canHit, true);
  assert.equal(view.canStand, true);
  const badDouble = blackjackAction(s2, 'p1', { type: 'double' });
  assert.equal(badDouble.ok, false);
  assert.match(badDouble.error, /2 kartu pertama/);
  assert.equal(s2.bets.p1, 10);
  assert.equal(s2.hands.p1.length, 3);
  const standRes = blackjackAction(s2, 'p1', { type: 'stand' });
  assert.equal(standRes.ok, true);
  assert.equal(s2.turn, 'p2');
  assert.equal(blackjackAction(s2, 'p2', { type: 'stand' }).ok, true);
  assert.equal(s2.phase, 'roundEnd');
  assert.equal(s2.results.p1, 'lose');
  assert.equal(score(s2, 'p1'), -10);
  assert.equal(s2.results.p2, 'push');
});

test('hit: kartu masuk, giliran pindah, bust, dan auto stand di 21', () => {
  // Hit tetap mempertahankan giliran; giliran pindah setelah stand/bust, sesuai urutan kursi
  const s = setupMatch({
    ids: ['p1', 'p2', 'p3'],
    hands: { p1: ['S2', 'H3'], p2: ['S10', 'H6'], p3: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    deck: ['D2', 'D4', 'D9'],
    turn: 'p1',
  });
  assert.equal(s.turn, 'p1');
  const hit1 = blackjackAction(s, 'p1', { type: 'hit' });
  assert.equal(hit1.ok, true);
  assert.equal(hit1.card, 'D2');
  assert.equal(hit1.total, 7);
  assert.equal(hit1.bust, false);
  assert.equal(hit1.autoStand, false);
  assert.equal(hit1.roundEnded, false);
  assert.deepEqual(s.hands.p1, ['S2', 'H3', 'D2']);
  assert.equal(s.turn, 'p1', 'setelah hit tanpa bust, pemain masih memegang giliran');
  const outOfTurn = blackjackAction(s, 'p2', { type: 'hit' });
  assert.equal(outOfTurn.ok, false);
  assert.match(outOfTurn.error, /Bukan giliranmu/);
  assert.equal(blackjackAction(s, 'p3', { type: 'stand' }).ok, false);
  const hit1b = blackjackAction(s, 'p1', { type: 'hit' });
  assert.equal(hit1b.ok, true);
  assert.equal(hit1b.card, 'D4');
  assert.equal(hit1b.total, 11);
  assert.equal(s.turn, 'p1');

  assert.equal(blackjackAction(s, 'p1', { type: 'stand' }).ok, true);
  assert.equal(s.turn, 'p2');
  const hit2 = blackjackAction(s, 'p2', { type: 'hit' });
  assert.equal(hit2.ok, true);
  assert.equal(hit2.card, 'D9');
  assert.equal(hit2.bust, true);
  assert.equal(hit2.total, 25);
  assert.equal(s.statuses.p2, 'bust');
  assert.equal(s.turn, 'p3');

  assert.equal(blackjackAction(s, 'p3', { type: 'stand' }).ok, true);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.results.p1, 'lose');
  assert.equal(score(s, 'p1'), -10);
  assert.equal(s.results.p2, 'bust');
  assert.equal(score(s, 'p2'), -10);
  assert.equal(s.results.p3, 'push');
  assert.equal(score(s, 'p3'), 0);
  assert.equal(s.dealer.length, 2, 'bandar 17 tidak menarik kartu');

  // Hit ke 21 → otomatis stand
  const auto = setupMatch({
    hands: { p1: ['S4', 'H6'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    deck: ['DA'],
    turn: 'p1',
  });
  const res = blackjackAction(auto, 'p1', { type: 'hit' });
  assert.equal(res.ok, true);
  assert.equal(res.card, 'DA');
  assert.equal(res.total, 21);
  assert.equal(res.autoStand, true);
  assert.equal(res.bust, false);
  assert.equal(res.roundEnded, false);
  assert.equal(auto.statuses.p1, 'stand');
  assert.equal(auto.turn, 'p2');
  const view = blackjackView(auto, 'p1');
  assert.equal(view.myStatus, 'stand');
  assert.equal(view.myTotal, 21);
  assert.equal(view.canAct, false);
  assert.equal(blackjackAction(auto, 'p1', { type: 'hit' }).ok, false);
  assert.equal(blackjackAction(auto, 'p2', { type: 'stand' }).ok, true);
  assert.equal(auto.results.p1, 'win');
  assert.equal(score(auto, 'p1'), 10);
});

test('aksi ilegal ditolak dengan aman', () => {
  const s = setupMatch({
    hands: { p1: ['S10', 'H7'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(s, 'p1', null).ok, false);
  assert.equal(blackjackAction(s, 'p1', 'hit').ok, false);
  assert.equal(blackjackAction(s, 'p1', { type: 'split' }).ok, false);
  assert.equal(blackjackAction(s, 'p1', { type: 'nope' }).ok, false);
  assert.equal(blackjackAction(null, 'p1', { type: 'hit' }).ok, false);
  assert.equal(blackjackAction(s, 'p2', { type: 'hit' }).ok, false);
  assert.equal(blackjackAction(s, 'p9', { type: 'hit' }).ok, false);

  assert.equal(s.statuses.p1, 'playing');
  assert.equal(blackjackAction(s, 'p1', { type: 'stand' }).ok, true);
  assert.equal(s.turn, 'p2');
  assert.equal(blackjackAction(s, 'p2', { type: 'stand' }).ok, true);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(blackjackAction(s, 'p1', { type: 'hit' }).ok, false);
  assert.equal(blackjackAction(s, 'p2', { type: 'hit' }).ok, false);
});

test('view menyembunyikan kartu tertutup bandar dan hasil selama putaran berjalan', () => {
  const s = setupMatch({
    hands: { p1: ['S10', 'H8'], p2: ['S9', 'H7'] },
    dealer: ['S10', 'H7'],
    deck: ['D5', 'C4'],
    turn: 'p1',
  });
  const view = blackjackView(s, 'p1', { connected: { p1: true, p2: false }, extra: { code: 'BJ01', hostId: 'p1', gameId: 'blackjack' } });
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'BJ01');
  assert.equal(view.hostId, 'p1');
  assert.equal(view.gameId, 'blackjack');
  assert.equal(view.phase, 'playing');
  assert.equal(view.round, 1);
  assert.equal(view.target, 100);
  assert.equal(view.deckCount, 2);
  assert.equal(view.myTotal, 18);
  assert.equal(view.myBet, 10);
  assert.equal(view.myResult, null);
  assert.equal(view.lastRound, null);
  assert.equal(view.canAct, true);
  assert.equal(view.canHit, true);
  assert.equal(view.canStand, true);
  assert.equal(view.canDouble, true);

  assert.deepEqual(view.dealer.cards, ['S10'], 'hanya kartu terbuka yang dikirim');
  assert.equal(view.dealer.up, 'S10');
  assert.equal(view.dealer.hidden, 1);
  assert.equal(view.dealer.total, 10);
  assert.equal(view.dealer.revealed, false);
  assert.equal(view.dealer.blackjack, false);
  assert.equal(view.dealer.bust, false);
  assert.equal(JSON.stringify(view.dealer).includes('H7'), false, 'kartu tertutup tidak boleh bocor di view pemain');
  assert.equal(view.log.some((e) => e.type === 'dealerReveal'), false);

  const p2 = view.players.find((p) => p.id === 'p2');
  assert.equal(p2.id, 'p2');
  assert.equal(p2.name, 'P2');
  assert.equal(p2.isBot, true);
  assert.equal(p2.cards.length, 1, 'selama bermain hanya 1 kartu lawan yang terlihat');
  assert.equal(p2.hidden, 1, 'sisa kartu lawan disembunyikan');
  assert.equal(JSON.stringify(p2).includes(s.hands.p2[1]), false, 'kartu tertutup lawan tidak boleh bocor');
  assert.equal(p2.totalText.includes('+ ?'), true);
  assert.equal(p2.result, null);
  assert.equal(p2.delta, null);
  assert.equal(p2.connected, false);
  assert.equal(p2.isTurn, false);
  assert.equal(view.players.find((p) => p.id === 'p1').connected, true);
  assert.equal(view.players.find((p) => p.id === 'p1').hidden, 0);
  assert.equal(view.players.find((p) => p.id === 'p1').cards.length, 2);
  assert.equal('hands' in view, false, 'tangan pemain lain tidak diekspos sebagai map');

  const viewP2 = blackjackView(s, 'p2');
  assert.equal(viewP2.canAct, false);
  assert.equal(viewP2.canDouble, false);
  assert.equal(viewP2.dealer.hidden, 1);
  assert.equal(viewP2.myResult, null);

  assert.equal(blackjackAction(s, 'p1', { type: 'stand' }).ok, true);
  const mid = blackjackView(s, 'p1');
  assert.equal(mid.phase, 'playing');
  assert.equal(mid.turn, 'p2');
  assert.equal(mid.dealer.hidden, 1);
  assert.equal(mid.myResult, null);
  assert.equal(mid.lastRound, null);
  assert.equal(mid.log.some((e) => e.type === 'stand'), true);

  assert.equal(blackjackAction(s, 'p2', { type: 'stand' }).ok, true);
  const done = blackjackView(s, 'p1');
  assert.equal(done.phase, 'roundEnd');
  assert.equal(done.myResult, 'win');
  assert.equal(done.lastRound.round, 1);
  assert.deepEqual(done.dealer.cards, ['S10', 'H7']);
  assert.equal(done.dealer.hidden, 0);
  assert.equal(done.dealer.total, 17);
  assert.equal(done.dealer.revealed, true);
  assert.equal(done.canAct, false);
  assert.equal(done.players.find((p) => p.id === 'p1').result, 'win');
  assert.equal(done.players.find((p) => p.id === 'p1').delta, 10);
  assert.equal(done.players.find((p) => p.id === 'p2').result, 'lose');
  assert.equal(done.players.find((p) => p.id === 'p2').delta, -10);
  const doneP2 = blackjackView(s, 'p2');
  assert.equal(s.results.p2, 'lose');
  assert.equal(doneP2.myResult, 'lose');
  assert.equal(doneP2.myTotal, 16);
});

test('nextRound hanya saat roundEnd, mengocok ulang sepatu bila perlu, dan reset mengulang pertandingan', () => {
  const s = setupMatch({
    hands: { p1: ['S10', 'H7'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  const early = nextBlackjackRound(s);
  assert.equal(early.ok, false);
  assert.equal(s.round, 1);
  assert.equal(blackjackAction(s, 'p1', { type: 'stand' }).ok, true);
  assert.equal(blackjackAction(s, 'p2', { type: 'stand' }).ok, true);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(nextBlackjackRound(s).ok, true);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 2);
  assert.equal(s.lastRound, null);
  assert.equal(s.results.p1, undefined);
  for (const id of ['p1', 'p2']) {
    assert.equal(s.hands[id].length, 2);
    assert.equal(s.bets[id], 10);
    assert.equal(s.statuses[id] === 'playing' || s.statuses[id] === 'blackjack', true);
  }
  assert.equal(s.dealer.length, 2);
  assert.equal(s.players.find((p) => p.id === 'p1').score, 0);

  // Selesaikan putaran 2, lalu sisakan sepatu sedikit → kocok ulang 312 kartu saat putaran baru dibagikan
  let guard = 0;
  while (s.phase === 'playing' && guard < 50) {
    guard += 1;
    const actor = s.turn;
    const action = chooseBlackjackBotAction(s, actor);
    assert.ok(action);
    assert.equal(blackjackAction(s, actor, action).ok, true);
  }
  assert.equal(s.phase, 'roundEnd');
  s.deck = ['S2'];
  assert.equal(nextBlackjackRound(s).ok, true);
  assert.equal(s.round, 3);
  assert.equal(s.deck.length, 312 - 6, 'sepatu baru 312 kartu dikurangi 6 kartu yang dibagikan');
  assert.equal(s.log.some((e) => e.type === 'shuffle' && e.round === 3), true);

  // Kumpulkan skor lalu reset (sepatu kosong → kocok ulang saat reset)
  s.players[0].score = 35;
  s.players[1].score = -15;
  s.deck = [];
  assert.equal(resetBlackjackMatch(s).ok, true);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 1);
  assert.equal(s.lastRound, null);
  assert.deepEqual(s.results, {});
  assert.equal(s.players.every((p) => p.score === 0), true);
  assert.equal(s.log.every((e) => e.round === 1), true);
  assert.equal(s.log.some((e) => e.type === 'roundEnd'), false);
  assert.equal(s.log.some((e) => e.type === 'round'), true);
  for (const p of s.players) assert.equal(s.hands[p.id].length, 2);
  assert.equal(s.deck.length + s.dealer.length, 308, 'sepatu baru 312 kartu dikurangi 4 kartu');
  assert.equal(s.log.some((e) => e.type === 'shuffle' && e.round === 1), true);
});

test('gameEnd dan juara: mencapai target, tie-break pemenang putaran, lalu urutan pemain', () => {
  // p1 mencapai target lewat blackjack
  const a = setupMatch({
    target: 50,
    scores: { p1: 45, p2: 0 },
    hands: { p1: ['SA', 'HK'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    turn: 'p2',
  });
  assert.equal(blackjackAction(a, 'p2', { type: 'stand' }).ok, true);
  assert.equal(a.phase, 'gameEnd');
  assert.equal(a.lastRound.championId, 'p1');
  assert.equal(a.lastRound.championTotal, 60);
  assert.equal(score(a, 'p1'), 60);
  assert.equal(a.results.p1, 'blackjack');
  assert.equal(a.lastRound.winners.includes('p1'), true);
  assert.equal(a.lastRound.winners.includes('p2'), false);
  assert.equal(nextBlackjackRound(a).ok, false, 'nextRound ditolak saat gameEnd');
  const viewA = blackjackView(a, 'p2');
  assert.equal(viewA.phase, 'gameEnd');
  assert.equal(viewA.lastRound.championId, 'p1');
  assert.equal(resetBlackjackMatch(a).ok, true);
  assert.equal(a.phase, 'playing');
  assert.equal(a.round, 1);
  assert.equal(a.players.every((p) => p.score === 0), true);

  // Dua pemain mencapai target dengan skor sama → pemenang putaran (p2) lebih tinggi
  const b = setupMatch({
    target: 50,
    scores: { p1: 50, p2: 40 },
    hands: { p1: ['S10', 'H7'], p2: ['S10', 'H8'] },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(b, 'p1', { type: 'stand' }).ok, true);
  assert.equal(blackjackAction(b, 'p2', { type: 'stand' }).ok, true);
  assert.equal(score(b, 'p1'), 50);
  assert.equal(score(b, 'p2'), 50);
  assert.equal(b.phase, 'gameEnd');
  assert.equal(b.lastRound.championId, 'p2');
  assert.equal(b.lastRound.championTotal, 50);

  // Skor sama dan tidak ada pemenang putaran → urutan pemain (p1) menang
  const c = setupMatch({
    target: 50,
    scores: { p1: 50, p2: 50 },
    hands: { p1: ['S10', 'H7'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(c, 'p1', { type: 'stand' }).ok, true);
  assert.equal(blackjackAction(c, 'p2', { type: 'stand' }).ok, true);
  assert.equal(c.phase, 'gameEnd');
  assert.equal(c.lastRound.championId, 'p1');
  assert.equal(c.lastRound.championTotal, 50);

  // Hanya pemain yang mencapai target yang jadi juara; yang belum tetap roundEnd
  const d = setupMatch({
    target: 50,
    scores: { p1: 35, p2: 0 },
    hands: { p1: ['S10', 'H8'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    turn: 'p1',
  });
  assert.equal(blackjackAction(d, 'p1', { type: 'stand' }).ok, true);
  assert.equal(blackjackAction(d, 'p2', { type: 'stand' }).ok, true);
  assert.equal(score(d, 'p1'), 45);
  assert.equal(d.phase, 'roundEnd');
  assert.equal(d.lastRound.championId, null);
  assert.equal(nextBlackjackRound(d).ok, true);
  assert.equal(d.round, 2);
});

test('strategi bot: double di 9–11, stand di 17+, hit di bawahnya', () => {
  const cases = [
    [['S5', 'H4'], 'double'],
    [['S6', 'H4'], 'double'],
    [['S5', 'H6'], 'double'],
    [['SA', 'H9'], 'stand'], // total 20 → stand
    [['S5', 'H3'], 'hit'],
    [['S10', 'H5'], 'hit'],
    [['S10', 'H6'], 'hit'],
    [['SA', 'H5'], 'hit'], // soft 16 → hit
    [['S10', 'H7'], 'stand'],
    [['SA', 'H6'], 'stand'], // soft 17 → stand
    [['S10', 'H8'], 'stand'],
    [['S5', 'H4', 'D2'], 'hit'], // 3 kartu total 11 → tidak boleh double, hit
    [['S10', 'H9', 'D5'], null], // sudah bust
  ];
  for (const [cards, expected] of cases) {
    const s = setupMatch({
      hands: { p1: cards, p2: ['S9', 'H8'] },
      statuses: { p2: 'stand' },
      dealer: ['S10', 'H7'],
      turn: 'p1',
    });
    const action = chooseBlackjackBotAction(s, 'p1');
    if (expected === null) {
      assert.equal(action, null, `${cards.join(',')} seharusnya tidak punya aksi`);
    } else {
      assert.ok(action, `${cards.join(',')} harus punya aksi`);
      assert.equal(action.type, expected, `${cards.join(',')} → ${action.type}`);
    }
  }

  const wrongTurn = setupMatch({
    hands: { p1: ['S10', 'H7'], p2: ['S9', 'H8'] },
    dealer: ['S10', 'H7'],
    turn: 'p2',
  });
  assert.equal(chooseBlackjackBotAction(wrongTurn, 'p1'), null);
  assert.deepEqual(chooseBlackjackBotAction(wrongTurn, 'p2'), { type: 'stand' });
  assert.equal(chooseBlackjackBotAction(null, 'p1'), null);
  wrongTurn.phase = 'roundEnd';
  assert.equal(chooseBlackjackBotAction(wrongTurn, 'p2'), null);
});

test('simulasi bot penuh: skor terakumulasi, kartu aman, hole tidak bocor, juara tercapai', () => {
  const players = [
    { id: 'p1', name: 'Ayu', isBot: false },
    { id: 'p2', name: 'Budi', isBot: true },
    { id: 'p3', name: 'Cici', isBot: true },
    { id: 'p4', name: 'Dodi', isBot: true },
  ];
  // Seed deterministik dan target default 100 agar tes stabil (house edge bot sederhana).
  const rng = lcg(777);
  const state = createBlackjackMatch(players, 100, rng);
  const scoreSoFar = Object.fromEntries(players.map((p) => [p.id, 0]));
  let guard = 0;
  let rounds = 0;
  let actions = 0;
  const resultsSeen = new Set();

  while (guard < 40000) {
    guard += 1;
    if (state.phase === 'roundEnd' || state.phase === 'gameEnd') {
      rounds += 1;
      const lr = state.lastRound;
      const totalCards = state.deck.length + state.dealer.length + state.players.reduce((n, p) => n + state.hands[p.id].length, 0);
      assert.ok(totalCards > 0 && totalCards <= 312, `jumlah kartu wajar (${totalCards})`);
      for (const row of lr.rows) {
        const prev = scoreSoFar[row.playerId];
        assert.equal(row.totalScore, prev + row.delta, 'totalScore = skor sebelumnya + delta');
        scoreSoFar[row.playerId] = row.totalScore;
        const p = state.players.find((x) => x.id === row.playerId);
        assert.equal(p.score, row.totalScore, 'skor pemain = totalScore');
        assert.ok([-row.bet, 0, row.bet, 15].includes(row.delta), `delta tak terduga ${row.delta}`);
        if (row.result === 'blackjack') assert.equal(row.delta, 15);
        if (row.result === 'win') assert.equal(row.delta, row.bet);
        if (row.result === 'lose' || row.result === 'bust') assert.equal(row.delta, -row.bet);
        if (row.result === 'push') assert.equal(row.delta, 0);
        resultsSeen.add(row.result);
      }
      assert.equal(Object.values(scoreSoFar).every((v) => Number.isFinite(v)), true);
      if (state.phase === 'gameEnd') break;
      const next = nextBlackjackRound(state, rng);
      assert.equal(next.ok, true);
      assert.equal(state.lastRound, null);
      continue;
    }
    const actor = state.turn;
    assert.ok(actor, 'harus ada pemain yang giliran');
    const action = chooseBlackjackBotAction(state, actor);
    assert.ok(action, `bot harus punya aksi untuk ${actor}`);
    // Sebelum aksi: view pemain tidak boleh membocorkan kartu tertutup bandar
    const v = blackjackView(state, actor);
    assert.equal(v.phase, 'playing');
    assert.equal(v.lastRound, null);
    assert.equal(v.myResult, null);
    assert.equal(v.dealer.hidden, 1);
    assert.equal(v.dealer.revealed, false);
    assert.equal(v.dealer.blackjack, false);
    assert.equal(v.dealer.cards.length, 1);
    assert.equal(v.canAct, true);
    assert.equal(v.canDouble, state.hands[actor].length === 2);

    const res = blackjackAction(state, actor, action, rng);
    assert.equal(res.ok, true, `aksi bot gagal: ${JSON.stringify(action)} → ${res.error || ''}`);
    actions += 1;
    assert.ok(state.moveSeq >= 1);
    for (const p of state.players) {
      assert.equal(state.hands[p.id].length >= 2, true);
    }
  }

  assert.equal(guard < 40000, true, 'simulasi bot harus selesai');
  assert.equal(state.phase, 'gameEnd');
  assert.equal(rounds >= 1, true);
  assert.equal(actions > rounds, true);
  const lr = state.lastRound;
  assert.ok(lr.championId);
  const champion = state.players.find((p) => p.id === lr.championId);
  assert.ok(champion.score >= state.target, 'juara harus mencapai target');
  assert.equal(lr.championTotal, champion.score);
  const maxScore = Math.max(...state.players.map((p) => p.score));
  assert.equal(champion.score, maxScore, 'juara adalah skor tertinggi');
  for (const p of state.players) assert.equal(p.score, scoreSoFar[p.id]);
  assert.equal(resultsSeen.size >= 3, true, `variasi hasil terlihat: ${[...resultsSeen].join(',')}`);
  const finalView = blackjackView(state, 'p1');
  assert.equal(finalView.phase, 'gameEnd');
  assert.equal(finalView.dealer.hidden, 0);
  assert.equal(finalView.dealer.revealed, true);
  assert.ok(finalView.myResult);
  assert.ok(finalView.log.length > 0 && finalView.log.length <= 40);
  for (const entry of finalView.log) assert.equal(typeof entry.seq, 'number');
  // seq log non-decreasing
  for (let i = 1; i < finalView.log.length; i += 1) {
    assert.ok(finalView.log[i].seq >= finalView.log[i - 1].seq, 'seq log tidak boleh turun');
  }
});
