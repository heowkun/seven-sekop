import {
  TRACK,
  START_INDEX,
  SAFE_INDEXES,
  HOME_COORDS,
  YARD_SLOTS,
  FINISH,
  HOME_START,
  LUDO_COLOR_NAMES,
  LUDO_COLOR_HEX,
  cellForProgress,
  createLudoMatch,
  resetLudoMatch,
  rollLudoDice,
  moveLudoToken,
  ludoViewForPlayer,
} from '../ludo-rules.js';
import { chooseLudoBotAction } from '../ludo-bot.js';

export const meta = {
  id: 'ludo',
  title: 'Ludo',
  tagline: 'Balap 4 bidak pulang ke rumah · 2–4 pemain, bisa lawan bot',
  icon: '⚄',
  minPlayers: 2,
  maxPlayers: 4,
};

const BOARD_SIZE = 15;
const COLOR_ORDER = ['R', 'G', 'Y', 'B'];
const MUTE_KEY = 'seven-sekop:ludo-muted';
const STEP_MS = 145;
const ROLL_MS = 580;

const FINISH_SLOTS = {
  R: [[42.2, 45.4], [42.2, 54.6], [44.7, 48.0], [44.7, 52.0]],
  G: [[45.4, 42.2], [54.6, 42.2], [48.0, 44.7], [52.0, 44.7]],
  Y: [[57.8, 45.4], [57.8, 54.6], [55.3, 48.0], [55.3, 52.0]],
  B: [[45.4, 57.8], [54.6, 57.8], [48.0, 55.3], [52.0, 55.3]],
};

const CROWN_SVG = `<svg viewBox="0 0 24 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M2 14.5L4.4 4.8L9.3 9.8L12 2.6L14.7 9.8L19.6 4.8L22 14.5H2Z" fill="#ffe066" stroke="#6b4400" stroke-width="1.8" stroke-linejoin="round"/>
  <rect x="3" y="14.7" width="18" height="2.4" rx="1.2" fill="#f2b729" stroke="#6b4400" stroke-width="1.2"/>
</svg>`;

const viewState = {
  matchId: null,
  rollNumber: 0,
  moveNumber: 0,
  rollTimer: null,
  rollEndTimer: null,
  moveTimers: [],
  animatingMove: false,
  animatingRoll: false,
  audioCtx: null,
  noiseBuffer: null,
};

function isMuted() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function setMuted(muted) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch (e) {
    void e;
  }
}

function getAudioCtx() {
  if (typeof window === 'undefined' || isMuted()) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!viewState.audioCtx) viewState.audioCtx = new Ctx();
    if (viewState.audioCtx.state === 'suspended') viewState.audioCtx.resume().catch(() => {});
    return viewState.audioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx) {
  if (viewState.noiseBuffer && viewState.noiseBuffer.sampleRate === ctx.sampleRate) return viewState.noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.08);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  viewState.noiseBuffer = buf;
  return buf;
}

