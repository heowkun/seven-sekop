import { COLORS, isWild, cardColor, cardValue, drawValue, legalMoves, isEliminated, activePlayers } from './uno-rules.js';

const UNO_CALL_RATE = 0.85;

function chooseSwapTarget(state, playerId) {
  const others = activePlayers(state).filter((p) => p.id !== playerId);
  let best = others[0] || null;
  let bestCount = best ? (state.hands[best.id] || []).length : Infinity;
  for (const p of others) {
    const count = (state.hands[p.id] || []).length;
    if (count < bestCount) {
      best = p;
      bestCount = count;
    }
  }
  return best ? best.id : null;
}

function playAction(state, card, hand, rng) {
  const action = { type: 'play', card, color: isWild(card) ? chooseUnoColor(hand, rng) : null };
  if (hand.length === 2 && rng() < UNO_CALL_RATE) action.uno = true;
  if (state && state.ruleset === 'noMercy' && !isWild(card) && card.slice(1) === '7' && activePlayers(state).length > 1) {
    const swapWith = chooseSwapTarget(state, state.turn);
    if (swapWith) action.swapWith = swapWith;
  }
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
  if (card === 'W+10') return 8;
  if (card === 'W+6') return 7;
  if (card === 'WR4') return 6;
  if (card === 'WRO') return 5.5;
  if (card === 'W+4') return 5;
  if (card === 'W') return 4;
  const counts = colorCounts(hand);
  const colorBonus = counts[cardColor(card)] * 0.5;
  const value = cardValue(card);
  if (value === '+2') return 30 + colorBonus;
  if (value === 'E') return 29 + colorBonus;
  if (value === 'X') return 28 + colorBonus;
  if (value === '+4') return 27 + colorBonus;
  if (value === 'V') return 26 + colorBonus;
  if (value === 'D') return 24 + colorBonus;
  if (value === '7') return Number(value) + colorBonus + 2;
  return Number(value) + colorBonus;
}

function chooseStackPlay(state, playerId, plays, rng) {
  const sorted = plays.slice().sort((a, b) => drawValue(b) - drawValue(a));
  return playAction(state, sorted[0], state.hands[playerId] || [], rng);
}

export function chooseUnoBotAction(state, playerId, rng = Math.random) {
  if (isEliminated(state, playerId)) return null;
  const hand = state.hands[playerId] || [];
  const called = !!(state.unoCalled && state.unoCalled[playerId]);
  const pending = Array.isArray(state.unoPending) ? state.unoPending : [];
  if (state.ruleset !== 'noMercy' || !state.drawStack) {
    if (hand.length === 1 && !called) return { type: 'callUno' };
    if (pending.some((id) => id !== playerId)) return { type: 'callUno' };
  }
  const moves = legalMoves(state, playerId);
  if (moves.canTake) {
    if (moves.plays.length > 0) return chooseStackPlay(state, playerId, moves.plays, rng);
    return { type: 'takeDraw' };
  }
  if (moves.plays.length > 0) {
    if (state.drawnCard) return playAction(state, state.drawnCard, hand, rng);
    const sorted = moves.plays
      .slice()
      .sort((a, b) => playScore(b, hand) - playScore(a, hand));
    return playAction(state, sorted[0], hand, rng);
  }
  if (moves.canDraw) return { type: 'draw' };
  if (moves.canPass) return { type: 'pass' };
  return null;
}
