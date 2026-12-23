const MUTE_KEY = 'seven-sekop:muted';
const LEGACY_LUDO_MUTE_KEY = 'seven-sekop:ludo-muted';

let audioCtx = null;
let noiseBuffer = null;

export function isMuted() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const val = localStorage.getItem(MUTE_KEY);
    if (val !== null) return val === '1';
    return localStorage.getItem(LEGACY_LUDO_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      localStorage.setItem(LEGACY_LUDO_MUTE_KEY, muted ? '1' : '0');
    }
    if (muted) cancelSpeech();
  } catch (e) {
    void e;
  }
}

export function toggleMuted() {
  const next = !isMuted();
  setMuted(next);
  if (!next) unlockAudio();
  return next;
}

export function getAudioContext() {
  if (typeof window === 'undefined' || isMuted()) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  return getAudioContext();
}

function getNoiseBuffer(ctx) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.12);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

export function playCardPlaySound({ special = false } = {}) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750, now);
    filter.frequency.exponentialRampToValueAtTime(850, now + 0.055);
    filter.Q.setValueAtTime(1.8, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.065);

    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(210, now);
    thump.frequency.exponentialRampToValueAtTime(85, now + 0.045);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.16, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    thump.connect(tg);
    tg.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.055);

    if (special) {
      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(660, now + 0.02);
      ping.frequency.exponentialRampToValueAtTime(880, now + 0.14);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.09, now + 0.02);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      ping.connect(pg);
      pg.connect(ctx.destination);
      ping.start(now + 0.02);
      ping.stop(now + 0.17);
    }
  } catch (e) {
    void e;
  }
}

export function playCardSlamSound({ strong = false } = {}) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(strong ? 1150 : 1550, now);
    filter.frequency.exponentialRampToValueAtTime(strong ? 480 : 680, now + 0.07);
    filter.Q.setValueAtTime(1.15, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(strong ? 0.34 : 0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.09);

    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(strong ? 185 : 155, now);
    thump.frequency.exponentialRampToValueAtTime(strong ? 55 : 66, now + 0.07);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(strong ? 0.28 : 0.19, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    thump.connect(tg);
    tg.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.1);

    const pings = strong ? [1568, 2093, 2637] : [1760, 2349];
    pings.forEach((freq, i) => {
      const t = now + 0.04 + i * 0.035;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(strong ? 0.055 : 0.035, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  } catch (e) {
    void e;
  }
}

export function playCardDrawSound(count = 1) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const n = Math.min(Math.max(1, count), 3);
    const buf = getNoiseBuffer(ctx);
    const now = ctx.currentTime;
    for (let i = 0; i < n; i++) {
      const t = now + i * 0.07;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, t);
      filter.frequency.exponentialRampToValueAtTime(2500, t + 0.075);
      filter.Q.setValueAtTime(1.5, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.03, t);
      gain.gain.linearRampToValueAtTime(0.19, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.09);
    }
  } catch (e) {
    void e;
  }
}

export function playCardDealSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(1150, now + 0.045);
    filter.Q.setValueAtTime(1.1, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.06);

    const tick = ctx.createOscillator();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(430, now);
    tick.frequency.exponentialRampToValueAtTime(640, now + 0.03);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.06, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    tick.connect(tg);
    tg.connect(ctx.destination);
    tick.start(now);
    tick.stop(now + 0.045);
  } catch (e) {
    void e;
  }
}

export function playCardDiscardSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.16, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.065);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.055);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.13, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  } catch (e) {
    void e;
  }
}

export function playPassSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(200, now + 0.045);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } catch (e) {
    void e;
  }
}

export function playUnoCallSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [783.99, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  } catch (e) {
    void e;
  }
}

export function playDiceRollSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const offsets = [0, 0.065, 0.135, 0.215, 0.3, 0.395, 0.495];
    const buf = getNoiseBuffer(ctx);
    offsets.forEach((dt, idx) => {
      const t = now + dt;
      const isFinal = idx === offsets.length - 1;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isFinal ? 950 : 1200 + (idx % 3) * 320, t);
      filter.Q.setValueAtTime(2.6, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(isFinal ? 0.24 : 0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (isFinal ? 0.07 : 0.045));
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.075);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isFinal ? 260 : 340 + (idx % 4) * 55, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.04);
      const og = ctx.createGain();
      og.gain.setValueAtTime(isFinal ? 0.18 : 0.09, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(og);
      og.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    });
  } catch (e) {
    void e;
  }
}

export function playStepSound(stepIndex, isHome) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const base = 360 + Math.min(stepIndex, 6) * 28;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.58, now + 0.055);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);

    if (isHome) {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const t = now + 0.04 + i * 0.065;
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.19);
      });
    }
  } catch (e) {
    void e;
  }
}

export function playCaptureSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } catch (e) {
    void e;
  }
}

export function playBidRevealSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [659.25, 783.99, 987.77].forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  } catch (e) {
    void e;
  }
}

export function playTrickWinSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const buf = getNoiseBuffer(ctx);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + 0.11);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.14, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.12);

    [523.25, 783.99].forEach((freq, i) => {
      const t = now + 0.04 + i * 0.07;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  } catch (e) {
    void e;
  }
}

function bjTone(ctx, { freq, start, duration, type = 'sine', gain = 0.1, endFreq = null }) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(gain, start + Math.min(0.012, duration * 0.2));
  g.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function playCardFlipSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.09);
    filter.Q.setValueAtTime(1.4, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.14, now + 0.03);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.12);
    bjTone(ctx, { freq: 520, endFreq: 760, start: now + 0.04, duration: 0.07, type: 'triangle', gain: 0.055 });
  } catch (e) {
    void e;
  }
}