function playDiceRollSound() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const offsets = [0, 0.065, 0.135, 0.215, 0.3, 0.395, 0.495];
    const noiseBuf = getNoiseBuffer(ctx);
    offsets.forEach((dt, idx) => {
      const t = now + dt;
      const isFinal = idx === offsets.length - 1;

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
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

function playStepSound(stepIndex, isHome) {
  const ctx = getAudioCtx();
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

function playCaptureSound() {
  const ctx = getAudioCtx();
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

function clearRollTimers() {
  clearInterval(viewState.rollTimer);
  clearTimeout(viewState.rollEndTimer);
  viewState.rollTimer = null;
  viewState.rollEndTimer = null;
  viewState.animatingRoll = false;
}

function clearMoveTimers() {
  for (const t of viewState.moveTimers) clearTimeout(t);
  viewState.moveTimers = [];
  viewState.animatingMove = false;
}

export function resetViewState() {
  clearRollTimers();
  clearMoveTimers();
  viewState.matchId = null;
  viewState.rollNumber = 0;
  viewState.moveNumber = 0;
}

export function botDelayMs(state, action, result) {
  if (!action || !result) return 850;
  if (action.type === 'roll') {
    if (result.noMoves || result.forfeit) return 1150;
    return 850;
  }
  if (action.type === 'move' && result.move) {
    const steps = result.move.from === -1 ? 1 : Math.max(1, result.move.to - result.move.from);
    return Math.max(850, steps * STEP_MS + 420);
  }
  return 850;
}

export function defaultSettings() {
  return {};
}

export function normalizeSettings() {
  return {};
}

export function renderSettings(container, { settings, isHost }) {
  void settings;
  void isHost;
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">4 Bidak · 2–4 Pemain</h3>
      <p class="hint">Tidak ada pengaturan khusus. Setiap pemain punya 4 bidak di markas. Lempar 6 untuk keluar, jalankan bidak mengelilingi papan, lalu masuk ke lorong rumah dengan mata dadu yang pas.</p>`;
  }
}

export function createState(players) {
  return createLudoMatch(players);
}

export function nextRound(state) {
  resetLudoMatch(state);
  return { ok: true };
}

export function reset(state) {
  resetLudoMatch(state);
  return { ok: true };
}

export function handleAction(state, playerId, action) {
  if (!action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid' };
  if (action.type === 'roll') return rollLudoDice(state, playerId);
  if (action.type === 'move') return moveLudoToken(state, playerId, Number(action.token));
  return { ok: false, error: 'Aksi tidak dikenal' };
}

export function botAction(state, playerId) {
  return chooseLudoBotAction(state, playerId);
}

export function viewForPlayer(state, playerId, metaInfo = {}) {
  const view = ludoViewForPlayer(state, playerId);
  const connected = (metaInfo && metaInfo.connected) || {};
  const extra = (metaInfo && metaInfo.extra) || {};
  view.players = view.players.map((player) => ({
    ...player,
    connected: connected[player.id] !== false,
  }));
  return { ...view, ...extra };
}

export function resultsKey(view) {
  if (!view || view.phase !== 'gameEnd' || !view.winnerId) return null;
  return `ludo:${view.matchId || ''}:${view.winnerId}`;
}

function colorName(color) {
  return LUDO_COLOR_NAMES[color] || 'Bidak';
}

function colorHex(color) {
  return LUDO_COLOR_HEX[color] || '#d8c18a';
}

function cellStyle(r, c) {
  return `left:${((c / BOARD_SIZE) * 100).toFixed(4)}%;top:${((r / BOARD_SIZE) * 100).toFixed(4)}%;width:${(100 / BOARD_SIZE).toFixed(4)}%;height:${(100 / BOARD_SIZE).toFixed(4)}%`;
}

function startColorAt(index) {
  return COLOR_ORDER.find((color) => START_INDEX[color] === index) || null;
}

function tokenStateLabel(token) {
  if (token.home) return 'Pulang';
  if (token.yard) return 'Markas';
  if (token.progress >= HOME_START) return `Rumah ${token.progress - HOME_START + 1}/5`;
  return `Jalur ${token.progress + 1}/51`;
}

function tokenAria(token) {
  return `Bidak ${token.token + 1} ${colorName(token.color)}, ${tokenStateLabel(token)}`;
}

export function buildMovePath(color, move) {
  if (!move || typeof move !== 'object') return [];
  const steps = [];
  if (move.from === -1 && move.to === 0) {
    const cell = cellForProgress(color, 0);
    if (cell) {
      steps.push({
        left: ((cell.c + 0.5) / BOARD_SIZE) * 100,
        top: ((cell.r + 0.5) / BOARD_SIZE) * 100,
        isHome: false,
      });
    }
    return steps;
  }
  if (move.from >= 0 && move.to > move.from) {
    for (let p = move.from + 1; p <= move.to; p++) {
      if (p === FINISH) {
        const slot = (FINISH_SLOTS[color] && FINISH_SLOTS[color][move.token]) || [50, 50];
        steps.push({ left: slot[0], top: slot[1], isHome: true });
      } else {
        const cell = cellForProgress(color, p);
        if (cell) {
          steps.push({
            left: ((cell.c + 0.5) / BOARD_SIZE) * 100,
            top: ((cell.r + 0.5) / BOARD_SIZE) * 100,
            isHome: false,
          });
        }
      }
    }
  }
  return steps;
}

function positionForProgress(color, tokenIndex, progress) {
  if (progress === -1) {
    const [r, c] = YARD_SLOTS[color][tokenIndex];
    return { left: ((c + 0.5) / BOARD_SIZE) * 100, top: ((r + 0.5) / BOARD_SIZE) * 100, isHome: false };
  }
  if (progress === FINISH) {
    const slot = (FINISH_SLOTS[color] && FINISH_SLOTS[color][tokenIndex]) || [50, 50];
    return { left: slot[0], top: slot[1], isHome: true };
  }
  const cell = cellForProgress(color, progress);
  return {
    left: ((cell.c + 0.5) / BOARD_SIZE) * 100,
    top: ((cell.r + 0.5) / BOARD_SIZE) * 100,
    isHome: false,
  };
}

function layoutTokens(view, overrideMove = null) {
  const groups = new Map();
  const homeTokens = [];
  for (const token of view.boardTokens) {
    const isOverridden = overrideMove && token.playerId === overrideMove.playerId && token.token === overrideMove.token;
    if (token.home && !isOverridden) {
      const slot = (FINISH_SLOTS[token.color] && FINISH_SLOTS[token.color][token.token]) || [50, 50];
      homeTokens.push({
        ...token,
        left: slot[0],
        top: slot[1],
        stacked: false,
        animatingStart: false,
      });
      continue;
    }
    if (isOverridden) {
      const pos = positionForProgress(token.color, token.token, overrideMove.from);
      homeTokens.push({
        ...token,
        home: false,
        left: pos.left,
        top: pos.top,
        stacked: false,
        animatingStart: true,
      });
      continue;
    }
    let r;
    let c;
    if (token.yard) {
      [r, c] = YARD_SLOTS[token.color][token.token];
    } else {
      r = token.cell.r;
      c = token.cell.c;
    }
    const key = token.yard ? `yard:${token.color}:${token.token}` : `${r},${c}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...token, r, c });
  }
  const offsets = {
    2: [[-1.5, 0], [1.5, 0]],
    3: [[0, -1.6], [-1.5, 1.2], [1.5, 1.2]],
    4: [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]],
  };
  const layout = [...homeTokens];
  for (const group of groups.values()) {
    const spread = group.length > 1 ? offsets[group.length] : null;
    group.forEach((token, index) => {
      let offset = [0, 0];
      if (spread) offset = spread[Math.min(index, spread.length - 1)];
      else if (group.length > 4) {
        const angle = (index / group.length) * Math.PI * 2 - Math.PI / 2;
        offset = [Math.cos(angle) * 1.7, Math.sin(angle) * 1.7];
      }
      layout.push({
        ...token,
        left: ((token.c + 0.5) / BOARD_SIZE) * 100 + offset[0],
        top: ((token.r + 0.5) / BOARD_SIZE) * 100 + offset[1],
        stacked: group.length > 1,
      });
    });
  }
  return layout;
}

