import { SUITS, cardRank, makeDeck, shuffle } from './rules.js';

export const CARD41_TARGET = 41;
export const CARD41_HAND_SIZE = 4;
export const KARTU41_MIN_TARGET = 41;
export const KARTU41_MAX_TARGET = 1000;
const LOG_LIMIT = 80;

export function points41(card) {
  const rank = cardRank(card);
  if (rank === 14) return 11;
  if (rank >= 11) return 10;
  return rank;
}

export function scoreBySuit(hand) {
  const sums = Object.fromEntries(SUITS.map((suit) => [suit, 0]));
  for (const card of hand || []) {
    const suit = card[0];
    if (suit in sums) sums[suit] += points41(card);
  }
  return sums;
}

export function bestSuit41(hand) {
  const sums = scoreBySuit(hand);
  const total = SUITS.reduce((acc, suit) => acc + sums[suit], 0);
  if (!hand || !hand.length) {
    return { suit: SUITS[0], gross: 0, penalty: 0, net: 0 };
  }
  let best = null;
  for (const suit of SUITS) {
    const gross = sums[suit];
    const penalty = total - gross;
    const net = gross - penalty;
    if (!best || net > best.net || (net === best.net && gross > best.gross)) {
      best = { suit, gross, penalty, net };
    }
  }
  return best;
}

export function score41(hand) {
  return bestSuit41(hand).net;
}

function bumpSeq(state) {
  state.moveSeq = (state.moveSeq || 0) + 1;
}

function pushLog(state, entry) {
  state.log.push({ seq: state.moveSeq || 0, ...entry });
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function nextPlayerId(state, playerId) {
  const index = state.players.findIndex((p) => p.id === playerId);
  return state.players[(index + 1) % state.players.length].id;
}

function dealNewRound(state, rng) {
  const deck = shuffle(makeDeck(), rng);
  for (const player of state.players) {
    state.hands[player.id] = deck.splice(0, CARD41_HAND_SIZE);
  }
  state.deck = deck;
  state.discard = [deck.pop()];
  state.drawn = false;
  state.lastDraw = null;
  state.lastDiscard = null;
}

export function createKartu41Match(players, target = 100, rng = Math.random) {
  if (!Array.isArray(players) || players.length < 2 || players.length > 6) {
    throw new Error('Kartu 41 membutuhkan 2–6 pemain.');
  }
  const deck = shuffle(makeDeck(), rng);
  const hands = {};
  for (const player of players) {
    hands[player.id] = deck.splice(0, CARD41_HAND_SIZE);
  }
  const discard = [deck.pop()];
  const state = {
    players: players.map((p) => ({ ...p, score: 0 })),
    target: Math.max(KARTU41_MIN_TARGET, Math.min(KARTU41_MAX_TARGET, Number(target) || 100)),
    hands,
    deck,
    discard,
    turn: players[0].id,
    phase: 'playing',
    round: 1,
    lastRound: null,
    log: [],
    drawn: false,
    lastDraw: null,
    lastDiscard: null,
    moveSeq: 0,
  };
  pushLog(state, { type: 'round', round: 1 });
  return state;
}

function canTakeDiscardTop(state, playerId) {
  if (state.phase !== 'playing' || state.turn !== playerId) return false;
  if (state.drawn || !state.discard.length) return false;
  if (state.lastDiscard && state.lastDiscard.playerId === playerId) return false;
  return true;
}

export function kartu41View(state, playerId, meta = {}) {
  const hand = state.hands[playerId] || [];
  const connected = meta.connected || null;
  return {
    phase: state.phase,
    round: state.round,
    turn: state.turn,
    myId: playerId,
    target: state.target,
    hand: [...hand],
    suitScores: scoreBySuit(hand),
    bestSuit: bestSuit41(hand),
    myScore: score41(hand),
    drawnCard: state.drawn && state.lastDraw && state.lastDraw.playerId === playerId ? state.lastDraw.card : null,
    drawnFrom: state.drawn && state.lastDraw && state.lastDraw.playerId === playerId ? state.lastDraw.from || 'deck' : null,
    top: state.discard.length ? state.discard[state.discard.length - 1] : null,
    deckCount: state.deck.length,
    drawn: !!state.drawn,
    canTakeDiscard: canTakeDiscardTop(state, playerId),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      score: p.score,
      cardCount: (state.hands[p.id] || []).length,
      connected: connected ? connected[p.id] !== false : true,
    })),
    lastRound: state.lastRound,
    log: state.log.slice(-40),
    lastEntry: state.log.length ? state.log[state.log.length - 1] : null,
    moveSeq: state.moveSeq || 0,
    ...(meta.extra || {}),
  };
}

