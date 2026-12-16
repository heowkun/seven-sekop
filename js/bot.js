import { cardPoints, cardRank, legalMoves } from './rules.js';

function playPriority(state, move, hand) {
  const rank = cardRank(move.card);
  if (rank === 14) {
    if (move.aceSide === 'low') return 9;
    const otherAces = hand.filter((card) => cardRank(card) === 14).length - 1;
    return otherAces > 0 ? 4 : 16;
  }
  return cardPoints(move.card, state.aceMode);
}

function discardPriority(state, card) {
  const rank = cardRank(card);
  if (rank === 14) {
    if (state.aceMode === 'low') return 1;
    if (state.aceMode === 'high') return 15;
    return 16;
  }
  return cardPoints(card, state.aceMode);
}

export function chooseBotAction(state, playerId) {
  const moves = legalMoves(state, playerId);
  if (moves.plays.length > 0) {
    const hand = state.hands[playerId] || [];
    const sorted = moves.plays.slice().sort((a, b) => playPriority(state, b, hand) - playPriority(state, a, hand));
    const pick = sorted[0];
    return { type: 'play', card: pick.card, aceSide: pick.aceSide };
  }
  if (moves.discards.length > 0) {
    const sorted = moves.discards.slice().sort((a, b) => discardPriority(state, a) - discardPriority(state, b));
    return { type: 'discard', card: sorted[0] };
  }
  if (moves.canPass) return { type: 'pass' };
  return null;
}