function boardHtml(view, { overrideMove = null, hideCanMove = false } = {}) {
  const cells = [];
  TRACK.forEach(([r, c], index) => {
    const startColor = startColorAt(index);
    const classes = ['ludo-cell', 'ludo-track'];
    if (startColor) classes.push('ludo-start', `ludo-start-${startColor}`);
    if (SAFE_INDEXES.has(index)) classes.push('ludo-safe');
    cells.push(`<div class="${classes.join(' ')}" style="${cellStyle(r, c)}"></div>`);
  });
  for (const color of COLOR_ORDER) {
    for (const [r, c] of HOME_COORDS[color]) {
      cells.push(`<div class="ludo-cell ludo-home-cell ludo-home-${color}" style="${cellStyle(r, c)}"></div>`);
    }
  }

  const homeByColor = Object.fromEntries(view.players.map((p) => [p.color, p.home]));
  const usedColors = new Set(view.players.map((p) => p.color));
  const bases = COLOR_ORDER.map((color) => {
    const used = usedColors.has(color);
    const home = homeByColor[color] || 0;
    return `<div class="ludo-base ludo-base-${color} ${used ? '' : 'unused'}">
      <div class="ludo-base-inner">
        <span class="ludo-base-count">${used ? `${home}/4` : '–'}</span>
      </div>
    </div>`;
  }).join('');

  const legalSet = new Set(view.legalTokens);
  const myTurn = view.phase === 'playing' && view.turn === view.myId;
  const tokens = layoutTokens(view, overrideMove)
    .map((token) => {
      const own = token.playerId === view.myId;
      const movable = !hideCanMove && !token.home && own && myTurn && view.dice !== null && legalSet.has(token.token);
      const cls = [
        'ludo-token',
        `ludo-token-${token.color}`,
        own ? 'own' : 'enemy',
        token.home ? 'is-home' : '',
        movable ? 'can-move' : '',
        token.stacked ? 'stacked' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const style = `left:${token.left.toFixed(4)}%;top:${token.top.toFixed(4)}%`;
      const crown = token.home ? `<span class="ludo-crown">${CROWN_SVG}</span>` : '';
      return `<button type="button" class="${cls}" style="${style}" data-player-id="${token.playerId}" data-token="${token.token}" aria-label="${tokenAria(token)}" ${movable ? '' : 'disabled'}>${crown}<span class="ludo-token-num">${token.token + 1}</span></button>`;
    })
    .join('');

  return `<div class="ludo-board">
    <div class="ludo-base-layer">${bases}</div>
    ${cells.join('')}
    <div class="ludo-center"><span class="ludo-center-mark">★</span></div>
    ${tokens}
  </div>`;
}

function dieDotsHtml(value) {
  if (!value) return '<span>?</span>';
  const pips = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  }[value] || [];
  return Array.from({ length: 9 }, (_, i) => `<i class="${pips.includes(i) ? 'on' : ''}"></i>`).join('');
}

