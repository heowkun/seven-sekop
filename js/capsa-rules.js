import { makeDeck, shuffle, cardRank, cardSuit, rankLabel, SUIT_SYMBOLS } from './rules.js';

export const CAPSA_MIN_PLAYERS = 2;
export const CAPSA_MAX_PLAYERS = 4;
export const CAPSA_MIN_TARGET = 30;
export const CAPSA_MAX_TARGET = 500;
export const CAPSA_DEFAULT_TARGET = 100;
export const CAPSA_HAND_SIZE = 13;

const SUIT_ORDER = { D: 0, C: 1, H: 2, S: 3 };
const LOG_LIMIT = 80;

export const CAPSA_COMBO_META = {
  single: { label: 'Single', speech: 'Single', tier: 0 },
  pair: { label: 'Pair', speech: 'Pair', tier: 0 },
  triple: { label: 'Triple', speech: 'Triple', tier: 0 },
  straight: { label: 'Straight', speech: 'Straight', tier: 1 },
  flush: { label: 'Flush', speech: 'Flush', tier: 2 },
  fullHouse: { label: 'Full House', speech: 'Full House', tier: 3 },
  fourOfAKind: { label: 'Four of a Kind', speech: 'Four of a Kind', tier: 4 },
  straightFlush: { label: 'Straight Flush', speech: 'Straight Flush', tier: 5 },
  royalFlush: { label: 'Royal Flush', speech: 'Royal Flush', tier: 5 },
};

export function clampCapsaTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = CAPSA_DEFAULT_TARGET;
  n = Math.round(n);
  if (n < CAPSA_MIN_TARGET) n = CAPSA_MIN_TARGET;
  if (n > CAPSA_MAX_TARGET) n = CAPSA_MAX_TARGET;
  return n;
}

// Urutan angka Capsa Banting: 3 (0) < 4 (1) < ... < 10 (7) < J (8) < Q (9) < K (10) < A (11) < 2 (12)
export function capsaRank(card) {
  const r = cardRank(card);
  if (r === 2) return 12;
  if (r === 14) return 11;
  return r - 3;
}

// Urutan kembang Capsa Banting: Wajik (D) < Keriting (C) < Hati (H) < Sekop (S)
export function capsaSuit(card) {
  const s = SUIT_ORDER[cardSuit(card)];
  return s === undefined ? 0 : s;
}

export function capsaCardPower(card) {
  return capsaRank(card) * 4 + capsaSuit(card);
}

export function sortCapsaCards(cards) {
  return (cards || []).slice().sort((a, b) => capsaCardPower(a) - capsaCardPower(b));
}

export function capsaCardText(card) {
  return `${rankLabel(cardRank(card))}${SUIT_SYMBOLS[cardSuit(card)]}`;
}

export function penaltyMultiplier(cardCount) {
  if (cardCount <= 0) return 0;
  if (cardCount >= 13) return 4;
  if (cardCount >= 10) return 3;
  if (cardCount >= 8) return 2;
  return 1;
}

export function capsaPenalty(cardCount) {
  return cardCount * penaltyMultiplier(cardCount);
}

function detectStraight(cards) {
  // Urutan angka normal 2..14 tanpa duplikat
  const items = cards.map((card) => ({ card, r: cardRank(card), p: capsaCardPower(card) }));
  const ranks = items.map((x) => x.r).sort((a, b) => a - b);
  for (let i = 1; i < ranks.length; i += 1) {
    if (ranks[i] === ranks[i - 1]) return null;
  }
  const rankKey = ranks.join(',');
  // A-2-3-4-5 (seqRank 4, kartu penentu = 5)
  if (rankKey === '2,3,4,5,14') {
    const high = items.find((x) => x.r === 5);
    return { seqRank: 4, highSuit: capsaSuit(high.card), highCard: high.card, isRoyal: false };
  }
  // 2-3-4-5-6 (seqRank 5, kartu penentu = 6)
  if (rankKey === '2,3,4,5,6') {
    const high = items.find((x) => x.r === 6);
    return { seqRank: 5, highSuit: capsaSuit(high.card), highCard: high.card, isRoyal: false };
  }
  // 3-4-5-6-7 sampai 10-J-Q-K-A
  let consecutive = true;
  for (let i = 1; i < ranks.length; i += 1) {
    if (ranks[i] !== ranks[i - 1] + 1) {
      consecutive = false;
      break;
    }
  }
  if (!consecutive) return null;
  const maxR = ranks[4];
  const high = items.find((x) => x.r === maxR);
  return {
    seqRank: maxR,
    highSuit: capsaSuit(high.card),
    highCard: high.card,
    isRoyal: rankKey === '10,11,12,13,14',
  };
}

