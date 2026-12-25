import test from 'node:test';
import assert from 'node:assert/strict';
import { WORDS } from '../js/tebak-kata-words.js';
import {
  BOT_BASE_MS,
  BOT_FAIL_RATE,
  BOT_JITTER_MS,
  BOT_PER_LETTER_MS,
  BOT_JITTER_PER_LETTER_MS,
  DURATIONS,
  MAX_PLAYERS,
  MAX_TARGET,
  MIN_PLAYERS,
  MIN_TARGET,
  POINTS_PER_LETTER,
  clampDuration,
  clampTarget,
  createTebakKataMatch,
  normalizeGuess,
  normalizeSettings,
  pointsForWord,
  resetTebakKataMatch,
  scrambleWord,
  startNextTebakKataRound,
  submitGuess,
  tebakKataViewForPlayer,
  timeoutRound,
} from '../js/tebak-kata-rules.js';
import { chooseTebakKataBotAction } from '../js/tebak-kata-bot.js';
import * as adapter from '../js/games/tebak-kata.js';

const T0 = 1_000_000;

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

const sortedLetters = (text) => String(text).split('').sort().join('');

function humans(n = 2) {
  return Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'Pemain ' + (i + 1), isBot: false }));
}

function bots(n = 2) {
  return Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'Bot ' + (i + 1), isBot: true }));
}

test('kamus kata: valid, unik, cukup banyak, dan beragam kategori', () => {
  assert.ok(WORDS.length >= 300, 'kamus minimal 300 kata');
  const seen = new Set();
  const clues = new Set();
  for (const entry of WORDS) {
    assert.equal(typeof entry.word, 'string');
    assert.match(entry.word, /^[A-Z]{4,10}$/, `kata tidak valid: ${entry.word}`);
    assert.equal(seen.has(entry.word), false, `kata duplikat: ${entry.word}`);
    seen.add(entry.word);
    assert.equal(typeof entry.clue, 'string');
    assert.ok(entry.clue.length >= 3, `kategori kosong untuk ${entry.word}`);
    clues.add(entry.clue);
  }
  assert.ok(clues.size >= 12, 'kategori minimal 12');
});

test('pengaturan: clamp target & durasi', () => {
  assert.equal(clampTarget(10), MIN_TARGET);
  assert.equal(clampTarget(9999), MAX_TARGET);
  assert.equal(clampTarget('abc'), 300);
  assert.equal(clampTarget(275.6), 276);
  assert.equal(clampDuration(30), 30);
  assert.equal(clampDuration(45), 45);
  assert.equal(clampDuration(60), 60);
  assert.equal(clampDuration(99), 45);
  assert.equal(clampDuration(undefined), 45);
  assert.deepEqual(DURATIONS, [30, 45, 60]);
  assert.deepEqual(normalizeSettings({}), { target: 300, duration: 45 });
  assert.deepEqual(normalizeSettings({ target: 5, duration: 60 }), { target: 50, duration: 60 });
  assert.deepEqual(normalizeSettings({ target: 500, duration: 12 }), { target: 500, duration: 45 });
  assert.deepEqual(normalizeSettings(null), { target: 300, duration: 45 });
});

test('normalisasi jawaban & poin per huruf', () => {
  assert.equal(normalizeGuess('  se pe-da! '), 'SEPEDA');
  assert.equal(normalizeGuess('mangga'), 'MANGGA');
  assert.equal(normalizeGuess('123'), '');
  assert.equal(normalizeGuess(null), '');
  assert.equal(pointsForWord('KUCING'), 6 * POINTS_PER_LETTER);
  assert.equal(pointsForWord('LUMBALUMBA'), 100);
});

