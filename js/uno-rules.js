export const COLORS = ['R', 'Y', 'G', 'B'];
export const COLOR_NAMES = { R: 'Merah', Y: 'Kuning', G: 'Hijau', B: 'Biru' };
export const COLOR_SYMBOLS = { R: '●', Y: '●', G: '●', B: '●' };

const VALUE_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'X', 'V', '+2'];
const ACTION_VALUES = ['X', 'V', '+2'];

export function makeUnoDeck() {
  const deck = [];
  for (const color of COLORS) {
    deck.push(color + '0');
    for (let n = 1; n <= 9; n++) {
      deck.push(color + n, color + n);
    }
    for (const v of ACTION_VALUES) {
      deck.push(color + v, color + v);
    }
  }
  for (let i = 0; i < 4; i++) deck.push('W', 'W+4');
  return deck;
}

export function isWild(card) {
  return card === 'W' || card === 'W+4';
}

export function cardColor(card) {
  return card[0];
}

export function cardValue(card) {
  return isWild(card) ? (card === 'W' ? 'W' : '+4') : card.slice(1);
}

export function cardLabel(card) {
  if (card === 'W') return 'Wild';
  if (card === 'W+4') return '+4';
  const value = card.slice(1);
  if (value === 'X') return 'Skip';
  if (value === 'V') return 'Putar';
  return value;
}

export function cardPoints(card) {
  if (isWild(card)) return 50;
  const value = card.slice(1);
  if (value === 'X' || value === 'V' || value === '+2') return 20;
  return Number(value);
}

export function sortUnoHand(cards) {
  const colorOrder = { R: 0, Y: 1, G: 2, B: 3, W: 4 };
  const valOrder = (card) => {
    if (card === 'W') return 100;
    if (card === 'W+4') return 101;
    const v = card.slice(1);
    if (v === 'X') return 10;
    if (v === 'V') return 11;
    if (v === '+2') return 12;
    return Number(v);
  };
  return cards.slice().sort((a, b) => {
    const ca = colorOrder[a[0]];
    const cb = colorOrder[b[0]];
    if (ca !== cb) return ca - cb;
    return valOrder(a) - valOrder(b);
  });
}

export function shuffle(cards, rng = Math.random) {
  const arr = cards.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function topCard(state) {
  return state.discard[state.discard.length - 1];
}

export function isPlayable(state, card) {
  if (isWild(card)) return true;
  if (card[0] === state.color) return true;
  const top = topCard(state);
  return !isWild(top) && cardValue(card) === cardValue(top);
}

function nextPlayerId(state, fromId) {
  const n = state.players.length;
  const start = state.players.findIndex((p) => p.id === fromId);
  if (start < 0) return state.players[0].id;
  return state.players[(start + state.direction + n) % n].id;
}

function drawOne(state, rng) {
  if (state.deck.length === 0) {
    const top = state.discard.pop() || null;
    state.deck = shuffle(state.discard, rng);
    state.discard = top ? [top] : [];
    if (state.deck.length === 0) state.deck = shuffle(makeUnoDeck(), rng);
  }
  return state.deck.pop() || null;
}

function drawCards(state, playerId, count, rng) {
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    const card = drawOne(state, rng);
    if (!card) break;
    state.hands[playerId].push(card);
    drawn++;
  }
  return drawn;
}

function refreshUnoStatus(state, playerId) {
  if (!state.unoCalled) state.unoCalled = {};
  if (!Array.isArray(state.unoPending)) state.unoPending = [];
  const count = (state.hands[playerId] || []).length;
  if (count === 1) {
    if (!state.unoCalled[playerId] && !state.unoPending.includes(playerId)) state.unoPending.push(playerId);
  } else {
    state.unoCalled[playerId] = false;
    state.unoPending = state.unoPending.filter((id) => id !== playerId);
  }
}

function dealRound(state, rng) {
  const full = shuffle(makeUnoDeck(), rng);
  state.hands = {};
  for (const p of state.players) state.hands[p.id] = [];
  state.discard = [];
  state.drawnCard = null;
  state.direction = 1;
  state.unoCalled = {};
  state.unoPending = [];
  const n = state.players.length;
  for (let r = 0; r < 7; r++) {
    for (let i = 0; i < n; i++) {
      const card = full.pop();
      if (card) state.hands[state.players[i].id].push(card);
    }
  }
  let top = null;
  while (full.length > 0) {
    const candidate = full.pop();
    if (candidate === 'W+4') {
      full.unshift(candidate);
      continue;
    }
    top = candidate;
    break;
  }
  if (!top) top = 'W';
  state.deck = full;
  state.discard = [top];
  state.color = isWild(top) ? COLORS[Math.floor(rng() * COLORS.length)] : cardColor(top);
  const starterId = state.nextStarter && state.players.some((p) => p.id === state.nextStarter)
    ? state.nextStarter
    : state.players[0].id;
  state.starterId = starterId;
  state.nextStarter = null;
  state.log = [{ type: 'round', round: state.round }];

  const value = isWild(top) ? null : top.slice(1);
  if (value === 'X') {
    state.turn = nextPlayerId(state, starterId);
  } else if (value === 'V') {
    state.direction = -1;
    state.turn = nextPlayerId(state, starterId);
  } else if (value === '+2') {
    drawCards(state, starterId, 2, rng);
    state.turn = nextPlayerId(state, starterId);
  } else {
    state.turn = starterId;
  }
}

