import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMuted,
  setMuted,
  toggleMuted,
  unlockAudio,
  playCardPlaySound,
  playCardSlamSound,
  playCardDrawSound,
  playCardDealSound,
  playCardDiscardSound,
  playPassSound,
  playUnoCallSound,
  playDiceRollSound,
  playStepSound,
  playCaptureSound,
  playCardFlipSound,
  playChipSound,
  playBlackjackWinSound,
  playBlackjackLoseSound,
  playBlackjackPushSound,
  playBlackjackFanfareSound,
  playCapsaComboSound,
  speakCombo,
  cancelSpeech,
} from '../js/sound.js';

test('modul suara aman dipanggil di lingkungan non-browser (Node)', () => {
  assert.equal(typeof isMuted(), 'boolean');
  assert.doesNotThrow(() => {
    setMuted(true);
    toggleMuted();
    unlockAudio();
    playCardPlaySound();
    playCardPlaySound({ special: true });
    playCardSlamSound();
    playCardSlamSound({ strong: true });
    playCardDrawSound(1);
    playCardDrawSound(3);
    playCardDealSound();
    playCardDiscardSound();
    playPassSound();
    playUnoCallSound();
    playDiceRollSound();
    playStepSound(0, false);
    playStepSound(3, true);
    playCaptureSound();
    playCardFlipSound();
    playChipSound();
    playBlackjackWinSound();
    playBlackjackLoseSound();
    playBlackjackPushSound();
    playBlackjackFanfareSound();
    playCapsaComboSound('single');
    playCapsaComboSound('straightFlush');
    assert.equal(speakCombo('Straight Flush'), false);
    cancelSpeech();
  });
});

test('modul suara Blackjack aman dipanggil dengan AudioContext tiruan', () => {
  const calls = [];
  const makeNode = (kind) => {
    const node = {
      kind,
      frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
      Q: { setValueAtTime() {} },
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
      type: '',
      buffer: null,
      connect() {},
      start(t) { calls.push([kind, 'start', t]); },
      stop() {},
    };
    return node;
  };
  const fakeCtx = {
    currentTime: 1,
    sampleRate: 48000,
    state: 'running',
    destination: {},
    createBuffer(channels, len) { return { sampleRate: 48000, getChannelData: () => new Float32Array(len) }; },
    createBufferSource: () => makeNode('src'),
    createBiquadFilter: () => makeNode('filter'),
    createGain: () => makeNode('gain'),
    createOscillator: () => makeNode('osc'),
    resume() { return Promise.resolve(); },
  };
  const prevWindow = globalThis.window;
  const prevStorage = globalThis.localStorage;
  globalThis.window = { AudioContext: function FakeAudioContext() { return fakeCtx; } };
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
  try {
    setMuted(false);
    for (const fn of [playCardFlipSound, playChipSound, playBlackjackWinSound, playBlackjackLoseSound, playBlackjackPushSound, playBlackjackFanfareSound, () => playCapsaComboSound('fullHouse')]) {
      const before = calls.length;
      fn();
      assert.ok(calls.length > before, `${fn.name || 'playCapsaComboSound'} harus menjadwalkan suara`);
    }
    const oscCount = calls.filter((c) => c[0] === 'osc').length;
    assert.ok(oscCount > 10, 'suara Blackjack harus memakai oscillator nada');
    setMuted(true);
    const mutedBefore = calls.length;
    playBlackjackFanfareSound();
    assert.equal(calls.length, mutedBefore, 'saat mute tidak ada suara yang dijadwalkan');
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
    setMuted(false);
  }
});
