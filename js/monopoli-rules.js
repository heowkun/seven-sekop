export const MONO_MIN_PLAYERS = 2;
export const MONO_MAX_PLAYERS = 4;
export const MONO_DEFAULT_CASH = 1500;
export const MONO_MIN_CASH = 800;
export const MONO_MAX_CASH = 3000;
export const MONO_PASS_GO = 200;
export const MONO_BAIL = 100;
export const MONO_COLORS = ['blue', 'red', 'yellow', 'purple'];
export const MONO_BOARD_SIZE = 24;
const LOG_LIMIT = 80;

export function clampMonoCash(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = MONO_DEFAULT_CASH;
  n = Math.round(n / 100) * 100;
  return Math.max(MONO_MIN_CASH, Math.min(MONO_MAX_CASH, n));
}

export const MONO_ZONES = {
  green: { label: 'Padang Hijau', color: '#45a35a', accent: '#9be7a8' },
  amber: { label: 'Lembah Emas', color: '#d49a2a', accent: '#ffe18f' },
  crystal: { label: 'Gua Kristal', color: '#3b82c4', accent: '#9cd3ff' },
  dungeon: { label: 'Benteng Dungeon', color: '#9c3648', accent: '#ff9eb0' },
};

export const MONO_TILES = [
  { id: 0, type: 'go', name: 'Gerbang', short: 'MULAI' },
  { id: 1, type: 'property', zone: 'green', name: 'Lembah Hijau', short: 'Lembah', price: 120, buildCost: 80, rents: [24, 60, 140, 260] },
  { id: 2, type: 'quest', name: 'Quest', short: 'QUEST' },
  { id: 3, type: 'property', zone: 'green', name: 'Hutan Pinus', short: 'Pinus', price: 140, buildCost: 80, rents: [28, 70, 160, 290] },
  { id: 4, type: 'tax', name: 'Pajak Raja', short: 'PAJAK', amount: 120 },
  { id: 5, type: 'mine', name: 'Tambang Timur', short: 'Tambang E', price: 180, rents: [40, 90] },

  { id: 6, type: 'jail', name: 'Kurungan', short: 'PENJARA' },
  { id: 7, type: 'property', zone: 'amber', name: 'Kebun Madu', short: 'Madu', price: 180, buildCost: 100, rents: [36, 90, 200, 360] },
  { id: 8, type: 'chest', name: 'Harta Karun', short: 'HARTA' },
  { id: 9, type: 'property', zone: 'amber', name: 'Desa Kincir', short: 'Kincir', price: 200, buildCost: 100, rents: [40, 100, 220, 400] },
  { id: 10, type: 'property', zone: 'amber', name: 'Pasar Surya', short: 'Surya', price: 220, buildCost: 110, rents: [44, 110, 240, 430] },
  { id: 11, type: 'property', zone: 'green', name: 'Bukit Domba', short: 'Domba', price: 160, buildCost: 80, rents: [32, 80, 180, 320] },

  { id: 12, type: 'free', name: 'Perkemahan', short: 'KEMAH' },
  { id: 13, type: 'property', zone: 'crystal', name: 'Gua Safir', short: 'Safir', price: 250, buildCost: 130, rents: [50, 130, 280, 500] },
  { id: 14, type: 'quest', name: 'Quest', short: 'QUEST' },
  { id: 15, type: 'property', zone: 'crystal', name: 'Sungai Bawah', short: 'Sungai', price: 270, buildCost: 130, rents: [54, 140, 300, 530] },
  { id: 16, type: 'mine', name: 'Tambang Barat', short: 'Tambang W', price: 180, rents: [40, 90] },
  { id: 17, type: 'property', zone: 'crystal', name: 'Danau Kabut', short: 'Kabut', price: 290, buildCost: 140, rents: [58, 150, 320, 560] },

  { id: 18, type: 'gotojail', name: 'Jebakan', short: 'JEBAKAN' },
  { id: 19, type: 'property', zone: 'dungeon', name: 'Lorong Tulang', short: 'Tulang', price: 320, buildCost: 160, rents: [64, 170, 360, 640] },
  { id: 20, type: 'chest', name: 'Harta Karun', short: 'HARTA' },
  { id: 21, type: 'property', zone: 'dungeon', name: 'Kawah Bara', short: 'Kawah', price: 350, buildCost: 160, rents: [70, 185, 390, 680] },
  { id: 22, type: 'tax', name: 'Tribute Gelap', short: 'TRIBUTE', amount: 160 },
  { id: 23, type: 'property', zone: 'dungeon', name: 'Tahta Gelap', short: 'Tahta', price: 400, buildCost: 180, rents: [80, 210, 440, 780] },
];