function countByCapsaRank(cards) {
  const map = new Map();
  for (const card of cards) {
    const r = capsaRank(card);
    if (!map.has(r)) map.set(r, []);
    map.get(r).push(card);
  }
  return map;
}

export function classifyCapsaHand(cards) {
  if (!Array.isArray(cards) || !cards.length) return null;
  if (new Set(cards).size !== cards.length) return null;
  const sorted = sortCapsaCards(cards);
  const n = sorted.length;

  if (n === 1) {
    return {
      type: 'single',
      ...CAPSA_COMBO_META.single,
      size: 1,
      key: capsaCardPower(sorted[0]),
      cards: sorted,
    };
  }
  if (n === 2) {
    if (capsaRank(sorted[0]) !== capsaRank(sorted[1])) return null;
    return {
      type: 'pair',
      ...CAPSA_COMBO_META.pair,
      size: 2,
      key: capsaCardPower(sorted[1]),
      cards: sorted,
    };
  }
  if (n === 3) {
    const r0 = capsaRank(sorted[0]);
    if (capsaRank(sorted[1]) !== r0 || capsaRank(sorted[2]) !== r0) return null;
    return {
      type: 'triple',
      ...CAPSA_COMBO_META.triple,
      size: 3,
      key: capsaCardPower(sorted[2]),
      cards: sorted,
    };
  }
  if (n !== 5) return null;

  const isFlush = sorted.every((c) => cardSuit(c) === cardSuit(sorted[0]));
  const straight = detectStraight(sorted);
  if (straight && isFlush) {
    const type = straight.isRoyal ? 'royalFlush' : 'straightFlush';
    return {
      type,
      ...CAPSA_COMBO_META[type],
      size: 5,
      key: straight.seqRank * 4 + straight.highSuit,
      cards: sorted,
    };
  }

  const groups = Array.from(countByCapsaRank(sorted).values()).sort((a, b) => b.length - a.length);
  if (groups[0].length === 4) {
    const quadMax = Math.max(...groups[0].map(capsaCardPower));
    return {
      type: 'fourOfAKind',
      ...CAPSA_COMBO_META.fourOfAKind,
      size: 5,
      key: quadMax,
      cards: sorted,
    };
  }
  if (groups[0].length === 3 && groups[1] && groups[1].length === 2) {
    const tripleMax = Math.max(...groups[0].map(capsaCardPower));
    return {
      type: 'fullHouse',
      ...CAPSA_COMBO_META.fullHouse,
      size: 5,
      key: tripleMax,
      cards: sorted,
    };
  }
  if (isFlush) {
    return {
      type: 'flush',
      ...CAPSA_COMBO_META.flush,
      size: 5,
      key: capsaCardPower(sorted[4]),
      cards: sorted,
    };
  }
  if (straight) {
    return {
      type: 'straight',
      ...CAPSA_COMBO_META.straight,
      size: 5,
      key: straight.seqRank * 4 + straight.highSuit,
      cards: sorted,
    };
  }
  return null;
}

export function canBeatCapsa(play, tablePlay) {
  if (!play) return false;
  if (!tablePlay) return true;
  if (play.size !== tablePlay.size) return false;
  if (play.size < 5) return play.key > tablePlay.key;
  if (play.tier !== tablePlay.tier) return play.tier > tablePlay.tier;
  return play.key > tablePlay.key;
}

function bumpSeq(state) {
  state.moveSeq = (state.moveSeq || 0) + 1;
}

