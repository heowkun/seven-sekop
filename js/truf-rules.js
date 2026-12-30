import {
  SUITS,
  SUIT_SYMBOLS,
  SUIT_NAMES,
  cardSuit,
  cardRank,
  makeDeck,
  sortHand,
  shuffle,
} from './rules.js';

export const TRUF_HAND_SIZE = 13;
export const SUIT_PRIORITY = { S: 4, H: 3, D: 2, C: 1 };

const LOG_LIMIT = 60;

export function bidValueOfCard(card) {
  const rank = cardRank(card);
  return rank === 14 ? 1 : rank;
}

function pushLog(state, entry) {
  state.log.push(entry);
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function playerById(state, playerId) {
  return state && Array.isArray(state.players)
    ? state.players.find((p) => p.id === playerId)
    : null;
}

function nextPlayerId(state, fromId) {
  const n = state.players.length;
  const idx = state.players.findIndex((p) => p.id === fromId);
  if (idx < 0) return state.players[0].id;
  return state.players[(idx + 1) % n].id;
}

function dealTrufRound(state, rng) {
  const deck = shuffle(makeDeck(), rng);
  state.hands = {};
  state.bidCards = {};
  state.bids = {};
  state.tricksWon = {};
  for (let i = 0; i < state.players.length; i++) {
    const pid = state.players[i].id;
    state.hands[pid] = sortHand(deck.slice(i * TRUF_HAND_SIZE, (i + 1) * TRUF_HAND_SIZE));
    state.bidCards[pid] = null;
    state.bids[pid] = null;
    state.tricksWon[pid] = 0;
  }
  state.phase = 'bidding';
  state.revealedBids = null;
  state.bidWinnerId = null;
  state.trufSuit = null;
  state.turn = null;
  state.trickNumber = 0;
  state.trick = [];
  state.lastTrick = null;
  state.lastRound = null;
  pushLog(state, { type: 'round', round: state.round });
}

export function createTrufMatch(players, target = 100, rng = Math.random) {
  const list = Array.isArray(players) ? players : [];
  if (list.length < 2 || list.length > 4) throw new Error('Truf membutuhkan 2–4 pemain.');
  const state = {
    phase: 'bidding',
    round: 1,
    target: Number.isFinite(Number(target)) ? Math.round(Number(target)) : 100,
    players: list.map((p) => ({
      id: String(p.id),
      name: String(p.name || 'Pemain'),
      isBot: !!p.isBot,
    })),
    scores: {},
    hands: {},
    bidCards: {},
    bids: {},
    revealedBids: null,
    bidWinnerId: null,
    trufSuit: null,
    turn: null,
    trickNumber: 0,
    trick: [],
    lastTrick: null,
    tricksWon: {},
    moveSeq: 0,
    lastRound: null,
    log: [],
  };
  for (const p of state.players) state.scores[p.id] = 0;
  dealTrufRound(state, rng);
  return state;
}

export function startNextTrufRound(state, rng = Math.random) {
  if (!state || state.phase !== 'roundEnd') return { ok: false, error: 'Putaran belum selesai.' };
  state.round += 1;
  dealTrufRound(state, rng);
  state.moveSeq += 1;
  return { ok: true };
}

export function resetTrufMatch(state, rng = Math.random) {
  if (!state || !Array.isArray(state.players)) throw new Error('State Truf tidak valid.');
  state.round = 1;
  for (const p of state.players) state.scores[p.id] = 0;
  state.log = [];
  dealTrufRound(state, rng);
  state.moveSeq += 1;
  return { ok: true };
}

export function compareTrufBids(cardA, cardB) {
  const valA = bidValueOfCard(cardA);
  const valB = bidValueOfCard(cardB);
  if (valA !== valB) return valA - valB;
  return SUIT_PRIORITY[cardSuit(cardA)] - SUIT_PRIORITY[cardSuit(cardB)];
}

export function placeTrufBid(state, playerId, card) {
  if (!state || state.phase !== 'bidding') return { ok: false, error: 'Fase bid sudah selesai.' };
  if (!playerById(state, playerId)) return { ok: false, error: 'Pemain tidak ditemukan.' };
  if (state.bidCards[playerId] !== null) return { ok: false, error: 'Kamu sudah memilih kartu bid.' };
  const hand = state.hands[playerId] || [];
  if (!hand.includes(card)) return { ok: false, error: 'Kartu bid harus dari tanganmu.' };

  state.bidCards[playerId] = card;
  state.bids[playerId] = bidValueOfCard(card);
  state.moveSeq += 1;
  pushLog(state, { type: 'bidPlaced', playerId });

  const allReady = state.players.every((p) => state.bidCards[p.id] !== null);
  if (!allReady) {
    return { ok: true, revealed: false };
  }
  return revealTrufBids(state);
}

function revealTrufBids(state) {
  let winner = state.players[0];
  for (let i = 1; i < state.players.length; i++) {
    const candidate = state.players[i];
    if (compareTrufBids(state.bidCards[candidate.id], state.bidCards[winner.id]) > 0) {
      winner = candidate;
    }
  }

  state.bidWinnerId = winner.id;
  state.trufSuit = cardSuit(state.bidCards[winner.id]);
  state.revealedBids = state.players.map((p) => ({
    playerId: p.id,
    card: state.bidCards[p.id],
    value: state.bids[p.id],
    isWinner: p.id === winner.id,
  }));
  state.phase = 'playing';
  state.trickNumber = 1;
  state.turn = winner.id;
  state.trick = [];
  pushLog(state, {
    type: 'bidReveal',
    bidWinnerId: state.bidWinnerId,
    trufSuit: state.trufSuit,
    bids: state.revealedBids.map((b) => ({ playerId: b.playerId, card: b.card, value: b.value })),
  });

  return {
    ok: true,
    revealed: true,
    bidWinnerId: state.bidWinnerId,
    trufSuit: state.trufSuit,
  };
}

export function legalTrufCards(state, playerId) {
  if (!state || state.phase !== 'playing' || state.turn !== playerId) return [];
  const hand = state.hands[playerId] || [];
  if (!hand.length) return [];
  if (!state.trick.length) return hand.slice();
  const leadSuit = cardSuit(state.trick[0].card);
  const sameSuit = hand.filter((c) => cardSuit(c) === leadSuit);
  return sameSuit.length > 0 ? sameSuit : hand.slice();
}

export function resolveTrickWinner(trick, trufSuit) {
  if (!Array.isArray(trick) || !trick.length) return null;
  const leadSuit = cardSuit(trick[0].card);
  let best = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const play = trick[i];
    const bestIsTruf = cardSuit(best.card) === trufSuit;
    const playIsTruf = cardSuit(play.card) === trufSuit;
    if (playIsTruf && !bestIsTruf) {
      best = play;
      continue;
    }
    if (playIsTruf && bestIsTruf) {
      if (cardRank(play.card) > cardRank(best.card)) best = play;
      continue;
    }
    if (!bestIsTruf && cardSuit(play.card) === leadSuit && cardRank(play.card) > cardRank(best.card)) {
      best = play;
    }
  }
  return best.playerId;
}