function finishRound(state, winnerId) {
  const points = {};
  const handsRevealed = {};
  let gained = 0;
  for (const p of state.players) {
    const cards = sortUnoHand(state.hands[p.id] || []);
    handsRevealed[p.id] = cards;
    if (p.id === winnerId) {
      points[p.id] = 0;
      continue;
    }
    const pts = cards.reduce((sum, c) => sum + cardPoints(c), 0);
    points[p.id] = pts;
    gained += pts;
  }
  points[winnerId] = gained;
  state.scores[winnerId] = (state.scores[winnerId] || 0) + gained;
  const totals = {};
  for (const p of state.players) totals[p.id] = state.scores[p.id] || 0;
  state.lastRound = {
    round: state.round,
    winnerId,
    points,
    totals,
    handsRevealed,
  };
  state.nextStarter = winnerId;
  state.turn = null;
  state.drawnCard = null;
  state.phase = totals[winnerId] >= state.target ? 'gameEnd' : 'roundEnd';
  state.log.push({ type: 'roundEnd', round: state.round, winnerId, gained });
  state.unoPending = [];
  state.unoCalled = {};
}

export function createUnoMatch(players, target = 500, rng = Math.random) {
  if (!Array.isArray(players) || players.length < 2 || players.length > 6) {
    throw new Error('Jumlah pemain harus 2 sampai 6 orang');
  }
  const safeTarget = Number(target);
  if (!Number.isFinite(safeTarget) || safeTarget < 50 || safeTarget > 2000) {
    throw new Error('Target skor harus antara 50 dan 2000');
  }
  const state = {
    phase: 'playing',
    round: 1,
    target: Math.round(safeTarget),
    players: players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot })),
    scores: {},
    hands: {},
    deck: [],
    discard: [],
    color: 'R',
    direction: 1,
    turn: null,
    starterId: null,
    nextStarter: null,
    drawnCard: null,
    log: [],
    lastRound: null,
    unoCalled: {},
    unoPending: [],
  };
  for (const p of state.players) state.scores[p.id] = 0;
  dealRound(state, rng);
  return state;
}

export function startNextUnoRound(state, rng = Math.random) {
  if (state.phase !== 'roundEnd') return { ok: false, error: 'Putaran belum selesai' };
  state.round += 1;
  state.phase = 'playing';
  dealRound(state, rng);
  return { ok: true };
}

export function resetUnoMatch(state, rng = Math.random) {
  state.scores = {};
  for (const p of state.players) state.scores[p.id] = 0;
  state.round = 1;
  state.phase = 'playing';
  state.lastRound = null;
  state.nextStarter = null;
  state.starterId = state.players[0].id;
  dealRound(state, rng);
  return { ok: true };
}

export function legalMoves(state, playerId) {
  const none = { plays: [], canDraw: false, canPass: false };
  if (state.phase !== 'playing' || state.turn !== playerId) return none;
  const hand = state.hands[playerId] || [];
  let plays;
  if (state.drawnCard) {
    plays = hand.includes(state.drawnCard) && isPlayable(state, state.drawnCard) ? [state.drawnCard] : [];
    return { plays, canDraw: false, canPass: true };
  }
  plays = hand.filter((card) => isPlayable(state, card));
  return { plays, canDraw: true, canPass: false };
}

