export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAMES = { S: 'Sekop', H: 'Hati', D: 'Wajik', C: 'Keriting' };
export const RANK_LABELS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

const LABEL_TO_RANK = { J: 11, Q: 12, K: 13, A: 14 };

export function rankLabel(rank) {
  return RANK_LABELS[rank] || String(rank);
}

export function cardSuit(card) {
  return card[0];
}

export function cardRank(card) {
  const label = card.slice(1);
  return LABEL_TO_RANK[label] || Number(label);
}

export function makeCard(suit, rank) {
  return suit + rankLabel(rank);
}

export function makeDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) deck.push(makeCard(suit, rank));
  }
  return deck;
}

export function sortHand(cards) {
  const suitOrder = { S: 0, H: 1, D: 2, C: 3 };
  return cards.slice().sort((a, b) => {
    const sa = suitOrder[cardSuit(a)];
    const sb = suitOrder[cardSuit(b)];
    if (sa !== sb) return sa - sb;
    return cardRank(a) - cardRank(b);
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

export function cardPoints(card, aceMode) {
  const rank = cardRank(card);
  // Enam dan delapan memberi penalti tetap 50 poin saat menjadi kartu mati.
  if (rank === 6 || rank === 8) return 50;
  if (rank === 14) return aceMode === 'high' ? 15 : 1;
  return rank;
}

function emptyTable() {
  const table = {};
  for (const suit of SUITS) {
    table[suit] = { opened: false, low: 7, high: 7, lowClosed: false, highClosed: false, closed: false };
  }
  return table;
}

function nextPlayerId(state, fromId) {
  const n = state.players.length;
  const start = state.players.findIndex((p) => p.id === fromId);
  for (let step = 1; step <= n; step++) {
    const p = state.players[(start + step) % n];
    if (state.hands[p.id].length > 0) return p.id;
  }
  return null;
}

function dealRound(state, rng) {
  const deck = shuffle(makeDeck(), rng);
  const n = state.players.length;
  state.hands = {};
  state.dead = {};
  for (const p of state.players) {
    state.hands[p.id] = [];
    state.dead[p.id] = [];
  }
  deck.forEach((card, i) => {
    state.hands[state.players[i % n].id].push(card);
  });
  for (const p of state.players) state.hands[p.id] = sortHand(state.hands[p.id]);
  state.table = emptyTable();
  state.aceMode = null;
  state.log = [{ type: 'round', round: state.round }];
  state.lastRound = null;
  const starter = state.players.find((p) => state.hands[p.id].includes('S7'));
  state.starterId = starter.id;
  state.hands[starter.id] = state.hands[starter.id].filter((c) => c !== 'S7');
  const row = state.table.S;
  row.opened = true;
  row.low = 7;
  row.high = 7;
  state.log.push({ type: 'play', playerId: starter.id, card: 'S7', opening: true });
  state.turn = nextPlayerId(state, starter.id);
  if (!state.turn) finishRound(state);
}

export function createMatch(players, target = 100, rng = Math.random) {
  if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
    throw new Error('Jumlah pemain harus 2 sampai 4 orang');
  }
  const safeTarget = Number(target);
  if (!Number.isFinite(safeTarget) || safeTarget < 50 || safeTarget > 1000) {
    throw new Error('Target skor harus antara 50 dan 1000');
  }
  const state = {
    phase: 'playing',
    round: 1,
    target: safeTarget,
    players: players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot })),
    scores: {},
    hands: {},
    dead: {},
    table: emptyTable(),
    aceMode: null,
    turn: null,
    starterId: null,
    log: [],
    lastRound: null,
  };
  for (const p of state.players) state.scores[p.id] = 0;
  dealRound(state, rng);
  return state;
}

export function startNextRound(state, rng = Math.random) {
  if (state.phase !== 'roundEnd') return { ok: false, error: 'Putaran belum selesai' };
  state.round += 1;
  state.phase = 'playing';
  dealRound(state, rng);
  return { ok: true };
}

export function resetMatch(state, rng = Math.random) {
  state.scores = {};
  for (const p of state.players) state.scores[p.id] = 0;
  state.round = 1;
  state.phase = 'playing';
  state.lastRound = null;
  dealRound(state, rng);
  return { ok: true };
}

export function playOptionsForCard(state, card, aceSide = null) {
  const suit = cardSuit(card);
  const rank = cardRank(card);
  const row = state.table[suit];
  if (row.closed) return [];
  if (rank === 7) {
    return row.opened ? [] : [null];
  }
  if (!row.opened) return [];
  if (rank === 14) {
    const options = [];
    if (row.high === 13 && !row.highClosed && (state.aceMode === null || state.aceMode === 'high')) {
      options.push('high');
    }
    if (row.low === 2 && !row.lowClosed && (state.aceMode === null || state.aceMode === 'low')) {
      options.push('low');
    }
    if (aceSide) return options.includes(aceSide) ? [aceSide] : [];
    return options;
  }
  if (aceSide) return [];
  const options = [];
  if (!row.highClosed && row.high < 13 && rank === row.high + 1) options.push(null);
  if (!row.lowClosed && row.low > 2 && rank === row.low - 1) options.push(null);
  return options;
}