test('scrambleWord: huruf sama, urutan berbeda, deterministik dengan rng', () => {
  for (const entry of WORDS.slice(0, 80)) {
    const scrambled = scrambleWord(entry.word, mulberry32(entry.word.length * 97 + entry.word.charCodeAt(0)));
    assert.equal(scrambled.length, entry.word.length);
    assert.equal(sortedLetters(scrambled), sortedLetters(entry.word));
    assert.notEqual(scrambled, entry.word, `kata ${entry.word} tidak teracak`);
  }
  const a = scrambleWord('SEPEDA', mulberry32(7));
  const b = scrambleWord('SEPEDA', mulberry32(7));
  assert.equal(a, b);
  assert.equal(scrambleWord('A', mulberry32(1)), 'A');
});

test('create: jumlah pemain, state awal, kata tidak bocor di view', () => {
  for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n += 1) {
    const st = createTebakKataMatch(humans(n), { target: 200, duration: 30 }, mulberry32(3), T0);
    assert.equal(st.phase, 'playing');
    assert.equal(st.round, 1);
    assert.equal(st.players.length, n);
    assert.equal(st.target, 200);
    assert.equal(st.durationMs, 30000);
    assert.equal(st.deadline, T0 + 30000);
    assert.equal(st.solvedBy, null);
    assert.ok(WORDS.some((w) => w.word === st.word));
    assert.equal(st.scrambled.length, st.word.length);
    assert.equal(sortedLetters(st.scrambled), sortedLetters(st.word));
    assert.equal(st.usedWords.length, 1);
    assert.equal(st.log.length, 1);
    assert.equal(st.log[0].type, 'round');
    assert.equal('word' in st.log[0], false);
  }
  assert.throws(() => createTebakKataMatch(humans(1), {}, mulberry32(1), T0), /2–6 pemain/);
  const seven = Array.from({ length: 7 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, isBot: false }));
  assert.throws(() => createTebakKataMatch(seven, {}, mulberry32(1), T0), /2–6 pemain/);

  const state = createTebakKataMatch(humans(2), { duration: 45 }, mulberry32(5), T0);
  const view = tebakKataViewForPlayer(state, 'p1', { connected: { p1: true, p2: false }, extra: { code: 'ABCD', hostId: 'p1', gameId: 'tebak-kata' } }, T0 + 5000);
  assert.equal(view.myId, 'p1');
  assert.equal(view.code, 'ABCD');
  assert.equal(view.hostId, 'p1');
  assert.equal(view.gameId, 'tebak-kata');
  assert.equal(view.word, null);
  assert.equal(view.wordLength, state.word.length);
  assert.equal(view.scrambled, state.scrambled);
  assert.equal(view.clue, state.clue);
  assert.equal(view.endsInMs, 40000);
  assert.equal(view.myStatus, 'active');
  assert.equal(view.players.find((p) => p.id === 'p2').connected, false);
  assert.equal(JSON.stringify(view).includes(state.word), false);
  assert.equal('botPlans' in view, false);
});

