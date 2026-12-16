import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRACK,
  START_INDEX,
  SAFE_INDEXES,
  HOME_COORDS,
  YARD_SLOTS,
  LUDO_COLORS_FOR_COUNT,
  TRACK_LAST,
  HOME_START,
  FINISH,
  createLudoMatch,
  resetLudoMatch,
  legalMovesFor,
  rollLudoDice,
  moveLudoToken,
  ludoViewForPlayer,
  cellForProgress,
  isSafeProgress,
} from '../js/ludo-rules.js';
import { chooseLudoBotAction } from '../js/ludo-bot.js';
import { buildMovePath, botDelayMs } from '../js/games/ludo.js';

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

test('papan Ludo: 52 petak unik, start, safe, dan jalur rumah konsisten', () => {
  assert.equal(TRACK.length, 52);
  assert.equal(new Set(TRACK.map(([r, c]) => `${r},${c}`)).size, 52);
  assert.equal(TRACK_LAST, 50);
  assert.equal(HOME_START, 51);
  assert.equal(FINISH, 56);
  assert.deepEqual(START_INDEX, { R: 0, G: 13, Y: 26, B: 39 });
  assert.equal(SAFE_INDEXES.size, 8);
  for (const index of Object.values(START_INDEX)) assert.equal(SAFE_INDEXES.has(index), true);
  assert.deepEqual(TRACK[START_INDEX.R], [6, 1]);
  assert.deepEqual(TRACK[START_INDEX.G], [1, 8]);
  assert.deepEqual(TRACK[START_INDEX.Y], [8, 13]);
  assert.deepEqual(TRACK[START_INDEX.B], [13, 6]);
  for (const [color, home] of Object.entries(HOME_COORDS)) {
    assert.equal(home.length, 5);
    assert.equal(YARD_SLOTS[color].length, 4);
    assert.deepEqual(cellForProgress(color, 0), { r: TRACK[START_INDEX[color]][0], c: TRACK[START_INDEX[color]][1] });
    assert.deepEqual(cellForProgress(color, HOME_START), { r: home[0][0], c: home[0][1] });
    assert.deepEqual(cellForProgress(color, FINISH - 1), { r: home[4][0], c: home[4][1] });
    assert.equal(cellForProgress(color, FINISH), null);
    assert.equal(cellForProgress(color, -1), null);
    for (let p = 0; p < FINISH; p++) {
      const cell = cellForProgress(color, p);
      assert.ok(cell && cell.r >= 0 && cell.r < 15 && cell.c >= 0 && cell.c < 15);
    }
    assert.equal(isSafeProgress(color, 0), true);
    assert.equal(isSafeProgress(color, HOME_START), true);
    assert.equal(isSafeProgress(color, HOME_START + 3), true);
  }
});

test('create/reset Ludo: warna sesuai jumlah pemain, 4 bidak di markas', () => {
  for (const n of [2, 3, 4]) {
    const state = createLudoMatch(players(n));
    assert.equal(state.phase, 'playing');
    assert.equal(state.players.length, n);
    assert.deepEqual(state.players.map((p) => p.color), LUDO_COLORS_FOR_COUNT[n]);
    assert.equal(state.turn, 'p1');
    assert.equal(state.dice, null);
    for (const p of state.players) assert.deepEqual(state.tokens[p.id], [-1, -1, -1, -1]);
    const view = ludoViewForPlayer(state, 'p1');
    assert.equal(view.boardTokens.length, 4 * n);
    assert.equal(view.legalMoves.length, 0);
    assert.equal(view.myColor, LUDO_COLORS_FOR_COUNT[n][0]);
    assert.equal(view.players.every((p) => p.home === 0 && p.yard === 4), true);
  }
  assert.throws(() => createLudoMatch(players(1)));
  assert.throws(() => createLudoMatch(players(5)));

  const state = createLudoMatch(players(2));
  const matchId = state.matchId;
  state.tokens.p1 = [10, 20, 30, 40];
  state.turn = 'p2';
  state.dice = 4;
  state.sixStreak = 2;
  state.phase = 'gameEnd';
  state.winnerId = 'p2';
  resetLudoMatch(state);
  assert.equal(state.matchId === matchId, false);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 'p1');
  assert.equal(state.dice, null);
  assert.equal(state.sixStreak, 0);
  assert.equal(state.winnerId, null);
  assert.deepEqual(state.tokens.p1, [-1, -1, -1, -1]);
});

