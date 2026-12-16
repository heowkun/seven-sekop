import {
  TRACK,
  START_INDEX,
  TRACK_LAST,
  HOME_START,
  FINISH,
  LUDO_COLOR_NAMES,
  isSafeProgress,
  legalMovesFor,
} from './ludo-rules.js';

function randomValue(rng) {
  try {
    const value = Number(rng());
    return Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.999999) : 0.5;
  } catch {
    return 0.5;
  }
}

function threatCount(state, playerId, color, to) {
  if (to < 0 || to > TRACK_LAST) return 0;
  const destination = (START_INDEX[color] + to) % TRACK.length;
  let threats = 0;
  for (const opponent of state.players) {
    if (opponent.id === playerId) continue;
    const tokens = state.tokens[opponent.id] || [];
    for (const progress of tokens) {
      if (progress < 0 || progress > TRACK_LAST) continue;
      const position = (START_INDEX[opponent.color] + progress) % TRACK.length;
      const distance = (destination - position + TRACK.length) % TRACK.length;
      if (distance >= 1 && distance <= 6 && progress + distance <= TRACK_LAST) threats += 1;
    }
  }
  return threats;
}

export function scoreLudoMove(state, playerId, move, rng = Math.random) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return -Infinity;
  let score = randomValue(rng) * 0.9;
  if (move.home) score += 140;
  if (move.capture > 0) {
    score += 60 * move.capture;
    for (const victim of move.victims) {
      const progress = state.tokens[victim.playerId]?.[victim.token] ?? 0;
      score += Math.max(0, progress) * 1.1;
    }
  }
  if (move.from === -1) score += 32;
  if (move.to >= HOME_START && move.to < FINISH) score += 22;
  if (move.to <= TRACK_LAST) {
    if (move.safe) score += 10;
    else score -= 18 * threatCount(state, playerId, player.color, move.to);
    score += Math.max(0, move.to) * 0.15;
  }
  if (move.capture === 0 && !move.safe && move.to <= TRACK_LAST) score -= 3;
  return score;
}

export function chooseLudoBotAction(state, playerId, rng = Math.random) {
  if (!state || state.phase !== 'playing' || state.turn !== playerId) return null;
  if (state.dice === null) return { type: 'roll' };
  const moves = legalMovesFor(state, playerId);
  if (!moves.length) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const move of moves) {
    const score = scoreLudoMove(state, playerId, move, rng);
    if (score > bestScore) {
      best = move;
      bestScore = score;
    }
  }
  return best ? { type: 'move', token: best.token } : null;
}

export function describeLudoMove(state, move) {
  if (!move) return '';
  const player = state.players.find((p) => p.id === move.playerId);
  const color = player ? LUDO_COLOR_NAMES[player.color] : '';
  if (move.from === -1) return `bidak ${color} keluar dari markas`;
  if (move.home) return `bidak ${color} masuk rumah`;
  if (move.captured && move.captured.length) return `bidak ${color} menangkap lawan`;
  return `bidak ${color} maju`;
}