export function finishKartu41Round(state, { knocker = null, reason = 'stockOut' } = {}) {
  if (state.phase !== 'playing') return { ok: false, error: 'Putaran sudah selesai.' };
  const scores = {};
  const before = {};
  const totals = {};
  for (const player of state.players) {
    scores[player.id] = score41(state.hands[player.id] || []);
    before[player.id] = player.score;
    totals[player.id] = player.score + scores[player.id];
  }
  const maxScore = Math.max(...Object.values(scores));
  let pdFailed = false;
  if (reason === 'pd' && knocker && scores[knocker] < maxScore) {
    // Berani Tutup (PD) tapi ternyata bukan paling tinggi -> minus sesuai angka kartu.
    pdFailed = true;
    scores[knocker] = -Math.abs(scores[knocker]);
    totals[knocker] = before[knocker] + scores[knocker];
  }
  let winners;
  if (knocker && scores[knocker] === CARD41_TARGET) {
    winners = [knocker];
  } else {
    winners = state.players.filter((p) => scores[p.id] === maxScore).map((p) => p.id);
  }
  for (const player of state.players) player.score = totals[player.id];

  let championId = null;
  let championTotal = null;
  const reached = state.players.filter((p) => p.score >= state.target);
  if (reached.length) {
    const order = state.players.map((p) => p.id);
    const ranked = state.players.slice().sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aw = winners.includes(a.id) ? 1 : 0;
      const bw = winners.includes(b.id) ? 1 : 0;
      if (bw !== aw) return bw - aw;
      return order.indexOf(a.id) - order.indexOf(b.id);
    });
    championId = ranked[0].id;
    championTotal = ranked[0].score;
    state.phase = 'gameEnd';
  } else {
    state.phase = 'roundEnd';
  }
  state.lastRound = {
    round: state.round,
    scores,
    before,
    totals,
    winners,
    knocker,
    reason,
    pdFailed,
    championId,
    championTotal,
  };
  bumpSeq(state);
  pushLog(state, {
    type: 'roundEnd',
    round: state.round,
    winners,
    knocker,
    reason,
    pdFailed,
    championId,
  });
  return { ok: true, scores, winners, championId, championTotal };
}

function drawKartu41(state, playerId) {
  if (state.drawn) return { ok: false, error: 'Kamu sudah mengambil kartu. Buang satu kartu dulu.' };
  if (!state.deck.length) {
    const result = finishKartu41Round(state, { reason: 'stockOut' });
    return { ...result, roundEnded: true };
  }
  const hand = state.hands[playerId];
  const card = state.deck.pop();
  hand.push(card);
  state.drawn = true;
  state.lastDraw = { playerId, card, from: 'deck' };
  bumpSeq(state);
  pushLog(state, { type: 'draw', playerId });
  return { ok: true };
}

function takeDiscardKartu41(state, playerId) {
  if (state.drawn) return { ok: false, error: 'Kamu sudah mengambil kartu. Buang satu kartu dulu.' };
  if (!state.discard.length) return { ok: false, error: 'Tumpukan buangan kosong.' };
  if (state.lastDiscard && state.lastDiscard.playerId === playerId) {
    return { ok: false, error: 'Tidak bisa mengambil kartu buanganmu sendiri.' };
  }
  const hand = state.hands[playerId];
  const card = state.discard.pop();
  hand.push(card);
  state.drawn = true;
  state.lastDraw = { playerId, card, from: 'discard' };
  bumpSeq(state);
  pushLog(state, { type: 'takeDiscard', playerId, card });
  return { ok: true };
}