export function scoreTrufRound(bid, won) {
  if (won === bid) return 10 + bid * 2;
  return -Math.abs(won - bid);
}

export function playTrufCard(state, playerId, card) {
  if (!state || state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang dalam fase trik.' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu.' };
  const legal = legalTrufCards(state, playerId);
  if (!legal.includes(card)) {
    const leadSuit = state.trick.length ? cardSuit(state.trick[0].card) : null;
    if (leadSuit && (state.hands[playerId] || []).some((c) => cardSuit(c) === leadSuit)) {
      return { ok: false, error: `Wajib mengikuti kembang pembuka (${SUIT_NAMES[leadSuit]} ${SUIT_SYMBOLS[leadSuit]}).` };
    }
    return { ok: false, error: 'Kartu tidak valid.' };
  }

  const hand = state.hands[playerId];
  hand.splice(hand.indexOf(card), 1);

  const isLead = state.trick.length === 0;
  const leadSuit = isLead ? cardSuit(card) : cardSuit(state.trick[0].card);
  const isTrumpCut = !isLead && cardSuit(card) === state.trufSuit && leadSuit !== state.trufSuit;

  state.trick.push({ playerId, card });
  state.moveSeq += 1;
  pushLog(state, { type: 'play', playerId, card, trumpCut: isTrumpCut });

  if (state.trick.length < state.players.length) {
    state.turn = nextPlayerId(state, playerId);
    return { ok: true, trickComplete: false, trumpCut: isTrumpCut };
  }

  return completeTrufTrick(state, isTrumpCut);
}

