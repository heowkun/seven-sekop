import { cardRank, makeDeck, shuffle } from './rules.js';

export const BLACKJACK_MIN_PLAYERS = 2;
export const BLACKJACK_MAX_PLAYERS = 6;
export const BLACKJACK_MIN_TARGET = 50;
export const BLACKJACK_MAX_TARGET = 1000;
export const BLACKJACK_DEFAULT_TARGET = 100;
export const BLACKJACK_BET = 10;
export const BLACKJACK_DOUBLE_BET = 20;
export const BLACKJACK_DECKS = 6;
export const BLACKJACK_DEALER_STAND = 17;
export const BLACKJACK_BLACKJACK_PAYOUT = 15;
export const BLACKJACK_RESHUFFLE_AT = 78;
const LOG_LIMIT = 80;

export function clampBlackjackTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = BLACKJACK_DEFAULT_TARGET;
  n = Math.round(n);
  if (n < BLACKJACK_MIN_TARGET) n = BLACKJACK_MIN_TARGET;
  if (n > BLACKJACK_MAX_TARGET) n = BLACKJACK_MAX_TARGET;
  return n;
}

export function cardValue(card) {
  const rank = cardRank(card);
  if (rank === 14) return 11;
  if (rank >= 10) return 10;
  return rank;
}

export function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const card of cards || []) {
    const rank = cardRank(card);
    if (rank === 14) {
      aces += 1;
      total += 11;
    } else if (rank >= 10) {
      total += 10;
    } else {
      total += rank;
    }
  }
  let softAces = aces;
  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces -= 1;
  }
  return { total, soft: softAces > 0 && total <= 21, softAces };
}

export function isBlackjack(cards) {
  return Array.isArray(cards) && cards.length === 2 && handValue(cards).total === 21;
}

function makeShoe() {
  const deck = [];
  for (let i = 0; i < BLACKJACK_DECKS; i += 1) deck.push(...makeDeck());
  return deck;
}

function bumpSeq(state) {
  state.moveSeq = (state.moveSeq || 0) + 1;
}

function pushLog(state, entry) {
  state.log.push({ seq: state.moveSeq || 0, ...entry });
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function drawCard(state, rng) {
  if (!state.deck.length) {
    state.deck = shuffle(makeShoe(), rng);
    pushLog(state, { type: 'shuffle', round: state.round, deck: state.deck.length });
  }
  return state.deck.pop();
}

function firstPlaying(state) {
  const next = state.players.find((p) => state.statuses[p.id] === 'playing');
  return next ? next.id : null;
}

// Pemain mempertahankan gilirannya sampai stand/bust/double/21; giliran pindah ke pemain 'playing'
// berikutnya dalam urutan kursi (berputar) setelah pemain saat ini selesai.
function nextPlayingAfter(state, playerId) {
  const order = state.players;
  const start = order.findIndex((p) => p.id === playerId);
  if (start < 0) return firstPlaying(state);
  for (let step = 1; step <= order.length; step += 1) {
    const p = order[(start + step) % order.length];
    if (state.statuses[p.id] === 'playing') return p.id;
  }
  return null;
}

function resolveRound(state, rng) {
  state.turn = null;
  const holeCard = state.dealer[1] ?? null;
  pushLog(state, {
    type: 'dealerReveal',
    round: state.round,
    card: holeCard,
    total: handValue(state.dealer).total,
  });

  const hasStandingPlayer = state.players.some((p) => {
    const status = state.statuses[p.id];
    return status === 'stand' || status === 'double';
  });
  if (hasStandingPlayer) {
    while (handValue(state.dealer).total < BLACKJACK_DEALER_STAND) {
      const card = drawCard(state, rng);
      state.dealer.push(card);
      pushLog(state, { type: 'dealerDraw', round: state.round, card, total: handValue(state.dealer).total });
    }
  }

  const dealerCards = state.dealer.slice();
  const dealerValue = handValue(dealerCards);
  const dealerTotal = dealerValue.total;
  const dealerBust = dealerTotal > 21;
  const dealerBlackjack = isBlackjack(dealerCards);

  const rows = [];
  const results = {};
  for (const player of state.players) {
    const cards = (state.hands[player.id] || []).slice();
    const value = handValue(cards);
    const status = state.statuses[player.id] || 'playing';
    const bet = state.bets[player.id] || BLACKJACK_BET;
    const natural = status === 'blackjack';
    let result;
    let delta;
    if (status === 'bust') {
      result = 'bust';
      delta = -bet;
    } else if (natural && dealerBlackjack) {
      result = 'push';
      delta = 0;
    } else if (natural) {
      result = 'blackjack';
      delta = BLACKJACK_BLACKJACK_PAYOUT;
    } else if (dealerBlackjack) {
      result = 'lose';
      delta = -bet;
    } else if (dealerBust || value.total > dealerTotal) {
      result = 'win';
      delta = bet;
    } else if (value.total < dealerTotal) {
      result = 'lose';
      delta = -bet;
    } else {
      result = 'push';
      delta = 0;
    }
    player.score += delta;
    results[player.id] = result;
    rows.push({
      playerId: player.id,
      name: player.name,
      cards,
      total: value.total,
      soft: value.soft,
      status,
      bet,
      doubled: bet > BLACKJACK_BET,
      natural,
      result,
      delta,
      totalScore: player.score,
    });
  }
  state.results = results;

  const winners = rows.filter((row) => row.result === 'blackjack' || row.result === 'win').map((row) => row.playerId);
  let championId = null;
  let championTotal = null;
  let phase = 'roundEnd';
  const reached = state.players.filter((p) => p.score >= state.target);
  if (reached.length) {
    const order = state.players.map((p) => p.id);
    const ranked = reached.slice().sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aw = winners.includes(a.id) ? 1 : 0;
      const bw = winners.includes(b.id) ? 1 : 0;
      if (bw !== aw) return bw - aw;
      return order.indexOf(a.id) - order.indexOf(b.id);
    });
    championId = ranked[0].id;
    championTotal = ranked[0].score;
    phase = 'gameEnd';
  }
  state.phase = phase;
  state.lastRound = {
    round: state.round,
    dealer: dealerCards,
    dealerTotal,
    dealerSoft: dealerValue.soft,
    dealerBust,
    dealerBlackjack,
    rows,
    winners,
    championId,
    championTotal,
  };
  pushLog(state, { type: 'roundEnd', round: state.round, dealerTotal, championId });
  return state.lastRound;
}

