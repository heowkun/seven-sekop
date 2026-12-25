import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MONO_BOARD_SIZE,
  MONO_DEFAULT_CASH,
  MONO_PASS_GO,
  MONO_BAIL,
  clampMonoCash,
  createMonopolyMatch,
  monopolyAction,
  monopolyView,
  resetMonopolyMatch,
  computeRent,
  tileAt,
} from '../js/monopoli-rules.js';
import { chooseMonopolyBotAction } from '../js/monopoli-bot.js';

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makePlayers(n = 3) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + (i + 1),
    name: 'P' + (i + 1),
    isBot: i > 0,
  }));
}

test('clamp modal awal dan validasi jumlah pemain 2–4', () => {
  assert.equal(clampMonoCash(500), 800);
  assert.equal(clampMonoCash(9999), 3000);
  assert.equal(clampMonoCash(1540), 1500);
  assert.throws(() => createMonopolyMatch(makePlayers(1)), /2–4/);
  assert.throws(() => createMonopolyMatch(makePlayers(5)), /2–4/);
});

test('beli properti, bangun level 1–3, dan sewa ke lawan', () => {
  const state = createMonopolyMatch(makePlayers(2), { startCash: MONO_DEFAULT_CASH }, seeded(1));
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 'p1');
  assert.equal(state.players[0].cash, 1500);

  // Pindah p1 ke properti 1 (Lembah Hijau, harga 120)
  state.players[0].pos = 1;
  state.turnPhase = 'buy';
  assert.equal(monopolyAction(state, 'p1', { type: 'buy' }).ok, true);
  assert.equal(state.properties[1].ownerId, 'p1');
  assert.equal(state.players[0].cash, 1380);
  assert.equal(state.turn, 'p2');

  // p2 mendarat di properti 1 -> bayar sewa dasar 16
  const tile = tileAt(1);
  assert.equal(computeRent(state, tile, 'p1', 7), 16);
  state.turn = 'p1';
  state.players[0].pos = 1;
  state.turnPhase = 'upgrade';
  assert.equal(monopolyAction(state, 'p1', { type: 'upgrade' }).ok, true);
  assert.equal(state.properties[1].level, 1);
  assert.equal(computeRent(state, tile, 'p1', 7), 48);

  const view = monopolyView(state, 'p1', { extra: { code: 'MONO' } });
  assert.equal(view.code, 'MONO');
  assert.equal(view.properties[1].level, 1);
  assert.equal(view.players.length, 2);
});

test('jebakan kurungan, tebusan, dan reset match', () => {
  const state = createMonopolyMatch(makePlayers(2), { startCash: 1000 }, seeded(2));
  const p1 = state.players[0];
  p1.pos = 10;
  p1.inJail = true;
  assert.equal(monopolyAction(state, 'p1', { type: 'payBail' }).ok, true);
  assert.equal(p1.inJail, false);
  assert.equal(p1.cash, 1000 - MONO_BAIL);

  assert.equal(resetMonopolyMatch(state).ok, true);
  assert.equal(state.round, 1);
  assert.equal(state.players[0].cash, 1000);
  assert.equal(state.players[0].pos, 0);
  assert.equal(state.properties[1].ownerId, null);
  assert.equal(MONO_BOARD_SIZE, 40);
  assert.equal(MONO_PASS_GO, 200);
  assert.equal(tileAt(2).type, 'scroll');
  assert.equal(tileAt(7).type, 'blessing');
  assert.equal(tileAt(4).short, 'UPETI');
});

test('simulasi bot penuh 2–4 pemain tanpa aksi ilegal', () => {
  for (const n of [2, 3, 4]) {
    const rng = seeded(77 + n);
    const state = createMonopolyMatch(makePlayers(n).map((p) => ({ ...p, isBot: true })), { startCash: 900 }, rng);
    let steps = 0;
    while (state.phase === 'playing' && steps < 4000) {
      steps += 1;
      const action = chooseMonopolyBotAction(state, state.turn);
      assert.ok(action, `Bot tidak punya aksi pada step ${steps}`);
      const res = monopolyAction(state, state.turn, action, rng);
      assert.equal(res.ok, true, `Aksi bot gagal: ${JSON.stringify(action)} -> ${res.error}`);
    }
    assert.ok(steps > 10);
  }
});
