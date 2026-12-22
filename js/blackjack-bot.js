import { handValue } from './blackjack-rules.js';

// Strategi sederhana: stand di 17+, hit di 16 ke bawah, double di 9/10/11 pada dua kartu pertama.
export function chooseBlackjackBotAction(state, playerId) {
  if (!state || state.phase !== 'playing' || state.turn !== playerId) return null;
  if (!state.hands || !Array.isArray(state.hands[playerId])) return null;
  if ((state.statuses && state.statuses[playerId]) !== 'playing') return null;
  const cards = state.hands[playerId];
  const { total } = handValue(cards);
  if (cards.length === 2 && total >= 9 && total <= 11) {
    return { type: 'double' };
  }
  if (total >= 17) {
    return { type: 'stand' };
  }
  return { type: 'hit' };
}