function discardKartu41(state, playerId, card) {
  if (!state.drawn) return { ok: false, error: 'Ambil satu kartu dulu sebelum membuang.' };
  const hand = state.hands[playerId];
  const index = hand.indexOf(card);
  if (index < 0) return { ok: false, error: 'Kartu tidak ada di tanganmu.' };
  hand.splice(index, 1);
  state.discard.push(card);
  state.lastDiscard = { playerId, card };
  state.drawn = false;
  const score = score41(hand);
  bumpSeq(state);
  pushLog(state, {
    type: 'discard',
    playerId,
    card,
    score,
    fortyOne: score === CARD41_TARGET,
  });
  if (score === CARD41_TARGET) {
    const result = finishKartu41Round(state, { knocker: playerId, reason: '41' });
    return { ...result, roundEnded: true };
  }
  if (!state.deck.length) {
    const result = finishKartu41Round(state, { reason: 'stockOut' });
    return { ...result, roundEnded: true };
  }
  state.turn = nextPlayerId(state, playerId);
  return { ok: true };
}

function knockKartu41(state, playerId) {
  if (state.drawn) {
    return { ok: false, error: 'Tutup/PD hanya bisa sebelum mengambil kartu di giliranmu.' };
  }
  const hand = state.hands[playerId];
  const score = score41(hand);
  const isFortyOne = score === CARD41_TARGET;
  bumpSeq(state);
  pushLog(state, { type: 'knock', playerId, score, fortyOne: isFortyOne });
  const result = finishKartu41Round(state, {
    knocker: playerId,
    reason: isFortyOne ? 'knock' : 'pd',
  });
  return { ...result, roundEnded: true };
}

export function kartu41Action(state, playerId, action) {
  if (!state || !action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid.' };
  if (state.phase !== 'playing') return { ok: false, error: 'Putaran tidak sedang berjalan.' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu.' };
  if (!state.hands[playerId]) return { ok: false, error: 'Pemain tidak ditemukan.' };
  if (action.type === 'draw') return drawKartu41(state, playerId);
  if (action.type === 'takeDiscard') return takeDiscardKartu41(state, playerId);
  if (action.type === 'discard') return discardKartu41(state, playerId, action.card);
  if (action.type === 'knock') return knockKartu41(state, playerId);
  return { ok: false, error: 'Aksi tidak dikenal.' };
}

export function nextKartu41Round(state, rng = Math.random) {
  if (state.phase !== 'roundEnd') return { ok: false, error: 'Putaran belum selesai.' };
  state.round += 1;
  const lead = state.lastRound && state.lastRound.winners && state.lastRound.winners[0];
  dealNewRound(state, rng);
  state.turn = state.players.some((p) => p.id === lead) ? lead : state.players[0].id;
  state.phase = 'playing';
  state.lastRound = null;
  bumpSeq(state);
  pushLog(state, { type: 'round', round: state.round });
  return { ok: true };
}

export function resetKartu41Match(state, rng = Math.random) {
  for (const player of state.players) player.score = 0;
  state.round = 1;
  state.phase = 'playing';
  state.lastRound = null;
  state.log = [];
  dealNewRound(state, rng);
  state.turn = state.players[0].id;
  bumpSeq(state);
  pushLog(state, { type: 'round', round: 1 });
  return { ok: true };
}

// Kick di tengah permainan: pemain langsung keluar tanpa bot pengganti.
// Kartu di tangannya dikembalikan ke dasar tumpukan agar dek tetap utuh,
// dan giliran diteruskan bila dia sedang giliran (termasuk sudah mengambil kartu).
export function removeKartu41Player(state, playerId) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State Kartu 41 tidak valid.' };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const wasTurn = state.turn === playerId;
  const [removed] = state.players.splice(index, 1);
  const hand = state.hands[playerId] || [];
  if (hand.length) state.deck.unshift(...hand);
  delete state.hands[playerId];
  if (state.lastDraw && state.lastDraw.playerId === playerId) state.lastDraw = null;
  if (state.lastDiscard && state.lastDiscard.playerId === playerId) state.lastDiscard = null;
  if (state.phase === 'playing' && wasTurn && state.players.length) {
    state.drawn = false;
    state.turn = state.players[index % state.players.length].id;
  }
  bumpSeq(state);
  pushLog(state, { type: 'playerRemoved', playerId });
  return { ok: true, removed, roundEnded: false, gameEnded: state.phase === 'gameEnd' };
}
