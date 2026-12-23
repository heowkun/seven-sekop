import { canBeatCapsa, capsaCardPower, listCapsaCombos } from './capsa-rules.js';

function comboCompare(a, b) {
  if (a.tier !== b.tier) return a.tier - b.tier;
  return a.key - b.key;
}

export function chooseCapsaBotAction(state, playerId) {
  if (!state || state.phase !== 'playing' || state.turn !== playerId) return null;
  const hand = state.hands && state.hands[playerId];
  if (!Array.isArray(hand) || !hand.length) return null;

  const tableCombo = state.tablePlay ? state.tablePlay.combo : null;
  const requireCard = state.mustIncludeOpening ? state.openingCard : null;

  // 1. Jika memimpin giliran (meja kosong)
  if (!tableCombo) {
    const combos = listCapsaCombos(hand, { sizes: [5, 3, 2, 1], requireCard });
    if (!combos.length) return null;
    // Prioritaskan menghabiskan kombinasi 5 kartu terlemah, lalu triple, pair, single
    const bySize = (s) => combos.filter((c) => c.size === s).sort(comboCompare);
    for (const s of [5, 3, 2, 1]) {
      const list = bySize(s);
      if (!list.length) continue;
      // Jangan buang Pair/Triple 2 terlalu awal bila masih ada pilihan lebih kecil
      if ((s === 2 || s === 3) && hand.length > s && list[0].key >= 12 * 4) continue;
      return { type: 'play', cards: list[0].cards };
    }
    return { type: 'play', cards: combos.sort(comboCompare)[0].cards };
  }

  // 2. Mengikuti meja: pilih kombinasi terlemah yang mengalahkan meja
  const combos = listCapsaCombos(hand, { sizes: [tableCombo.size], requireCard })
    .filter((c) => canBeatCapsa(c, tableCombo))
    .sort(comboCompare);

  if (!combos.length) return { type: 'pass' };

  const best = combos[0];
  // Jika tinggal bisa langsung menang putaran, mainkan!
  if (best.cards.length === hand.length) return { type: 'play', cards: best.cards };

  // Jika harus membakar kartu 2 tunggal saat lawan masih banyak kartu dan bukan langkah terpaksa, kadang simpan
  const minOppCards = Math.min(
    ...state.players.filter((p) => p.id !== playerId).map((p) => (state.hands[p.id] || []).length)
  );
  if (
    best.size === 1 &&
    capsaCardPower(best.cards[0]) >= 12 * 4 &&
    minOppCards > 3 &&
    hand.length > 4 &&
    tableCombo.key < 11 * 4
  ) {
    return { type: 'pass' };
  }

  return { type: 'play', cards: best.cards };
}