test('tebakan salah mengunci pemain; tebakan benar memberi poin & mengakhiri putaran', () => {
  const state = createTebakKataMatch(humans(3), { target: 500, duration: 45 }, mulberry32(11), T0);
  const len = state.word.length;
  assert.equal(submitGuess(state, 'p1', '', T0 + 1000).ok, false);
  assert.equal(submitGuess(state, 'p1', '!!!', T0 + 1000).ok, false);
  assert.equal(submitGuess(state, 'p1', 'zzzzzz', T0 + 1000).ok, true);
  assert.equal(state.roundStatus.p1, 'wrong');
  assert.equal(state.players.find((p) => p.id === 'p1').score, -10);
  assert.equal(state.solvedBy, null);
  assert.equal(submitGuess(state, 'p1', state.word, T0 + 1100).ok, false);
  assert.equal(submitGuess(state, 'p1', state.word, T0 + 1100).error.includes('salah'), true);
  assert.equal(submitGuess(state, 'x9', state.word, T0 + 1100).ok, false);
  const wrongView = tebakKataViewForPlayer(state, 'p1', {}, T0 + 1200);
  assert.equal(wrongView.myStatus, 'wrong');
  assert.equal(wrongView.phase, 'playing');
  assert.equal(wrongView.word, null);
  assert.equal(wrongView.players.find((p) => p.id === 'p1').status, 'wrong');
  assert.ok(wrongView.log.some((e) => e.type === 'wrong' && e.playerId === 'p1'));
  assert.equal(JSON.stringify(wrongView).includes(state.word), false);

  const spaced = ' ' + state.word.toLowerCase().split('').join(' ') + '!';
  const res = submitGuess(state, 'p2', spaced, T0 + 2000);
  assert.equal(res.ok, true);
  assert.equal(res.correct, true);
  assert.equal(res.points, len * 10);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.solvedBy, 'p2');
  const p2 = state.players.find((p) => p.id === 'p2');
  assert.equal(p2.score, len * 10);
  assert.equal(p2.roundsWon, 1);
  assert.equal(p2.roundScore, len * 10);
  const p1 = state.players.find((p) => p.id === 'p1');
  assert.equal(p1.score, -10);
  assert.equal(p1.roundScore, -10);
  assert.equal(state.lastRound.winnerId, 'p2');
  assert.equal(state.lastRound.reason, 'solved');
  assert.equal(state.lastRound.points, len * 10);
  assert.equal(state.lastRound.word, state.word);
  assert.equal(state.lastRound.rows.find((r) => r.playerId === 'p1').status, 'wrong');
  assert.equal(submitGuess(state, 'p3', state.word, T0 + 2100).ok, false);
  assert.equal(state.players.find((p) => p.id === 'p3').score, 0);

  const endView = tebakKataViewForPlayer(state, 'p1', {}, T0 + 2200);
  assert.equal(endView.phase, 'roundEnd');
  assert.equal(endView.word, state.word);
  assert.equal(endView.endsInMs, 0);
  assert.equal(endView.lastRound.reason, 'solved');
  assert.equal(endView.lastRound.word, state.word);
  assert.ok(endView.players.find((p) => p.id === 'p2').roundScore === len * 10);
  assert.equal(JSON.stringify(endView).includes('botPlans'), false);
});

test('semua pemain salah → putaran selesai tanpa poin (locked)', () => {
  const state = createTebakKataMatch(humans(2), { target: 500, duration: 45 }, mulberry32(13), T0);
  assert.equal(submitGuess(state, 'p1', 'QQQQ', T0 + 500).ok, true);
  assert.equal(state.phase, 'playing');
  const res = submitGuess(state, 'p2', 'XXXX', T0 + 600);
  assert.equal(res.ok, true);
  assert.equal(res.allWrong, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, 'locked');
  assert.equal(state.lastRound.winnerId, null);
  assert.equal(state.lastRound.points, 0);
  assert.equal(state.players.every((p) => p.score === -10), true);
  assert.equal(state.solvedBy, null);
});

test('waktu habis: timeoutRound dan tebakan setelah deadline', () => {
  const state = createTebakKataMatch(humans(2), { target: 500, duration: 30 }, mulberry32(17), T0);
  assert.equal(state.deadline, T0 + 30000);
  const timeout = timeoutRound(state, T0 + 29999);
  assert.equal(timeout.ok, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, 'timeout');
  assert.equal(state.lastRound.winnerId, null);
  assert.equal(timeoutRound(state, T0 + 30000).ok, false);
  assert.equal(submitGuess(state, 'p1', state.word, T0 + 30001).ok, false);

  resetTebakKataMatch(state, mulberry32(19), T0 + 40000);
  assert.equal(state.phase, 'playing');
  assert.equal(state.deadline, T0 + 70000);
  const late = submitGuess(state, 'p1', state.word, T0 + 70001);
  assert.equal(late.ok, true);
  assert.equal(late.timedOut, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.lastRound.reason, 'timeout');
  assert.equal(state.players.every((p) => p.score === 0), true);
});