export function playChipSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const buf = getNoiseBuffer(ctx);
    const hits = [0, 0.055, 0.115];
    hits.forEach((dt, idx) => {
      const t = now + dt;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(3200 + idx * 420, t);
      filter.Q.setValueAtTime(6, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.12, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.04);
      bjTone(ctx, { freq: 2350 + idx * 210, start: t, duration: 0.09, type: 'triangle', gain: 0.05 });
    });
  } catch (e) {
    void e;
  }
}

export function playBlackjackWinSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.085;
      bjTone(ctx, { freq, start: t, duration: 0.22, type: 'triangle', gain: 0.12 });
      bjTone(ctx, { freq: freq * 2, start: t, duration: 0.14, type: 'sine', gain: 0.035 });
    });
  } catch (e) {
    void e;
  }
}

export function playBlackjackLoseSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    bjTone(ctx, { freq: 220, start: now, duration: 0.34, type: 'sawtooth', gain: 0.06, endFreq: 150 });
    bjTone(ctx, { freq: 330, start: now, duration: 0.32, type: 'triangle', gain: 0.1, endFreq: 220 });
    bjTone(ctx, { freq: 196, start: now + 0.17, duration: 0.4, type: 'triangle', gain: 0.09, endFreq: 123.5 });
  } catch (e) {
    void e;
  }
}

export function playBlackjackPushSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [0, 0.14].forEach((dt) => {
      bjTone(ctx, { freq: 392, start: now + dt, duration: 0.16, type: 'sine', gain: 0.1 });
      bjTone(ctx, { freq: 784, start: now + dt, duration: 0.08, type: 'triangle', gain: 0.03 });
    });
  } catch (e) {
    void e;
  }
}

export function playBlackjackFanfareSound() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [
      { f: 392.0, t: 0, d: 0.12 },
      { f: 523.25, t: 0.1, d: 0.12 },
      { f: 659.25, t: 0.2, d: 0.12 },
      { f: 783.99, t: 0.3, d: 0.18 },
      { f: 1046.5, t: 0.46, d: 0.42 },
    ];
    notes.forEach(({ f, t, d }) => {
      bjTone(ctx, { freq: f, start: now + t, duration: d, type: 'triangle', gain: 0.13 });
      bjTone(ctx, { freq: f * 1.5, start: now + t, duration: d * 0.7, type: 'sine', gain: 0.035 });
    });
    const sparkle = [1567.98, 2093.0, 1567.98, 2637.02];
    sparkle.forEach((freq, i) => {
      bjTone(ctx, { freq, start: now + 0.52 + i * 0.075, duration: 0.2, type: 'sine', gain: 0.04 });
    });
  } catch (e) {
    void e;
  }
}

export function cancelSpeech() {
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
      window.speechSynthesis.cancel();
    }
  } catch (e) {
    void e;
  }
}

export function speakCombo(text, { lang = 'en-US', rate = 1.06, pitch = 0.96, volume = 0.92 } = {}) {
  if (!text || typeof window === 'undefined' || isMuted()) return false;
  try {
    const synth = window.speechSynthesis;
    const Utterance = window.SpeechSynthesisUtterance;
    if (!synth || typeof synth.speak !== 'function' || typeof Utterance !== 'function') return false;
    synth.cancel();
    const utter = new Utterance(String(text));
    utter.lang = lang;
    utter.rate = rate;
    utter.pitch = pitch;
    utter.volume = volume;
    if (typeof synth.getVoices === 'function') {
      const voices = synth.getVoices() || [];
      const prefix = String(lang || 'en').slice(0, 2).toLowerCase();
      const match =
        voices.find((v) => v && v.lang && v.lang.toLowerCase() === String(lang).toLowerCase()) ||
        voices.find((v) => v && v.lang && v.lang.toLowerCase().startsWith(prefix));
      if (match) utter.voice = match;
    }
    synth.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function playCapsaComboSound(type) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    if (type === 'single') {
      playCardSlamSound({ strong: false });
      return;
    }
    if (type === 'pair' || type === 'triple') {
      playCardSlamSound({ strong: type === 'triple' });
      bjTone(ctx, { freq: type === 'triple' ? 392 : 330, start: now + 0.04, duration: 0.14, type: 'triangle', gain: 0.08 });
      return;
    }
    // Kombinasi 5 kartu: impact + akor bar hangat
    playCardSlamSound({ strong: true });
    const chords = {
      straight: [392, 493.88, 587.33],
      flush: [440, 554.37, 659.25],
      fullHouse: [392, 493.88, 587.33, 783.99],
      fourOfAKind: [293.66, 440, 587.33, 739.99, 880],
      straightFlush: [392, 523.25, 659.25, 783.99, 1046.5],
      royalFlush: [392, 523.25, 659.25, 783.99, 1046.5, 1318.5],
    };
    const notes = chords[type] || chords.straight;
    notes.forEach((freq, i) => {
      const t = now + 0.05 + i * 0.055;
      bjTone(ctx, { freq, start: t, duration: type === 'royalFlush' ? 0.36 : 0.24, type: 'triangle', gain: 0.1 });
      bjTone(ctx, { freq: freq * 2, start: t, duration: 0.15, type: 'sine', gain: 0.03 });
    });
  } catch (e) {
    void e;
  }
}
