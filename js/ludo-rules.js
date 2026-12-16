const TRACK = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
];

const START_INDEX = { R: 0, G: 13, Y: 26, B: 39 };
const SAFE_INDEXES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const HOME_COORDS = {
  R: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  G: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  Y: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  B: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};
const YARD_SLOTS = {
  R: [[1, 1], [1, 4], [4, 1], [4, 4]],
  G: [[1, 10], [1, 13], [4, 10], [4, 13]],
  Y: [[10, 10], [10, 13], [13, 10], [13, 13]],
  B: [[10, 1], [10, 4], [13, 1], [13, 4]],
};
const LUDO_COLORS_FOR_COUNT = { 2: ['R', 'Y'], 3: ['R', 'G', 'Y'], 4: ['R', 'G', 'Y', 'B'] };
const LUDO_COLOR_NAMES = { R: 'Merah', G: 'Hijau', Y: 'Kuning', B: 'Biru' };
const LUDO_COLOR_HEX = { R: '#e14b4b', G: '#35b96f', Y: '#f0c33c', B: '#4d8df0' };
const TRACK_LAST = TRACK.length - 2;
const HOME_START = TRACK_LAST + 1;
const FINISH = HOME_START + HOME_COORDS.R.length;
const LOG_LIMIT = 80;

