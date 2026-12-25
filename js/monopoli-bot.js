import { MONO_BAIL, tileAt } from './monopoli-rules.js';

export function chooseMonopolyBotAction(state, playerId) {
  if (!state || state.phase !== 'playing' || state.turn !== playerId) return null;
  const player = state.players.find((p) => p.id === playerId && !p.bankrupt);
  if (!player) return null;

  if (state.turnPhase === 'roll') {
    if (player.inJail) {
      if (player.escapeCards > 0) return { type: 'useEscape' };
      if (player.cash >= MONO_BAIL + 250) return { type: 'payBail' };
    }
    return { type: 'roll' };
  }
  if (state.turnPhase === 'buy') {
    const tile = tileAt(player.pos);
    if (tile && player.cash >= tile.price + 100) return { type: 'buy' };
    if (tile && player.cash >= tile.price && state.round <= 3) return { type: 'buy' };
    return { type: 'skip' };
  }
  if (state.turnPhase === 'upgrade') {
    const tile = tileAt(player.pos);
    if (tile && tile.buildCost && player.cash >= tile.buildCost + 200) return { type: 'upgrade' };
    return { type: 'skip' };
  }
  if (state.turnPhase === 'end') {
    return { type: 'endTurn' };
  }
  return null;
}
