import { WORDS } from './tebak-kata-words.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const DEFAULT_TARGET = 300;
export const MIN_TARGET = 50;
export const MAX_TARGET = 1000;
export const DEFAULT_DURATION = 45;
export const DURATIONS = [30, 45, 60];
export const POINTS_PER_LETTER = 10;
export const WRONG_PENALTY = 10;
const RECENT_WORDS_KEY = 'tebak-kata:recent-words';
const RECENT_WORDS_LIMIT = 350;
export const BOT_FAIL_RATE = 0.15;
export const BOT_BASE_MS = 3500;
export const BOT_PER_LETTER_MS = 900;
export const BOT_JITTER_MS = 3500;
export const BOT_JITTER_PER_LETTER_MS = 650;
export const LOG_LIMIT = 80;

export function clampTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = DEFAULT_TARGET;
  n = Math.round(n);
  if (n < MIN_TARGET) n = MIN_TARGET;
  if (n > MAX_TARGET) n = MAX_TARGET;
  return n;
}

export function clampDuration(value) {
  const n = Number(value);
  return DURATIONS.includes(n) ? n : DEFAULT_DURATION;
}

export function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return { target: clampTarget(src.target), duration: clampDuration(src.duration) };
}

export function pointsForWord(word) {
  return String(word || '').length * POINTS_PER_LETTER;
}

export function normalizeGuess(text) {
  return String(text ?? '').toUpperCase().replace(/[^A-Z]/g, '');
}

export function scrambleWord(word, rng = Math.random) {
  const source = String(word || '');
  const letters = source.split('');
  if (letters.length < 2) return source;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    for (let i = letters.length - 1; i > 0; i -= 1) {
      const j = Math.min(i, Math.floor(rng() * (i + 1)));
      const tmp = letters[i];
      letters[i] = letters[j];
      letters[j] = tmp;
    }
    const out = letters.join('');
    if (out !== source) return out;
  }
  return source.slice(1) + source[0];
}

function secureRandom() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

function loadRecentWords() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(RECENT_WORDS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((w) => typeof w === 'string') : [];
  } catch {
    return [];
  }
}

function saveRecentWord(word) {
  try {
    if (typeof localStorage === 'undefined' || !word) return;
    const list = loadRecentWords().filter((w) => w !== word);
    list.push(word);
    if (list.length > RECENT_WORDS_LIMIT) list.splice(0, list.length - RECENT_WORDS_LIMIT);
    localStorage.setItem(RECENT_WORDS_KEY, JSON.stringify(list));
  } catch {
    // Abaikan jika penyimpanan browser tidak tersedia.
  }
}

function shuffledWords(list, rand) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.max(0, Math.min(i, Math.floor(rand() * (i + 1))));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function pickWord(usedWords, rng, exclude, lastClue = null, wordBag = null, persistRecent = false) {
  const rand = rng === Math.random ? secureRandom : rng;
  const usedSet = new Set(usedWords);
  if (persistRecent) {
    for (const w of loadRecentWords()) usedSet.add(w);
  }
  if (Array.isArray(wordBag)) {
    // Isi ulang kantong kata dengan urutan acak baru saat habis.
    if (!wordBag.length) {
      let fresh = WORDS.filter((entry) => !usedSet.has(entry.word) && entry.word !== exclude);
      if (!fresh.length) {
        fresh = WORDS.filter((entry) => entry.word !== exclude);
      }
      wordBag.push(...shuffledWords(fresh, rand).map((entry) => entry.word));
    }
    // Prioritaskan kata dengan kategori berbeda dari putaran sebelumnya agar lebih variatif.
    let idx = wordBag.findIndex((word) => {
      if (word === exclude || usedSet.has(word)) return false;
      const entry = WORDS.find((e) => e.word === word);
      return entry && (!lastClue || entry.clue !== lastClue);
    });
    if (idx < 0) {
      idx = wordBag.findIndex((word) => word !== exclude && !usedSet.has(word));
    }
    if (idx < 0) {
      idx = wordBag.findIndex((word) => word !== exclude);
    }
    if (idx >= 0) {
      const [chosenWord] = wordBag.splice(idx, 1);
      const entry = WORDS.find((e) => e.word === chosenWord);
      if (entry) {
        if (persistRecent) saveRecentWord(entry.word);
        return entry;
      }
    }
  }
  let pool = WORDS.filter((entry) => !usedSet.has(entry.word) && entry.word !== exclude);
  if (lastClue) {
    const varied = pool.filter((entry) => entry.clue !== lastClue);
    if (varied.length) pool = varied;
  }
  if (!pool.length) {
    pool = WORDS.filter((entry) => entry.word !== exclude && (!lastClue || entry.clue !== lastClue));
  }
  if (!pool.length) pool = WORDS.filter((entry) => entry.word !== exclude);
  const index = Math.max(0, Math.min(pool.length - 1, Math.floor(rand() * pool.length)));
  const chosen = pool[index];
  if (persistRecent && chosen) saveRecentWord(chosen.word);
  return chosen;
}