test('gameEnd saat target tercapai, juara = skor tertinggi, resultsKey & reset', () => {
  let rng = mulberry32(23);
  let state = null;
  for (let i = 0; i < 20; i += 1) {
    state = createTebakKataMatch(humans(2), { target: 100, duration: 60 }, rng, T0);
    if (state.word.length >= 5) break;
  }
  assert.ok(state.word.length >= 5);
  const firstPoints = state.word.length * 10;
  assert.ok(firstPoints >= 50, 'kata minimal 5 huruf → 50 poin');
  const w1 = state.word;
  const r1 = submitGuess(state, 'p2', state.word, T0 + 1000);
  assert.equal(r1.correct, true);
  assert.equal(state.players.find((p) => p.id === 'p2').score, firstPoints);
  if (state.phase === 'roundEnd') {
    assert.equal(startNextTebakKataRound(state, mulberry32(29), T0 + 2000).ok, true);
    assert.equal(state.round, 2);
    assert.notEqual(state.word, w1);
    const r2 = submitGuess(state, 'p2', state.word, T0 + 2500);
    assert.equal(r2.correct, true);
  }
  assert.equal(state.phase, 'gameEnd');
  const champion = state.players.find((p) => p.id === 'p2');
  assert.ok(champion.score >= 100);
  assert.equal(state.lastRound.championId, 'p2');
  assert.equal(state.lastRound.championScore, champion.score);
  const view = tebakKataViewForPlayer(state, 'p1', {}, T0 + 3000);
  assert.equal(view.phase, 'gameEnd');
  assert.equal(view.word, state.word);
  assert.equal(adapter.resultsKey(view), `tebak-kata:${state.round}:gameEnd:${state.round}`);
  resetTebakKataMatch(state, mulberry32(31), T0 + 4000);
  assert.equal(adapter.resultsKey(tebakKataViewForPlayer(state, 'p1', {}, T0 + 4000)), null);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 1);
  assert.equal(state.players.every((p) => p.score === 0 && p.roundsWon === 0), true);
  assert.ok(state.usedWords.length >= 1);
  assert.equal(new Set(state.usedWords).size, state.usedWords.length);
  assert.equal(state.log.length, 1);
  assert.equal(state.lastRound, null);
});

test('nextRound: hanya dari roundEnd, menaikkan putaran, reset status & timer, skor tetap', () => {
  const state = createTebakKataMatch(humans(3), { target: 500, duration: 30 }, mulberry32(37), T0);
  assert.equal(startNextTebakKataRound(state, mulberry32(41), T0 + 1000).ok, false);
  const w1 = state.word;
  assert.equal(submitGuess(state, 'p1', 'ZZZZ', T0 + 1000).ok, true);
  assert.equal(submitGuess(state, 'p2', state.word, T0 + 2000).correct, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.roundStatus.p1, 'wrong');
  const scoreP2 = state.players.find((p) => p.id === 'p2').score;
  const next = startNextTebakKataRound(state, mulberry32(43), T0 + 5000);
  assert.equal(next.ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 2);
  assert.notEqual(state.word, w1);
  assert.equal(state.deadline, T0 + 35000);
  assert.equal(state.lastRound, null);
  assert.equal(state.solvedBy, null);
  assert.equal(state.roundStatus.p1, 'active');
  assert.equal(state.players.find((p) => p.id === 'p2').score, scoreP2);
  assert.equal(state.players.find((p) => p.id === 'p2').roundScore, 0);
  assert.equal(JSON.stringify(tebakKataViewForPlayer(state, 'p1', {}, T0 + 5000)).includes('"word":null'), true);
});

