export function chooseTebakKataBotAction(state, playerId) {
  if (!state || state.phase !== 'playing') return null;
  const status = state.roundStatus[playerId] || 'active';
  if (status !== 'active') return null;
  if (state.solvedBy) return null;
  if (!state.word) return null;
  return { type: 'guess', text: state.word };
}