export const QUEST_CARDS = [
  { id: 'go', text: 'Gerbang memanggil! Maju ke MULAI (+200 emas).', kind: 'move', to: 0 },
  { id: 'bonus1', text: 'Kamu menemukan peti kuno di semak! +160 emas.', kind: 'cash', amount: 160 },
  { id: 'bonus2', text: 'Hadiah ekspedisi dari raja! +120 emas.', kind: 'cash', amount: 120 },
  { id: 'fine1', text: 'Jembatan roboh! Bayar biaya perbaikan −100 emas.', kind: 'cash', amount: -100 },
  { id: 'jail', text: 'Terkena sihir Demon! Masuk Kurungan.', kind: 'jail' },
  { id: 'escape', text: 'Kunci Ajaib! Simpan untuk keluar Kurungan gratis.', kind: 'escape' },
];

export const CHEST_CARDS = [
  { id: 'gold1', text: 'Tambang emas melimpah! +200 emas.', kind: 'cash', amount: 200 },
  { id: 'gold2', text: 'Menjual artefak dungeon! +140 emas.', kind: 'cash', amount: 140 },
  { id: 'gold3', text: 'Berhasil mengalahkan Slime emas! +90 emas.', kind: 'cash', amount: 90 },
  { id: 'tax1', text: 'Bayar perawatan menara −110 emas.', kind: 'cash', amount: -110 },
  { id: 'tax2', text: 'Goblin mencuri dompetmu! −80 emas.', kind: 'cash', amount: -80 },
  { id: 'escape', text: 'Jimat Kabut! Simpan untuk keluar Kurungan gratis.', kind: 'escape' },
];

export function isOwnable(tile) {
  return !!tile && (tile.type === 'property' || tile.type === 'mine');
}

export function tileAt(pos) {
  return MONO_TILES[((pos % MONO_BOARD_SIZE) + MONO_BOARD_SIZE) % MONO_BOARD_SIZE];
}