function afterTurnEnds(state, rng, fromId) {
  const next = nextPlayingAfter(state, fromId);
  if (next) {
    state.turn = next;
    return;
  }
  resolveRound(state, rng);
}

function dealNewRound(state, rng) {
  if (state.deck.length < BLACKJACK_RESHUFFLE_AT) {
    state.deck = shuffle(makeShoe(), rng);
    pushLog(state, { type: 'shuffle', round: state.round, deck: state.deck.length });
  }
  state.dealSeq = (state.dealSeq || 0) + 1;
  bumpSeq(state);
  state.hands = {};
  state.bets = {};
  state.statuses = {};
  state.results = {};
  state.lastRound = null;
  state.dealer = [];
  state.turn = null;
  for (const player of state.players) {
    state.hands[player.id] = [];
    state.bets[player.id] = BLACKJACK_BET;
    state.statuses[player.id] = 'playing';
  }
  for (let pass = 0; pass < 2; pass += 1) {
    for (const player of state.players) {
      state.hands[player.id].push(state.deck.pop());
    }
    state.dealer.push(state.deck.pop());
  }
  for (const player of state.players) {
    if (isBlackjack(state.hands[player.id])) state.statuses[player.id] = 'blackjack';
  }
  pushLog(state, { type: 'round', round: state.round, target: state.target });
  for (const player of state.players) {
    if (state.statuses[player.id] === 'blackjack') {
      pushLog(state, { type: 'blackjack', playerId: player.id });
    }
  }
  if (state.players.some((p) => state.statuses[p.id] === 'playing')) {
    state.turn = firstPlaying(state);
  } else {
    resolveRound(state, rng);
  }
}

export function createBlackjackMatch(players, target = BLACKJACK_DEFAULT_TARGET, rng = Math.random) {
  if (!Array.isArray(players) || players.length < BLACKJACK_MIN_PLAYERS || players.length > BLACKJACK_MAX_PLAYERS) {
    throw new Error('Blackjack membutuhkan 2–6 pemain.');
  }
  const state = {
    players: players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, score: 0 })),
    target: clampBlackjackTarget(target),
    round: 1,
    phase: 'playing',
    turn: null,
    dealer: [],
    hands: {},
    bets: {},
    statuses: {},
    results: {},
    deck: [],
    lastRound: null,
    log: [],
    moveSeq: 0,
    dealSeq: 0,
  };
  dealNewRound(state, rng);
  return state;
}

