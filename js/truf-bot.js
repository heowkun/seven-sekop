import { SUITS, cardSuit, cardRank } from './rules.js';
import {
  bidValueOfCard,
  legalTrufCards,
  resolveTrickWinner,
  SUIT_PRIORITY,
} from './truf-rules.js';

function estimateTricks(hand, playerCount = 4) {
  const bySuit = { S: [], H: [], D: [], C: [] };
  for (const card of hand) bySuit[cardSuit(card)].push(cardRank(card));

  let bestSuit = 'S';
  let bestScore = -1;
  for (const suit of SUITS) {
    const ranks = bySuit[suit];
    const suitScore =
      ranks.length * 1.4 +
      ranks.filter((r) => r >= 11).length * 1.5 +
      SUIT_PRIORITY[suit] * 0.05;
    if (suitScore > bestScore) {
      bestScore = suitScore;
      bestSuit = suit;
    }
  }

  let expected = 0;
  for (const suit of SUITS) {
    const ranks = bySuit[suit];
    const isStrongSuit = suit === bestSuit;
    for (const r of ranks) {
      if (r === 14) expected += 0.92;
      else if (r === 13) expected += 0.74;
      else if (r === 12) expected += 0.48;
      else if (r === 11 && isStrongSuit) expected += 0.36;
    }
    if (isStrongSuit && ranks.length >= 4) {
      expected += (ranks.length - 3) * 0.65;
    }
  }

  const scale = playerCount === 2 ? 1.55 : playerCount === 3 ? 1.2 : 1;
  const minBid = playerCount === 2 ? 4 : 1;
  const maxBid = playerCount === 2 ? 10 : 8;
  const targetBid = Math.max(minBid, Math.min(maxBid, Math.round(expected * scale)));
  return { bestSuit, targetBid };
}

function chooseBidCard(hand, playerCount = 4) {
  const { bestSuit, targetBid } = estimateTricks(hand, playerCount);
  const scored = hand.map((card) => {
    const val = bidValueOfCard(card);
    const suit = cardSuit(card);
    const diff = Math.abs(val - targetBid);
    const suitBonus = suit === bestSuit ? -0.4 : 0;
    const priorityTie = -SUIT_PRIORITY[suit] * 0.01;
    return { card, cost: diff + suitBonus + priorityTie };
  });
  scored.sort((a, b) => a.cost - b.cost);
  return scored[0].card;
}

function cardStrength(card, leadSuit, trufSuit) {
  const suit = cardSuit(card);
  const rank = cardRank(card);
  if (suit === trufSuit) return 200 + rank;
  if (suit === leadSuit) return 100 + rank;
  return rank;
}

export function chooseTrufBotAction(state, playerId) {
  if (!state) return null;
  if (state.phase === 'bidding') {
    if (state.bidCards[playerId] !== null) return null;
    const hand = state.hands[playerId] || [];
    if (!hand.length) return null;
    return { type: 'bid', card: chooseBidCard(hand, state.players.length) };
  }

  if (state.phase !== 'playing' || state.turn !== playerId) return null;
  const legal = legalTrufCards(state, playerId);
  if (!legal.length) return null;
  if (legal.length === 1) return { type: 'play', card: legal[0] };

  const bid = state.bids[playerId] || 0;
  const won = state.tricksWon[playerId] || 0;
  const needMore = won < bid;
  const trufSuit = state.trufSuit;

  if (!state.trick.length) {
    const sorted = legal.slice().sort((a, b) => {
      const aTruf = cardSuit(a) === trufSuit ? 1 : 0;
      const bTruf = cardSuit(b) === trufSuit ? 1 : 0;
      if (needMore) {
        if (aTruf !== bTruf) return aTruf - bTruf;
        return cardRank(b) - cardRank(a);
      }
      if (aTruf !== bTruf) return aTruf - bTruf;
      return cardRank(a) - cardRank(b);
    });
    return { type: 'play', card: sorted[0] };
  }

  const leadSuit = cardSuit(state.trick[0].card);
  const currentWinner = resolveTrickWinner(state.trick, trufSuit);
  const currentWinPlay = state.trick.find((p) => p.playerId === currentWinner);
  const currentBestStrength = cardStrength(currentWinPlay.card, leadSuit, trufSuit);

  const winners = [];
  const losers = [];
  for (const card of legal) {
    if (cardStrength(card, leadSuit, trufSuit) > currentBestStrength) winners.push(card);
    else losers.push(card);
  }

  if (needMore) {
    if (winners.length > 0) {
      winners.sort((a, b) => cardStrength(a, leadSuit, trufSuit) - cardStrength(b, leadSuit, trufSuit));
      return { type: 'play', card: winners[0] };
    }
    losers.sort((a, b) => cardStrength(a, leadSuit, trufSuit) - cardStrength(b, leadSuit, trufSuit));
    return { type: 'play', card: losers[0] };
  }

  if (losers.length > 0) {
    losers.sort((a, b) => cardStrength(b, leadSuit, trufSuit) - cardStrength(a, leadSuit, trufSuit));
    return { type: 'play', card: losers[0] };
  }
  winners.sort((a, b) => cardStrength(a, leadSuit, trufSuit) - cardStrength(b, leadSuit, trufSuit));
  return { type: 'play', card: winners[0] };
}
