export const COLORS = ['R', 'Y', 'G', 'B'];
export const COLOR_NAMES = { R: 'Merah', Y: 'Kuning', G: 'Hijau', B: 'Biru' };
export const COLOR_SYMBOLS = { R: '●', Y: '●', G: '●', B: '●' };
export const UNO_RULESETS = ['classic', 'noMercy'];
export const MERCY_LIMIT = 25;
export const MERCY_BONUS = 250;

export function normalizeUnoRuleset(value) {
  return value === 'noMercy' ? 'noMercy' : 'classic';
}

const ACTION_VALUES = ['X', 'V', '+2'];
const NO_MERCY_ACTION_VALUES = ['X', 'V', '+2', 'D'];
const NO_MERCY_EXTRA_VALUES = ['+4', 'E'];
const WILD_CODES = ['W', 'W+4', 'WR4', 'W+6', 'W+10', 'WRO'];

export function makeUnoDeck(ruleset = 'classic') {
  const deck = [];
  if (ruleset === 'noMercy') {
    for (const color of COLORS) {
      for (let n = 0; n <= 9; n++) deck.push(color + n, color + n);
      for (const v of NO_MERCY_ACTION_VALUES) deck.push(color + v, color + v, color + v);
      for (const v of NO_MERCY_EXTRA_VALUES) deck.push(color + v, color + v);
    }
    for (let i = 0; i < 8; i++) deck.push('WR4', 'WRO');
    for (let i = 0; i < 4; i++) deck.push('W+6', 'W+10');
    return deck;
  }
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
  return WILD_CODES.includes(card);
}

export function cardColor(card) {
  return isWild(card) ? 'W' : card[0];
}

export function cardValue(card) {
  if (!isWild(card)) return card.slice(1);
  if (card === 'W') return 'W';
  if (card === 'W+4' || card === 'WR4') return '+4';
  if (card === 'W+6') return '+6';
  if (card === 'W+10') return '+10';
  return 'W';
}

export function drawValue(card) {
  if (card === 'WR4') return 4;
  const match = /\+(\d+)$/.exec(card || '');
  return match ? Number(match[1]) : 0;
}

export function cardLabel(card) {
  if (isWild(card)) {
    if (card === 'W') return 'Wild';
    if (card === 'W+4') return '+4';
    if (card === 'WR4') return '+4 Balik';
    if (card === 'W+6') return '+6';
    if (card === 'W+10') return '+10';
    return 'Warna Roulette';
  }
  const value = card.slice(1);
  if (value === 'X') return 'Skip';
  if (value === 'V') return 'Putar';
  if (value === 'D') return 'Buang Semua';
  if (value === 'E') return 'Lewati Semua';
  return value;
}

export function cardPoints(card) {
  if (isWild(card)) return 50;
  const value = card.slice(1);
  if (value === 'X' || value === 'V' || value === '+2' || value === '+4' || value === 'D' || value === 'E') return 20;
  return Number(value);
}