test('lempar dadu: 6 keluar markas, bukan 6 tidak bisa keluar, giliran berpindah', () => {
  const state = createLudoMatch(players(2));
  const six = rollLudoDice(state, 'p1', () => 0.99);
  assert.equal(six.ok, true);
  assert.equal(six.dice, 6);
  assert.equal(six.moves.length, 4);
  assert.equal(six.extraTurn, true);
  assert.equal(state.dice, 6);
  assert.equal(rollLudoDice(state, 'p1', () => 0).ok, false);
  assert.equal(moveLudoToken(state, 'p2', 0).ok, false);

  const moved = moveLudoToken(state, 'p1', 0);
  assert.equal(moved.ok, true);
  assert.equal(moved.extraTurn, true);
  assert.equal(state.tokens.p1[0], 0);
  assert.equal(state.turn, 'p1');
  assert.equal(state.dice, null);
  assert.equal(state.lastMove.from, -1);

  const yardOnly = createLudoMatch(players(2));
  const one = rollLudoDice(yardOnly, 'p1', () => 0);
  assert.equal(one.dice, 1);
  assert.equal(one.noMoves, true);
  assert.equal(yardOnly.turn, 'p2');
  assert.equal(yardOnly.dice, null);
  assert.equal(yardOnly.lastDice, 1);
  assert.equal(yardOnly.log.some((e) => e.type === 'noMoves'), true);

  assert.equal(moveLudoToken(yardOnly, 'p2', 0).ok, false);
});

test('tiga dadu 6 beruntun membuat giliran hangus', () => {
  const state = createLudoMatch(players(2));
  const rng = () => 0.99;
  for (let i = 0; i < 2; i++) {
    assert.equal(rollLudoDice(state, 'p1', rng).ok, true);
    assert.equal(moveLudoToken(state, 'p1', i).ok, true);
    assert.equal(state.turn, 'p1');
  }
  const third = rollLudoDice(state, 'p1', rng);
  assert.equal(third.ok, true);
  assert.equal(third.forfeit, true);
  assert.equal(third.extraTurn, false);
  assert.equal(state.turn, 'p2');
  assert.equal(state.dice, null);
  assert.equal(state.sixStreak, 0);
  assert.equal(state.log.some((e) => e.type === 'sixPenalty'), true);
});

test('menangkap semua lawan di petak tidak aman, aman/start melindungi', () => {
  const state = createLudoMatch(players(3));
  state.turn = 'p1';
  state.dice = 1;
  state.tokens.p1[0] = 0;
  state.tokens.p2[0] = 40;
  state.tokens.p3[0] = 27;
  const moves = legalMovesFor(state, 'p1');
  assert.equal(moves.find((m) => m.token === 0).capture, 2);
  const res = moveLudoToken(state, 'p1', 0);
  assert.equal(res.ok, true);
  assert.equal(res.captured, 2);
  assert.equal(res.extraTurn, true);
  assert.equal(state.tokens.p1[0], 1);
  assert.equal(state.tokens.p2[0], -1);
  assert.equal(state.tokens.p3[0], -1);

  const safe = createLudoMatch(players(2));
  safe.turn = 'p1';
  safe.dice = 6;
  safe.tokens.p2[0] = 39;
  const out = moveLudoToken(safe, 'p1', 0);
  assert.equal(out.ok, true);
  assert.equal(out.captured, 0);
  assert.equal(safe.tokens.p2[0], 39);

  const star = createLudoMatch(players(2));
  star.turn = 'p1';
  star.dice = 1;
  star.tokens.p1[0] = 7;
  star.tokens.p2[0] = 47;
  const safeStar = moveLudoToken(star, 'p1', 0);
  assert.equal(safeStar.ok, true);
  assert.equal(safeStar.captured, 0);
  assert.equal(star.tokens.p1[0], 8);
  assert.equal(star.tokens.p2[0], 47);
});

test('harus pas masuk rumah; bidak keempat memenangkan permainan', () => {
  const state = createLudoMatch(players(2));
  state.turn = 'p1';
  state.tokens.p1 = [55, FINISH, FINISH, FINISH];
  state.dice = 2;
  assert.deepEqual(legalMovesFor(state, 'p1'), []);
  assert.equal(moveLudoToken(state, 'p1', 0).ok, false);
  state.dice = 1;
  const res = moveLudoToken(state, 'p1', 0);
  assert.equal(res.ok, true);
  assert.equal(res.winner, true);
  assert.equal(state.phase, 'gameEnd');
  assert.equal(state.winnerId, 'p1');
  assert.equal(state.tokens.p1[0], FINISH);
  assert.equal(state.log.some((e) => e.type === 'gameEnd'), true);

  const direct = createLudoMatch(players(2));
  direct.turn = 'p1';
  direct.tokens.p1 = [50, 55, 55, 55];
  direct.dice = 6;
  const finish = moveLudoToken(direct, 'p1', 0);
  assert.equal(finish.ok, true);
  assert.equal(finish.winner, false);
  assert.equal(direct.tokens.p1[0], FINISH);
  assert.equal(finish.extraTurn, true);

  const overshoot = createLudoMatch(players(2));
  overshoot.turn = 'p1';
  overshoot.tokens.p1 = [51, 52, 53, 54];
  overshoot.dice = 6;
  assert.deepEqual(legalMovesFor(overshoot, 'p1'), []);
});