function dieFaceHtml(value, extraClass = '') {
  if (!value) {
    return `<span class="ludo-die ludo-die-empty ${extraClass}" aria-label="Belum ada dadu"><span>?</span></span>`;
  }
  return `<span class="ludo-die ${extraClass}" aria-label="Dadu ${value}">${dieDotsHtml(value)}</span>`;
}

function dicePanelHtml(view, myTurn, ctx, isRolling = false) {
  const canRoll = view.phase === 'playing' && myTurn && view.dice === null;
  const waitingMove = view.phase === 'playing' && myTurn && view.dice !== null;
  const turnName = view.turnName ? ctx.escapeHtml(view.turnName) : '';
  let label = 'Menunggu';
  if (isRolling) label = 'Mengocok...';
  else if (view.phase === 'gameEnd') label = 'Selesai';
  else if (canRoll) label = 'Lempar Dadu';
  else if (waitingMove) label = 'Pilih bidak';
  else if (turnName) label = `Menunggu ${turnName}`;
  const die = view.dice !== null ? view.dice : view.lastDice;
  const status = isRolling
    ? 'Mengocok dadu...'
    : view.phase === 'gameEnd'
      ? 'Semua bidak juara sudah pulang.'
      : canRoll
        ? 'Lempar dadu untuk jalan. Dapat 6 untuk keluar dari markas.'
        : waitingMove
          ? `Dadu ${view.dice} — bidak yang menyala bisa dijalankan.`
          : turnName
            ? `Menunggu ${turnName} melempar...`
            : '';
  const streak = view.sixStreak > 0
    ? `<span class="chip ludo-streak ${view.sixStreak >= 2 ? 'danger' : ''}">6 beruntun ${view.sixStreak}/3</span>`
    : '';
  const muted = isMuted();
  return `<div class="ludo-side">
    <button type="button" id="ludo-roll" class="ludo-roll" ${canRoll ? '' : 'disabled'}>
      ${dieFaceHtml(die, isRolling ? 'rolling' : '')}
      <span class="ludo-roll-label">${label}</span>
    </button>
    <p class="ludo-status">${status}</p>
    ${streak}
    <div class="ludo-legend">
      <span><i class="ludo-legend-dot ludo-legend-safe"></i>Petak aman</span>
      <span><i class="ludo-legend-dot ludo-legend-star"></i>Bintang</span>
    </div>
    <button type="button" id="ludo-sound-toggle" class="ludo-sound-btn" aria-pressed="${muted ? 'true' : 'false'}">
      ${muted ? '🔇 Suara Mati' : '🔊 Suara Aktif'}
    </button>
  </div>`;
}