function buildBotPlans(players, word, now, deadline, rng) {
  const plans = {};
  for (const p of players) {
    if (!p.isBot) continue;
    if (rng() < BOT_FAIL_RATE) {
      plans[p.id] = Infinity;
      continue;
    }
    const base = BOT_BASE_MS + word.length * BOT_PER_LETTER_MS;
    const span = BOT_JITTER_MS + word.length * BOT_JITTER_PER_LETTER_MS;
    const at = now + Math.round(base + rng() * span);
    plans[p.id] = at < deadline ? at : Infinity;
  }
  return plans;
}

function pushLog(state, entry) {
  state.log.push(entry);
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function dealRound(state, rng, now, previousWord) {
  if (state.usedWords.length >= WORDS.length - 1) state.usedWords = [];
  if (!Array.isArray(state.wordBag)) state.wordBag = [];
  const lastClue = state.clue || null;
  const persistRecent = rng === Math.random;
  const pick = pickWord(state.usedWords, rng, previousWord, lastClue, state.wordBag, persistRecent);
  state.word = pick.word;
  state.clue = pick.clue;
  state.scrambled = scrambleWord(pick.word, rng);
  state.usedWords.push(pick.word);
  state.roundStartedAt = now;
  state.deadline = now + state.durationMs;
  state.solvedBy = null;
  state.roundStatus = {};
  for (const p of state.players) {
    state.roundStatus[p.id] = 'active';
    p.roundScore = 0;
  }
  state.botPlans = buildBotPlans(state.players, pick.word, now, state.deadline, rng);
  state.lastRound = null;
  state.phase = 'playing';
  state.moveSeq += 1;
  pushLog(state, { type: 'round', round: state.round, clue: pick.clue, length: pick.word.length });
}

export function createTebakKataMatch(players, settings = {}, rng = Math.random, now = Date.now()) {
  if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error('Tebak Kata dimainkan 2–6 pemain.');
  }
  const norm = normalizeSettings(settings || {});
  const state = {
    gameId: 'tebak-kata',
    phase: 'playing',
    round: 1,
    target: norm.target,
    duration: norm.duration,
    durationMs: norm.duration * 1000,
    players: players.map((p) => ({
      id: String(p.id),
      name: String(p.name || p.id),
      isBot: !!p.isBot,
      score: 0,
      roundScore: 0,
      roundsWon: 0,
    })),
    word: null,
    clue: null,
    scrambled: null,
    roundStartedAt: now,
    deadline: now,
    solvedBy: null,
    roundStatus: {},
    botPlans: {},
    usedWords: [],
    wordBag: [],
    lastRound: null,
    log: [],
    moveSeq: 0,
  };
  dealRound(state, rng, now, null);
  return state;
}

function finishRound(state, reason, now) {
  if (state.phase !== 'playing') return;
  const rows = state.players.map((p) => ({
    playerId: p.id,
    delta: p.roundScore,
    total: p.score,
    status: state.roundStatus[p.id] || 'active',
  }));
  let champion = state.players[0];
  for (let i = 1; i < state.players.length; i += 1) {
    const p = state.players[i];
    if (p.score > champion.score || (p.score === champion.score && p.roundsWon > champion.roundsWon)) {
      champion = p;
    }
  }
  const gameEnd = champion.score >= state.target;
  const points = state.solvedBy ? pointsForWord(state.word) : 0;
  state.phase = gameEnd ? 'gameEnd' : 'roundEnd';
  state.botPlans = {};
  state.lastRound = {
    round: state.round,
    word: state.word,
    clue: state.clue,
    solvedBy: state.solvedBy,
    winnerId: state.solvedBy,
    reason,
    points,
    rows,
    target: state.target,
    championId: gameEnd ? champion.id : null,
    championScore: gameEnd ? champion.score : null,
    endedAt: now,
  };
  pushLog(state, {
    type: 'roundEnd',
    round: state.round,
    word: state.word,
    reason,
    winnerId: state.solvedBy,
    points,
  });
  state.moveSeq += 1;
}

