import { COLORS, isWild, cardColor, cardValue, legalMoves } from './uno-rules.js';

const UNO_CALL_RATE = 0.85;

function playAction(card, hand, rng) {
  const action = { type: 'play', card, color: isWild(card) ? chooseUnoColor(hand, rng) : null };
  if (hand.length === 2 && rng() < UNO_CALL_RATE) action.uno = true;
  return action;
}

function colorCounts(hand) {
  const counts = { R: 0, Y: 0, G: 0, B: 0 };
  for (const c of hand) if (!isWild(c)) counts[c[0]]++;
  return counts;
}

export function chooseUnoColor(hand, rng = Math.random) {
  const counts = colorCounts(hand);
  let best = 'R';
  let bestN = -1;
  for (const c of COLORS) {
    if (counts[c] > bestN) {
      bestN = counts[c];
      best = c;
    }
  }
  if (bestN <= 0) return COLORS[Math.floor(rng() * COLORS.length)];
  return best;
}

function playScore(card, hand) {
  if (card === 'W+4') return 5;
  if (card === 'W') return 4;
  const counts = colorCounts(hand);
  const colorBonus = counts[cardColor(card)] * 0.5;
  const value = cardValue(card);
  if (value === '+2') return 30 + colorBonus;
  if (value === 'X') return 28 + colorBonus;
  if (value === 'V') return 26 + colorBonus;
  return Number(value) + colorBonus;
}

export function chooseUnoBotAction(state, playerId, rng = Math.random) {
  const hand = state.hands[playerId] || [];
  const called = !!(state.unoCalled && state.unoCalled[playerId]);
  if (hand.length === 1 && !called) return { type: 'callUno' };
  const pending = Array.isArray(state.unoPending) ? state.unoPending : [];
  if (pending.some((id) => id !== playerId)) return { type: 'callUno' };
  const moves = legalMoves(state, playerId);
  if (moves.plays.length > 0) {
    if (state.drawnCard) return playAction(state.drawnCard, hand, rng);
    const sorted = moves.plays
      .slice()
      .sort((a, b) => playScore(b, hand) - playScore(a, hand));
    return playAction(sorted[0], hand, rng);
  }
  if (moves.canDraw) return { type: 'draw' };
  if (moves.canPass) return { type: 'pass' };
  return null;
}