export function sortUnoHand(cards) {
  const colorOrder = { R: 0, Y: 1, G: 2, B: 3, W: 4 };
  const valOrder = (card) => {
    if (card === 'W') return 100;
    if (card === 'W+4') return 101;
    if (card === 'WR4') return 102;
    if (card === 'W+6') return 103;
    if (card === 'W+10') return 104;
    if (card === 'WRO') return 105;
    const v = card.slice(1);
    if (v === 'X') return 10;
    if (v === 'V') return 11;
    if (v === '+2') return 12;
    if (v === '+4') return 13;
    if (v === 'D') return 14;
    if (v === 'E') return 15;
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

export function isEliminated(state, playerId) {
  return !!(state && state.eliminated && state.eliminated[playerId]);
}

export function activePlayers(state) {
  return state.players.filter((p) => !isEliminated(state, p.id));
}

export function isPlayable(state, card) {
  if (isWild(card)) return true;
  if (card[0] === state.color) return true;
  const top = topCard(state);
  return !isWild(top) && cardValue(card) === cardValue(top);
}

function nextActiveId(state, fromId) {
  const n = state.players.length;
  const start = state.players.findIndex((p) => p.id === fromId);
  if (start < 0) return activePlayers(state)[0] ? activePlayers(state)[0].id : null;
  for (let step = 1; step <= n; step++) {
    const p = state.players[(((start + state.direction * step) % n) + n) % n];
    if (!isEliminated(state, p.id)) return p.id;
  }
  return activePlayers(state)[0] ? activePlayers(state)[0].id : null;
}

function pushLog(state, entry, limit = 80) {
  state.log.push(entry);
  if (state.log.length > limit) state.log.splice(0, state.log.length - limit);
}

function drawOne(state, rng) {
  if (state.deck.length === 0) {
    const top = state.discard.pop() || null;
    state.deck = shuffle(state.discard, rng);
    state.discard = top ? [top] : [];
    if (state.deck.length === 0) {
      state.deck = shuffle(makeUnoDeck(state.ruleset === 'noMercy' ? 'noMercy' : 'classic'), rng);
    }
  }
  return state.deck.pop() || null;
}

function drawCards(state, playerId, count, rng) {
  let drawn = 0;
  if (!state.hands[playerId]) state.hands[playerId] = [];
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
  if (isEliminated(state, playerId)) {
    delete state.unoCalled[playerId];
    state.unoPending = state.unoPending.filter((id) => id !== playerId);
    return;
  }
  const count = (state.hands[playerId] || []).length;
  if (count === 1) {
    if (!state.unoCalled[playerId] && !state.unoPending.includes(playerId)) state.unoPending.push(playerId);
  } else {
    state.unoCalled[playerId] = false;
    state.unoPending = state.unoPending.filter((id) => id !== playerId);
  }
}

function eliminateIfNeeded(state, playerId) {
  if (state.ruleset !== 'noMercy' || isEliminated(state, playerId)) return false;
  const hand = state.hands[playerId] || [];
  if (hand.length < MERCY_LIMIT) return false;
  if (!state.eliminated) state.eliminated = {};
  state.eliminated[playerId] = true;
  state.hands[playerId] = [];
  if (state.unoCalled) delete state.unoCalled[playerId];
  if (Array.isArray(state.unoPending)) state.unoPending = state.unoPending.filter((id) => id !== playerId);
  pushLog(state, { type: 'mercy', playerId, cards: hand.length });
  return true;
}

function settleMercy(state) {
  if (state.ruleset !== 'noMercy' || state.phase !== 'playing') return false;
  const active = activePlayers(state);
  if (active.length <= 1) {
    if (active.length === 1) finishRound(state, active[0].id);
    return true;
  }
  return false;
}

function rotateHands(state, playerId) {
  const active = activePlayers(state);
  const old = {};
  for (const p of active) old[p.id] = state.hands[p.id] || [];
  const rotated = {};
  for (const p of active) {
    const to = nextActiveId(state, p.id);
    if (to) rotated[to] = old[p.id];
  }
  for (const p of active) state.hands[p.id] = rotated[p.id] || [];
  pushLog(state, { type: 'passZero', playerId });
  for (const p of active) refreshUnoStatus(state, p.id);
}

function buildDeckForPlayers(ruleset, playerCount) {
  const base = makeUnoDeck(ruleset);
  const needed = playerCount * 7 + 12;
  const copies = Math.max(1, Math.ceil(needed / base.length));
  const full = [];
  for (let i = 0; i < copies; i++) full.push(...base);
  return full;
}

function dealRound(state, rng) {
  const full = shuffle(buildDeckForPlayers(state.ruleset === 'noMercy' ? 'noMercy' : 'classic', state.players.length), rng);
  state.hands = {};
  for (const p of state.players) state.hands[p.id] = [];
  state.discard = [];
  state.drawnCard = null;
  state.direction = 1;
  state.unoCalled = {};
  state.unoPending = [];
  state.eliminated = {};
  state.drawStack = null;
  const n = state.players.length;
  for (let r = 0; r < 7; r++) {
    for (let i = 0; i < n; i++) {
      const card = full.pop();
      if (card) state.hands[state.players[i].id].push(card);
    }
  }
  let top = null;
  if (state.ruleset === 'noMercy') {
    let idx = -1;
    for (let i = full.length - 1; i >= 0; i--) {
      if (/^[RYGB][12345689]$/.test(full[i])) {
        idx = i;
        break;
      }
    }
    if (idx < 0) {
      for (let i = full.length - 1; i >= 0; i--) {
        if (!isWild(full[i]) && /^[RYGB]/.test(full[i])) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) idx = full.length - 1;
    if (idx >= 0) top = full.splice(idx, 1)[0];
  } else {
    while (full.length > 0) {
      const candidate = full.pop();
      if (candidate === 'W+4') {
        full.unshift(candidate);
        continue;
      }
      top = candidate;
      break;
    }
  }
  if (!top) top = state.ruleset === 'noMercy' ? 'R1' : 'W';
  state.deck = full;
  state.discard = [top];
  state.color = isWild(top) ? COLORS[Math.floor(rng() * COLORS.length)] : cardColor(top);
  const starterId = state.nextStarter && state.players.some((p) => p.id === state.nextStarter)
    ? state.nextStarter
    : state.players[0].id;
  state.starterId = starterId;
  state.nextStarter = null;
  state.log = [{ type: 'round', round: state.round }];

  if (state.ruleset === 'noMercy') {
    state.turn = starterId;
    return;
  }

  const value = isWild(top) ? null : top.slice(1);
  if (value === 'X') {
    state.turn = nextActiveId(state, starterId);
  } else if (value === 'V') {
    state.direction = -1;
    state.turn = nextActiveId(state, starterId);
  } else if (value === '+2') {
    state.drawStack = { total: 2, last: 2 };
    state.turn = starterId;
  } else {
    state.turn = starterId;
  }
}

function finishRound(state, winnerId) {
  const eliminatedIds = state.players.filter((p) => isEliminated(state, p.id)).map((p) => p.id);
  const points = {};
  const handsRevealed = {};
  let gained = 0;
  for (const p of state.players) {
    if (p.id === winnerId) {
      handsRevealed[p.id] = sortUnoHand(state.hands[p.id] || []);
      points[p.id] = 0;
      continue;
    }
    if (isEliminated(state, p.id)) {
      handsRevealed[p.id] = [];
      points[p.id] = 0;
      continue;
    }
    const cards = sortUnoHand(state.hands[p.id] || []);
    handsRevealed[p.id] = cards;
    const pts = cards.reduce((sum, c) => sum + cardPoints(c), 0);
    points[p.id] = pts;
    gained += pts;
  }
  const bonus = state.ruleset === 'noMercy' ? eliminatedIds.length * MERCY_BONUS : 0;
  gained += bonus;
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
    eliminatedIds,
    bonus,
  };
  state.nextStarter = winnerId;
  state.turn = null;
  state.drawnCard = null;
  state.drawStack = null;
  state.phase = totals[winnerId] >= state.target ? 'gameEnd' : 'roundEnd';
  pushLog(state, { type: 'roundEnd', round: state.round, winnerId, gained, bonus });
  state.unoPending = [];
  state.unoCalled = {};
}

export function createUnoMatch(players, target = 500, rng = Math.random, ruleset = 'classic') {
  if (!Array.isArray(players) || players.length < 2) {
    throw new Error('Jumlah pemain minimal 2 orang');
  }
  const safeTarget = Number(target);
  if (!Number.isFinite(safeTarget) || safeTarget < 50 || safeTarget > 2000) {
    throw new Error('Target skor harus antara 50 dan 2000');
  }
  const safeRuleset = normalizeUnoRuleset(ruleset);
  const state = {
    ruleset: safeRuleset,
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
    drawStack: null,
    eliminated: {},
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

function buildPlayGroups(plays, ruleset = 'classic', hand = plays) {
  const noMercy = ruleset === 'noMercy';
  const plus = new Map();
  const numberValues = [];
  const wild = [];
  for (const card of plays) {
    if (isWild(card)) {
      wild.push(card);
      continue;
    }
    const dv = drawValue(card);
    if (dv > 0) {
      if (!plus.has(dv)) plus.set(dv, []);
      plus.get(dv).push(card);
      continue;
    }
    const value = card.slice(1);
    if (!/^[0-9]$/.test(value)) continue;
    if (noMercy && (value === '0' || value === '7')) continue;
    if (!numberValues.includes(value)) numberValues.push(value);
  }
  const groups = [];
  for (const [value, cards] of plus) {
    if (cards.length > 1) groups.push({ kind: 'plus', value, cards: cards.slice() });
  }
  for (const value of numberValues) {
    // Semua kartu angka sama di tangan ikut grup selama minimal satu kartu itu legal dimainkan.
    const cards = hand.filter((card) => !isWild(card) && card.slice(1) === value);
    if (cards.length > 1) groups.push({ kind: 'number', value: Number(value), cards });
  }
  if (wild.length > 1) groups.push({ kind: 'wild', value: 0, cards: wild.slice() });
  return groups;
}

export function legalMoves(state, playerId) {
  const none = { plays: [], groups: [], canDraw: false, canPass: false, canTake: false, takeTotal: 0 };
  if (state.phase !== 'playing' || state.turn !== playerId) return none;
  if (isEliminated(state, playerId)) return none;
  const hand = state.hands[playerId] || [];
  if (state.drawStack) {
    if (state.ruleset === 'noMercy') {
      const last = state.drawStack.last;
      const plays = hand.filter((card) => drawValue(card) > 0 && drawValue(card) >= last);
      return {
        plays,
        groups: buildPlayGroups(plays, state.ruleset),
        canDraw: false,
        canPass: false,
        canTake: true,
        takeTotal: state.drawStack.total,
      };
    }
    return {
      plays: [],
      groups: [],
      canDraw: false,
      canPass: false,
      canTake: true,
      takeTotal: state.drawStack.total,
    };
  }
  let plays;
  if (state.drawnCard) {
    plays = hand.includes(state.drawnCard) && isPlayable(state, state.drawnCard) ? [state.drawnCard] : [];
    return { plays, groups: [], canDraw: false, canPass: true, canTake: false, takeTotal: 0 };
  }
  plays = hand.filter((card) => isPlayable(state, card));
  return { plays, groups: buildPlayGroups(plays, state.ruleset, hand), canDraw: true, canPass: false, canTake: false, takeTotal: 0 };
}

export function playUnoCard(state, playerId, card, chosenColor = null, rng = Math.random, declareUno = false, extra = {}) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  const noMercy = state.ruleset === 'noMercy';
  if (isEliminated(state, playerId)) return { ok: false, error: 'Kamu sudah tersingkir' };
  const hand = state.hands[playerId];
  if (!hand || !hand.includes(card)) return { ok: false, error: 'Kartu tidak ada di tanganmu' };
  if (!noMercy && state.drawStack) {
    return { ok: false, error: `Ada penalti tarik ${state.drawStack.total} kartu — tekan Ambil ${state.drawStack.total} Kartu` };
  }
  const stackPending = noMercy && state.drawStack ? state.drawStack : null;
  if (stackPending) {
    const val = drawValue(card);
    if (val === 0 || val < stackPending.last) {
      return { ok: false, error: `Tumpuk kartu tarik +${stackPending.last} atau lebih, atau ambil penalti` };
    }
  } else {
    if (state.drawnCard && card !== state.drawnCard) return { ok: false, error: 'Setelah menarik kartu, hanya kartu itu yang boleh dimainkan' };
    if (!isPlayable(state, card)) return { ok: false, error: 'Kartu itu tidak cocok dengan warna atau angka di meja' };
  }
  let color = chosenColor;
  if (isWild(card)) {
    if (!COLORS.includes(color)) return { ok: false, error: 'Pilih warna dulu untuk kartu wild' };
  } else {
    color = null;
  }

  const value = isWild(card) ? cardValue(card) : card.slice(1);
  let swapTarget = null;
  if (noMercy && !stackPending && !isWild(card) && value === '7' && hand.length > 1) {
    const active = activePlayers(state);
    if (active.length > 1) {
      swapTarget = extra && extra.swapWith ? String(extra.swapWith) : null;
      if (!swapTarget || swapTarget === playerId || isEliminated(state, swapTarget) || !state.players.some((p) => p.id === swapTarget)) {
        return { ok: false, error: 'Kartu 7 wajib tukar kartu — pilih pemain lain yang masih aktif' };
      }
    }
  }

  const nextHand = hand.slice();
  nextHand.splice(nextHand.indexOf(card), 1);
  state.hands[playerId] = nextHand;
  state.discard.push(card);
  state.color = isWild(card) ? color : cardColor(card);
  state.drawnCard = null;
  pushLog(state, { type: 'play', playerId, card, color: isWild(card) ? color : null });
  refreshUnoStatus(state, playerId);
  if (declareUno && (state.hands[playerId] || []).length === 1) callUno(state, playerId, rng);

  if ((state.hands[playerId] || []).length === 0) {
    finishRound(state, playerId);
    return { ok: true };
  }

  if (!noMercy) {
    const n = state.players.length;
    if (value === '+2' || value === '+4') {
      const count = value === '+4' ? 4 : 2;
      const victim = nextActiveId(state, playerId);
      state.drawStack = { total: count, last: count };
      pushLog(state, { type: 'drawStack', playerId, card, total: count });
      state.turn = victim;
    } else if (value === 'X') {
      state.turn = nextActiveId(state, nextActiveId(state, playerId));
    } else if (value === 'V') {
      if (n === 2) {
        state.turn = playerId;
      } else {
        state.direction = -state.direction;
        state.turn = nextActiveId(state, playerId);
      }
    } else {
      state.turn = nextActiveId(state, playerId);
    }
    return { ok: true };
  }

  return applyNoMercyPlay(state, playerId, card, swapTarget, rng);
}

export function playUnoCards(state, playerId, cardInput, chosenColor = null, rng = Math.random, declareUno = false) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  const noMercy = state.ruleset === 'noMercy';
  if (isEliminated(state, playerId)) return { ok: false, error: 'Kamu sudah tersingkir' };
  const cards = Array.isArray(cardInput) ? cardInput.map((card) => String(card || '')) : [];
  if (cards.length < 2) return { ok: false, error: 'Pilih minimal dua kartu untuk dimainkan sekaligus' };
  const hand = state.hands[playerId];
  if (!hand) return { ok: false, error: 'Kartu tidak ada di tanganmu' };
  const handCopy = hand.slice();
  for (const card of cards) {
    const idx = handCopy.indexOf(card);
    if (idx < 0) return { ok: false, error: 'Kartu tidak ada di tanganmu' };
    handCopy.splice(idx, 1);
  }
  const allWild = cards.every((card) => isWild(card));
  const nonWild = cards.filter((card) => !isWild(card));
  const plusValues = new Set(nonWild.map((card) => drawValue(card)));
  const plusGroup = nonWild.length === cards.length && nonWild.every((card) => drawValue(card) > 0) && plusValues.size === 1;
  const numberValues = new Set(nonWild.map((card) => card.slice(1)));
  const numberValue = numberValues.size === 1 ? [...numberValues][0] : null;
  const numberShape =
    nonWild.length === cards.length &&
    numberValue !== null &&
    /^[0-9]$/.test(numberValue) &&
    nonWild.every((card) => drawValue(card) === 0) &&
    !(noMercy && (numberValue === '0' || numberValue === '7'));
  const handSameNumber = numberShape ? hand.filter((card) => !isWild(card) && card.slice(1) === numberValue) : [];
  const numberGroup =
    numberShape &&
    cards.some((card) => isPlayable(state, card)) &&
    handSameNumber.length === cards.length;
  if (!noMercy && state.drawStack) {
    return { ok: false, error: `Ada penalti tarik ${state.drawStack.total} kartu — tekan Ambil ${state.drawStack.total} Kartu` };
  }
  if (!allWild && !plusGroup && !numberGroup) {
    return { ok: false, error: 'Hanya kartu angka sama (kecuali kartu ber-efek), kartu + senilai, atau semua kartu hitam yang bisa dimainkan sekaligus' };
  }
  if (state.drawnCard) return { ok: false, error: 'Setelah menarik kartu, hanya kartu itu yang boleh dimainkan' };
  if (!noMercy && state.drawStack) {
    return { ok: false, error: `Ada penalti tarik ${state.drawStack.total} kartu — tekan Ambil ${state.drawStack.total} Kartu` };
  }
  const stackPending = noMercy && state.drawStack ? state.drawStack : null;
  if (stackPending) {
    const last = stackPending.last;
    if (cards.some((card) => drawValue(card) <= 0 || drawValue(card) < last)) {
      return { ok: false, error: `Tumpuk kartu tarik +${last} atau lebih, atau ambil penalti` };
    }
  } else if (!allWild && !numberGroup && cards.some((card) => !isPlayable(state, card))) {
    return { ok: false, error: 'Semua kartu harus bisa dimainkan' };
  }

  let color = null;
  if (allWild) {
    if (!COLORS.includes(chosenColor)) return { ok: false, error: 'Pilih warna dulu untuk kartu hitam' };
    color = chosenColor;
  } else {
    const colors = [...new Set(cards.map((card) => cardColor(card)))];
    if (colors.length === 1) color = colors[0];
    else if (colors.includes(chosenColor)) color = chosenColor;
    else return { ok: false, error: 'Pilih warna aktif untuk kartu yang dimainkan bersamaan' };
  }

  state.hands[playerId] = handCopy;
  for (const card of cards) state.discard.push(card);
  state.color = color;
  state.drawnCard = null;
  for (const card of cards) {
    pushLog(state, { type: 'play', playerId, card, color: isWild(card) ? color : null, multi: cards.length });
  }
  refreshUnoStatus(state, playerId);
  if (declareUno && handCopy.length === 1) callUno(state, playerId, rng);
  if (handCopy.length === 0) {
    finishRound(state, playerId);
    return { ok: true, multi: cards.length, roundEnded: true };
  }

  const drawTotal = cards.reduce((sum, card) => sum + drawValue(card), 0);
  const maxDraw = cards.reduce((max, card) => Math.max(max, drawValue(card)), 0);
  const reverseFlips = cards.filter((card) => card === 'WR4').length;
  const rouletteCount = cards.filter((card) => card === 'WRO').length;

  if (!noMercy) {
    if (drawTotal > 0) {
      const victim = nextActiveId(state, playerId);
      state.drawStack = { total: drawTotal, last: maxDraw };
      pushLog(state, { type: 'drawStack', playerId, card: cards[cards.length - 1], total: drawTotal, multi: cards.length });
      state.turn = victim;
    } else {
      state.turn = nextActiveId(state, playerId);
    }
    return { ok: true, multi: cards.length, stack: drawTotal };
  }

  if (reverseFlips % 2 === 1) state.direction = -state.direction;

  let stackTotal = 0;
  if (drawTotal > 0) {
    let total = state.drawStack ? state.drawStack.total : 0;
    for (const card of cards) {
      const dv = drawValue(card);
      if (dv <= 0) continue;
      total += dv;
      pushLog(state, { type: 'drawStack', playerId, card, total, multi: cards.length });
    }
    state.drawStack = {
      total,
      last: Math.max(state.drawStack ? state.drawStack.last : 0, maxDraw),
    };
    stackTotal = state.drawStack.total;
  }

  const drawVictim = nextActiveId(state, playerId);
  let roulTarget = drawVictim;
  let rouletteDone = 0;
  let rouletteEliminatedVictim = false;
  for (let i = 0; i < rouletteCount; i++) {
    if (!roulTarget || isEliminated(state, roulTarget)) break;
    const rr = resolveRoulette(state, playerId, roulTarget, rng);
    rouletteDone++;
    if (rr.roundEnded) {
      return { ok: true, multi: cards.length, stack: stackTotal, roulette: rouletteDone, roundEnded: true };
    }
    if (rr.eliminated) {
      if (roulTarget === drawVictim) {
        rouletteEliminatedVictim = true;
        state.drawStack = null;
      }
      roulTarget = nextActiveId(state, roulTarget);
    }
  }

  if (state.drawStack && !rouletteEliminatedVictim) {
    state.turn = drawVictim;
  } else if (rouletteCount > 0) {
    state.turn = nextActiveId(state, roulTarget || drawVictim);
  } else {
    state.turn = drawVictim;
  }
  const result = { ok: true, multi: cards.length };
  if (stackTotal > 0) result.stack = stackTotal;
  if (rouletteCount > 0) result.roulette = rouletteDone;
  return result;
}

function resolveRoulette(state, playerId, target, rng) {
  const cards = [];
  let guard = 0;
  while (guard < 4000) {
    guard++;
    const drawn = drawOne(state, rng);
    if (!drawn) break;
    cards.push(drawn);
    if (!isWild(drawn) && cardColor(drawn) === state.color) break;
  }
  if (!state.hands[target]) state.hands[target] = [];
  for (const card of cards) state.hands[target].push(card);
  pushLog(state, { type: 'roulette', playerId, targetId: target, color: state.color, count: cards.length, cards });
  refreshUnoStatus(state, target);
  const eliminated = eliminateIfNeeded(state, target);
  const roundEnded = settleMercy(state);
  return { cards, count: cards.length, eliminated, roundEnded };
}

function applyNoMercyPlay(state, playerId, card, swapTarget, rng) {
  const dv = drawValue(card);
  if (dv > 0) {
    if (card === 'WR4') state.direction = -state.direction;
    if (state.drawStack) {
      state.drawStack.total += dv;
      state.drawStack.last = dv;
    } else {
      state.drawStack = { total: dv, last: dv };
    }
    let target;
    if (card === 'WR4' && activePlayers(state).length === 2) target = playerId;
    else target = nextActiveId(state, playerId);
    state.log.push({ type: 'drawStack', playerId, card, total: state.drawStack.total });
    if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
    state.turn = target;
    return { ok: true, stack: state.drawStack.total };
  }

  if (isWild(card)) {
    if (card === 'WRO') {
      const target = nextActiveId(state, playerId);
      const rr = resolveRoulette(state, playerId, target, rng);
      if (rr.roundEnded) return { ok: true, roulette: rr.count, roundEnded: true };
      state.turn = nextActiveId(state, target);
      return { ok: true, roulette: rr.count };
    }
    state.turn = nextActiveId(state, playerId);
    return { ok: true };
  }

  const value = card.slice(1);
  if (value === '0') {
    rotateHands(state, playerId);
    let any = false;
    for (const p of activePlayers(state)) if (eliminateIfNeeded(state, p.id)) any = true;
    if (settleMercy(state)) return { ok: true, rotated: true, roundEnded: true, eliminated: any };
    state.turn = nextActiveId(state, playerId);
    return { ok: true, rotated: true };
  }

  if (value === '7') {
    if (swapTarget) {
      const tmp = state.hands[playerId];
      state.hands[playerId] = state.hands[swapTarget] || [];
      state.hands[swapTarget] = tmp || [];
      state.log.push({ type: 'swapHands', playerId, targetId: swapTarget });
      if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
      refreshUnoStatus(state, playerId);
      refreshUnoStatus(state, swapTarget);
      eliminateIfNeeded(state, playerId);
      eliminateIfNeeded(state, swapTarget);
      if (settleMercy(state)) return { ok: true, swapped: swapTarget, roundEnded: true };
    }
    state.turn = nextActiveId(state, playerId);
    return { ok: true, swapped: swapTarget };
  }

  if (value === 'D') {
    const color = cardColor(card);
    const extras = (state.hands[playerId] || []).filter((c) => !isWild(c) && c[0] === color);
    if (extras.length > 0) {
      const set = new Set(extras);
      state.hands[playerId] = state.hands[playerId].filter((c) => !set.has(c));
      if (state.discard[state.discard.length - 1] === card) {
        state.discard.pop();
        state.discard.push(...extras, card);
      }
      state.log.push({ type: 'discardAll', playerId, color, cards: extras });
      if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
      refreshUnoStatus(state, playerId);
      if ((state.hands[playerId] || []).length === 0) {
        finishRound(state, playerId);
        return { ok: true, discardedAll: extras.length, roundEnded: true };
      }
    }
    state.turn = nextActiveId(state, playerId);
    return { ok: true, discardedAll: extras.length };
  }

  if (value === 'E') {
    state.turn = playerId;
    return { ok: true, skipEveryone: true };
  }

  if (value === 'X') {
    state.turn = nextActiveId(state, nextActiveId(state, playerId));
    return { ok: true };
  }

  if (value === 'V') {
    if (activePlayers(state).length === 2) {
      state.turn = playerId;
    } else {
      state.direction = -state.direction;
      state.turn = nextActiveId(state, playerId);
    }
    return { ok: true };
  }

  state.turn = nextActiveId(state, playerId);
  return { ok: true };
}

export function takeDrawStack(state, playerId, rng = Math.random) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (!state.drawStack) return { ok: false, error: 'Tidak ada tumpukan kartu tarik' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  const total = state.drawStack.total;
  state.drawStack = null;
  const drawn = drawCards(state, playerId, total, rng);
  state.log.push({ type: 'takeDraw', playerId, total: drawn });
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
  refreshUnoStatus(state, playerId);
  const eliminated = eliminateIfNeeded(state, playerId);
  if (settleMercy(state)) return { ok: true, drawn, eliminated, roundEnded: true };
  state.turn = nextActiveId(state, playerId);
  return { ok: true, drawn, eliminated };
}

export function drawUnoCard(state, playerId, rng = Math.random) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  if (isEliminated(state, playerId)) return { ok: false, error: 'Kamu sudah tersingkir' };
  if (state.drawStack) {
    return {
      ok: false,
      error: state.ruleset === 'noMercy'
        ? 'Ada tumpukan kartu tarik — tumpuk kartu tarik atau ambil penalti'
        : `Ada penalti tarik ${state.drawStack.total} kartu — tekan Ambil ${state.drawStack.total} Kartu`,
    };
  }
  if (state.drawnCard) return { ok: false, error: 'Kamu sudah menarik kartu giliran ini' };
  const card = drawOne(state, rng);
  if (!card) {
    state.log.push({ type: 'pass', playerId });
    state.turn = nextActiveId(state, playerId);
    return { ok: true, autoPassed: true };
  }
  state.hands[playerId].push(card);
  state.log.push({ type: 'draw', playerId });
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
  refreshUnoStatus(state, playerId);
  if (state.ruleset === 'noMercy') {
    const eliminated = eliminateIfNeeded(state, playerId);
    if (eliminated) {
      if (settleMercy(state)) return { ok: true, eliminated: true, roundEnded: true, drawnPlayable: false };
      state.turn = nextActiveId(state, playerId);
      return { ok: true, eliminated: true, drawnPlayable: false };
    }
  }
  if (isPlayable(state, card)) {
    state.drawnCard = card;
    return { ok: true, drawnPlayable: true };
  }
  state.turn = nextActiveId(state, playerId);
  return { ok: true, drawnPlayable: false };
}

export function passUnoTurn(state, playerId) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu' };
  if (isEliminated(state, playerId)) return { ok: false, error: 'Kamu sudah tersingkir' };
  if (!state.drawnCard) return { ok: false, error: 'Tidak ada kartu tarikan yang dilewati' };
  state.drawnCard = null;
  state.log.push({ type: 'pass', playerId });
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
  state.turn = nextActiveId(state, playerId);
  return { ok: true };
}

