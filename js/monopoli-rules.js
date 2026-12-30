export const MONO_MIN_PLAYERS = 2;
export const MONO_MAX_PLAYERS = 4;
export const MONO_DEFAULT_CASH = 1500;
export const MONO_MIN_CASH = 800;
export const MONO_MAX_CASH = 3000;
export const MONO_PASS_GO = 200;
export const MONO_BAIL = 100;
export const MONO_JAIL_POS = 10;
export const MONO_COLORS = ['blue', 'red', 'yellow', 'purple'];
export const MONO_BOARD_SIZE = 40;
const LOG_LIMIT = 80;

export function clampMonoCash(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = MONO_DEFAULT_CASH;
  n = Math.round(n / 100) * 100;
  return Math.max(MONO_MIN_CASH, Math.min(MONO_MAX_CASH, n));
}

export const MONO_ZONES = {
  moss: { label: 'Rimba Lumut', color: '#5c7c48', accent: '#b7d99b' },
  sky: { label: 'Bukit Angin', color: '#4c99b8', accent: '#a8e1f5' },
  blossom: { label: 'Lembah Sakura', color: '#b85c8a', accent: '#f5b5d4' },
  amber: { label: 'Ladang Emas', color: '#cf8e2b', accent: '#ffe099' },
  ember: { label: 'Kawah Merah', color: '#c44d3c', accent: '#ffaaa0' },
  sun: { label: 'Padang Surya', color: '#b89f2e', accent: '#f5e88e' },
  emerald: { label: 'Hutan Zamrud', color: '#2f8f5b', accent: '#90ebb6' },
  dungeon: { label: 'Benteng Dungeon', color: '#8f304c', accent: '#ff9eb8' },
};