function completeTrufTrick(state, trumpCut = false) {
  const leadSuit = state.trick.length ? cardSuit(state.trick[0].card) : null;
  const winnerId = resolveTrickWinner(state.trick, state.trufSuit);
  const winningPlay = state.trick.find((p) => p.playerId === winnerId);
  state.tricksWon[winnerId] = (state.tricksWon[winnerId] || 0) + 1;
  state.lastTrick = {
    trickNumber: state.trickNumber,
    leadSuit,
    winnerId,
    plays: state.trick.slice(),
  };
  pushLog(state, {
    type: 'trickWin',
    winnerId,
    trickNumber: state.trickNumber,
    card: winningPlay ? winningPlay.card : null,
  });
  state.trick = [];

  if (state.trickNumber >= TRUF_HAND_SIZE) {
    const rows = state.players.map((p) => {
      const bid = state.bids[p.id] || 0;
      const won = state.tricksWon[p.id] || 0;
      const delta = scoreTrufRound(bid, won);
      state.scores[p.id] = (state.scores[p.id] || 0) + delta;
      return {
        playerId: p.id,
        bid,
        won,
        exact: won === bid,
        delta,
        total: state.scores[p.id],
      };
    });
    const reached = rows.filter((r) => r.total >= state.target);
    let gameWinnerId = null;
    if (reached.length > 0) {
      const sorted = rows.slice().sort((a, b) => {
        if (b.total !== a.total) return b.total - a.total;
        if (b.delta !== a.delta) return b.delta - a.delta;
        return Number(b.exact) - Number(a.exact);
      });
      gameWinnerId = sorted[0].playerId;
      state.phase = 'gameEnd';
    } else {
      state.phase = 'roundEnd';
    }
    state.turn = null;
    state.lastRound = {
      round: state.round,
      trufSuit: state.trufSuit,
      bidWinnerId: state.bidWinnerId,
      winnerId: gameWinnerId,
      rows,
    };
    pushLog(state, { type: 'roundEnd', round: state.round, winnerId: gameWinnerId });
    return { ok: true, trickComplete: true, winnerId, roundComplete: true, gameEnd: state.phase === 'gameEnd', trumpCut };
  }

  state.trickNumber += 1;
  state.turn = winnerId;
  return { ok: true, trickComplete: true, winnerId, roundComplete: false, trumpCut };
}

export function removeTrufPlayer(state, playerId) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State Truf tidak valid.' };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const wasTurn = state.turn === playerId;
  const [removed] = state.players.splice(index, 1);
  delete state.scores[playerId];
  delete state.hands[playerId];
  delete state.bidCards[playerId];
  delete state.bids[playerId];
  delete state.tricksWon[playerId];
  if (Array.isArray(state.revealedBids)) {
    state.revealedBids = state.revealedBids.filter((b) => b.playerId !== playerId);
  }
  if (state.lastTrick) {
    if (state.lastTrick.winnerId === playerId) state.lastTrick = null;
    else if (Array.isArray(state.lastTrick.plays)) {
      state.lastTrick = { ...state.lastTrick, plays: state.lastTrick.plays.filter((play) => play.playerId !== playerId) };
    }
  }
  if (state.bidWinnerId === playerId) state.bidWinnerId = null;
  if (wasTurn && state.phase === 'bidding') state.turn = null;
  state.moveSeq += 1;
  pushLog(state, { type: 'playerRemoved', playerId });
  let roundEnded = false;
  if (state.phase === 'bidding' && state.players.length
      && state.players.every((p) => state.bidCards[p.id] !== null)) {
    revealTrufBids(state);
  } else if (state.phase === 'playing' && state.players.length) {
    state.trick = (state.trick || []).filter((play) => play.playerId !== playerId);
    if (state.trick.length >= state.players.length) {
      const result = completeTrufTrick(state, false);
      roundEnded = !!result.roundComplete;
    } else if (wasTurn) {
      state.turn = state.players[index % state.players.length].id;
    }
  }
  return { ok: true, removed, roundEnded, gameEnded: state.phase === 'gameEnd' };
}

export function trufViewForPlayer(state, playerId, metaInfo = {}) {
  const connected = (metaInfo && metaInfo.connected) || {};
  const extra = (metaInfo && metaInfo.extra) || {};
  const legal = legalTrufCards(state, playerId);
  return {
    phase: state.phase,
    round: state.round,
    target: state.target,
    turn: state.turn,
    trufSuit: state.trufSuit,
    bidWinnerId: state.bidWinnerId,
    revealedBids: state.revealedBids ? state.revealedBids.slice() : null,
    myBidCard: state.bidCards[playerId] || null,
    myBid: state.bids[playerId] ?? null,
    trickNumber: state.trickNumber,
    trick: state.trick.slice(),
    lastTrick: state.lastTrick,
    moveSeq: state.moveSeq,
    hand: (state.hands[playerId] || []).slice(),
    legalCards: legal,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      cardCount: (state.hands[p.id] || []).length,
      hasBid: state.bidCards[p.id] !== null,
      bid: state.phase === 'bidding' && p.id !== playerId ? null : state.bids[p.id],
      tricksWon: state.tricksWon[p.id] || 0,
      score: state.scores[p.id] || 0,
      connected: connected[p.id] !== false,
    })),
    lastRound: state.lastRound,
    log: state.log.slice(),
    myId: playerId,
    ...extra,
  };
}

export { SUITS, SUIT_SYMBOLS, SUIT_NAMES };