test('view Ludo publik, aksi ilegal ditolak, log dibatasi', () => {
  const state = createLudoMatch(players(4));
  const view = ludoViewForPlayer(state, 'p1');
  assert.equal(view.players.length, 4);
  assert.equal(view.turn, 'p1');
  assert.equal(view.turnName, 'P1');
  assert.equal(view.boardTokens.filter((t) => t.yard).length, 16);
  assert.equal('tokens' in state.players[0], false);
  assert.equal(moveLudoToken(state, 'p1', 99).ok, false);
  assert.equal(moveLudoToken(state, 'p1', 'x').ok, false);

  const rng = seeded(2026);
  let guard = 0;
  while (state.phase === 'playing' && guard < 10000) {
    guard++;
    const action = chooseLudoBotAction(state, state.turn, rng);
    assert.ok(action, 'bot harus punya aksi');
    const res = action.type === 'roll'
      ? rollLudoDice(state, state.turn, rng)
      : moveLudoToken(state, state.turn, action.token);
    assert.equal(res.ok, true, JSON.stringify(action) + ' -> ' + (res.error || ''));
  }
  assert.equal(state.phase, 'gameEnd');
  assert.ok(state.winnerId);
  assert.ok(state.log.length <= 80);
});

test('simulasi bot Ludo selesai untuk 2-4 pemain', () => {
  for (const n of [2, 3, 4]) {
    for (let seed = 1; seed <= 6; seed++) {
      const state = createLudoMatch(players(n));
      const rng = seeded(seed * 97 + n);
      let guard = 0;
      while (state.phase === 'playing' && guard < 30000) {
        guard++;
        const action = chooseLudoBotAction(state, state.turn, rng);
        assert.ok(action, `bot ${n}p seed ${seed} tidak punya aksi`);
        const res = action.type === 'roll'
          ? rollLudoDice(state, state.turn, rng)
          : moveLudoToken(state, state.turn, action.token);
        assert.equal(res.ok, true, `bot ${n}p seed ${seed}: ${JSON.stringify(action)} -> ${res.error || ''}`);
      }
      assert.equal(state.phase, 'gameEnd', `permainan ${n}p seed ${seed} tidak selesai`);
      assert.ok(state.winnerId);
      assert.equal(state.tokens[state.winnerId].every((p) => p === FINISH), true);
      assert.ok(guard < 30000);
      const view = ludoViewForPlayer(state, state.winnerId);
      assert.equal(view.players.find((p) => p.id === state.winnerId).home, 4);
    }
  }
});

test('rollNumber, buildMovePath langkah per petak, dan botDelayMs', () => {
  const state = createLudoMatch(players(2));
  assert.equal(state.rollNumber, 0);
  rollLudoDice(state, 'p1', () => 0.99);
  assert.equal(state.rollNumber, 1);
  assert.equal(ludoViewForPlayer(state, 'p1').rollNumber, 1);
  resetLudoMatch(state);
  assert.equal(state.rollNumber, 0);

  const outYard = buildMovePath('R', { token: 0, from: -1, to: 0 });
  assert.equal(outYard.length, 1);
  assert.equal(outYard[0].isHome, false);

  const walk = buildMovePath('R', { token: 0, from: 2, to: 6 });
  assert.equal(walk.length, 4);
  assert.equal(walk.every((s) => s.isHome === false), true);
  assert.notEqual(walk[0].left, walk[1].left);

  const toFinish = buildMovePath('R', { token: 1, from: 53, to: FINISH });
  assert.equal(toFinish.length, 3);
  assert.equal(toFinish[0].isHome, false);
  assert.equal(toFinish[1].isHome, false);
  assert.equal(toFinish[2].isHome, true);

  assert.ok(botDelayMs(state, { type: 'move' }, { move: { from: 0, to: 6 } }) > 1000);
  assert.ok(botDelayMs(state, { type: 'roll' }, { noMoves: true }) >= 1000);
});