function opponentHtml(player, seatIndex, isTurn, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  if (player.id === ctx.view.myId) tags.push('<span class="tag-you">Kamu</span>');
  return `<div class="opponent ludo-opponent ${isTurn ? 'turn' : ''} ${player.connected === false ? 'offline' : ''}">
    <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(ctx.initialOf(player.name))}</span>
    <div class="opp-info">
      <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
      <span class="opp-stats">${player.home}/4 pulang · ${player.yard} di markas${player.connected === false ? ' · offline' : ''}</span>
    </div>
    <div class="score-badge ludo-home-badge" style="--token-color:${colorHex(player.color)}" title="Bidak pulang">${player.home}/4</div>
  </div>`;
}

function onTokenClick(ctx, tokenIndex) {
  const view = ctx.view;
  if (!view || view.phase !== 'playing') return;
  if (view.turn !== view.myId) {
    ctx.toast('Bukan giliranmu');
    return;
  }
  if (view.dice === null) {
    ctx.toast('Lempar dadu dulu');
    return;
  }
  if (!view.legalTokens.includes(tokenIndex)) {
    ctx.toast('Bidak itu tidak bisa dijalankan dengan dadu ini');
    return;
  }
  ctx.dispatchAction({ type: 'move', token: tokenIndex });
}

function bindBoardTokenListeners(ctx) {
  const board = ctx.$('table-rows').querySelector('.ludo-board');
  if (!board) return;
  board.querySelectorAll('.ludo-token.can-move').forEach((btn) => {
    btn.addEventListener('click', () => onTokenClick(ctx, Number(btn.dataset.token)));
  });
}

function bindSideListeners(ctx, view, myTurn) {
  const rollBtn = ctx.$('ludo-roll');
  if (rollBtn) {
    rollBtn.addEventListener('click', () => {
      if (!myTurn || view.dice !== null || view.phase !== 'playing') return;
      getAudioCtx();
      ctx.dispatchAction({ type: 'roll' });
    });
  }
  const soundBtn = ctx.$('ludo-sound-toggle');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      const next = !isMuted();
      setMuted(next);
      if (!next) getAudioCtx();
      soundBtn.textContent = next ? '🔇 Suara Mati' : '🔊 Suara Aktif';
      soundBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    });
  }
}

function startDiceAnimation(ctx, view, myTurn) {
  clearRollTimers();
  const targetDie = view.dice !== null ? view.dice : view.lastDice;
  if (!targetDie) return;
  viewState.animatingRoll = true;
  playDiceRollSound();

  let shown = 1 + Math.floor(Math.random() * 6);
  const updateDie = (value, rolling) => {
    const dieEl = ctx.$('table-rows').querySelector('.ludo-die');
    if (!dieEl) return;
    dieEl.classList.remove('ludo-die-empty');
    dieEl.classList.toggle('rolling', rolling);
    if (!rolling) {
      dieEl.classList.add('landed');
      dieEl.setAttribute('aria-label', `Dadu ${value}`);
    }
    dieEl.innerHTML = dieDotsHtml(value);
  };

  updateDie(shown, true);
  viewState.rollTimer = setInterval(() => {
    let next = 1 + Math.floor(Math.random() * 5);
    if (next >= shown) next += 1;
    shown = next;
    updateDie(shown, true);
  }, 70);

  viewState.rollEndTimer = setTimeout(() => {
    clearRollTimers();
    updateDie(targetDie, false);
    const sideEl = ctx.$('table-rows').querySelector('.ludo-side');
    if (sideEl) {
      sideEl.outerHTML = dicePanelHtml(view, myTurn, ctx, false);
      const settledDie = ctx.$('table-rows').querySelector('.ludo-die');
      if (settledDie) settledDie.classList.add('landed');
      bindSideListeners(ctx, view, myTurn);
    }
    const boardWrap = ctx.$('table-rows').querySelector('.ludo-board-wrap');
    if (boardWrap && !viewState.animatingMove) {
      boardWrap.innerHTML = boardHtml(view);
      bindBoardTokenListeners(ctx);
    }
  }, ROLL_MS);
}

