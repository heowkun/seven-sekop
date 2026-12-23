import { SUIT_SYMBOLS, cardSuit, cardRank, rankLabel } from '../rules.js';
import {
  CAPSA_DEFAULT_TARGET,
  CAPSA_MIN_TARGET,
  CAPSA_MAX_TARGET,
  CAPSA_MIN_PLAYERS,
  CAPSA_MAX_PLAYERS,
  clampCapsaTarget,
  capsaRank,
  capsaSuit,
  capsaCardPower,
  classifyCapsaHand,
  canBeatCapsa,
  listCapsaCombos,
  createCapsaMatch,
  capsaAction,
  capsaView,
  nextCapsaRound,
  resetCapsaMatch,
  penaltyMultiplier,
} from '../capsa-rules.js';
import { chooseCapsaBotAction } from '../capsa-bot.js';
import { isRoyalRank, playingCardFaceHtml } from '../card-art.js';
import {
  playCardDealSound,
  playPassSound,
  playCapsaComboSound,
  playBlackjackWinSound,
  speakCombo,
  cancelSpeech,
  unlockAudio,
  isMuted,
} from '../sound.js';

export const meta = {
  id: 'capsa',
  title: 'Capsa',
  tagline: 'Capsa Banting suasana bar · 2–4 pemain, bisa lawan bot',
  icon: '🃏',
  minPlayers: CAPSA_MIN_PLAYERS,
  maxPlayers: CAPSA_MAX_PLAYERS,
};

const viewState = {
  selected: [],
  sortMode: 'rank',
  lastSeq: null,
  lastDealId: null,
  hintIndex: 0,
  hintKey: null,
  timers: [],
};

function clearTimers() {
  for (const id of viewState.timers) clearTimeout(id);
  viewState.timers = [];
}

function later(fn, ms) {
  const id = window.setTimeout(() => {
    viewState.timers = viewState.timers.filter((x) => x !== id);
    fn();
  }, Math.max(0, ms));
  viewState.timers.push(id);
  return id;
}

function reducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function resetViewState() {
  clearTimers();
  cancelSpeech();
  viewState.selected = [];
  viewState.lastSeq = null;
  viewState.lastDealId = null;
  viewState.hintIndex = 0;
  viewState.hintKey = null;
}

export function defaultSettings() {
  return { target: CAPSA_DEFAULT_TARGET };
}

export function normalizeSettings(raw) {
  return { target: clampCapsaTarget(raw && raw.target) };
}