function pushLog(state, entry) {
  state.log.push({ seq: state.moveSeq || 0, ...entry });
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function findNextPlayer(state, playerId) {
  const order = state.players;
  const idx = order.findIndex((p) => p.id === playerId);
  if (idx < 0) return order[0] ? order[0].id : null;
  return order[(idx + 1) % order.length].id;
}

function findOpeningHolder(state) {
  if (state.players.some((p) => state.hands[p.id].includes('D3'))) {
    const holder = state.players.find((p) => state.hands[p.id].includes('D3'));
    return { playerId: holder.id, card: 'D3' };
  }
  let best = null;
  for (const p of state.players) {
    for (const card of state.hands[p.id]) {
      const power = capsaCardPower(card);
      if (!best || power < best.power) best = { playerId: p.id, card, power };
    }
  }
  return { playerId: best.playerId, card: best.card };
}

function dealNewRound(state, rng) {
  const deck = shuffle(makeDeck(), rng);
  state.hands = {};
  state.lastPlayedBy = {};
  state.tablePlay = null;
  state.passCount = 0;
  state.passed = [];
  state.lastRound = null;
  state.mustIncludeOpening = true;
  state.dealSeq = (state.dealSeq || 0) + 1;
  bumpSeq(state);

  state.players.forEach((p, idx) => {
    const slice = deck.slice(idx * CAPSA_HAND_SIZE, (idx + 1) * CAPSA_HAND_SIZE);
    state.hands[p.id] = sortCapsaCards(slice);
    state.lastPlayedBy[p.id] = null;
  });

  const opening = findOpeningHolder(state);
  state.openingCard = opening.card;
  state.turn = opening.playerId;
  state.starterId = opening.playerId;
  pushLog(state, {
    type: 'round',
    round: state.round,
    starterId: opening.playerId,
    openingCard: opening.card,
    target: state.target,
  });
}

export function createCapsaMatch(players, target = CAPSA_DEFAULT_TARGET, rng = Math.random) {
  if (!Array.isArray(players) || players.length < CAPSA_MIN_PLAYERS || players.length > CAPSA_MAX_PLAYERS) {
    throw new Error('Capsa membutuhkan 2–4 pemain.');
  }
  const state = {
    players: players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, score: 0 })),
    target: clampCapsaTarget(target),
    round: 1,
    phase: 'playing',
    turn: null,
    starterId: null,
    openingCard: 'D3',
    mustIncludeOpening: true,
    hands: {},
    tablePlay: null,
    passCount: 0,
    passed: [],
    lastPlayedBy: {},
    lastRound: null,
    log: [],
    moveSeq: 0,
    dealSeq: 0,
  };
  dealNewRound(state, rng);
  return state;
}

function finishRound(state, winnerId) {
  const rows = [];
  let winnerBonus = 0;
  for (const p of state.players) {
    const rem = (state.hands[p.id] || []).slice();
    const mult = penaltyMultiplier(rem.length);
    const penalty = p.id === winnerId ? 0 : rem.length * mult;
    winnerBonus += penalty;
    rows.push({
      playerId: p.id,
      name: p.name,
      cardsLeft: rem.length,
      remainingCards: rem,
      multiplier: mult,
      penalty,
      delta: p.id === winnerId ? 0 : -penalty,
      isWinner: p.id === winnerId,
      totalScore: p.score,
    });
  }
  const winnerPlayer = state.players.find((p) => p.id === winnerId);
  if (winnerPlayer) winnerPlayer.score += winnerBonus;
  const winnerRow = rows.find((r) => r.playerId === winnerId);
  if (winnerRow) {
    winnerRow.delta = winnerBonus;
    winnerRow.totalScore = winnerPlayer.score;
  }

  let phase = 'roundEnd';
  let championId = null;
  let championTotal = null;
  const reached = state.players.filter((p) => p.score >= state.target);
  if (reached.length) {
    const order = state.players.map((p) => p.id);
    const ranked = reached.slice().sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.id === winnerId) return -1;
      if (b.id === winnerId) return 1;
      return order.indexOf(a.id) - order.indexOf(b.id);
    });
    championId = ranked[0].id;
    championTotal = ranked[0].score;
    phase = 'gameEnd';
  }
  state.phase = phase;
  state.turn = null;
  state.lastRound = {
    round: state.round,
    winnerId,
    winnerBonus,
    rows,
    championId,
    championTotal,
  };
  pushLog(state, {
    type: 'roundEnd',
    round: state.round,
    winnerId,
    winnerBonus,
    championId,
  });
}