test('kata tidak berulang dalam satu pertandingan (30 putaran)', () => {
  const rng = mulberry32(53);
  const state = createTebakKataMatch(humans(2), { target: 1000, duration: 30 }, rng, T0);
  let now = T0;
  const words = [state.word];
  for (let i = 0; i < 29; i += 1) {
    now += 1000;
    assert.equal(timeoutRound(state, now).ok, true);
    assert.equal(state.phase, 'roundEnd');
    assert.equal(startNextTebakKataRound(state, rng, now + 100).ok, true);
    assert.equal(state.round, i + 2);
    assert.equal(sortedLetters(state.scrambled), sortedLetters(state.word));
    assert.notEqual(state.scrambled, state.word);
    words.push(state.word);
  }
  assert.equal(new Set(words).size, 30);
  assert.equal(state.usedWords.length, 30);
});

test('rencana bot: hanya bot, waktu dalam batas, bot bisa gagal total (Infinity)', () => {
  const players = [
    { id: 'p1', name: 'Manusia', isBot: false },
    { id: 'p2', name: 'Bot A', isBot: true },
    { id: 'p3', name: 'Bot B', isBot: true },
  ];
  const state = createTebakKataMatch(players, { duration: 60 }, mulberry32(61), T0);
  assert.equal('p1' in state.botPlans, false);
  const len = state.word.length;
  const minAt = T0 + BOT_BASE_MS + len * BOT_PER_LETTER_MS;
  const maxAt = T0 + BOT_BASE_MS + len * BOT_PER_LETTER_MS + BOT_JITTER_MS + len * BOT_JITTER_PER_LETTER_MS;
  for (const id of ['p2', 'p3']) {
    const at = state.botPlans[id];
    if (Number.isFinite(at)) {
      assert.ok(at >= minAt - 1 && at <= maxAt + 1, `plan bot ${id} di luar rentang: ${at}`);
      assert.ok(at < state.deadline);
    }
  }
  const failState = createTebakKataMatch(bots(2), { duration: 30 }, () => BOT_FAIL_RATE / 2, T0);
  assert.equal(Number.isFinite(failState.botPlans.p1), false);
  assert.equal(Number.isFinite(failState.botPlans.p2), false);
  assert.equal(adapter.nextBotTurn(failState, (id) => id === 'p1' || id === 'p2'), null);
  assert.equal(adapter.botDelayMs(failState), 850);
  assert.deepEqual(adapter.nextTimer(failState).action, { type: 'timeout' });
});

test('bot: aksi hanya saat aktif, dan simulasi penuh bot vs bot sampai gameEnd', () => {
  const rng = mulberry32(71);
  const state = createTebakKataMatch(bots(3), { target: 150, duration: 45 }, rng, T0);
  let now = T0;
  let actions = 0;
  let rounds = 0;
  const isBot = () => true;
  while (state.phase !== 'gameEnd' && actions < 500 && rounds < 60) {
    if (state.phase === 'roundEnd') {
      rounds += 1;
      now += 100;
      assert.equal(startNextTebakKataRound(state, rng, now).ok, true);
      continue;
    }
    const pending = state.players
      .filter((p) => Number.isFinite(state.botPlans[p.id]) && (state.roundStatus[p.id] || 'active') === 'active')
      .map((p) => ({ id: p.id, at: state.botPlans[p.id] }));
    if (!pending.length) {
      assert.equal(timeoutRound(state, now).ok, true);
      assert.equal(state.lastRound.reason, 'timeout');
      now += 10;
      continue;
    }
    const botId = adapter.nextBotTurn(state, isBot);
    assert.ok(botId);
    const action = chooseTebakKataBotAction(state, botId);
    assert.equal(action.type, 'guess');
    assert.equal(action.text, state.word);
    assert.equal(action.text, chooseTebakKataBotAction(state, botId).text);
    const res = submitGuess(state, botId, action.text, now + 10);
    assert.equal(res.ok, true);
    assert.equal(res.correct, true);
    actions += 1;
    now += 10;
  }
  assert.equal(state.phase, 'gameEnd');
  assert.ok(state.players.some((p) => p.score >= 150));
  assert.equal(state.players.reduce((sum, p) => sum + p.roundsWon, 0) > 0, true);
  assert.ok(tebakKataViewForPlayer(state, 'p1', {}, now).word);
  assert.equal(chooseTebakKataBotAction(state, 'p1'), null);
});