// 11×11 grid: 4 sudut (0, 10, 20, 30) + 9 petak per sisi = 40 petak
export const MONO_TILES = [
  // Bawah (kanan -> kiri): 0..10
  { id: 0, type: 'go', name: 'Gerbang Utama', short: 'MULAI' },
  { id: 1, type: 'property', zone: 'moss', name: 'Lembah Hijau', short: 'Lembah', price: 120, buildCost: 60, rents: [16, 48, 120, 220] },
  { id: 2, type: 'scroll', name: 'Scroll Umum', short: 'SCROLL' },
  { id: 3, type: 'property', zone: 'moss', name: 'Hutan Pinus', short: 'Pinus', price: 140, buildCost: 60, rents: [20, 56, 140, 250] },
  { id: 4, type: 'tax', name: 'Upeti Desa', short: 'UPETI', amount: 120 },
  { id: 5, type: 'mine', name: 'Tambang Timur', short: 'Tambang E', price: 200, rents: [30, 60, 110, 180] },
  { id: 6, type: 'property', zone: 'sky', name: 'Bukit Domba', short: 'Domba', price: 150, buildCost: 70, rents: [24, 65, 160, 290] },
  { id: 7, type: 'blessing', name: 'Anugrah Ilahi', short: 'ILAHI' },
  { id: 8, type: 'property', zone: 'sky', name: 'Desa Kincir', short: 'Kincir', price: 160, buildCost: 70, rents: [26, 70, 175, 310] },
  { id: 9, type: 'property', zone: 'sky', name: 'Menara Angin', short: 'Angin', price: 180, buildCost: 70, rents: [30, 80, 195, 340] },

  // Kiri (bawah -> atas): 10..19
  { id: 10, type: 'jail', name: 'Kurungan Demon', short: 'PENJARA' },
  { id: 11, type: 'property', zone: 'blossom', name: 'Taman Kelopak', short: 'Kelopak', price: 190, buildCost: 90, rents: [32, 90, 210, 380] },
  { id: 12, type: 'scroll', name: 'Scroll Umum', short: 'SCROLL' },
  { id: 13, type: 'property', zone: 'blossom', name: 'Kebun Madu', short: 'Madu', price: 200, buildCost: 90, rents: [34, 96, 225, 400] },
  { id: 14, type: 'property', zone: 'blossom', name: 'Bridge Kabut', short: 'Kabut', price: 220, buildCost: 90, rents: [38, 108, 250, 440] },
  { id: 15, type: 'mine', name: 'Tambang Selatan', short: 'Tambang S', price: 200, rents: [30, 60, 110, 180] },
  { id: 16, type: 'property', zone: 'amber', name: 'Pasar Surya', short: 'Surya', price: 230, buildCost: 110, rents: [42, 116, 270, 470] },
  { id: 17, type: 'blessing', name: 'Anugrah Ilahi', short: 'ILAHI' },
  { id: 18, type: 'property', zone: 'amber', name: 'Gudang Panen', short: 'Panen', price: 240, buildCost: 110, rents: [44, 124, 285, 500] },
  { id: 19, type: 'property', zone: 'amber', name: 'Bukit Emas', short: 'Emas', price: 260, buildCost: 110, rents: [48, 136, 310, 540] },

  // Atas (kiri -> kanan): 20..29
  { id: 20, type: 'free', name: 'Perkemahan Aman', short: 'KEMAH' },
  { id: 21, type: 'property', zone: 'ember', name: 'Gua Safir', short: 'Safir', price: 270, buildCost: 130, rents: [52, 145, 330, 570] },
  { id: 22, type: 'blessing', name: 'Anugrah Ilahi', short: 'ILAHI' },
  { id: 23, type: 'property', zone: 'ember', name: 'Sungai Bawah', short: 'Sungai', price: 280, buildCost: 130, rents: [54, 152, 345, 600] },
  { id: 24, type: 'property', zone: 'ember', name: 'Puncak Bara', short: 'Bara', price: 300, buildCost: 130, rents: [58, 162, 370, 640] },
  { id: 25, type: 'mine', name: 'Tambang Barat', short: 'Tambang W', price: 200, rents: [30, 60, 110, 180] },
  { id: 26, type: 'property', zone: 'sun', name: 'Danau Cermin', short: 'Cermin', price: 310, buildCost: 140, rents: [60, 170, 385, 660] },
  { id: 27, type: 'property', zone: 'sun', name: 'Kuil Mentari', short: 'Mentari', price: 320, buildCost: 140, rents: [64, 178, 405, 690] },
  { id: 28, type: 'scroll', name: 'Scroll Umum', short: 'SCROLL' },
  { id: 29, type: 'property', zone: 'sun', name: 'Pintu Fajar', short: 'Fajar', price: 340, buildCost: 140, rents: [68, 190, 430, 730] },

  // Kanan (atas -> bawah): 30..39
  { id: 30, type: 'gotojail', name: 'Jebakan Demon', short: 'JEBAKAN' },
  { id: 31, type: 'property', zone: 'emerald', name: 'Rimba Zamrud', short: 'Zamrud', price: 350, buildCost: 160, rents: [72, 200, 450, 760] },
  { id: 32, type: 'property', zone: 'emerald', name: 'Gua Lumut', short: 'Lumut', price: 360, buildCost: 160, rents: [74, 210, 470, 790] },
  { id: 33, type: 'scroll', name: 'Scroll Umum', short: 'SCROLL' },
  { id: 34, type: 'property', zone: 'emerald', name: 'Pohon Abadi', short: 'Abadi', price: 380, buildCost: 160, rents: [78, 222, 495, 830] },
  { id: 35, type: 'mine', name: 'Tambang Utara', short: 'Tambang N', price: 200, rents: [30, 60, 110, 180] },
  { id: 36, type: 'blessing', name: 'Anugrah Ilahi', short: 'ILAHI' },
  { id: 37, type: 'property', zone: 'dungeon', name: 'Lorong Tulang', short: 'Tulang', price: 400, buildCost: 180, rents: [84, 240, 530, 880] },
  { id: 38, type: 'tax', name: 'Upeti Dungeon', short: 'UPETI', amount: 180 },
  { id: 39, type: 'property', zone: 'dungeon', name: 'Tahta Gelap', short: 'Tahta', price: 440, buildCost: 200, rents: [92, 265, 580, 960] },
];

// Scroll Umum (pengganti Dana Umum)
export const SCROLL_CARDS = [
  { id: 'sc_go', text: 'Scroll Teleportasi! Maju ke MULAI (+200 emas).', kind: 'move', to: 0 },
  { id: 'sc_tax', text: 'Scroll Audit Desa! Bayar biaya perawatan jalan −100 emas.', kind: 'cash', amount: -100 },
  { id: 'sc_bonus1', text: 'Scroll Dagang! Panen melimpah, terima +150 emas.', kind: 'cash', amount: 150 },
  { id: 'sc_bonus2', text: 'Scroll Warisan! Terima peninggalan kuno +120 emas.', kind: 'cash', amount: 120 },
  { id: 'sc_collect', text: 'Scroll Iuran Warga! Tiap pemain aktif memberimu +40 emas.', kind: 'collectAll', amount: 40 },
  { id: 'sc_fine', text: 'Scroll Bencana Goblin! Dompetmu dicopet −80 emas.', kind: 'cash', amount: -80 },
  { id: 'sc_escape', text: 'Scroll Kunci Bebas! Simpan untuk keluar Kurungan gratis.', kind: 'escape' },
];