function pushLog(state, entry) {
  state.log.push(entry);
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function makeMatchId() {
  return Math.random().toString(36).slice(2, 10);
}

function playerById(state, playerId) {
  return state && Array.isArray(state.players)
    ? state.players.find((p) => p.id === playerId)
    : null;
}

function trackIndexFor(color, progress) {
  const start = START_INDEX[color];
  if (start === undefined || progress < 0 || progress > TRACK_LAST) return -1;
  return (start + progress) % TRACK.length;
}

export function cellForProgress(color, progress) {
  if (!LUDO_COLOR_NAMES[color] || progress < 0 || progress === FINISH) return null;
  if (progress <= TRACK_LAST) {
    const [r, c] = TRACK[trackIndexFor(color, progress)];
    return { r, c };
  }
  const [r, c] = HOME_COORDS[color][progress - HOME_START];
  return { r, c };
}

export function isSafeProgress(color, progress) {
  if (progress >= HOME_START && progress < FINISH) return true;
  if (progress < 0 || progress > TRACK_LAST) return false;
  return SAFE_INDEXES.has(trackIndexFor(color, progress));
}

function victimsAt(state, playerId, color, progress) {
  if (progress < 0 || progress > TRACK_LAST) return [];
  const cell = trackIndexFor(color, progress);
  if (cell < 0 || SAFE_INDEXES.has(cell)) return [];
  const victims = [];
  for (const player of state.players) {
    if (player.id === playerId) continue;
    const tokens = state.tokens[player.id] || [];
    tokens.forEach((tokenProgress, tokenIndex) => {
      if (tokenProgress >= 0 && tokenProgress <= TRACK_LAST && trackIndexFor(player.color, tokenProgress) === cell) {
        victims.push({ playerId: player.id, token: tokenIndex });
      }
    });
  }
  return victims;
}

function advanceTurn(state) {
  const index = state.players.findIndex((p) => p.id === state.turn);
  const next = state.players[(index + 1) % state.players.length];
  state.turn = next.id;
  state.dice = null;
  state.sixStreak = 0;
  return next;
}

function makeMove(state, player, tokenIndex, progress) {
  const dice = state.dice;
  let to;
  if (progress === -1) {
    if (dice !== 6) return null;
    to = 0;
  } else {
    to = progress + dice;
    if (to > FINISH) return null;
  }
  const victims = victimsAt(state, player.id, player.color, to);
  return {
    token: tokenIndex,
    from: progress,
    to,
    dice,
    capture: victims.length,
    victims,
    home: to === FINISH,
    safe: isSafeProgress(player.color, to),
  };
}

export function createLudoMatch(players) {
  const list = Array.isArray(players) ? players : [];
  if (list.length < 2 || list.length > 4) throw new Error('Ludo membutuhkan 2–4 pemain.');
  const colors = LUDO_COLORS_FOR_COUNT[list.length];
  const state = {
    phase: 'playing',
    matchId: makeMatchId(),
    players: list.map((p, i) => ({
      id: String(p.id),
      name: String(p.name || 'Pemain'),
      isBot: !!p.isBot,
      color: colors[i],
    })),
    tokens: {},
    turn: String(list[0].id),
    dice: null,
    lastDice: null,
    sixStreak: 0,
    winnerId: null,
    rollNumber: 0,
    moveNumber: 0,
    lastMove: null,
    log: [],
  };
  for (const player of state.players) state.tokens[player.id] = [-1, -1, -1, -1];
  pushLog(state, { type: 'start' });
  return state;
}

export function resetLudoMatch(state) {
  if (!state || !Array.isArray(state.players)) throw new Error('State Ludo tidak valid.');
  state.phase = 'playing';
  state.matchId = makeMatchId();
  state.turn = state.players[0].id;
  state.dice = null;
  state.lastDice = null;
  state.sixStreak = 0;
  state.winnerId = null;
  state.rollNumber = 0;
  state.moveNumber = 0;
  state.lastMove = null;
  state.log = [];
  for (const player of state.players) state.tokens[player.id] = [-1, -1, -1, -1];
  pushLog(state, { type: 'start' });
  return state;
}

export function legalMovesFor(state, playerId) {
  if (!state || state.phase !== 'playing' || state.turn !== playerId || state.dice === null) return [];
  const player = playerById(state, playerId);
  if (!player) return [];
  const tokens = state.tokens[player.id] || [];
  const moves = [];
  tokens.forEach((progress, tokenIndex) => {
    const move = makeMove(state, player, tokenIndex, progress);
    if (move) moves.push(move);
  });
  return moves;
}

export function rollLudoDice(state, playerId, rng = Math.random) {
  if (!state || state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan.' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu.' };
  if (state.dice !== null) return { ok: false, error: 'Dadu sudah dilempar. Pilih bidak dulu.' };
  let value;
  try {
    value = Number(rng());
  } catch {
    value = Math.random();
  }
  if (!Number.isFinite(value)) value = Math.random();
  value = Math.min(Math.max(value, 0), 0.999999);
  const dice = 1 + Math.floor(value * 6);
  state.dice = dice;
  state.lastDice = dice;
  state.rollNumber = (state.rollNumber || 0) + 1;
  if (dice === 6) state.sixStreak += 1;
  else state.sixStreak = 0;
  pushLog(state, { type: 'roll', playerId, dice });
  if (state.sixStreak >= 3) {
    pushLog(state, { type: 'sixPenalty', playerId });
    state.sixStreak = 0;
    advanceTurn(state);
    return { ok: true, dice, forfeit: true, extraTurn: false, nextPlayerId: state.turn };
  }
  const moves = legalMovesFor(state, playerId);
  if (!moves.length) {
    pushLog(state, { type: 'noMoves', playerId, dice });
    advanceTurn(state);
    return { ok: true, dice, noMoves: true, extraTurn: false, nextPlayerId: state.turn };
  }
  return { ok: true, dice, moves, extraTurn: dice === 6 };
}

export function moveLudoToken(state, playerId, tokenIndex) {
  if (!state || state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan.' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu.' };
  if (state.dice === null) return { ok: false, error: 'Lempar dadu dulu.' };
  const player = playerById(state, playerId);
  if (!player) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const tokens = state.tokens[player.id];
  if (!Number.isInteger(tokenIndex) || tokenIndex < 0 || tokenIndex >= tokens.length) {
    return { ok: false, error: 'Bidak tidak valid.' };
  }
  const legal = legalMovesFor(state, playerId);
  const move = legal.find((m) => m.token === tokenIndex);
  if (!move) return { ok: false, error: 'Langkah itu tidak sah.' };

  const dice = state.dice;
  const victims = victimsAt(state, playerId, player.color, move.to);
  tokens[tokenIndex] = move.to;
  for (const victim of victims) state.tokens[victim.playerId][victim.token] = -1;
  state.dice = null;
  state.lastDice = dice;
  state.moveNumber += 1;
  state.lastMove = {
    playerId,
    token: tokenIndex,
    from: move.from,
    to: move.to,
    dice,
    captured: victims.length,
    home: move.home,
  };
  pushLog(state, {
    type: 'move',
    playerId,
    token: tokenIndex,
    from: move.from,
    to: move.to,
    dice,
    captured: victims,
    home: move.home,
  });

  if (tokens.every((p) => p === FINISH)) {
    state.phase = 'gameEnd';
    state.turn = null;
    state.winnerId = playerId;
    state.sixStreak = 0;
    state.dice = null;
    pushLog(state, { type: 'gameEnd', winnerId: playerId });
    return {
      ok: true,
      winner: true,
      extraTurn: false,
      home: move.home,
      captured: victims.length,
      move,
      nextPlayerId: null,
    };
  }

  const extra = dice === 6 || victims.length > 0 || move.home;
  if (!extra) advanceTurn(state);
  return {
    ok: true,
    winner: false,
    extraTurn: extra,
    home: move.home,
    captured: victims.length,
    move,
    nextPlayerId: extra ? playerId : state.turn,
  };
}

export function ludoViewForPlayer(state, playerId) {
  const me = playerById(state, playerId);
  const players = state.players.map((player) => {
    const tokens = state.tokens[player.id] || [];
    const home = tokens.filter((p) => p === FINISH).length;
    const yard = tokens.filter((p) => p === -1).length;
    const track = tokens.filter((p) => p >= 0 && p <= TRACK_LAST).length;
    const homePath = tokens.filter((p) => p >= HOME_START && p < FINISH).length;
    const progressSum = tokens.reduce((sum, p) => sum + (p < 0 ? 0 : p + 1), 0);
    return {
      id: player.id,
      name: player.name,
      isBot: player.isBot,
      color: player.color,
      home,
      yard,
      track,
      homePath,
      progressSum,
    };
  });
  const boardTokens = [];
  for (const player of state.players) {
    (state.tokens[player.id] || []).forEach((progress, token) => {
      boardTokens.push({
        playerId: player.id,
        color: player.color,
        token,
        progress,
        cell: cellForProgress(player.color, progress),
        yard: progress === -1,
        home: progress === FINISH,
        safe: isSafeProgress(player.color, progress),
      });
    });
  }
  const legalMoves = legalMovesFor(state, playerId);
  return {
    phase: state.phase,
    matchId: state.matchId,
    players,
    turn: state.turn,
    turnName: (state.players.find((p) => p.id === state.turn) || {}).name || null,
    dice: state.dice,
    lastDice: state.lastDice,
    sixStreak: state.sixStreak,
    winnerId: state.winnerId,
    rollNumber: state.rollNumber || 0,
    moveNumber: state.moveNumber,
    lastMove: state.lastMove,
    boardTokens,
    legalMoves,
    legalTokens: legalMoves.map((m) => m.token),
    myId: me ? me.id : playerId,
    myColor: me ? me.color : null,
    log: state.log.slice(),
  };
}

export {
  TRACK,
  START_INDEX,
  SAFE_INDEXES,
  HOME_COORDS,
  YARD_SLOTS,
  LUDO_COLORS_FOR_COUNT,
  LUDO_COLOR_NAMES,
  LUDO_COLOR_HEX,
  TRACK_LAST,
  HOME_START,
  FINISH,
};
