import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMuted,
  setMuted,
  toggleMuted,
  unlockAudio,
  playCardPlaySound,
  playCardDrawSound,
  playCardDiscardSound,
  playPassSound,
  playUnoCallSound,
  playDiceRollSound,
  playStepSound,
  playCaptureSound,
} from '../js/sound.js';

test('modul suara aman dipanggil di lingkungan non-browser (Node)', () => {
  assert.equal(typeof isMuted(), 'boolean');
  assert.doesNotThrow(() => {
    setMuted(true);
    toggleMuted();
    unlockAudio();
    playCardPlaySound();
    playCardPlaySound({ special: true });
    playCardDrawSound(1);
    playCardDrawSound(3);
    playCardDiscardSound();
    playPassSound();
    playUnoCallSound();
    playDiceRollSound();
    playStepSound(0, false);
    playStepSound(3, true);
    playCaptureSound();
  });
});