function startMoveAnimation(ctx, view) {
  clearMoveTimers();
  const move = view.lastMove;
  if (!move) return;
  const mover = view.players.find((p) => p.id === move.playerId);
  if (!mover) return;
  const path = buildMovePath(mover.color, move);
  if (!path.length) return;

  viewState.animatingMove = true;
  const selector = `.ludo-token[data-player-id="${move.playerId}"][data-token="${move.token}"]`;

  path.forEach((step, idx) => {
    const t = setTimeout(() => {
      const board = ctx.$('table-rows').querySelector('.ludo-board');
      const tokenEl = board ? board.querySelector(selector) : null;
      if (!tokenEl) return;
      tokenEl.classList.add('stepping');
      tokenEl.style.left = `${step.left.toFixed(4)}%`;
      tokenEl.style.top = `${step.top.toFixed(4)}%`;
      tokenEl.classList.remove('hopping');
      void tokenEl.offsetWidth;
      tokenEl.classList.add('hopping');
      if (step.isHome) {
        tokenEl.classList.add('is-home');
        if (!tokenEl.querySelector('.ludo-crown')) {
          tokenEl.insertAdjacentHTML('afterbegin', `<span class="ludo-crown">${CROWN_SVG}</span>`);
        }
      }
      playStepSound(idx, step.isHome);
    }, 25 + idx * STEP_MS);
    viewState.moveTimers.push(t);
  });

  const settleTimer = setTimeout(() => {
    clearMoveTimers();
    if (move.captured > 0) playCaptureSound();
    const boardWrap = ctx.$('table-rows').querySelector('.ludo-board-wrap');
    if (boardWrap) {
      boardWrap.innerHTML = boardHtml(view);
      bindBoardTokenListeners(ctx);
    }
  }, 25 + path.length * STEP_MS + 140);
  viewState.moveTimers.push(settleTimer);
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  const myTurn = view.phase === 'playing' && view.turn === view.myId;
  const me = view.players.find((p) => p.id === view.myId) || { id: view.myId, name: app.name, home: 0, yard: 4, connected: true };
  const myIndex = view.players.findIndex((p) => p.id === view.myId);

  const sameMatch = view.matchId && view.matchId === viewState.matchId;
  const prevRoll = sameMatch ? viewState.rollNumber : 0;
  const prevMove = sameMatch ? viewState.moveNumber : 0;
  const isNewRoll = sameMatch && (view.rollNumber || 0) > prevRoll;
  const isNewMove = sameMatch && (view.moveNumber || 0) > prevMove && !!view.lastMove;
  viewState.matchId = view.matchId || null;
  viewState.rollNumber = view.rollNumber || 0;
  viewState.moveNumber = view.moveNumber || 0;

  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Giliran <b>${view.phase === 'gameEnd' ? 'Selesai' : ctx.escapeHtml(view.turnName || '-')}</b>`;
  $('chip-target').innerHTML = `Pulang <b>${me.home}/4</b>`;
  const lastDie = view.dice !== null ? view.dice : view.lastDice;
  $('chip-ace').innerHTML = `Dadu <b>${lastDie || '-'}</b>`;

  $('opponents').innerHTML = view.players
    .filter((p) => p.id !== view.myId)
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id, ctx))
    .join('');

  const tableRows = $('table-rows');
  const existingStage = tableRows.querySelector('.ludo-stage');
  if (isNewMove) clearRollTimers();
  if (!sameMatch || !existingStage) {
    clearRollTimers();
    clearMoveTimers();
  }

  if (existingStage && !isNewMove && viewState.animatingMove) {
    const sideEl = existingStage.querySelector('.ludo-side');
    if (sideEl) sideEl.outerHTML = dicePanelHtml(view, myTurn, ctx, isNewRoll);
    bindSideListeners(ctx, view, myTurn);
    if (isNewRoll) startDiceAnimation(ctx, view, myTurn);
  } else {
    tableRows.innerHTML = `<div class="ludo-stage">
      <div class="ludo-board-wrap">${boardHtml(view, {
        overrideMove: isNewMove ? view.lastMove : null,
        hideCanMove: isNewRoll || isNewMove,
      })}</div>
      ${dicePanelHtml(view, myTurn, ctx, isNewRoll)}
    </div>`;
    bindSideListeners(ctx, view, myTurn);
    if (!isNewRoll && !isNewMove) bindBoardTokenListeners(ctx);
    if (isNewRoll) startDiceAnimation(ctx, view, myTurn);
    if (isNewMove) startMoveAnimation(ctx, view);
  }

  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(myIndex < 0 ? 0 : myIndex);
  $('me-name').textContent = me.name;
  const roleTag = myIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  $('me-sub').textContent = `${roleTag}Bidak pulang ${me.home}/4 · ${me.homePath || 0} di lorong · ${me.yard} di markas${connTag}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (myTurn) {
    if (view.dice === null) {
      hint.textContent = 'Giliranmu — lempar dadu';
      hint.classList.add('active');
    } else {
      hint.textContent = `Dadu ${view.dice} — pilih bidak yang menyala`;
      hint.classList.add('active');
    }
  } else {
    hint.textContent = view.turnName ? `Menunggu ${view.turnName}...` : '';
  }

  const passBtn = $('btn-pass');
  if (passBtn) passBtn.classList.add('hidden');

  const handEl = $('hand');
  const legalSet = new Set(view.legalTokens);
  const myTokens = view.boardTokens.filter((token) => token.playerId === view.myId);
  handEl.innerHTML = `<div class="ludo-hand">
    ${myTokens.map((token) => {
      const movable = myTurn && view.dice !== null && legalSet.has(token.token);
      const classes = ['ludo-hand-token', `ludo-hand-${token.color}`, token.home ? 'done' : '', movable ? 'can-move' : '']
        .filter(Boolean)
        .join(' ');
      const crown = token.home ? `<span class="ludo-hand-crown">${CROWN_SVG}</span>` : '';
      return `<button type="button" class="${classes}" data-token="${token.token}" ${movable ? '' : 'disabled'}>
        <span class="ludo-hand-pip" style="--token-color:${colorHex(token.color)}">${crown}${token.token + 1}</span>
        <span class="ludo-hand-text">
          <span class="ludo-hand-label">Bidak ${token.token + 1}</span>
          <span class="ludo-hand-state">${token.home ? 'Finish 👑' : tokenStateLabel(token)}</span>
        </span>
      </button>`;
    }).join('')}
  </div>`;
  handEl.querySelectorAll('.ludo-hand-token.can-move').forEach((btn) => {
    btn.addEventListener('click', () => onTokenClick(ctx, Number(btn.dataset.token)));
  });
}