function hit(state, playerId, rng) {
  const card = drawCard(state, rng);
  state.hands[playerId].push(card);
  const value = handValue(state.hands[playerId]);
  bumpSeq(state);
  let outcome = 'playing';
  if (value.total > 21) outcome = 'bust';
  else if (value.total === 21) outcome = 'stand';
  if (outcome !== 'playing') state.statuses[playerId] = outcome;
  pushLog(state, {
    type: 'hit',
    playerId,
    card,
    total: value.total,
    soft: value.soft,
    bust: outcome === 'bust',
    autoStand: outcome === 'stand',
  });
  if (outcome !== 'playing') afterTurnEnds(state, rng, playerId);
  return {
    ok: true,
    type: 'hit',
    playerId,
    card,
    total: value.total,
    soft: value.soft,
    bust: outcome === 'bust',
    autoStand: outcome === 'stand',
    roundEnded: state.phase !== 'playing',
  };
}

function stand(state, playerId, rng) {
  state.statuses[playerId] = 'stand';
  bumpSeq(state);
  pushLog(state, { type: 'stand', playerId, total: handValue(state.hands[playerId]).total });
  afterTurnEnds(state, rng, playerId);
  return { ok: true, type: 'stand', playerId, roundEnded: state.phase !== 'playing' };
}

function doubleDown(state, playerId, rng) {
  const hand = state.hands[playerId];
  if (hand.length !== 2) {
    return { ok: false, error: 'Double hanya bisa dilakukan pada 2 kartu pertama.' };
  }
  state.bets[playerId] = BLACKJACK_DOUBLE_BET;
  const card = drawCard(state, rng);
  hand.push(card);
  const value = handValue(hand);
  const bust = value.total > 21;
  state.statuses[playerId] = bust ? 'bust' : 'double';
  bumpSeq(state);
  pushLog(state, {
    type: 'double',
    playerId,
    card,
    total: value.total,
    soft: value.soft,
    bust,
    bet: BLACKJACK_DOUBLE_BET,
  });
  afterTurnEnds(state, rng, playerId);
  return {
    ok: true,
    type: 'double',
    playerId,
    card,
    total: value.total,
    soft: value.soft,
    bust,
    bet: BLACKJACK_DOUBLE_BET,
    roundEnded: state.phase !== 'playing',
  };
}