export function playUnoCard(state, playerId, card, chosenColor = null, rng = Math.random, declareUno = false) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  const hand = state.hands[playerId];
  if (!hand || !hand.includes(card)) return { ok: false, error: 'Kartu tidak ada di tanganmu' };
  if (state.drawnCard && card !== state.drawnCard) return { ok: false, error: 'Setelah menarik kartu, hanya kartu itu yang boleh dimainkan' };
  if (!isPlayable(state, card)) return { ok: false, error: 'Kartu itu tidak cocok dengan warna atau angka di meja' };
  let color = chosenColor;
  if (isWild(card)) {
    if (!COLORS.includes(color)) return { ok: false, error: 'Pilih warna dulu untuk kartu wild' };
  } else {
    color = null;
  }

  state.hands[playerId] = hand.filter((c) => c !== card);
  state.discard.push(card);
  state.color = isWild(card) ? color : cardColor(card);
  state.drawnCard = null;
  const value = isWild(card) ? (card === 'W+4' ? '+4' : 'W') : card.slice(1);
  state.log.push({ type: 'play', playerId, card, color: isWild(card) ? color : null });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  refreshUnoStatus(state, playerId);
  if (declareUno && state.hands[playerId].length === 1) callUno(state, playerId, rng);

  if (state.hands[playerId].length === 0) {
    finishRound(state, playerId);
    return { ok: true };
  }

  const n = state.players.length;
  if (value === '+2' || value === '+4') {
    const count = value === '+4' ? 4 : 2;
    const victim = nextPlayerId(state, playerId);
    drawCards(state, victim, count, rng);
    refreshUnoStatus(state, victim);
    state.turn = nextPlayerId(state, victim);
  } else if (value === 'X') {
    state.turn = nextPlayerId(state, nextPlayerId(state, playerId));
  } else if (value === 'V') {
    if (n === 2) {
      state.turn = playerId;
    } else {
      state.direction = -state.direction;
      state.turn = nextPlayerId(state, playerId);
    }
  } else {
    state.turn = nextPlayerId(state, playerId);
  }
  return { ok: true };
}

export function drawUnoCard(state, playerId, rng = Math.random) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  if (state.drawnCard) return { ok: false, error: 'Kamu sudah menarik kartu giliran ini' };
  const card = drawOne(state, rng);
  if (!card) {
    state.log.push({ type: 'pass', playerId });
    state.turn = nextPlayerId(state, playerId);
    return { ok: true, autoPassed: true };
  }
  state.hands[playerId].push(card);
  state.log.push({ type: 'draw', playerId });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  refreshUnoStatus(state, playerId);
  if (isPlayable(state, card)) {
    state.drawnCard = card;
    return { ok: true, drawnPlayable: true };
  }
  state.turn = nextPlayerId(state, playerId);
  return { ok: true, drawnPlayable: false };
}

export function passUnoTurn(state, playerId) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  if (!state.drawnCard) return { ok: false, error: 'Tidak ada kartu tarikan yang dilewati' };
  state.drawnCard = null;
  state.log.push({ type: 'pass', playerId });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  state.turn = nextPlayerId(state, playerId);
  return { ok: true };
}

export function callUno(state, playerId, rng = Math.random) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (!state.players.some((p) => p.id === playerId)) return { ok: false, error: 'Pemain tidak dikenal' };
  if (!state.unoCalled) state.unoCalled = {};
  if (!Array.isArray(state.unoPending)) state.unoPending = [];

  const pending = state.unoPending.slice();
  const others = pending.filter((id) => id !== playerId);
  const isSelf = (state.hands[playerId] || []).length === 1 && !state.unoCalled[playerId];

  if (isSelf) {
    state.unoCalled[playerId] = true;
    state.unoPending = pending.filter((id) => id !== playerId);
    state.log.push({ type: 'uno', playerId });
    if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
    return { ok: true, self: true };
  }

  if (others.length > 0) {
    const targetId = others[others.length - 1];
    state.unoPending = pending.filter((id) => id !== targetId);
    state.unoCalled[targetId] = false;
    const drawn = drawCards(state, targetId, 3, rng);
    refreshUnoStatus(state, targetId);
    state.log.push({ type: 'unoPenalty', playerId, targetId, drawn });
    if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
    return { ok: true, caught: true, targetId, drawn };
  }

  return { ok: false, error: 'Tidak ada pemain yang bisa dipanggil UNO saat ini' };
}

export function unoViewForPlayer(state, playerId, meta = {}) {
  return {
    phase: state.phase,
    round: state.round,
    target: state.target,
    color: state.color,
    direction: state.direction,
    top: topCard(state),
    deckCount: state.deck.length,
    drawCount: state.deck.length + Math.max(0, state.discard.length - 1),
    discardCount: state.discard.length,
    turn: state.turn,
    drawnCard: state.turn === playerId ? state.drawnCard : null,
    unoCalled: !!(state.unoCalled && state.unoCalled[playerId]),
    unoPending: Array.isArray(state.unoPending) ? state.unoPending.slice() : [],
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      cardCount: (state.hands[p.id] || []).length,
      score: state.scores[p.id],
      connected: meta.connected ? meta.connected[p.id] !== false : true,
    })),
    hand: sortUnoHand(state.hands[playerId] || []),
    log: state.log.slice(-40),
    lastRound: state.lastRound,
    myId: playerId,
    ...meta.extra,
  };
}