function pushLog(state, entry) {
  state.log.push({ seq: state.moveSeq || 0, ...entry });
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

function bumpSeq(state) {
  state.moveSeq = (state.moveSeq || 0) + 1;
}

function activePlayers(state) {
  return state.players.filter((p) => !p.bankrupt);
}

function nextActivePlayerId(state, fromId) {
  const n = state.players.length;
  const start = state.players.findIndex((p) => p.id === fromId);
  for (let step = 1; step <= n; step += 1) {
    const p = state.players[(start + step) % n];
    if (!p.bankrupt) return p.id;
  }
  return fromId;
}

export function computeRent(state, tile, ownerId, diceSum = 7) {
  const prop = state.properties[tile.id];
  if (!prop || prop.ownerId !== ownerId) return 0;
  if (tile.type === 'mine') {
    const ownedMines = MONO_TILES.filter((t) => t.type === 'mine' && state.properties[t.id] && state.properties[t.id].ownerId === ownerId).length;
    const base = tile.rents[Math.min(ownedMines - 1, tile.rents.length - 1)] || 40;
    return base + Math.max(0, diceSum) * 6;
  }
  const lvl = Math.max(0, Math.min(3, prop.level || 0));
  return tile.rents[lvl];
}

export function createMonopolyMatch(players, settings = {}, rng = Math.random) {
  if (!Array.isArray(players) || players.length < MONO_MIN_PLAYERS || players.length > MONO_MAX_PLAYERS) {
    throw new Error('Monopoli membutuhkan 2–4 pemain.');
  }
  const startCash = clampMonoCash(settings && settings.startCash);
  const properties = {};
  for (const tile of MONO_TILES) {
    if (isOwnable(tile)) properties[tile.id] = { ownerId: null, level: 0 };
  }
  const state = {
    gameId: 'monopoli',
    phase: 'playing',
    turnPhase: 'roll',
    round: 1,
    startCash,
    players: players.map((p, idx) => ({
      id: String(p.id),
      name: String(p.name || p.id),
      isBot: !!p.isBot,
      color: MONO_COLORS[idx % MONO_COLORS.length],
      cash: startCash,
      pos: 0,
      inJail: false,
      jailTurns: 0,
      escapeCards: 0,
      bankrupt: false,
    })),
    properties,
    turn: String(players[0].id),
    lastDice: [1, 1],
    lastCard: null,
    winnerId: null,
    lastRound: null,
    log: [],
    moveSeq: 0,
  };
  void rng;
  pushLog(state, { type: 'start', startCash });
  return state;
}

function checkWinner(state) {
  const alive = activePlayers(state);
  if (alive.length <= 1) {
    const winner = alive[0] || state.players[0];
    state.phase = 'gameEnd';
    state.turnPhase = 'done';
    state.winnerId = winner ? winner.id : null;
    state.lastRound = {
      winnerId: state.winnerId,
      standings: state.players.slice().sort((a, b) => netWorth(state, b) - netWorth(state, a)).map((p) => ({
        playerId: p.id,
        cash: p.cash,
        netWorth: netWorth(state, p),
        bankrupt: p.bankrupt,
      })),
    };
    pushLog(state, { type: 'gameEnd', winnerId: state.winnerId });
    return true;
  }
  return false;
}

export function netWorth(state, player) {
  if (!player) return 0;
  let propValue = 0;
  for (const tile of MONO_TILES) {
    const p = state.properties[tile.id];
    if (p && p.ownerId === player.id) {
      propValue += tile.price + (p.level || 0) * (tile.buildCost || 0);
    }
  }
  return player.cash + propValue;
}

function markBankruptIfNeeded(state, player) {
  if (player.cash >= 0 || player.bankrupt) return false;
  player.bankrupt = true;
  player.cash = 0;
  for (const tile of MONO_TILES) {
    const p = state.properties[tile.id];
    if (p && p.ownerId === player.id) {
      p.ownerId = null;
      p.level = 0;
    }
  }
  pushLog(state, { type: 'bankrupt', playerId: player.id });
  return true;
}

function advanceTurn(state) {
  if (checkWinner(state)) return;
  const prevIdx = state.players.findIndex((p) => p.id === state.turn);
  const nextId = nextActivePlayerId(state, state.turn);
  const nextIdx = state.players.findIndex((p) => p.id === nextId);
  if (nextIdx <= prevIdx) state.round += 1;
  state.turn = nextId;
  state.turnPhase = 'roll';
}

function resolveLanding(state, player, diceSum, rng) {
  const tile = tileAt(player.pos);
  state.lastCard = null;

  if (tile.type === 'go' || tile.type === 'free' || tile.type === 'jail') {
    state.turnPhase = 'end';
    return;
  }
  if (tile.type === 'gotojail') {
    player.pos = 6;
    player.inJail = true;
    player.jailTurns = 0;
    pushLog(state, { type: 'jail', playerId: player.id });
    state.turnPhase = 'end';
    return;
  }
  if (tile.type === 'tax') {
    player.cash -= tile.amount;
    pushLog(state, { type: 'tax', playerId: player.id, tileId: tile.id, amount: tile.amount });
    const wentBankrupt = markBankruptIfNeeded(state, player);
    if (!checkWinner(state)) {
      if (wentBankrupt) advanceTurn(state);
      else state.turnPhase = 'end';
    }
    return;
  }
  if (tile.type === 'quest' || tile.type === 'chest') {
    const deck = tile.type === 'quest' ? QUEST_CARDS : CHEST_CARDS;
    const card = deck[Math.floor(rng() * deck.length) % deck.length];
    state.lastCard = { deck: tile.type, ...card };
    pushLog(state, { type: 'card', playerId: player.id, deck: tile.type, text: card.text });
    let wentBankrupt = false;
    if (card.kind === 'cash') {
      player.cash += card.amount;
      wentBankrupt = markBankruptIfNeeded(state, player);
    } else if (card.kind === 'move') {
      player.pos = card.to;
      if (card.to === 0) player.cash += MONO_PASS_GO;
    } else if (card.kind === 'jail') {
      player.pos = 6;
      player.inJail = true;
      player.jailTurns = 0;
    } else if (card.kind === 'escape') {
      player.escapeCards += 1;
    }
    if (!checkWinner(state)) {
      if (wentBankrupt) advanceTurn(state);
      else state.turnPhase = 'end';
    }
    return;
  }
  if (isOwnable(tile)) {
    const prop = state.properties[tile.id];
    if (!prop.ownerId) {
      state.turnPhase = player.cash >= tile.price ? 'buy' : 'end';
      return;
    }
    if (prop.ownerId === player.id) {
      const canUpgrade = tile.type === 'property' && prop.level < 3 && player.cash >= tile.buildCost;
      state.turnPhase = canUpgrade ? 'upgrade' : 'end';
      return;
    }
    const owner = state.players.find((p) => p.id === prop.ownerId);
    const rent = computeRent(state, tile, prop.ownerId, diceSum);
    player.cash -= rent;
    if (owner && !owner.bankrupt) owner.cash += rent;
    pushLog(state, { type: 'rent', playerId: player.id, ownerId: prop.ownerId, tileId: tile.id, amount: rent });
    const wentBankrupt = markBankruptIfNeeded(state, player);
    if (!checkWinner(state)) {
      if (wentBankrupt) advanceTurn(state);
      else state.turnPhase = 'end';
    }
  }
}

export function monopolyAction(state, playerId, action, rng = Math.random) {
  if (!state || !action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid.' };
  if (state.phase !== 'playing') return { ok: false, error: 'Permainan tidak sedang berjalan.' };
  if (state.turn !== playerId) return { ok: false, error: 'Bukan giliranmu.' };
  const player = state.players.find((p) => p.id === playerId && !p.bankrupt);
  if (!player) return { ok: false, error: 'Pemain tidak ditemukan.' };

  if (action.type === 'payBail') {
    if (state.turnPhase !== 'roll' || !player.inJail) return { ok: false, error: 'Tidak sedang di Kurungan.' };
    if (player.cash < MONO_BAIL) return { ok: false, error: 'Emas tidak cukup untuk tebusan.' };
    player.cash -= MONO_BAIL;
    player.inJail = false;
    player.jailTurns = 0;
    bumpSeq(state);
    pushLog(state, { type: 'bail', playerId });
    return { ok: true };
  }

  if (action.type === 'useEscape') {
    if (state.turnPhase !== 'roll' || !player.inJail || player.escapeCards <= 0) {
      return { ok: false, error: 'Tidak punya kartu bebas Kurungan.' };
    }
    player.escapeCards -= 1;
    player.inJail = false;
    player.jailTurns = 0;
    bumpSeq(state);
    pushLog(state, { type: 'escape', playerId });
    return { ok: true };
  }

  if (action.type === 'roll') {
    if (state.turnPhase !== 'roll') return { ok: false, error: 'Sudah melempar dadu di giliran ini.' };
    const d1 = 1 + Math.floor(rng() * 6);
    const d2 = 1 + Math.floor(rng() * 6);
    const sum = d1 + d2;
    const isDouble = d1 === d2;
    state.lastDice = [d1, d2];
    bumpSeq(state);
    pushLog(state, { type: 'roll', playerId, dice: [d1, d2] });

    if (player.inJail) {
      if (isDouble || player.jailTurns >= 2) {
        player.inJail = false;
        player.jailTurns = 0;
        if (!isDouble) {
          player.cash -= MONO_BAIL;
          markBankruptIfNeeded(state, player);
          if (checkWinner(state)) return { ok: true, dice: [d1, d2] };
        }
      } else {
        player.jailTurns += 1;
        state.turnPhase = 'end';
        return { ok: true, dice: [d1, d2], stayedInJail: true };
      }
    }

    const oldPos = player.pos;
    player.pos = (player.pos + sum) % MONO_BOARD_SIZE;
    if (player.pos < oldPos) {
      player.cash += MONO_PASS_GO;
      pushLog(state, { type: 'passGo', playerId, amount: MONO_PASS_GO });
    }
    resolveLanding(state, player, sum, rng);
    return { ok: true, dice: [d1, d2] };
  }

  if (action.type === 'buy') {
    if (state.turnPhase !== 'buy') return { ok: false, error: 'Tidak ada properti untuk dibeli.' };
    const tile = tileAt(player.pos);
    const prop = state.properties[tile.id];
    if (!isOwnable(tile) || !prop || prop.ownerId) return { ok: false, error: 'Properti tidak tersedia.' };
    if (player.cash < tile.price) return { ok: false, error: 'Emas tidak cukup.' };
    player.cash -= tile.price;
    prop.ownerId = player.id;
    prop.level = 0;
    bumpSeq(state);
    pushLog(state, { type: 'buy', playerId, tileId: tile.id, amount: tile.price });
    advanceTurn(state);
    return { ok: true };
  }

  if (action.type === 'upgrade') {
    if (state.turnPhase !== 'upgrade') return { ok: false, error: 'Tidak bisa membangun di petak ini.' };
    const tile = tileAt(player.pos);
    const prop = state.properties[tile.id];
    if (!tile || tile.type !== 'property' || !prop || prop.ownerId !== player.id) {
      return { ok: false, error: 'Bukan propertimu.' };
    }
    if (prop.level >= 3) return { ok: false, error: 'Sudah level maksimal (Kastil).' };
    if (player.cash < tile.buildCost) return { ok: false, error: 'Emas tidak cukup untuk membangun.' };
    player.cash -= tile.buildCost;
    prop.level += 1;
    bumpSeq(state);
    pushLog(state, { type: 'upgrade', playerId, tileId: tile.id, level: prop.level, amount: tile.buildCost });
    advanceTurn(state);
    return { ok: true };
  }

  if (action.type === 'skip' || action.type === 'endTurn') {
    if (state.turnPhase === 'roll') return { ok: false, error: 'Lempar dadu dulu.' };
    bumpSeq(state);
    advanceTurn(state);
    return { ok: true };
  }

  return { ok: false, error: 'Aksi tidak dikenal.' };
}

export function monopolyView(state, playerId, metaInfo = {}) {
  const connected = (metaInfo && metaInfo.connected) || null;
  const extra = (metaInfo && metaInfo.extra) || {};
  return {
    gameId: 'monopoli',
    phase: state.phase,
    turnPhase: state.turnPhase,
    round: state.round,
    startCash: state.startCash,
    turn: state.turn,
    myId: playerId,
    lastDice: state.lastDice.slice(),
    lastCard: state.lastCard,
    winnerId: state.winnerId,
    lastRound: state.lastRound,
    moveSeq: state.moveSeq || 0,
    properties: Object.fromEntries(
      Object.entries(state.properties).map(([id, p]) => [id, { ownerId: p.ownerId, level: p.level }])
    ),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      color: p.color,
      cash: p.cash,
      pos: p.pos,
      inJail: p.inJail,
      jailTurns: p.jailTurns,
      escapeCards: p.escapeCards,
      bankrupt: p.bankrupt,
      netWorth: netWorth(state, p),
      connected: connected ? connected[p.id] !== false : true,
    })),
    log: state.log.slice(-40),
    ...extra,
  };
}

export function resetMonopolyMatch(state) {
  const startCash = state.startCash || MONO_DEFAULT_CASH;
  state.phase = 'playing';
  state.turnPhase = 'roll';
  state.round = 1;
  state.winnerId = null;
  state.lastRound = null;
  state.lastCard = null;
  state.lastDice = [1, 1];
  state.log = [];
  state.moveSeq = 0;
  for (const tile of MONO_TILES) {
    if (isOwnable(tile)) state.properties[tile.id] = { ownerId: null, level: 0 };
  }
  for (const p of state.players) {
    p.cash = startCash;
    p.pos = 0;
    p.inJail = false;
    p.jailTurns = 0;
    p.escapeCards = 0;
    p.bankrupt = false;
  }
  state.turn = state.players[0].id;
  pushLog(state, { type: 'start', startCash });
  return { ok: true };
}