export function submitGuess(state, playerId, rawText, now = Date.now()) {
  if (!state || state.phase !== 'playing') return { ok: false, error: 'Putaran tidak sedang berjalan' };
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Pemain tidak dikenal' };
  const status = state.roundStatus[playerId] || 'active';
  if (status === 'wrong') return { ok: false, error: 'Kamu sudah salah menebak di putaran ini' };
  if (status === 'correct' || state.solvedBy) return { ok: false, error: 'Putaran sudah selesai' };
  if (now > state.deadline) {
    finishRound(state, 'timeout', now);
    return { ok: true, correct: false, timedOut: true };
  }
  const guess = normalizeGuess(rawText);
  if (!guess) return { ok: false, error: 'Tulis jawabanmu dulu' };
  state.moveSeq += 1;
  if (guess === state.word) {
    const points = pointsForWord(state.word);
    player.score += points;
    player.roundScore = points;
    player.roundsWon += 1;
    state.solvedBy = playerId;
    state.roundStatus[playerId] = 'correct';
    finishRound(state, 'solved', now);
    return { ok: true, correct: true, playerId, points };
  }
  player.score -= WRONG_PENALTY;
  player.roundScore -= WRONG_PENALTY;
  state.roundStatus[playerId] = 'wrong';
  pushLog(state, { type: 'wrong', playerId, penalty: WRONG_PENALTY });
  const allWrong = state.players.every((p) => state.roundStatus[p.id] === 'wrong');
  if (allWrong) finishRound(state, 'locked', now);
  return { ok: true, correct: false, locked: true, penalty: WRONG_PENALTY, allWrong };
}

export function timeoutRound(state, now = Date.now()) {
  if (!state || state.phase !== 'playing') return { ok: false, error: 'Putaran tidak sedang berjalan' };
  finishRound(state, 'timeout', now);
  return { ok: true, timedOut: true };
}

export function startNextTebakKataRound(state, rng = Math.random, now = Date.now()) {
  if (!state || Array.isArray(state.players) === false) return { ok: false, error: 'State Tebak Kata tidak valid' };
  if (state.phase !== 'roundEnd') return { ok: false, error: 'Putaran belum selesai' };
  const previousWord = state.word;
  state.round += 1;
  dealRound(state, rng, now, previousWord);
  return { ok: true };
}

export function resetTebakKataMatch(state, rng = Math.random, now = Date.now()) {
  if (!state || !Array.isArray(state.players)) throw new Error('State Tebak Kata tidak valid.');
  state.round = 1;
  state.solvedBy = null;
  state.roundStatus = {};
  state.botPlans = {};
  if (state.usedWords.length > WORDS.length - 50) state.usedWords = [];
  state.lastRound = null;
  state.log = [];
  for (const p of state.players) {
    p.score = 0;
    p.roundScore = 0;
    p.roundsWon = 0;
  }
  state.moveSeq += 1;
  dealRound(state, rng, now, state.word);
  return { ok: true };
}

// Kick di tengah permainan: pemain langsung keluar tanpa bot pengganti.
// Bila semua pemain tersisa sudah salah menebak, putaran langsung ditutup
// agar tidak menunggu pemain yang sudah keluar sampai deadline.
export function removeTebakKataPlayer(state, playerId, now = Date.now()) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State Tebak Kata tidak valid.' };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const [removed] = state.players.splice(index, 1);
  if (state.roundStatus) delete state.roundStatus[playerId];
  if (state.botPlans) delete state.botPlans[playerId];
  if (state.solvedBy === playerId) state.solvedBy = null;
  state.moveSeq += 1;
  pushLog(state, { type: 'playerRemoved', playerId });
  let roundEnded = false;
  if (
    state.phase === 'playing'
    && state.players.length
    && state.players.every((p) => state.roundStatus[p.id] === 'wrong')
  ) {
    finishRound(state, 'locked', now);
    roundEnded = true;
  }
  return { ok: true, removed, roundEnded, gameEnded: state.phase === 'gameEnd' };
}

export function tebakKataViewForPlayer(state, playerId, metaInfo = {}, now = Date.now()) {
  const connected = (metaInfo && metaInfo.connected) || {};
  const extra = (metaInfo && metaInfo.extra) || {};
  const playing = state.phase === 'playing';
  return {
    gameId: 'tebak-kata',
    phase: state.phase,
    round: state.round,
    target: state.target,
    durationMs: state.durationMs,
    clue: state.clue,
    scrambled: state.scrambled,
    wordLength: state.word ? state.word.length : 0,
    word: playing ? null : state.word,
    endsInMs: playing ? Math.max(0, state.deadline - now) : 0,
    myStatus: state.roundStatus[playerId] || 'active',
    solvedBy: state.solvedBy,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      score: p.score,
      roundScore: p.roundScore,
      roundsWon: p.roundsWon,
      status: state.roundStatus[p.id] || 'active',
      connected: connected[p.id] !== false,
    })),
    lastRound: state.lastRound,
    log: state.log.slice(),
    moveSeq: state.moveSeq,
    myId: playerId,
    ...extra,
  };
}