function playCards(state, playerId, rawCards) {
  if (!Array.isArray(rawCards) || !rawCards.length) {
    return { ok: false, error: 'Pilih kartu yang ingin dikeluarkan.' };
  }
  const hand = state.hands[playerId] || [];
  if (new Set(rawCards).size !== rawCards.length) {
    return { ok: false, error: 'Ada kartu duplikat dalam pilihan.' };
  }
  for (const card of rawCards) {
    if (!hand.includes(card)) {
      return { ok: false, error: 'Kartu tidak ada di tanganmu.' };
    }
  }
  const combo = classifyCapsaHand(rawCards);
  if (!combo) {
    return { ok: false, error: 'Kombinasi kartu tidak sah.' };
  }
  if (state.mustIncludeOpening && !combo.cards.includes(state.openingCard)) {
    return { ok: false, error: `Langkah pertama wajib menyertakan ${capsaCardText(state.openingCard)}.` };
  }
  const tableCombo = state.tablePlay ? state.tablePlay.combo : null;
  if (!canBeatCapsa(combo, tableCombo)) {
    if (tableCombo && combo.size !== tableCombo.size) {
      return { ok: false, error: `Harus mengeluarkan kombinasi ${tableCombo.size} kartu.` };
    }
    return { ok: false, error: `Kartu harus lebih tinggi dari ${tableCombo ? tableCombo.label : 'meja'}.` };
  }

  state.hands[playerId] = hand.filter((c) => !combo.cards.includes(c));
  state.mustIncludeOpening = false;
  state.tablePlay = { playerId, cards: combo.cards.slice(), combo };
  state.lastPlayedBy[playerId] = { cards: combo.cards.slice(), combo, type: 'play' };
  state.passCount = 0;
  state.passed = [];
  bumpSeq(state);
  pushLog(state, {
    type: 'play',
    playerId,
    cards: combo.cards.slice(),
    comboType: combo.type,
    label: combo.label,
    speech: combo.speech,
    size: combo.size,
  });

  if (state.hands[playerId].length === 0) {
    finishRound(state, playerId);
    return { ok: true, type: 'play', combo, roundEnded: true };
  }
  state.turn = findNextPlayer(state, playerId);
  return { ok: true, type: 'play', combo, roundEnded: false };
}

function passTurn(state, playerId) {
  if (!state.tablePlay) {
    return { ok: false, error: 'Kamu memimpin giliran — harus mengeluarkan kartu.' };
  }
  if (state.mustIncludeOpening) {
    return { ok: false, error: `Langkah pertama wajib menyertakan ${capsaCardText(state.openingCard)}.` };
  }
  state.passCount += 1;
  if (!state.passed.includes(playerId)) state.passed.push(playerId);
  state.lastPlayedBy[playerId] = { type: 'pass', cards: [], combo: null };
  bumpSeq(state);
  pushLog(state, { type: 'pass', playerId, speech: 'Pass' });

  if (state.passCount >= state.players.length - 1) {
    const leaderId = state.tablePlay.playerId;
    state.tablePlay = null;
    state.passCount = 0;
    state.passed = [];
    state.turn = leaderId;
    pushLog(state, { type: 'trickClear', leaderId });
    return { ok: true, type: 'pass', trickCleared: true, leaderId };
  }
  state.turn = findNextPlayer(state, playerId);
  return { ok: true, type: 'pass', trickCleared: false };
}