// Anugrah Ilahi (pengganti Kesempatan)
export const BLESSING_CARDS = [
  { id: 'bl_gold1', text: 'Anugrah Hujan Emas! Terima +200 emas dari langit.', kind: 'cash', amount: 200 },
  { id: 'bl_gold2', text: 'Anugrah Penjelajah! Menemukan artefak langka +140 emas.', kind: 'cash', amount: 140 },
  { id: 'bl_payall', text: 'Anugrah Sedekah! Bagikan +35 emas ke tiap pemain aktif.', kind: 'payAll', amount: 35 },
  { id: 'bl_back', text: 'Anugrah Gerbang! Maju ke Perkemahan Aman.', kind: 'move', to: 20 },
  { id: 'bl_jail', text: 'Ujian Ilahi! Sihir Demon menyeretmu ke Kurungan.', kind: 'jail' },
  { id: 'bl_escape', text: 'Jimat Ilahi! Simpan untuk keluar Kurungan gratis.', kind: 'escape' },
  { id: 'bl_fine', text: 'Persembahan Kuil! Bayar upeti suci −120 emas.', kind: 'cash', amount: -120 },
];

// Alias lama untuk kompatibilitas bila ada impor eksternal
export const QUEST_CARDS = BLESSING_CARDS;
export const CHEST_CARDS = SCROLL_CARDS;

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
    const base = tile.rents[Math.min(ownedMines - 1, tile.rents.length - 1)] || 30;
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
    lastMove: null,
    lastCard: null,
    winnerId: null,
    lastRound: null,
    log: [],
    moveSeq: 0,
    rngCheck: Math.floor(rng() * 1000),
  };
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
  let total = player.cash || 0;
  for (const tile of MONO_TILES) {
    const prop = state.properties[tile.id];
    if (prop && prop.ownerId === player.id) {
      total += tile.price || 0;
      if (tile.buildCost && prop.level > 0) total += prop.level * tile.buildCost;
    }
  }
  return total;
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
    player.pos = MONO_JAIL_POS;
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
  if (tile.type === 'scroll' || tile.type === 'blessing') {
    const deck = tile.type === 'scroll' ? SCROLL_CARDS : BLESSING_CARDS;
    const card = deck[Math.floor(rng() * deck.length) % deck.length];
    state.lastCard = { deck: tile.type, ...card };
    pushLog(state, { type: 'card', playerId: player.id, deck: tile.type, text: card.text });
    let wentBankrupt = false;
    if (card.kind === 'cash') {
      player.cash += card.amount;
      wentBankrupt = markBankruptIfNeeded(state, player);
    } else if (card.kind === 'collectAll') {
      let total = 0;
      for (const other of activePlayers(state)) {
        if (other.id === player.id) continue;
        const pay = Math.min(other.cash, card.amount);
        other.cash -= pay;
        total += pay;
      }
      player.cash += total;
    } else if (card.kind === 'payAll') {
      const others = activePlayers(state).filter((o) => o.id !== player.id);
      const total = others.length * card.amount;
      player.cash -= total;
      for (const other of others) other.cash += card.amount;
      wentBankrupt = markBankruptIfNeeded(state, player);
    } else if (card.kind === 'move') {
      player.pos = card.to;
      if (card.to === 0) player.cash += MONO_PASS_GO;
    } else if (card.kind === 'jail') {
      player.pos = MONO_JAIL_POS;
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
        state.lastMove = null;
        state.turnPhase = 'end';
        return { ok: true, dice: [d1, d2], stayedInJail: true };
      }
    }

    const oldPos = player.pos;
    const landedPos = (player.pos + sum) % MONO_BOARD_SIZE;
    player.pos = landedPos;
    if (landedPos < oldPos) {
      player.cash += MONO_PASS_GO;
      pushLog(state, { type: 'passGo', playerId, amount: MONO_PASS_GO });
    }
    state.lastMove = {
      seq: state.moveSeq,
      playerId,
      from: oldPos,
      to: landedPos,
      steps: sum,
      dice: [d1, d2],
    };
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

  if (action.type === 'skip') {
    if (state.turnPhase !== 'buy' && state.turnPhase !== 'upgrade') {
      return { ok: false, error: 'Tidak ada aksi yang bisa dilewati.' };
    }
    bumpSeq(state);
    pushLog(state, { type: 'skip', playerId });
    advanceTurn(state);
    return { ok: true };
  }

  if (action.type === 'endTurn') {
    if (state.turnPhase !== 'end') return { ok: false, error: 'Selesaikan aksi dulu sebelum mengakhiri giliran.' };
    bumpSeq(state);
    advanceTurn(state);
    return { ok: true };
  }

  return { ok: false, error: 'Aksi tidak dikenal.' };
}

