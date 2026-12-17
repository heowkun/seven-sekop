import { CARD41_TARGET, points41, score41 } from './kartu41-rules.js';

function takeableTop(state, playerId) {
  if (!state || !Array.isArray(state.discard) || !state.discard.length) return null;
  if (state.lastDiscard && state.lastDiscard.playerId === playerId) return null;
  return state.discard[state.discard.length - 1];
}

function bestDiscardFrom(hand) {
  let best = null;
  for (let i = 0; i < hand.length; i += 1) {
    const card = hand[i];
    const rest = hand.slice(0, i).concat(hand.slice(i + 1));
    const candidate = {
      card,
      nextScore: score41(rest),
      point: points41(card),
      index: i,
    };
    if (!best) {
      best = candidate;
      continue;
    }
    if (candidate.nextScore !== best.nextScore) {
      if (candidate.nextScore > best.nextScore) best = candidate;
      continue;
    }
    if (candidate.point !== best.point) {
      if (candidate.point < best.point) best = candidate;
    }
  }
  return best;
}

export function chooseKartu41BotAction(state, playerId) {
  const hand = (state && state.hands[playerId]) || [];
  if (!hand.length) return null;
  const score = score41(hand);
  if (!state.drawn) {
    if (score === CARD41_TARGET) return { type: 'knock' };
    const top = takeableTop(state, playerId);
    if (top) {
      const choice = bestDiscardFrom(hand.concat([top]));
      if (choice.nextScore > score) return { type: 'takeDiscard' };
    }
    return { type: 'draw' };
  }
  const best = bestDiscardFrom(hand);
  return { type: 'discard', card: best.card };
}