export function blackjackAction(state, playerId, action, rng = Math.random) {
  if (!state || !action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid.' };
  if (state.phase !== 'playing') return { ok: false, error: 'Putaran tidak sedang berjalan.' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu.' };
  if (!state.hands[playerId]) return { ok: false, error: 'Pemain tidak ditemukan.' };
  if (state.statuses[playerId] !== 'playing') return { ok: false, error: 'Giliranmu sudah selesai.' };
  if (action.type === 'hit') return hit(state, playerId, rng);
  if (action.type === 'stand') return stand(state, playerId, rng);
  if (action.type === 'double') return doubleDown(state, playerId, rng);
  return { ok: false, error: 'Aksi tidak dikenal.' };
}

export function nextBlackjackRound(state, rng = Math.random) {
  if (state.phase !== 'roundEnd') return { ok: false, error: 'Putaran belum selesai.' };
  state.round += 1;
  state.phase = 'playing';
  dealNewRound(state, rng);
  return { ok: true };
}

export function resetBlackjackMatch(state, rng = Math.random) {
  for (const player of state.players) player.score = 0;
  state.round = 1;
  state.phase = 'playing';
  state.lastRound = null;
  state.results = {};
  state.log = [];
  dealNewRound(state, rng);
  return { ok: true };
}

// Kick di tengah permainan: pemain langsung keluar tanpa bot pengganti.
// Bila dia sedang giliran, giliran pindah ke pemain 'playing' berikutnya;
// bila tidak ada lagi yang 'playing', putaran langsung diselesaikan bandar.
export function removeBlackjackPlayer(state, playerId, rng = Math.random) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State Blackjack tidak valid.' };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const [removed] = state.players.splice(index, 1);
  const wasTurn = state.turn === playerId;
  delete state.hands[playerId];
  delete state.bets[playerId];
  delete state.statuses[playerId];
  if (state.results) delete state.results[playerId];
  bumpSeq(state);
  pushLog(state, { type: 'playerRemoved', playerId });
  let roundEnded = false;
  if (state.phase === 'playing') {
    const next = firstPlaying(state);
    if (!next) {
      resolveRound(state, rng);
      roundEnded = true;
    } else if (wasTurn) {
      state.turn = next;
    }
  }
  return { ok: true, removed, roundEnded, gameEnded: state.phase === 'gameEnd' };
}

export function blackjackView(state, playerId, meta = {}) {
  const connected = meta.connected || null;
  const revealed = state.phase !== 'playing';
  const dealer = state.dealer || [];
  const dealerUp = dealer[0] || null;
  const upValue = dealerUp ? handValue([dealerUp]) : { total: 0, soft: false };
  const dealerValue = revealed ? handValue(dealer) : upValue;
  const dealerCards = revealed ? dealer.slice() : (dealerUp ? [dealerUp] : []);
  const myCards = state.hands[playerId] ? state.hands[playerId].slice() : [];
  const myValue = handValue(myCards);
  const myStatus = state.statuses[playerId] || 'playing';
  const lastRound = state.lastRound;
  return {
    phase: state.phase,
    round: state.round,
    target: state.target,
    turn: state.turn,
    myId: playerId,
    dealId: state.dealSeq,
    myCards,
    myTotal: myValue.total,
    mySoft: myValue.soft,
    myStatus,
    myBet: state.bets[playerId] || BLACKJACK_BET,
    myResult: revealed ? state.results[playerId] || null : null,
    canAct: state.phase === 'playing' && state.turn === playerId && myStatus === 'playing',
    canHit: state.phase === 'playing' && state.turn === playerId && myStatus === 'playing',
    canStand: state.phase === 'playing' && state.turn === playerId && myStatus === 'playing',
    canDouble: state.phase === 'playing' && state.turn === playerId && myStatus === 'playing' && myCards.length === 2,
    moveSeq: state.moveSeq || 0,
    dealer: {
      up: dealerUp,
      cards: dealerCards,
      hidden: revealed ? 0 : Math.max(0, dealer.length - 1),
      total: dealerValue.total,
      soft: dealerValue.soft,
      revealed,
      blackjack: revealed ? isBlackjack(dealer) : false,
      bust: revealed ? dealerValue.total > 21 : false,
    },
    players: state.players.map((player) => {
      const fullCards = (state.hands[player.id] || []).slice();
      const showAll = revealed || player.id === playerId;
      const cards = showAll ? fullCards : (fullCards[0] ? [fullCards[0]] : []);
      const hidden = showAll ? 0 : Math.max(0, fullCards.length - 1);
      const value = handValue(cards);
      const row = revealed && lastRound && lastRound.rows
        ? lastRound.rows.find((r) => r.playerId === player.id)
        : null;
      return {
        id: player.id,
        name: player.name,
        isBot: !!player.isBot,
        score: player.score,
        status: state.statuses[player.id] || 'playing',
        cards,
        hidden,
        total: value.total,
        soft: value.soft,
        totalText: hidden > 0 ? `${value.total} + ?` : formatTotal(value),
        bet: state.bets[player.id] || BLACKJACK_BET,
        isTurn: state.phase === 'playing' && state.turn === player.id,
        result: revealed ? state.results[player.id] || null : null,
        delta: row ? row.delta : null,
        connected: connected ? connected[player.id] !== false : true,
      };
    }),
    deckCount: state.deck.length,
    lastRound,
    log: state.log.slice(-40).map((entry) => {
      if (revealed || !entry || !entry.playerId || entry.playerId === playerId) return entry;
      if (entry.type === 'hit' || entry.type === 'double') {
        const { card, total, soft, ...safe } = entry;
        return { ...safe, hidden: true };
      }
      if (entry.type === 'stand') {
        const { total, ...safe } = entry;
        return { ...safe, hidden: true };
      }
      return entry;
    }),
    ...(meta.extra || {}),
  };
}

export function formatTotal(value) {
  const total = value && Number.isFinite(value.total) ? value.total : 0;
  if (value && value.soft && total > 11 && total < 21) return `${total - 10}/${total}`;
  return String(total);
}