export function resetMonopolyMatch(state, rng = Math.random) {
  state.phase = 'playing';
  state.turnPhase = 'roll';
  state.round = 1;
  state.winnerId = null;
  state.lastRound = null;
  state.lastCard = null;
  state.lastMove = null;
  state.lastDice = [1, 1];
  state.log = [];
  state.moveSeq = 0;
  for (const tile of MONO_TILES) {
    if (isOwnable(tile)) state.properties[tile.id] = { ownerId: null, level: 0 };
  }
  for (const p of state.players) {
    p.cash = state.startCash;
    p.pos = 0;
    p.inJail = false;
    p.jailTurns = 0;
    p.escapeCards = 0;
    p.bankrupt = false;
  }
  state.turn = state.players[0].id;
  pushLog(state, { type: 'start', startCash: state.startCash, seed: Math.floor(rng() * 1000) });
  return { ok: true };
}

// Kick di tengah permainan: pemain langsung keluar tanpa bot pengganti.
// Propertinya dilepas kembali ke bank (seperti bangkrut), dan giliran
// diteruskan ke pemain aktif berikutnya bila dia sedang giliran.
export function removeMonopolyPlayer(state, playerId) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State Monopoli tidak valid.' };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const wasTurn = state.turn === playerId;
  const [removed] = state.players.splice(index, 1);
  for (const tile of MONO_TILES) {
    const prop = state.properties[tile.id];
    if (prop && prop.ownerId === playerId) {
      prop.ownerId = null;
      prop.level = 0;
    }
  }
  if (state.lastMove && state.lastMove.playerId === playerId) state.lastMove = null;
  if (state.winnerId === playerId) state.winnerId = null;
  bumpSeq(state);
  pushLog(state, { type: 'playerRemoved', playerId });
  let gameEnded = false;
  if (state.phase === 'playing') {
    if (wasTurn) {
      state.lastCard = null;
      state.turnPhase = 'roll';
      let nextId = null;
      for (let step = 0; step < state.players.length; step += 1) {
        const candidate = state.players[(index + step) % state.players.length];
        if (!candidate.bankrupt) {
          nextId = candidate.id;
          break;
        }
      }
      state.turn = nextId;
    }
    gameEnded = checkWinner(state);
  }
  return { ok: true, removed, roundEnded: gameEnded, gameEnded: state.phase === 'gameEnd' };
}

export function monopolyView(state, playerId, meta = {}) {
  const connected = meta.connected || null;
  const extra = meta.extra || {};
  return {
    gameId: 'monopoli',
    phase: state.phase,
    turnPhase: state.turnPhase,
    round: state.round,
    startCash: state.startCash,
    turn: state.turn,
    myId: playerId,
    lastDice: state.lastDice.slice(),
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    lastCard: state.lastCard ? { ...state.lastCard } : null,
    winnerId: state.winnerId,
    lastRound: state.lastRound,
    moveSeq: state.moveSeq || 0,
    properties: Object.fromEntries(
      Object.entries(state.properties).map(([id, prop]) => [id, { ownerId: prop.ownerId, level: prop.level }])
    ),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      color: p.color,
      cash: p.cash,
      pos: p.pos,
      inJail: !!p.inJail,
      escapeCards: p.escapeCards || 0,
      bankrupt: !!p.bankrupt,
      netWorth: netWorth(state, p),
      connected: connected ? connected[p.id] !== false : true,
    })),
    log: state.log.slice(-40),
    ...extra,
  };
}