export function openHistory(ctx) {
  const view = ctx.view;
  if (!view) return;
  const nameOf = (id) => {
    const player = view.players.find((p) => p.id === id);
    return player ? ctx.escapeHtml(player.name) : 'Pemain';
  };
  const items = view.log
    .slice()
    .reverse()
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return '';
      if (entry.type === 'start') return 'Permainan dimulai';
      if (entry.type === 'roll') return `<b>${nameOf(entry.playerId)}</b> melempar dadu <b>${entry.dice}</b>`;
      if (entry.type === 'move') {
        const captured = entry.captured || [];
        const capturedText = captured.length
          ? ` dan menangkap ${captured.map((v) => nameOf(v.playerId)).filter(Boolean).join(', ')}`
          : '';
        const homeText = entry.home ? ' — <b>masuk rumah</b>' : '';
        return `<b>${nameOf(entry.playerId)}</b> menjalankan bidak ${entry.token + 1}${capturedText}${homeText}`;
      }
      if (entry.type === 'sixPenalty') return `<b>${nameOf(entry.playerId)}</b> dapat tiga 6 beruntun — giliran hangus`;
      if (entry.type === 'noMoves') return `<b>${nameOf(entry.playerId)}</b> tidak punya langkah (dadu ${entry.dice})`;
      if (entry.type === 'gameEnd') return `<b>${nameOf(entry.winnerId)}</b> membawa semua bidak pulang!`;
      return '';
    })
    .filter(Boolean);
  const bodyHtml = items.length
    ? `<ul class="result-list">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
    : '<p class="hint">Belum ada riwayat.</p>';
  ctx.openModal({
    title: 'Riwayat Permainan',
    subtitle: `Kamar ${ctx.escapeHtml(ctx.app.code || '')} · ${view.moveNumber} langkah`,
    bodyHtml,
  });
}

export function openRules(ctx) {
  ctx.openModal({
    title: 'Cara Bermain Ludo',
    subtitle: 'Balap bidak mengelilingi papan dan pulang ke rumah.',
    bodyHtml: `<ul class="rules-modal-list">
      <li><strong>Tujuan:</strong> bawa keempat bidak dari markas sampai ke rumah di tengah papan. Pemain pertama yang semua bidaknya pulang menang.</li>
      <li>Setiap pemain punya <strong>4 bidak</strong> dan warna sendiri. Giliran berjalan searah jarum jam.</li>
      <li>Lempar dadu, lalu jalankan satu bidak sesuai mata dadu. Bidak hanya bisa keluar dari markas dengan <strong>dadu 6</strong>.</li>
      <li><strong>Dadu 6</strong> memberi giliran tambahan. Menangkap bidak lawan atau memasukkan bidak ke rumah juga memberi giliran tambahan. Tiga 6 beruntun membuat giliran hangus.</li>
      <li>Bidak lawan yang mendarat di petak yang sama akan dipulangkan ke markas — kecuali di <strong>petak aman</strong> (petak start berwarna dan petak bintang).</li>
      <li>Bidak bisa menumpuk di petak yang sama. Bidak di lorong rumah tidak bisa ditangkap.</li>
      <li>Untuk masuk rumah, mata dadu harus <strong>pas</strong>. Kalau mata dadu melebihi sisa langkah, bidak itu tidak bisa dijalankan.</li>
      <li>Tidak ada skor putaran: permainan berakhir begitu satu pemain membawa keempat bidaknya pulang.</li>
    </ul>`,
  });
}

export function openResults(ctx) {
  const view = ctx.view;
  if (!view || !view.winnerId) return;
  const players = view.players;
  const winner = players.find((p) => p.id === view.winnerId);
  const winnerName = winner ? winner.name : 'Pemain';
  const sorted = players
    .slice()
    .sort((a, b) => {
      if (a.id === view.winnerId) return -1;
      if (b.id === view.winnerId) return 1;
      if (b.home !== a.home) return b.home - a.home;
      return b.progressSum - a.progressSum;
    });
  const rowsHtml = sorted
    .map((p, rank) => {
      const isWinner = p.id === view.winnerId;
      const pips = Array.from({ length: 4 }, (_, i) => `<span class="ludo-result-token ${i < p.home ? 'home' : ''}" style="--token-color:${colorHex(p.color)}"></span>`).join('');
      const tags = [];
      if (isWinner) tags.push('<span class="badge badge-win">Juara</span>');
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isWinner ? 'winner' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(players.findIndex((x) => x.id === p.id))}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead">
          <div class="ludo-result-tokens">${pips}</div>
          <span class="ludo-result-note">${p.home}/4 pulang · ${p.yard} di markas</span>
        </div>
        <div class="result-points">
          <span class="delta">Pulang ${p.home}/4</span>
          <span class="total">#${rank + 1}</span>
        </div>
      </div>`;
    })
    .join('');
  const isHost = ctx.app.role === 'host';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Papan</button>
    ${isHost ? '<button type="button" class="btn btn-primary" id="btn-ludo-again">Main Lagi</button>' : '<span class="hint" style="align-self:center">Menunggu host memulai lagi...</span>'}`;
  ctx.openModal({
    title: 'Permainan Selesai',
    subtitle: `<b>${ctx.escapeHtml(winnerName)}</b> membawa semua bidaknya pulang dan menang!`,
    bodyHtml: `
      <div class="result-meta">
        <span class="chip">Langkah <b>${view.moveNumber}</b></span>
        <span class="chip">Pemain <b>${players.length}</b></span>
      </div>
      <div class="results">${rowsHtml}</div>`,
    footerHtml,
    kind: 'results',
    onMount(root) {
      const again = root.querySelector('#btn-ludo-again');
      if (again) {
        again.addEventListener('click', () => {
          ctx.closeModal();
          ctx.dispatchAction({ type: 'reset' });
        });
      }
    },
  });
}