export function callUno(state, playerId, rng = Math.random) {
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan' };
  if (isEliminated(state, playerId)) return { ok: false, error: 'Kamu sudah tersingkir' };
  if (!state.players.some((p) => p.id === playerId)) return { ok: false, error: 'Pemain tidak dikenal' };
  if (!state.unoCalled) state.unoCalled = {};
  if (!Array.isArray(state.unoPending)) state.unoPending = [];
  state.unoPending = state.unoPending.filter((id) => !isEliminated(state, id));

  const pending = state.unoPending.slice();
  const others = pending.filter((id) => id !== playerId);
  const isSelf = (state.hands[playerId] || []).length === 1 && !state.unoCalled[playerId];

  if (isSelf) {
    state.unoCalled[playerId] = true;
    state.unoPending = pending.filter((id) => id !== playerId);
    state.log.push({ type: 'uno', playerId });
    if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
    return { ok: true, self: true };
  }

  if (others.length > 0) {
    const targetId = others[others.length - 1];
    state.unoPending = pending.filter((id) => id !== targetId);
    state.unoCalled[targetId] = false;
    const drawn = drawCards(state, targetId, 3, rng);
    refreshUnoStatus(state, targetId);
    state.log.push({ type: 'unoPenalty', playerId, targetId, drawn });
    if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
    const eliminated = eliminateIfNeeded(state, targetId);
    const roundEnded = settleMercy(state);
    return { ok: true, caught: true, targetId, drawn, eliminated, roundEnded };
  }

  return { ok: false, error: 'Tidak ada pemain yang bisa dipanggil UNO saat ini' };
}

