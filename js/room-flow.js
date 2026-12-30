import { removeBlackjackPlayer } from './blackjack-rules.js';
import { removeCapsaPlayer } from './capsa-rules.js';
import { removeKartu41Player } from './kartu41-rules.js';
import { removeMonopolyPlayer } from './monopoli-rules.js';
import { removeTebakKataPlayer } from './tebak-kata-rules.js';
import { removeTrufPlayer } from './truf-rules.js';
import { removeUnoPlayer } from './uno-rules.js';

// Hanya dua game ini yang kursinya diambil alih bot saat pemain di-kick
// di tengah permainan. Game lain: pemain langsung keluar tanpa pengganti.
export const BOT_TAKEOVER_GAME_IDS = new Set(['seven-sekop', 'ludo']);

const REMOVERS = {
  blackjack: removeBlackjackPlayer,
  capsa: removeCapsaPlayer,
  kartu41: removeKartu41Player,
  monopoli: removeMonopolyPlayer,
  'tebak-kata': removeTebakKataPlayer,
  truf: removeTrufPlayer,
  uno: removeUnoPlayer,
};

export function kickModeForGame(gameId) {
  return BOT_TAKEOVER_GAME_IDS.has(gameId) ? 'bot-takeover' : 'remove';
}

// Kick hanya untuk host, hanya manusia non-host, dan tidak pernah diri sendiri.
export function canKickPlayer({ role, hostId, target } = {}) {
  if (role !== 'host') return false;
  if (!target || !target.id) return false;
  if (target.id === hostId || target.isHost) return false;
  if (target.isBot) return false;
  return true;
}

function scrubLastRound(state, playerId) {
  const scrub = (value) => {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      return value
        .filter((item) => item !== playerId && !(item && typeof item === 'object' && item.playerId === playerId))
        .map(scrub);
    }
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === playerId) continue;
      if (
        ['winnerId', 'championId', 'solvedBy', 'knocker', 'bidWinnerId', 'starterId', 'nextStarter'].includes(key)
        && item === playerId
      ) {
        out[key] = null;
      } else {
        out[key] = scrub(item);
      }
    }
    return out;
  };
  if (state && state.lastRound) state.lastRound = scrub(state.lastRound);
}

// Terapkan kick ke state permainan yang sedang berjalan.
// Mengembalikan mode ('bot-takeover' | 'remove'), apakah pemain tersisa
// tidak cukup untuk melanjutkan (endedToLobby), dan nama kursi bot bila ada.
export function applyKickToGameState(gameId, state, playerId, { minPlayers = 2 } = {}) {
  if (!state || !Array.isArray(state.players)) return { ok: false, error: 'State permainan tidak valid.' };
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Pemain tidak ditemukan.' };
  const mode = kickModeForGame(gameId);

  if (mode === 'bot-takeover') {
    player.isBot = true;
    if (!/^bot\b/i.test(player.name || '')) player.name = `Bot ${player.name || 'Pemain'}`;
    if (Array.isArray(state.log)) state.log.push({ type: 'playerReplacedByBot', playerId });
    return {
      ok: true,
      mode,
      botName: player.name,
      remainingPlayers: state.players.length,
      endedToLobby: false,
      roundEnded: false,
      gameEnded: state.phase === 'gameEnd',
    };
  }

  const remover = REMOVERS[gameId];
  if (!remover) return { ok: false, error: `Game ${gameId} tidak mendukung kick.` };
  const result = remover(state, playerId);
  if (!result || !result.ok) return result || { ok: false, error: 'Gagal mengeluarkan pemain.' };
  scrubLastRound(state, playerId);
  const remainingPlayers = state.players.length;
  return {
    ok: true,
    mode,
    remainingPlayers,
    endedToLobby: remainingPlayers < minPlayers,
    roundEnded: !!result.roundEnded,
    gameEnded: !!result.gameEnded,
  };
}

// Rencana transisi kembali ke lobby kamar yang sama: kode kamar, roster,
// koneksi, dan token dipertahankan; hanya state permainan yang dibuang.
export function planReturnToLobby({ code, hostPlayers } = {}) {
  return {
    code: code || null,
    playerIds: Array.isArray(hostPlayers) ? hostPlayers.map((p) => p.id) : [],
    keepConnections: true,
    keepTokens: true,
    clearHostState: true,
    clearView: true,
    clearTimers: true,
    clearResults: true,
  };
}