export function legalMoves(state, playerId) {
  const none = { plays: [], discards: [], canPass: false };
  if (state.phase !== 'playing' || state.turn !== playerId) return none;
  const hand = state.hands[playerId] || [];
  const plays = [];
  for (const card of hand) {
    for (const side of playOptionsForCard(state, card)) {
      plays.push({ card, aceSide: side });
    }
  }
  if (plays.length > 0) return { plays, discards: [], canPass: false };
  const discards = hand.filter((card) => {
    const rank = cardRank(card);
    if (rank !== 6 && rank !== 8) return true;
    const row = state.table[cardSuit(card)];
    return !!(row && row.closed);
  });
  return { plays: [], discards, canPass: discards.length === 0 };
}

export function playCard(state, playerId, card, aceSide = null) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  const hand = state.hands[playerId];
  if (!hand.includes(card)) return { ok: false, error: 'Kartu tidak ada di tanganmu' };
  const options = playOptionsForCard(state, card, aceSide);
  if (options.length === 0) return { ok: false, error: 'Kartu itu tidak bisa dimainkan sekarang' };
  if (options.length > 1 && !aceSide) return { ok: false, error: 'Pilih posisi As: atas atau bawah' };
  const side = options.length === 1 ? options[0] : aceSide;
  const suit = cardSuit(card);
  const rank = cardRank(card);
  const row = state.table[suit];
  const extra = {};
  if (rank === 7) {
    row.opened = true;
    row.low = 7;
    row.high = 7;
    extra.opening = true;
  } else if (rank === 14) {
    if (side === 'high') {
      row.high = 14;
      row.highClosed = true;
    } else {
      row.low = 1;
      row.lowClosed = true;
    }
    row.closed = true;
    state.aceMode = side;
    extra.aceSide = side;
  } else if (rank === row.high + 1 && !row.highClosed) {
    row.high = rank;
  } else if (rank === row.low - 1 && !row.lowClosed) {
    row.low = rank;
  } else {
    return { ok: false, error: 'Kartu itu tidak bisa dimainkan sekarang' };
  }
  state.hands[playerId] = hand.filter((c) => c !== card);
  state.log.push({ type: 'play', playerId, card, ...extra });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  const totalLeft = state.players.reduce((sum, p) => sum + state.hands[p.id].length, 0);
  if (totalLeft === 0) {
    finishRound(state);
  } else {
    state.turn = nextPlayerId(state, playerId);
  }
  return { ok: true };
}

export function discardCard(state, playerId, card) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  const hand = state.hands[playerId];
  if (!hand.includes(card)) return { ok: false, error: 'Kartu tidak ada di tanganmu' };
  const moves = legalMoves(state, playerId);
  if (moves.plays.length > 0) return { ok: false, error: 'Kamu masih punya kartu yang bisa dimainkan' };
  if (!moves.discards.includes(card)) return { ok: false, error: 'Kartu ini tidak boleh dibuang mati' };
  state.hands[playerId] = hand.filter((c) => c !== card);
  state.dead[playerId].push(card);
  state.log.push({ type: 'kill', playerId });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  const totalLeft = state.players.reduce((sum, p) => sum + state.hands[p.id].length, 0);
  if (totalLeft === 0) {
    finishRound(state);
  } else {
    state.turn = nextPlayerId(state, playerId);
  }
  return { ok: true };
}

export function passTurn(state, playerId) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  const moves = legalMoves(state, playerId);
  if (!moves.canPass) return { ok: false, error: 'Kamu masih punya aksi yang harus dilakukan' };
  state.log.push({ type: 'pass', playerId });
  const totalLeft = state.players.reduce((sum, p) => sum + state.hands[p.id].length, 0);
  if (totalLeft === 0) {
    finishRound(state);
  } else {
    state.turn = nextPlayerId(state, playerId);
  }
  return { ok: true };
}

export function finishRound(state) {
  const deadRevealed = {};
  const roundPoints = {};
  const totals = {};
  for (const p of state.players) {
    const cards = sortHand(state.dead[p.id]);
    deadRevealed[p.id] = cards;
    const pts = cards.reduce((sum, c) => sum + cardPoints(c, state.aceMode), 0);
    roundPoints[p.id] = pts;
    state.scores[p.id] += pts;
    totals[p.id] = state.scores[p.id];
  }
  const burned = state.players.filter((p) => state.scores[p.id] >= state.target).map((p) => p.id);
  state.lastRound = {
    round: state.round,
    aceMode: state.aceMode,
    deadRevealed,
    roundPoints,
    totals,
    burned,
  };
  state.turn = null;
  state.phase = burned.length > 0 ? 'gameEnd' : 'roundEnd';
  state.log.push({ type: 'roundEnd', round: state.round, burned });
  return state.lastRound;
}

export function viewForPlayer(state, playerId, meta = {}) {
  return {
    phase: state.phase,
    round: state.round,
    target: state.target,
    aceMode: state.aceMode,
    table: state.table,
    turn: state.turn,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      cardCount: (state.hands[p.id] || []).length,
      deadCount: (state.dead[p.id] || []).length,
      score: state.scores[p.id],
      connected: meta.connected ? meta.connected[p.id] !== false : true,
    })),
    hand: sortHand(state.hands[playerId] || []),
    log: state.log.slice(-40),
    lastRound: state.lastRound,
    myId: playerId,
    ...meta.extra,
  };
}