// Kick di tengah permainan: pemain langsung keluar tanpa bot pengganti.
// Kartunya dikembalikan ke dasar dek, tumpukan tarikan (drawStack) tetap
// berlaku untuk pemain berikutnya, dan giliran diteruskan sesuai arah main.
export function removeUnoPlayer(state, playerId) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State Kartu Warna tidak valid.' };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const wasTurn = state.turn === playerId;
  const [removed] = state.players.splice(index, 1);
  const hand = state.hands[playerId] || [];
  if (hand.length) state.deck.unshift(...hand);
  delete state.hands[playerId];
  delete state.scores[playerId];
  if (state.eliminated) delete state.eliminated[playerId];
  if (state.unoCalled) delete state.unoCalled[playerId];
  if (Array.isArray(state.unoPending)) state.unoPending = state.unoPending.filter((id) => id !== playerId);
  if (state.starterId === playerId) state.starterId = state.players.length ? state.players[0].id : null;
  if (state.nextStarter === playerId) state.nextStarter = null;
  pushLog(state, { type: 'playerRemoved', playerId });
  let roundEnded = false;
  if (state.phase === 'playing' && state.players.length) {
    if (wasTurn) {
      state.drawnCard = null;
      const direction = state.direction === -1 ? -1 : 1;
      let nextId = null;
      for (let step = 0; step < state.players.length; step += 1) {
        const offset = direction === 1 ? step : -1 - step;
        const pos = (((index + offset) % state.players.length) + state.players.length) % state.players.length;
        const candidate = state.players[pos];
        if (!isEliminated(state, candidate.id)) {
          nextId = candidate.id;
          break;
        }
      }
      state.turn = nextId;
    }
    const active = activePlayers(state);
    if (active.length === 1 && state.players.length > 1) {
      finishRound(state, active[0].id);
      roundEnded = true;
    }
  }
  return { ok: true, removed, roundEnded, gameEnded: state.phase === 'gameEnd' };
}

export function unoViewForPlayer(state, playerId, meta = {}) {
  return {
    ruleset: state.ruleset === 'noMercy' ? 'noMercy' : 'classic',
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
    drawStack: state.drawStack ? { total: state.drawStack.total, last: state.drawStack.last, targetId: state.turn } : null,
    eliminated: state.players.filter((p) => isEliminated(state, p.id)).map((p) => p.id),
    unoCalled: !!(state.unoCalled && state.unoCalled[playerId]),
    unoPending: Array.isArray(state.unoPending) ? state.unoPending.slice() : [],
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      cardCount: (state.hands[p.id] || []).length,
      score: state.scores[p.id],
      eliminated: isEliminated(state, p.id),
      connected: meta.connected ? meta.connected[p.id] !== false : true,
    })),
    hand: sortUnoHand(state.hands[playerId] || []),
    log: state.log.slice(-40),
    lastRound: state.lastRound,
    myId: playerId,
    ...meta.extra,
  };
}