export function capsaAction(state, playerId, action) {
  if (!state || !action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid.' };
  if (state.phase !== 'playing') return { ok: false, error: 'Putaran tidak sedang berjalan.' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu.' };
  if (!state.hands[playerId]) return { ok: false, error: 'Pemain tidak ditemukan.' };
  if (action.type === 'play') return playCards(state, playerId, action.cards);
  if (action.type === 'pass') return passTurn(state, playerId);
  return { ok: false, error: 'Aksi tidak dikenal.' };
}

export function nextCapsaRound(state, rng = Math.random) {
  if (state.phase !== 'roundEnd') return { ok: false, error: 'Putaran belum selesai.' };
  state.round += 1;
  state.phase = 'playing';
  dealNewRound(state, rng);
  return { ok: true };
}

export function resetCapsaMatch(state, rng = Math.random) {
  for (const p of state.players) p.score = 0;
  state.round = 1;
  state.phase = 'playing';
  state.lastRound = null;
  state.log = [];
  dealNewRound(state, rng);
  return { ok: true };
}

// Kick di tengah permainan: pemain langsung keluar tanpa bot pengganti.
// Kartu mejanya ikut dibersihkan bila dia pemimpin trik, dan giliran
// diteruskan agar trik tidak macet menunggu pemain yang sudah keluar.
export function removeCapsaPlayer(state, playerId) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State Capsa tidak valid.' };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const wasTurn = state.turn === playerId;
  const wasLeader = !!(state.tablePlay && state.tablePlay.playerId === playerId);
  const wasStarter = state.starterId === playerId;
  const [removed] = state.players.splice(index, 1);
  delete state.hands[playerId];
  delete state.lastPlayedBy[playerId];
  state.passed = (state.passed || []).filter((id) => id !== playerId);
  state.passCount = state.passed.length;
  bumpSeq(state);
  pushLog(state, { type: 'playerRemoved', playerId });
  if (state.phase === 'playing' && state.players.length) {
    const nextAfterRemoved = state.players[index % state.players.length].id;
    if (state.mustIncludeOpening && wasStarter) {
      // Kartu pembuka ikut keluar bersama pemainnya; kewajiban opening gugur.
      state.mustIncludeOpening = false;
      state.tablePlay = null;
      state.passed = [];
      state.passCount = 0;
      state.turn = nextAfterRemoved;
    } else if (wasLeader) {
      state.tablePlay = null;
      state.passed = [];
      state.passCount = 0;
      if (wasTurn || !state.players.some((p) => p.id === state.turn)) state.turn = nextAfterRemoved;
    } else {
      if (wasTurn) state.turn = nextAfterRemoved;
      if (state.tablePlay && state.passCount >= state.players.length - 1) {
        const leaderId = state.tablePlay.playerId;
        state.tablePlay = null;
        state.passed = [];
        state.passCount = 0;
        state.turn = leaderId;
        pushLog(state, { type: 'trickClear', leaderId });
      }
    }
    if (wasStarter) state.starterId = state.turn;
  }
  return { ok: true, removed, roundEnded: false, gameEnded: state.phase === 'gameEnd' };
}

// Kumpulan kombinasi 1/2/3/5 kartu sah untuk bot & hint
export function listCapsaCombos(cards, { sizes = [1, 2, 3, 5], requireCard = null, limitPerRank = 3 } = {}) {
  const sorted = sortCapsaCards(cards);
  const byRank = countByCapsaRank(sorted);
  const bySuit = new Map();
  for (const c of sorted) {
    const s = cardSuit(c);
    if (!bySuit.has(s)) bySuit.set(s, []);
    bySuit.get(s).push(c);
  }
  const seen = new Set();
  const out = [];
  const push = (comboCards) => {
    if (requireCard && !comboCards.includes(requireCard)) return;
    const key = comboCards.slice().sort().join('|');
    if (seen.has(key)) return;
    const combo = classifyCapsaHand(comboCards);
    if (!combo) return;
    seen.add(key);
    out.push(combo);
  };

  if (sizes.includes(1)) {
    for (const c of sorted) push([c]);
  }
  if (sizes.includes(2)) {
    for (const grp of byRank.values()) {
      if (grp.length < 2) continue;
      for (let i = 0; i < grp.length; i += 1) {
        for (let j = i + 1; j < grp.length; j += 1) {
          push([grp[i], grp[j]]);
        }
      }
    }
  }
  if (sizes.includes(3)) {
    for (const grp of byRank.values()) {
      if (grp.length < 3) continue;
      for (let i = 0; i < grp.length; i += 1) {
        for (let j = i + 1; j < grp.length; j += 1) {
          for (let k = j + 1; k < grp.length; k += 1) {
            push([grp[i], grp[j], grp[k]]);
          }
        }
      }
    }
  }
  if (sizes.includes(5) && sorted.length >= 5) {
    // 1. Straight (normal, A-2-3-4-5, 2-3-4-5-6)
    const normalMap = new Map();
    for (const c of sorted) {
      const r = cardRank(c);
      if (!normalMap.has(r)) normalMap.set(r, []);
      normalMap.get(r).push(c);
    }
    const seqs = [
      [14, 2, 3, 4, 5],
      [2, 3, 4, 5, 6],
    ];
    for (let start = 3; start <= 10; start += 1) {
      seqs.push([start, start + 1, start + 2, start + 3, start + 4]);
    }
    for (const seq of seqs) {
      if (!seq.every((r) => normalMap.has(r))) continue;
      const lists = seq.map((r) => normalMap.get(r).slice(0, limitPerRank));
      // Ambil kombinasi termasuk kartu dengan kembang sama lebih dulu untuk straight flush
      const build = (idx, acc) => {
        if (idx === 5) {
          push(acc);
          return;
        }
        for (const c of lists[idx]) build(idx + 1, [...acc, c]);
      };
      build(0, []);
    }

    // 2. Flush
    for (const grp of bySuit.values()) {
      if (grp.length < 5) continue;
      const n = grp.length;
      const cap = Math.min(n, 8);
      const pick = grp.slice(0, cap);
      // selalu sertakan kartu tertinggi untuk flush kuat
      if (n > cap) pick[pick.length - 1] = grp[n - 1];
      for (let a = 0; a < pick.length - 4; a += 1) {
        for (let b = a + 1; b < pick.length - 3; b += 1) {
          for (let c = b + 1; c < pick.length - 2; c += 1) {
            for (let d = c + 1; d < pick.length - 1; d += 1) {
              for (let e = d + 1; e < pick.length; e += 1) {
                push([pick[a], pick[b], pick[c], pick[d], pick[e]]);
              }
            }
          }
        }
      }
    }

    // 3. Full House
    const triples = Array.from(byRank.values()).filter((g) => g.length >= 3);
    const pairs = Array.from(byRank.values()).filter((g) => g.length >= 2);
    for (const t of triples) {
      const tr = capsaRank(t[0]);
      for (const p of pairs) {
        if (capsaRank(p[0]) === tr) continue;
        push([t[0], t[1], t[2], p[0], p[1]]);
      }
    }

    // 4. Four of a Kind
    const quads = Array.from(byRank.values()).filter((g) => g.length === 4);
    for (const q of quads) {
      const qr = capsaRank(q[0]);
      const kicker = sorted.find((c) => capsaRank(c) !== qr);
      if (kicker) push([q[0], q[1], q[2], q[3], kicker]);
    }
  }
  return out;
}

export function capsaView(state, playerId, meta = {}) {
  const connected = meta.connected || null;
  const revealed = state.phase !== 'playing';
  const myCards = sortCapsaCards(state.hands[playerId] || []);
  const tableCombo = state.tablePlay ? state.tablePlay.combo : null;
  const myTurn = state.phase === 'playing' && state.turn === playerId;
  return {
    phase: state.phase,
    round: state.round,
    target: state.target,
    turn: state.turn,
    myId: playerId,
    dealId: state.dealSeq,
    moveSeq: state.moveSeq || 0,
    openingCard: state.openingCard,
    mustIncludeOpening: !!state.mustIncludeOpening,
    myCards,
    canAct: myTurn,
    canPass: myTurn && !!state.tablePlay && !state.mustIncludeOpening,
    tablePlay: state.tablePlay
      ? {
          playerId: state.tablePlay.playerId,
          cards: state.tablePlay.cards.slice(),
          combo: {
            type: tableCombo.type,
            label: tableCombo.label,
            speech: tableCombo.speech,
            size: tableCombo.size,
            tier: tableCombo.tier,
            key: tableCombo.key,
          },
        }
      : null,
    passed: state.passed.slice(),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      score: p.score,
      cardCount: (state.hands[p.id] || []).length,
      isTurn: state.phase === 'playing' && state.turn === p.id,
      hasPassed: state.passed.includes(p.id),
      isLeader: !!state.tablePlay && state.tablePlay.playerId === p.id,
      lastPlayed: state.lastPlayedBy[p.id] || null,
      connected: connected ? connected[p.id] !== false : true,
      remainingCards: revealed ? (state.hands[p.id] || []).slice() : null,
    })),
    lastRound: state.lastRound,
    log: state.log.slice(-40),
    ...(meta.extra || {}),
  };
}