export function renderSettings(container, { settings, isHost, onChange }) {
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">Target Skor</h3>
      <div class="target-row">
        <input id="capsa-target" type="number" min="${CAPSA_MIN_TARGET}" max="${CAPSA_MAX_TARGET}" step="10" value="${CAPSA_DEFAULT_TARGET}" class="input target-input">
        <div class="preset-row" id="capsa-presets">
          <button type="button" data-target="50">50</button>
          <button type="button" data-target="100">100</button>
          <button type="button" data-target="150">150</button>
          <button type="button" data-target="200">200</button>
          <button type="button" data-target="300">300</button>
        </div>
      </div>
      <p class="hint">Suasana meja bar klasik: 13 kartu, mulai dari 3♦. Pemenang putaran mendapat poin sisa kartu lawan (1× s.d. 4×). Suara menyebut nama kombinasi secara otomatis.</p>`;
    const input = container.querySelector('#capsa-target');
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) onChange({ target: value }, { live: true });
    });
    input.addEventListener('change', () => {
      const target = clampCapsaTarget(input.value);
      input.value = target;
      onChange({ target }, { live: false });
    });
    container.querySelectorAll('#capsa-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ target: clampCapsaTarget(btn.dataset.target) }, { live: false }));
    });
  }
  const target = normalizeSettings(settings).target;
  const input = container.querySelector('#capsa-target');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = target;
  container.querySelectorAll('#capsa-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === target);
  });
}

export function createState(players, settings, rng = Math.random) {
  return createCapsaMatch(players, normalizeSettings(settings).target, rng);
}

export function nextRound(state, rng = Math.random) {
  return nextCapsaRound(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetCapsaMatch(state, rng);
}

export function handleAction(state, playerId, action) {
  return capsaAction(state, playerId, action);
}

export function botAction(state, playerId) {
  return chooseCapsaBotAction(state, playerId);
}

export function botDelayMs(state, action) {
  if (!action) return 950;
  if (action.type === 'start') return 1150;
  if (action.type === 'pass') return 780;
  return 1020;
}

export function viewForPlayer(state, playerId, metaInfo) {
  return capsaView(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || !view.lastRound) return null;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return null;
  return `capsa:${view.round}:${view.phase}:${view.lastRound.round}`;
}

export function resultsDelayMs(view) {
  if (!view || !view.lastRound) return 0;
  return reducedMotion() ? 220 : 1200;
}

/* ---------- util ---------- */

function isRed(card) {
  const s = cardSuit(card);
  return s === 'H' || s === 'D';
}

function cardText(card) {
  return `${rankLabel(cardRank(card))}${SUIT_SYMBOLS[cardSuit(card)]}`;
}

function cardInline(card) {
  if (!card) return '';
  return `<span class="card-inline ${isRed(card) ? 'red' : ''}">${cardText(card)}</span>`;
}

function sortForHand(cards, mode) {
  const list = (cards || []).slice();
  if (mode === 'suit') {
    return list.sort((a, b) => {
      const sd = capsaSuit(a) - capsaSuit(b);
      if (sd !== 0) return sd;
      return capsaRank(a) - capsaRank(b);
    });
  }
  return list.sort((a, b) => capsaCardPower(a) - capsaCardPower(b));
}

function validateSelection(view, selected) {
  if (!selected.length) return { ok: false, label: 'Pilih 1, 2, 3, atau 5 kartu' };
  const combo = classifyCapsaHand(selected);
  if (!combo) return { ok: false, label: `${selected.length} kartu · belum sah` };
  if (view.mustIncludeOpening && !combo.cards.includes(view.openingCard)) {
    return { ok: false, label: `${combo.label} · wajib ada ${cardText(view.openingCard)}` };
  }
  const tableCombo = view.tablePlay ? view.tablePlay.combo : null;
  if (!canBeatCapsa(combo, tableCombo)) {
    if (tableCombo && combo.size !== tableCombo.size) {
      return { ok: false, label: `${combo.label} · harus ${tableCombo.size} kartu` };
    }
    return { ok: false, label: `${combo.label} · kurang kuat` };
  }
  return { ok: true, combo, label: `${combo.label} ✓` };
}

function getHintCombos(view) {
  const tableCombo = view.tablePlay ? view.tablePlay.combo : null;
  const requireCard = view.mustIncludeOpening ? view.openingCard : null;
  const sizes = tableCombo ? [tableCombo.size] : [1, 2, 3, 5];
  return listCapsaCombos(view.myCards || [], { sizes, requireCard })
    .filter((c) => canBeatCapsa(c, tableCombo))
    .sort((a, b) => {
      if (a.size !== b.size) return a.size - b.size;
      if (a.tier !== b.tier) return a.tier - b.tier;
      return a.key - b.key;
    });
}

function seatLayout(players, myId) {
  const meIdx = Math.max(0, players.findIndex((p) => p.id === myId));
  const others = [];
  for (let i = 1; i < players.length; i += 1) {
    others.push(players[(meIdx + i) % players.length]);
  }
  if (others.length === 1) return [{ slot: 'top', player: others[0] }];
  if (others.length === 2) return [{ slot: 'left', player: others[0] }, { slot: 'right', player: others[1] }];
  return [
    { slot: 'left', player: others[0] },
    { slot: 'top', player: others[1] },
    { slot: 'right', player: others[2] },
  ];
}

function seatFanHtml(count, slot) {
  const shown = Math.max(0, Math.min(13, count));
  if (!shown) return '<span class="capsa-seat-empty">HABIS!</span>';
  const vertical = slot === 'left' || slot === 'right';
  const spread = vertical ? 24 : 44;
  const maxStep = shown > 1 ? Math.min(vertical ? 12 : 17, (spread * 2.6) / (shown - 1)) : 0;
  const cards = [];
  for (let i = 0; i < shown; i += 1) {
    const offset = (i - (shown - 1) / 2) * maxStep;
    const tilt = (i - (shown - 1) / 2) * (vertical ? 1.8 : 3.2);
    const style = vertical
      ? `--off:${offset.toFixed(1)}px;--rot:${(slot === 'left' ? 90 + tilt : -90 + tilt).toFixed(1)}deg;--idx:${i};`
      : `--off:${offset.toFixed(1)}px;--rot:${tilt.toFixed(1)}deg;--idx:${i};`;
    cards.push(`<span class="capsa-back-card card back" style="${style}" aria-hidden="true"></span>`);
  }
  return `<div class="capsa-fan ${vertical ? 'is-side' : 'is-top'}" data-count="${count}">${cards.join('')}</div>`;
}

function seatHtml(slot, p, view, ctx) {
  const idx = view.players.findIndex((x) => x.id === p.id);
  const status = p.cardCount === 0
    ? '<span class="capsa-tag win">HABIS</span>'
    : p.isTurn
      ? '<span class="capsa-tag turn">GILIRAN</span>'
      : p.hasPassed
        ? '<span class="capsa-tag pass">PASS</span>'
        : p.isLeader
          ? '<span class="capsa-tag lead">PIMPIN</span>'
          : '';
  const cls = [
    'capsa-seat',
    `slot-${slot}`,
    p.isTurn ? 'turn' : '',
    p.hasPassed ? 'passed' : '',
    p.connected === false ? 'offline' : '',
  ].filter(Boolean).join(' ');
  return `<div class="${cls}" data-capsa-seat="${p.id}">
    <div class="capsa-seat-badge">
      <span class="avatar capsa-av ${ctx.avatarClass(idx < 0 ? 0 : idx)}">${ctx.escapeHtml(ctx.avatarOf ? ctx.avatarOf(p) : ctx.initialOf(p.name))}</span>
      <div class="capsa-seat-meta">
        <span class="capsa-seat-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}</span>
        <span class="capsa-seat-sub">${p.cardCount} kartu · Skor <b>${p.score}</b></span>
      </div>
      ${status}
    </div>
    ${seatFanHtml(p.cardCount, slot)}
  </div>`;
}

let fxSeed = ((Date.now() & 0x7fffffff) ^ 0x517cc1b7) >>> 0;
function fxRandom() {
  fxSeed = (Math.imul(fxSeed, 1664525) + 1013904223) >>> 0;
  return fxSeed / 4294967296;
}

function spawnSparks(anchorEl, strong = false) {
  if (!anchorEl || !anchorEl.isConnected) return;
  const old = anchorEl.querySelector('.capsa-sparks');
  if (old) old.remove();
  const layer = document.createElement('div');
  layer.className = 'capsa-sparks' + (strong ? ' strong' : '');
  const count = strong ? 18 : 10;
  const colors = ['#ffd87a', '#ffaa4d', '#fff3c4', '#e8c574', '#ff7b54'];
  for (let i = 0; i < count; i += 1) {
    const bit = document.createElement('i');
    const angle = (Math.PI * 2 * i) / count + (fxRandom() - 0.5) * 0.25;
    const dist = (strong ? 56 : 38) + fxRandom() * (strong ? 52 : 30);
    bit.style.setProperty('--dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
    bit.style.setProperty('--dy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
    bit.style.setProperty('--d', `${Math.round((strong ? 620 : 480) + fxRandom() * 200)}ms`);
    bit.style.setProperty('--c', colors[Math.floor(fxRandom() * colors.length)]);
    layer.appendChild(bit);
  }
  anchorEl.appendChild(layer);
  later(() => layer.remove(), 950);
}

function nameOf(view, id) {
  const p = (view.players || []).find((x) => x.id === id);
  return p ? p.name : 'Pemain';
}

function bigComboClass(type) {
  if (type === 'royalFlush' || type === 'straightFlush') return 'is-legend';
  if (type === 'fourOfAKind' || type === 'fullHouse') return 'is-epic';
  if (type === 'flush' || type === 'straight') return 'is-rare';
  return '';
}

function flyPlayFrom(tableEl, fromPlayerId, myId, cards) {
  if (!tableEl) return;
  const pileEl = tableEl.querySelector('.capsa-pile');
  if (!pileEl) return;
  const sourceEl = fromPlayerId === myId
    ? document.querySelector('#hand')
    : tableEl.querySelector(`[data-capsa-seat="${fromPlayerId}"]`);
  if (!sourceEl) return;
  const targetRect = pileEl.getBoundingClientRect();
  const srcRect = sourceEl.getBoundingClientRect();
  if (!targetRect.width || !srcRect.width) return;
  const dx = srcRect.left + srcRect.width / 2 - (targetRect.left + targetRect.width / 2);
  const dy = srcRect.top + srcRect.height / 2 - (targetRect.top + targetRect.height / 2);
  pileEl.querySelectorAll('.capsa-played-card').forEach((el, i) => {
    if (!el.animate) return;
    el.animate(
      [
        { transform: `translate(${(dx * 0.72).toFixed(1)}px, ${(dy * 0.72).toFixed(1)}px) scale(0.76) rotate(${(i - (cards.length - 1) / 2) * 8}deg)`, opacity: 0.45 },
        { transform: `translate(0px, -6px) scale(1.06) rotate(${(i - (cards.length - 1) / 2) * 3.5}deg)`, opacity: 1, offset: 0.78 },
        { transform: `translate(0px, 0px) scale(1) rotate(${(i - (cards.length - 1) / 2) * 3.5}deg)`, opacity: 1 },
      ],
      { duration: 320, delay: i * 32, easing: 'cubic-bezier(.22,.72,.28,1)', fill: 'backwards' }
    );
  });
}

function updateControlsUi(view, handEl) {
  const check = validateSelection(view, viewState.selected);
  const preview = handEl.querySelector('#capsa-preview');
  const playBtn = handEl.querySelector('#capsa-play');
  const clearBtn = handEl.querySelector('#capsa-clear');
  if (preview) {
    preview.textContent = check.label;
    preview.className = `capsa-preview ${check.ok ? 'valid' : viewState.selected.length ? 'invalid' : ''}`.trim();
  }
  if (playBtn) playBtn.disabled = !view.canAct || !check.ok;
  if (clearBtn) clearBtn.disabled = viewState.selected.length === 0;
  handEl.querySelectorAll('.capsa-hand-card').forEach((btn) => {
    const selected = viewState.selected.includes(btn.dataset.card);
    btn.classList.toggle('selected', selected);
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  if (!view) return;
  const animate = !reducedMotion();

  const handSet = new Set(view.myCards || []);
  viewState.selected = viewState.selected.filter((c) => handSet.has(c));

  const log = Array.isArray(view.log) ? view.log : [];
  const fresh = viewState.lastSeq === null;
  const prevSeq = viewState.lastSeq;
  const newEntries = fresh ? [] : log.filter((e) => e.seq > prevSeq);
  const isNewDeal = viewState.lastDealId !== view.dealId;
  viewState.lastSeq = Number.isFinite(view.moveSeq) ? view.moveSeq : 0;
  viewState.lastDealId = view.dealId;
  clearTimers();

  const lastPlayEntry = newEntries.filter((e) => e.type === 'play').pop() || null;
  const lastPassEntry = newEntries.filter((e) => e.type === 'pass').pop() || null;
  const roundEndEntry = newEntries.find((e) => e.type === 'roundEnd') || null;
  const tablePlay = view.tablePlay;

  const meIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[meIndex] || { id: view.myId, name: app.name || 'Kamu', score: 0, cardCount: 0, connected: true };

  // Header chips
  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Target <b>${view.target}</b>`;
  $('chip-ace').innerHTML = isMuted()
    ? 'Suara <b>Mati</b>'
    : 'Suara <b>Kombo Aktif</b>';

  $('opponents').innerHTML = '';

  const seats = seatLayout(view.players, view.myId);
  const seatMarkup = seats.map(({ slot, player }) => seatHtml(slot, player, view, ctx)).join('');

  let pileHtml;
  if (tablePlay && tablePlay.cards && tablePlay.cards.length) {
    const cardsHtml = tablePlay.cards
      .map((card, i) => {
        const rot = (i - (tablePlay.cards.length - 1) / 2) * 3.5;
        return `<span class="card capsa-played-card ${isRed(card) ? 'red' : ''} ${isRoyalRank(cardRank(card)) ? 'royal' : ''}${lastPlayEntry ? ' just-played' : ''}" style="--rot:${rot.toFixed(1)}deg">${playingCardFaceHtml(card, { mini: false })}</span>`;
      })
      .join('');
    const ownerName = nameOf(view, tablePlay.playerId);
    const tierCls = bigComboClass(tablePlay.combo.type);
    pileHtml = `<div class="capsa-pile ${tierCls}">
      <div class="capsa-pile-cards">${cardsHtml}</div>
      <div class="capsa-pile-meta">
        <span class="capsa-combo-pill ${tierCls}">${ctx.escapeHtml(tablePlay.combo.label)}</span>
        <span class="capsa-pile-owner">oleh <b>${ctx.escapeHtml(ownerName)}</b></span>
      </div>
    </div>`;
  } else {
    const openMsg = view.mustIncludeOpening
      ? `Pembuka wajib <b>${cardText(view.openingCard)}</b>`
      : 'Meja kosong · bebas buka kombinasi';
    pileHtml = `<div class="capsa-pile empty"><div class="capsa-pile-empty-text">${openMsg}</div></div>`;
  }

  let bannerHtml = '';
  if (lastPlayEntry) {
    const cls = bigComboClass(lastPlayEntry.comboType);
    bannerHtml = `<div class="capsa-callout ${cls}" role="status" aria-live="polite">${ctx.escapeHtml(lastPlayEntry.label.toUpperCase())}</div>`;
  } else if (lastPassEntry) {
    bannerHtml = `<div class="capsa-callout is-pass" role="status" aria-live="polite">PASS</div>`;
  }

  const tableEl = $('table-rows');
  tableEl.innerHTML = `<div class="capsa-bar-stage">
    <div class="capsa-bar-table">
      <div class="capsa-bar-lamp" aria-hidden="true"></div>
      <div class="capsa-coaster coaster-a" aria-hidden="true"></div>
      <div class="capsa-coaster coaster-b" aria-hidden="true"></div>
      <div class="capsa-drink" aria-hidden="true"></div>
      <div class="capsa-bar-inlay" aria-hidden="true"></div>
      ${seatMarkup}
      <div class="capsa-center">
        ${pileHtml}
        ${bannerHtml}
        <div class="capsa-bar-caption" aria-hidden="true">BAR LOUNGE · CAPSA BANTING</div>
      </div>
    </div>
  </div>`;

  // Panel pemain sendiri
  const myTurn = view.phase === 'playing' && view.turn === view.myId;
  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.avatarOf ? ctx.avatarOf(me) : ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(meIndex < 0 ? 0 : meIndex);
  $('me-name').textContent = me.name;
  const roleTag = meIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  $('me-sub').textContent = `${roleTag}${me.cardCount} kartu · Skor ${me.score}${connTag}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (view.phase === 'roundEnd') {
    hint.textContent = 'Putaran selesai — lihat hasil';
  } else if (myTurn) {
    hint.classList.add('active');
    if (view.mustIncludeOpening) hint.textContent = `Giliranmu membuka dengan ${cardText(view.openingCard)}!`;
    else if (tablePlay) hint.textContent = `Kalahkan ${tablePlay.combo.label} (${tablePlay.combo.size} kartu) atau Lewati.`;
    else hint.textContent = 'Giliranmu memimpin — pilih kombinasi bebas.';
  } else {
    const turnPlayer = view.players.find((p) => p.id === view.turn);
    hint.textContent = turnPlayer ? `Menunggu ${turnPlayer.name}...` : '';
  }

  const passBtn = $('btn-pass');
  if (passBtn) passBtn.classList.add('hidden');

  const handEl = $('hand');
  const sortedCards = sortForHand(view.myCards || [], viewState.sortMode);
  const cardsHtml = sortedCards
    .map((card, i) => {
      const sel = viewState.selected.includes(card);
      const isOpening = view.mustIncludeOpening && card === view.openingCard;
      const dealCls = animate && isNewDeal ? 'deal-in' : '';
      const style = animate && isNewDeal ? `style="animation-delay:${Math.min(i * 38, 480)}ms"` : '';
      return `<button type="button" class="card hand-card capsa-hand-card ${isRed(card) ? 'red' : ''} ${isRoyalRank(cardRank(card)) ? 'royal' : ''} ${sel ? 'selected' : ''} ${isOpening ? 'is-opening' : ''} ${dealCls}" data-card="${card}" aria-pressed="${sel ? 'true' : 'false'}" aria-label="Kartu ${cardText(card)}" ${style}>${playingCardFaceHtml(card, { mini: false })}</button>`;
    })
    .join('');

  handEl.innerHTML = `<div class="capsa-hand-wrap">
    <div class="capsa-controls">
      <span class="capsa-preview" id="capsa-preview">Pilih 1, 2, 3, atau 5 kartu</span>
      <div class="capsa-btns">
        <button type="button" class="btn btn-primary btn-sm" id="capsa-play" disabled>Keluarkan</button>
        <button type="button" class="btn btn-ghost btn-sm" id="capsa-pass"${view.canPass ? '' : ' disabled'}>Lewati</button>
        <button type="button" class="btn btn-ghost btn-sm" id="capsa-hint"${view.canAct ? '' : ' disabled'}>Saran</button>
        <button type="button" class="btn btn-ghost btn-sm" id="capsa-clear" disabled>Batal</button>
        <button type="button" class="btn btn-ghost btn-sm" id="capsa-sort">${viewState.sortMode === 'rank' ? 'Urut: Angka' : 'Urut: Kembang'}</button>
      </div>
    </div>
    <div class="capsa-hand-cards">${cardsHtml || '<span class="hand-empty">Tangan kosong!</span>'}</div>
  </div>`;

  handEl.querySelectorAll('.capsa-hand-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudio();
      const card = btn.dataset.card;
      const idx = viewState.selected.indexOf(card);
      if (idx >= 0) viewState.selected.splice(idx, 1);
      else if (viewState.selected.length < 5) viewState.selected.push(card);
      else {
        ctx.toast('Maksimal 5 kartu per kombinasi.', 'error');
        return;
      }
      updateControlsUi(view, handEl);
    });
  });

  const playBtn = handEl.querySelector('#capsa-play');
  if (playBtn) {
    playBtn.addEventListener('click', () => {
      if (!view.canAct || app.actionPending) return;
      const check = validateSelection(view, viewState.selected);
      if (!check.ok) {
        ctx.toast(check.label, 'error');
        return;
      }
      unlockAudio();
      const chosen = check.combo.cards.slice();
      viewState.selected = [];
      ctx.dispatchWithAnimation(playBtn, { type: 'play', cards: chosen }, { delay: 90, animate: false });
    });
  }

  const capsaPassBtn = handEl.querySelector('#capsa-pass');
  if (capsaPassBtn) {
    capsaPassBtn.addEventListener('click', () => {
      if (!view.canPass || app.actionPending) return;
      unlockAudio();
      viewState.selected = [];
      ctx.dispatchWithAnimation(capsaPassBtn, { type: 'pass' }, { delay: 60, animate: false });
    });
  }

  const hintBtn = handEl.querySelector('#capsa-hint');
  if (hintBtn) {
    hintBtn.addEventListener('click', () => {
      if (!view.canAct) return;
      unlockAudio();
      const key = `${view.round}:${view.moveSeq}`;
      if (viewState.hintKey !== key) {
        viewState.hintKey = key;
        viewState.hintIndex = 0;
      }
      const options = getHintCombos(view);
      if (!options.length) {
        ctx.toast('Tidak ada kombinasi lebih kuat — pilih Lewati.', 'info');
        return;
      }
      const pick = options[viewState.hintIndex % options.length];
      viewState.hintIndex += 1;
      viewState.selected = pick.cards.slice();
      updateControlsUi(view, handEl);
    });
  }

  const clearBtn = handEl.querySelector('#capsa-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      viewState.selected = [];
      updateControlsUi(view, handEl);
    });
  }

  const sortBtn = handEl.querySelector('#capsa-sort');
  if (sortBtn) {
    sortBtn.addEventListener('click', () => {
      viewState.sortMode = viewState.sortMode === 'rank' ? 'suit' : 'rank';
      render(ctx);
    });
  }

  updateControlsUi(view, handEl);

  /* ---------- efek suara, suara kombinasi & animasi ---------- */

  if (isNewDeal && !fresh) {
    if (animate) {
      for (let i = 0; i < 4; i += 1) later(() => playCardDealSound(), 60 + i * 80);
    } else {
      playCardDealSound();
    }
  } else if (lastPlayEntry) {
    const type = lastPlayEntry.comboType;
    const isBig = lastPlayEntry.size === 5;
    if (animate) {
      flyPlayFrom(tableEl, lastPlayEntry.playerId, view.myId, lastPlayEntry.cards || []);
      if (isBig) later(() => spawnSparks(tableEl.querySelector('.capsa-center'), type === 'royalFlush' || type === 'straightFlush' || type === 'fourOfAKind'), 160);
    }
    playCapsaComboSound(type);
    later(() => speakCombo(lastPlayEntry.speech || lastPlayEntry.label), 110);
  } else if (lastPassEntry) {
    playPassSound();
    later(() => speakCombo('Pass', { rate: 1.12, pitch: 0.9 }), 60);
  }

  if (roundEndEntry) {
    later(() => playBlackjackWinSound(), 280);
  }
}

/* ---------- modal ---------- */

export function openHistory(ctx) {
  const view = ctx.view;
  if (!view) return;
  const nameOfId = (id) => ctx.escapeHtml(nameOf(view, id));
  const items = (view.log || [])
    .slice()
    .reverse()
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return '';
      if (entry.type === 'round') return `Putaran ${entry.round} dimulai · pembuka <b>${nameOfId(entry.starterId)}</b> (${cardInline(entry.openingCard)})`;
      if (entry.type === 'play') return `<b>${nameOfId(entry.playerId)}</b> keluar <b>${ctx.escapeHtml(entry.label)}</b>: ${(entry.cards || []).map(cardInline).join(' ')}`;
      if (entry.type === 'pass') return `<b>${nameOfId(entry.playerId)}</b> lewat (Pass)`;
      if (entry.type === 'trickClear') return `Meja dibersihkan · giliran bebas <b>${nameOfId(entry.leaderId)}</b>`;
      if (entry.type === 'roundEnd') return `Putaran ${entry.round} selesai · pemenang <b>${nameOfId(entry.winnerId)}</b> (+${entry.winnerBonus})`;
      return '';
    })
    .filter(Boolean);
  ctx.openModal({
    title: 'Riwayat Permainan',
    subtitle: `Kamar ${ctx.escapeHtml(ctx.app.code || '')} · Putaran ${view.round}`,
    bodyHtml: items.length
      ? `<ul class="result-list">${items.map((x) => `<li>${x}</li>`).join('')}</ul>`
      : '<p class="hint">Belum ada riwayat.</p>',
  });
}

export function openRules(ctx) {
  ctx.openModal({
    title: 'Cara Bermain Capsa (Big Two)',
    subtitle: 'Habiskan 13 kartu lebih dulu di meja bar!',
    bodyHtml: `<ul class="rules-modal-list">
      <li>2–4 pemain, masing-masing menerima <strong>13 kartu</strong>. Kartu lawan selalu tampil tertutup di sekeliling meja bar.</li>
      <li>Urutan angka: <strong>3 &lt; 4 &lt; 5 &lt; 6 &lt; 7 &lt; 8 &lt; 9 &lt; 10 &lt; J &lt; Q &lt; K &lt; A &lt; 2</strong>. Urutan kembang: <strong>♦ &lt; ♣ &lt; ♥ &lt; ♠</strong>.</li>
      <li>Pemain pemegang <strong>3♦</strong> (atau kartu terkecil bila 2–3 pemain) memulai putaran dan langkah pertamanya wajib menyertakan kartu tersebut.</li>
      <li>Kombinasi sah: <strong>Single</strong> (1 kartu), <strong>Pair</strong> (2 sama), <strong>Triple</strong> (3 sama), dan 5 kartu: <strong>Straight &lt; Flush &lt; Full House &lt; Four of a Kind &lt; Straight Flush &lt; Royal Flush</strong>.</li>
      <li>Giliran berikutnya harus mengeluarkan kombinasi dengan <strong>jumlah kartu sama dan lebih kuat</strong>, atau pilih <strong>Lewati (Pass)</strong>. Bila semua lawan pass, pemenang trik memimpin bebas.</li>
      <li>Setiap kombinasi yang dikeluarkan diumumkan dengan <strong>efek suara nama kombinasi</strong> (ikut tombol mute di pojok kanan atas).</li>
      <li>Skor: pemenang putaran mendapat <strong>total penalti sisa kartu lawan</strong> (1–7 kartu: 1×, 8–9: 2×, 10–12: 3×, 13 kartu: 4×). Pertama mencapai target menjadi juara.</li>
    </ul>`,
  });
}

export function openResults(ctx) {
  const view = ctx.view;
  const lr = view && view.lastRound;
  if (!lr) return;
  const gameEnd = view.phase === 'gameEnd';
  const players = view.players;
  const rows = (lr.rows || []).slice().sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return (b.isWinner ? 1 : 0) - (a.isWinner ? 1 : 0);
  });
  const champion = lr.championId ? players.find((p) => p.id === lr.championId) : null;
  const subtitle = gameEnd && champion
    ? `<b>${ctx.escapeHtml(champion.name)}</b> menjadi juara dengan ${lr.championTotal ?? champion.score} poin!`
    : `Putaran ${lr.round} selesai · ${ctx.escapeHtml(nameOf(view, lr.winnerId))} habis lebih dulu (+${lr.winnerBonus} poin)!`;

  const rowsHtml = rows
    .map((row) => {
      const p = players.find((x) => x.id === row.playerId) || { id: row.playerId, name: row.name, isBot: false };
      const idx = players.findIndex((x) => x.id === row.playerId);
      const isChamp = gameEnd && lr.championId === row.playerId;
      const tags = [];
      if (row.isWinner) tags.push('<span class="badge badge-win">Pemenang</span>');
      else tags.push(`<span class="badge badge-burn">Sisa ${row.cardsLeft} (${penaltyMultiplier(row.cardsLeft)}×)</span>`);
      if (isChamp) tags.push('<span class="badge badge-win">Juara</span>');
      const cardsHtml = (row.remainingCards || []).length
        ? row.remainingCards.map((c) => `<span class="card mini ${isRed(c) ? 'red' : ''} ${isRoyalRank(cardRank(c)) ? 'royal' : ''}">${playingCardFaceHtml(c, { mini: true })}</span>`).join('')
        : '<span class="hint">Tangan habis!</span>';
      const deltaText = row.isWinner ? `+${row.delta}` : `−${row.penalty}`;
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isChamp || row.isWinner ? 'winner' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(idx < 0 ? 0 : idx)}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead capsa-res-cards">${cardsHtml}</div>
        <div class="result-points">
          <span class="delta ${row.isWinner ? 'good' : 'bad'}">${deltaText}</span>
          <span class="total">Total ${row.totalScore}</span>
        </div>
      </div>`;
    })
    .join('');

  const isHost = ctx.app.role === 'host';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Meja</button>
    ${isHost
      ? `<button type="button" class="btn btn-primary" id="btn-capsa-next">${gameEnd ? 'Main Lagi' : 'Putaran Berikutnya'}</button>`
      : '<span class="hint" style="align-self:center">Menunggu host...</span>'}`;

  ctx.openModal({
    title: gameEnd ? 'Permainan Selesai' : `Hasil Putaran ${lr.round}`,
    subtitle,
    bodyHtml: `<div class="results">${rowsHtml}</div>`,
    footerHtml,
    kind: 'results',
    onMount(root) {
      const btn = root.querySelector('#btn-capsa-next');
      if (btn) {
        btn.addEventListener('click', () => {
          ctx.closeModal();
          ctx.dispatchAction({ type: gameEnd ? 'reset' : 'nextRound' });
        });
      }
    },
  });
}