test('adapter: hook bot, timer, dan alur aksi lengkap', () => {
  assert.deepEqual(adapter.defaultSettings(), { target: 300, duration: 45 });
  const players = [
    { id: 'p1', name: 'Manusia', isBot: false },
    { id: 'p2', name: 'Bot A', isBot: true },
    { id: 'p3', name: 'Bot B', isBot: true },
  ];
  const state = adapter.createState(players, { target: 500, duration: 30 }, () => 0.5);
  assert.equal(state.phase, 'playing');
  assert.equal(adapter.handleAction(state, 'p1', { type: 'nope' }).ok, false);
  assert.equal(adapter.handleAction(state, 'p1', null).ok, false);
  const timer = adapter.nextTimer(state);
  assert.ok(timer && timer.ms > 0 && timer.ms <= 30000);
  assert.deepEqual(timer.action, { type: 'timeout' });
  assert.equal(adapter.nextBotTurn(state, (id) => id === 'p2' || id === 'p3'), 'p2');
  const delay = adapter.botDelayMs(state);
  assert.ok(delay > 0 && delay <= 30000, `delay bot tidak wajar: ${delay}`);
  assert.equal(adapter.botAction(state, 'p2').type, 'guess');
  assert.equal(adapter.nextBotTurn(state, () => false), null);

  const res = adapter.handleAction(state, 'p2', { type: 'guess', text: state.word });
  assert.equal(res.ok, true);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(adapter.nextTimer(state), null);
  assert.equal(adapter.nextBotTurn(state, () => true), null);
  assert.equal(adapter.botDelayMs(state), 850);
  const doneView = adapter.viewForPlayer(state, 'p1', { extra: { code: 'KATA', hostId: 'p1', gameId: 'tebak-kata' } });
  assert.ok(adapter.resultsKey(doneView));

  const next = adapter.nextRound(state);
  assert.equal(next.ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.phase, 'playing');
  assert.ok(adapter.nextTimer(state).ms > 0);
  const timeout = adapter.handleAction(state, 'p1', { type: 'timeout' });
  assert.equal(timeout.ok, true);
  assert.equal(state.lastRound.reason, 'timeout');
  assert.equal(adapter.nextRound(state).ok, true);
  const correct = adapter.handleAction(state, 'p1', { type: 'guess', text: state.word.toLowerCase() });
  assert.equal(correct.ok, true);
  assert.equal(correct.correct, true);
  assert.ok(state.players.find((p) => p.id === 'p1').score > 0);
});

test('adapter: reset mengembalikan skor & putaran', () => {
  const players = [
    { id: 'p1', name: 'A', isBot: false },
    { id: 'p2', name: 'B', isBot: false },
  ];
  const state = adapter.createState(players, { target: 50, duration: 30 }, () => 0.5);
  let guard = 0;
  while (state.phase !== 'gameEnd' && guard < 40) {
    guard += 1;
    if (state.phase === 'roundEnd') { adapter.nextRound(state); continue; }
    adapter.handleAction(state, 'p1', { type: 'guess', text: state.word });
  }
  assert.equal(state.phase, 'gameEnd');
  assert.equal(adapter.nextRound(state).ok, false);
  assert.equal(adapter.handleAction(state, 'p2', { type: 'timeout' }).ok, false);
  const resetRes = adapter.reset(state);
  assert.equal(resetRes.ok, true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.round, 1);
  assert.equal(state.players.every((p) => p.score === 0), true);
  assert.equal(adapter.nextTimer(state).ms > 0, true);
});
