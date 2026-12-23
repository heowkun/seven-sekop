import { SUIT_SYMBOLS, cardSuit, cardRank, rankLabel } from '../rules.js';
import {
  BLACKJACK_BET,
  BLACKJACK_DEFAULT_TARGET,
  BLACKJACK_MIN_TARGET,
  BLACKJACK_MAX_TARGET,
  clampBlackjackTarget,
  createBlackjackMatch,
  blackjackAction,
  blackjackView,
  nextBlackjackRound,
  resetBlackjackMatch,
  handValue,
  formatTotal,
} from '../blackjack-rules.js';
import { chooseBlackjackBotAction } from '../blackjack-bot.js';
import { isRoyalRank, playingCardFaceHtml } from '../card-art.js';
import {
  playCardDealSound,
  playCardFlipSound,
  playChipSound,
  playBlackjackWinSound,
  playBlackjackLoseSound,
  playBlackjackPushSound,
  playBlackjackFanfareSound,
  unlockAudio,
} from '../sound.js';

export const meta = {
  id: 'blackjack',
  title: 'Blackjack',
  tagline: 'Kalahkan bandar, kejar 21 · 2–6 pemain, bisa lawan bot',
  icon: '🂡',
  minPlayers: 2,
  maxPlayers: 6,
};

const viewState = {
  lastSeq: null,
  timers: [],
  resultsKey: null,
  resultsDelay: null,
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

export function resetViewState() {
  clearTimers();
  viewState.lastSeq = null;
  viewState.resultsKey = null;
  viewState.resultsDelay = null;
}

export function defaultSettings() {
  return { target: BLACKJACK_DEFAULT_TARGET };
}

export function normalizeSettings(raw) {
  return { target: clampBlackjackTarget(raw && raw.target) };
}

function reducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function renderSettings(container, { settings, isHost, onChange }) {
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">Target Skor</h3>
      <div class="target-row">
        <input id="bj-target" type="number" min="${BLACKJACK_MIN_TARGET}" max="${BLACKJACK_MAX_TARGET}" step="10" value="${BLACKJACK_DEFAULT_TARGET}" class="input target-input">
        <div class="preset-row" id="bj-presets">
          <button type="button" data-target="50">50</button>
          <button type="button" data-target="100">100</button>
          <button type="button" data-target="150">150</button>
          <button type="button" data-target="200">200</button>
          <button type="button" data-target="300">300</button>
        </div>
      </div>
      <p class="hint">Kalahkan bandar untuk menambah poin. Blackjack alami (2 kartu = 21) bayar 3:2. Pemain dengan skor tertinggi yang mencapai target menjadi juara.</p>`;
    const input = container.querySelector('#bj-target');
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) onChange({ target: value }, { live: true });
    });
    input.addEventListener('change', () => {
      const target = clampBlackjackTarget(input.value);
      input.value = target;
      onChange({ target }, { live: false });
    });
    container.querySelectorAll('#bj-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ target: clampBlackjackTarget(btn.dataset.target) }, { live: false }));
    });
  }
  const target = normalizeSettings(settings).target;
  const input = container.querySelector('#bj-target');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = target;
  container.querySelectorAll('#bj-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === target);
  });
}

export function createState(players, settings, rng = Math.random) {
  return createBlackjackMatch(players, normalizeSettings(settings).target, rng);
}

export function nextRound(state, rng = Math.random) {
  return nextBlackjackRound(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetBlackjackMatch(state, rng);
}

export function handleAction(state, playerId, action, rng = Math.random) {
  return blackjackAction(state, playerId, action, rng);
}

export function botAction(state, playerId) {
  return chooseBlackjackBotAction(state, playerId);
}

export function botDelayMs(state, action) {
  if (!action) return 900;
  if (action.type === 'start') {
    const players = state && Array.isArray(state.players) ? state.players.length : 2;
    return 500 + (players * 2 + 2) * 135;
  }
  if (action.type === 'hit' || action.type === 'double') return 920;
  if (action.type === 'stand') return 800;
  return 840;
}

export function viewForPlayer(state, playerId, metaInfo) {
  return blackjackView(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || !view.lastRound) return null;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return null;
  return `blackjack:${view.round}:${view.phase}:${view.lastRound.round}`;
}

export function resultsDelayMs(view) {
  if (!view || !view.lastRound) return 0;
  if (resultsKey(view) === viewState.resultsKey && Number.isFinite(viewState.resultsDelay)) {
    const delay = viewState.resultsDelay;
    viewState.resultsDelay = null;
    return delay;
  }
  return 0;
}

/* ---------- util kartu ---------- */

function isRed(card) {
  const suit = cardSuit(card);
  return suit === 'H' || suit === 'D';
}

function cardText(card) {
  return `${rankLabel(cardRank(card))}${SUIT_SYMBOLS[cardSuit(card)]}`;
}

function cardInline(card) {
  if (!card) return '';
  return `<span class="card-inline ${isRed(card) ? 'red' : ''}">${cardText(card)}</span>`;
}

function flipCardHtml(card, { key, extra = '', isBack = false, hidden = false, pending = false } = {}) {
  const hasCard = !!card;
  const red = hasCard && isRed(card);
  const royal = hasCard && isRoyalRank(cardRank(card));
  const face = hasCard
    ? `<div class="bj-face card ${red ? 'red' : ''} ${royal ? 'royal' : ''}">${playingCardFaceHtml(card, { mini: false })}</div>`
    : '';
  const closed = hidden || isBack || !hasCard;
  const cls = ['bj-card', 'bj-flip', closed ? 'is-back' : '', pending ? 'bj-pending' : '', extra].filter(Boolean).join(' ');
  return `<div class="${cls}" data-bj-card="${key}" aria-label="${closed ? 'Kartu tertutup' : `Kartu ${cardText(card)}`}"><div class="bj-card-inner">${face}<div class="bj-back card back"></div></div></div>`;
}

/* ---------- util label ---------- */

function badgeSpan(cls, text, { pending = false, attr = '' } = {}) {
  return `<span class="bj-badge ${cls}${pending ? ' bj-pending-badge' : ''}"${attr ? ` ${attr}` : ''}>${text}</span>`;
}

function resultBadgeClass(result) {
  if (result === 'blackjack') return 'bj-badge-blackjack';
  if (result === 'win') return 'bj-badge-win';
  if (result === 'push') return 'bj-badge-push';
  return 'bj-badge-lose';
}

function resultLabel(result) {
  if (result === 'blackjack') return 'BLACKJACK!';
  if (result === 'win') return 'MENANG';
  if (result === 'push') return 'SERI';
  if (result === 'bust') return 'BUST';
  return 'KALAH';
}

function resultBadgeText(result, delta, { compact = false } = {}) {
  const label = compact && result === 'blackjack' ? 'BJ!' : resultLabel(result);
  if (typeof delta !== 'number' || delta === 0) return label;
  return delta > 0 ? `${label} +${delta}` : `${label} −${Math.abs(delta)}`;
}

function liveStatusBadge(status, isTurn, pending = false) {
  if (status === 'blackjack') return badgeSpan('bj-badge-blackjack', 'BLACKJACK!', { pending });
  if (status === 'bust') return badgeSpan('bj-badge-lose', 'BUST', { pending });
  if (status === 'double') return badgeSpan('bj-badge-neutral', 'DOUBLE', { pending });
  if (status === 'stand') return badgeSpan('bj-badge-neutral', 'STAND', { pending });
  if (isTurn) return badgeSpan('bj-badge-turn', 'GILIRAN', { pending });
  return badgeSpan('bj-badge-muted', 'MENUNGGU', { pending });
}

function totalInfo({ total, soft, status, natural } = {}) {
  const t = Number.isFinite(total) ? total : 0;
  const bust = status === 'bust' || t > 21;
  const bj = natural || status === 'blackjack';
  let label;
  if (bj) label = 'BLACKJACK 21';
  else if (bust) label = `BUST ${t}`;
  else label = formatTotal({ total: t, soft: !!soft });
  const cls = ['bj-total', bj ? 'bj' : '', bust ? 'bust' : '', soft && !bust && !bj ? 'soft' : ''].filter(Boolean).join(' ');
  return { label, cls, bust, bj };
}

function playerTotalInfo(p) {
  return totalInfo({ total: p.total, soft: p.soft, status: p.status, natural: p.status === 'blackjack' });
}

function chipHtml(bet, playerId) {
  const doubled = bet > BLACKJACK_BET;
  return `<span class="bj-chip${doubled ? ' stacked' : ''}" data-bj-chip="${playerId}" title="Taruhan ${bet} poin"><span class="bj-chip-disc" aria-hidden="true"></span><span class="bj-chip-val">${bet}</span></span>`;
}

function dealerTotalFinal(dealer) {
  if (dealer.blackjack) return 'BLACKJACK 21';
  if (dealer.bust) return `BUST ${dealer.total}`;
  return formatTotal({ total: dealer.total, soft: dealer.soft });
}

function dealerFinalClass(dealer) {
  if (dealer.blackjack) return 'bj';
  if (dealer.bust) return 'bust';
  if (dealer.soft) return 'soft';
  return '';
}

/* ---------- HTML builder ---------- */

function opponentHtml(p, seatIndex, ctx) {
  const tags = [];
  if (p.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  let stats;
  if (p.connected === false) stats = 'Offline';
  else if (p.isTurn) stats = `Giliran · ${p.totalText}`;
  else if (p.status === 'playing') stats = p.totalText;
  else stats = `${resultLabel(p.status)} · ${p.totalText}`;
  return `<div class="opponent ${p.isTurn ? 'turn' : ''} ${p.connected === false ? 'offline' : ''}">
    <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
    <div class="opp-info">
      <span class="opp-name">${ctx.escapeHtml(p.name)}${tags.join('')}</span>
      <span class="opp-stats">${ctx.escapeHtml(stats)}</span>
    </div>
    <div class="score-badge" title="Total skor">${p.score}</div>
  </div>`;
}

function buildSeatHtml(p, view, ctx, opts) {
  const { dealPending, pendingBadge, pendingReveal, showResultStyles } = opts;
  const revealed = view.phase !== 'playing';
  const hideOpponent = !revealed && p.id !== view.myId;
  const hiddenCount = hideOpponent ? Math.max(0, Number(p.hidden) || 0) : 0;
  const result = p.result || null;
  let cardsHtml = (p.cards || [])
    .map((card, i) => flipCardHtml(card, {
      key: `${p.id}:${i}`,
      pending: dealPending,
      isBack: pendingReveal && p.id !== view.myId && i > 0,
    }))
    .join('');
  for (let i = 0; i < hiddenCount; i += 1) {
    cardsHtml += flipCardHtml(null, { key: `${p.id}:${(p.cards || []).length + i}`, hidden: true, pending: dealPending });
  }
  const info = hideOpponent && hiddenCount > 0
    ? { label: p.totalText || `${p.total} + ?`, cls: 'bj-total is-hidden' }
    : pendingReveal && p.id !== view.myId && (p.cards || []).length > 1
      ? { label: `${handValue([p.cards[0]]).total} + ?`, cls: 'bj-total is-hidden' }
      : playerTotalInfo(p);
  const seatResult = revealed && result ? result : null;
  const isWinner = seatResult === 'win' || seatResult === 'blackjack';
  const isLoser = seatResult === 'lose' || seatResult === 'bust';
  const seatCls = [
    'bj-seat',
    p.isTurn ? 'turn' : '',
    p.connected === false ? 'offline' : '',
    showResultStyles && isWinner ? 'win' : '',
    showResultStyles && isLoser ? 'lose' : '',
    showResultStyles && seatResult === 'push' ? 'push' : '',
  ].filter(Boolean).join(' ');
  const badge = revealed && result
    ? badgeSpan(resultBadgeClass(result), resultBadgeText(result, p.delta, { compact: true }), {
        pending: pendingBadge,
        attr: `data-bj-badge="${p.id}"`,
      })
    : liveStatusBadge(p.status, p.isTurn, false);
  const idx = view.players.findIndex((x) => x.id === p.id);
  return `<div class="${seatCls}" data-bj-seat="${p.id}">
    <div class="bj-seat-head">
      <span class="bj-seat-who">
        <span class="avatar bj-seat-av ${ctx.avatarClass(idx < 0 ? 0 : idx)}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
        <span class="bj-seat-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}</span>
      </span>
      ${badge}
    </div>
    <div class="bj-seat-cards">${cardsHtml}</div>
    <div class="bj-seat-foot">
      <span class="${info.cls}" data-bj-seat-total="${p.id}">${info.label}</span>
      ${chipHtml(p.bet, p.id)}
      <span class="bj-seat-score" title="Total skor">Skor <b>${p.score}</b></span>
    </div>
  </div>`;
}

function buildStageHtml(view, ctx, opts) {
  const { hideDealer, dealPending, pendingReveal, pendingBadge, showResultStyles } = opts;
  const dealer = view.dealer || { up: null, cards: [], total: 0, soft: false, bust: false, blackjack: false };
  const dealerCards = Array.isArray(dealer.cards) ? dealer.cards : [];
  const finalText = dealerTotalFinal(dealer);
  const finalCls = dealerFinalClass(dealer);
  const hiddenText = dealer.up ? `${handValue([dealer.up]).total} + ?` : '?';

  let dealerCardsHtml = '';
  if (hideDealer) {
    if (dealer.up) dealerCardsHtml += flipCardHtml(dealer.up, { key: 'dealer:0', pending: dealPending });
    if (pendingReveal) {
      dealerCardsHtml += flipCardHtml(dealerCards[1] || null, { key: 'dealer:1', isBack: true, pending: dealPending });
      for (let i = 2; i < dealerCards.length; i += 1) {
        dealerCardsHtml += flipCardHtml(dealerCards[i], { key: `dealer:${i}`, pending: true });
      }
    } else {
      dealerCardsHtml += flipCardHtml(null, { key: 'dealer:1', hidden: true, pending: dealPending });
    }
  } else {
    for (let i = 0; i < dealerCards.length; i += 1) {
      dealerCardsHtml += flipCardHtml(dealerCards[i], { key: `dealer:${i}` });
    }
  }

  const dealerCls = [
    'bj-dealer',
    hideDealer ? '' : 'revealed',
    !hideDealer && (dealer.bust || dealer.blackjack) ? 'edge' : '',
    !hideDealer && showResultStyles && !dealer.bust && !dealer.blackjack ? 'safe' : '',
  ].filter(Boolean).join(' ');

  const seats = view.players.filter((p) => p.id !== view.myId);
  const seatsHtml = seats.map((p) => buildSeatHtml(p, view, ctx, opts)).join('');

  return `<div class="bj-stage">
    <div class="bj-table">
      <div class="bj-shoe" id="bj-shoe" aria-hidden="true">
        <span class="bj-shoe-card card back"></span>
        <span class="bj-shoe-card card back"></span>
        <span class="bj-shoe-card card back"></span>
        <span class="bj-shoe-count">${view.deckCount}</span>
      </div>
      <div class="${dealerCls}">
        <div class="bj-dealer-head">
          <span class="bj-role">BANDAR</span>
          <span class="bj-total bj-dealer-total ${hideDealer ? 'is-hidden' : finalCls}" data-bj-dealer-total>${hideDealer ? hiddenText : finalText}</span>
        </div>
        <div class="bj-dealer-cards">${dealerCardsHtml}</div>
      </div>
      <div class="bj-felt" aria-hidden="true"><span>BLACKJACK BAYAR 3 : 2</span></div>
      <div class="bj-seats" data-count="${seats.length}">${seatsHtml}</div>
    </div>
  </div>`;
}

function buildHandHtml(view, ctx, opts) {
  const { dealPending, pendingHit, pendingBadge, myTurn, myControls } = opts;
  const myCards = view.myCards || [];
  const cardsHtml = myCards
    .map((card, i) =>
      flipCardHtml(card, {
        key: `${view.myId}:${i}`,
        pending: dealPending || (pendingHit && i === myCards.length - 1),
      })
    )
    .join('');
  const info = totalInfo({ total: view.myTotal, soft: view.mySoft, status: view.myStatus, natural: view.myStatus === 'blackjack' });
  const revealed = view.phase !== 'playing';
  const myRow = revealed && view.lastRound && Array.isArray(view.lastRound.rows)
    ? view.lastRound.rows.find((r) => r.playerId === view.myId)
    : null;
  let statusHtml;
  if (revealed && view.myResult) {
    statusHtml = badgeSpan(resultBadgeClass(view.myResult), resultBadgeText(view.myResult, myRow ? myRow.delta : null), {
      pending: pendingBadge,
      attr: `id="bj-me-badge" data-bj-badge="${view.myId}"`,
    });
  } else {
    statusHtml = liveStatusBadge(view.myStatus, myTurn, false);
  }
  return `<div class="bj-me-area${myTurn ? ' my-turn' : ''}">
    <div class="bj-me-cards" id="bj-me-cards">${cardsHtml || '<span class="hand-empty">Belum ada kartu.</span>'}</div>
    <div class="bj-me-side">
      <div class="bj-me-pills">
        <span class="${info.cls}">${info.label}</span>
        ${chipHtml(view.myBet, view.myId)}
        ${statusHtml}
      </div>
      ${myControls}
    </div>
  </div>`;
}

function controlsHtml(view) {
  if (view.phase !== 'playing') return '';
  if (view.myStatus === 'playing') {
    return `<div class="bj-actions">
      <button type="button" class="btn btn-primary bj-btn" id="bj-hit" data-bj-act="hit"${view.canHit ? '' : ' disabled'}>Hit</button>
      <button type="button" class="btn btn-ghost bj-btn" id="bj-stand" data-bj-act="stand"${view.canStand ? '' : ' disabled'}>Stand</button>
      <button type="button" class="btn bj-btn bj-btn-double" id="bj-double" data-bj-act="double"${view.canDouble ? '' : ' disabled'}>Double</button>
    </div>`;
  }
  const notes = {
    blackjack: 'Blackjack! Menunggu pemain lain...',
    bust: 'Bust — tunggu putaran selesai',
    stand: 'Stand — menunggu pemain lain...',
    double: 'Double — menunggu pemain lain...',
  };
  return `<span class="bj-wait-note">${notes[view.myStatus] || 'Menunggu...'}</span>`;
}

/* ---------- animasi ---------- */

function animateFly(el, shoeEl, { flip = true, duration = 390, flipDelay = 95 } = {}) {
  if (!el || !shoeEl || !el.animate) return;
  const target = el.getBoundingClientRect();
  const from = shoeEl.getBoundingClientRect();
  if (!target.width || !from.width) return;
  const dx = from.left + from.width / 2 - (target.left + target.width / 2);
  const dy = from.top + from.height / 2 - (target.top + target.height / 2);
  el.animate(
    [
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${dx >= 0 ? -14 : 14}deg) scale(0.55)`, opacity: 0.2, offset: 0 },
      { transform: `translate(${(dx * 0.42).toFixed(1)}px, ${(dy * 0.42 - 16).toFixed(1)}px) rotate(-6deg) scale(0.82)`, opacity: 1, offset: 0.55 },
      { transform: 'translate(0px, 0px) rotate(0deg) scale(1.04)', opacity: 1, offset: 0.86 },
      { transform: 'translate(0px, 0px) rotate(0deg) scale(1)', opacity: 1, offset: 1 },
    ],
    { duration, easing: 'cubic-bezier(.22,.7,.3,1)', fill: 'backwards' }
  );
  if (flip) {
    const inner = el.querySelector('.bj-card-inner');
    if (inner && inner.animate) {
      inner.animate(
        [
          { transform: 'rotateY(180deg)' },
          { transform: 'rotateY(0deg)' },
        ],
        { duration: 290, delay: flipDelay, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'backwards' }
      );
    }
  }
}

function flipHoleCard(el) {
  if (!el) return;
  const inner = el.querySelector('.bj-card-inner');
  el.classList.remove('is-back');
  if (inner && inner.animate) {
    inner.animate(
      [
        { transform: 'rotateY(180deg) scale(1)' },
        { transform: 'rotateY(96deg) scale(1.12)', offset: 0.5 },
        { transform: 'rotateY(0deg) scale(1)' },
      ],
      { duration: 600, easing: 'cubic-bezier(.3,.7,.25,1)' }
    );
  }
  if (el.animate) {
    el.animate(
      [
        { transform: 'translateY(0) scale(1)' },
        { transform: 'translateY(-8px) scale(1.08)', offset: 0.5 },
        { transform: 'translateY(0) scale(1)' },
      ],
      { duration: 600, easing: 'ease-out' }
    );
  }
  el.classList.add('bj-flip-done');
}

function pulseChip(el) {
  if (!el || !el.animate) return;
  el.animate(
    [
      { transform: 'translateY(-10px) scale(1.35)', opacity: 0.55 },
      { transform: 'translateY(2px) scale(0.94)', opacity: 1, offset: 0.7 },
      { transform: 'translateY(0) scale(1)', opacity: 1 },
    ],
    { duration: 380, easing: 'ease-out' }
  );
}

function popBadge(el) {
  if (!el) return;
  el.classList.remove('bj-pending-badge');
  el.classList.add('bj-pop');
}

// Efek visual memakai RNG sendiri agar tidak mengganggu urutan acak permainan (kartu & giliran bot).
let fxSeed = ((Date.now() & 0x7fffffff) ^ 0x9e3779b9) >>> 0;
function fxRandom() {
  fxSeed = (Math.imul(fxSeed, 1664525) + 1013904223) >>> 0;
  return fxSeed / 4294967296;
}

function spawnConfetti(hostEl, anchorEl, { strong = false } = {}) {
  if (!hostEl || !anchorEl || !anchorEl.isConnected) return;
  const hostRect = hostEl.getBoundingClientRect();
  const rect = anchorEl.getBoundingClientRect();
  if (!hostRect.width || !rect.width) return;
  const layer = document.createElement('div');
  layer.className = 'bj-confetti' + (strong ? ' strong' : '');
  layer.style.left = `${rect.left - hostRect.left + rect.width / 2}px`;
  layer.style.top = `${rect.top - hostRect.top + rect.height / 2}px`;
  const count = strong ? 22 : 13;
  const colors = strong
    ? ['#ffe08a', '#f6c85c', '#fff6d8', '#ffd36e', '#ffffff', '#8ce5b1']
    : ['#ffe08a', '#f6d996', '#fff6d8', '#8ce5b1'];
  for (let i = 0; i < count; i += 1) {
    const bit = document.createElement('i');
    const angle = -Math.PI * (0.08 + fxRandom() * 0.84);
    const spread = (strong ? 46 : 30) + fxRandom() * (strong ? 58 : 36);
    const side = fxRandom() < 0.5 ? -1 : 1;
    const dx = Math.cos(angle) * spread * 0.9 * side;
    const dy = Math.sin(angle) * spread;
    bit.style.setProperty('--dx', `${dx.toFixed(1)}px`);
    bit.style.setProperty('--dy', `${dy.toFixed(1)}px`);
    bit.style.setProperty('--r', `${Math.round((fxRandom() * 2 - 1) * 240)}deg`);
    bit.style.setProperty('--d', `${Math.round((strong ? 720 : 600) + fxRandom() * 260)}ms`);
    bit.style.setProperty('--delay', `${Math.round(fxRandom() * 80)}ms`);
    bit.style.setProperty('--c', colors[Math.floor(fxRandom() * colors.length)]);
    layer.appendChild(bit);
  }
  hostEl.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1300);
}

function playMyResultSound(result) {
  if (result === 'blackjack') {
    playChipSound();
    later(() => playBlackjackFanfareSound(), 170);
  } else if (result === 'win') {
    playChipSound();
    later(() => playBlackjackWinSound(), 150);
  } else if (result === 'push') {
    playBlackjackPushSound();
  } else if (result === 'lose' || result === 'bust') {
    playBlackjackLoseSound();
  }
}

/* ---------- render ---------- */

export function render(ctx) {
  const { view, app, $ } = ctx;
  if (!view) return;
  const animate = !reducedMotion();

  const log = Array.isArray(view.log) ? view.log : [];
  const fresh = viewState.lastSeq === null;
  const prevSeq = viewState.lastSeq;
  const newEntries = fresh ? log.filter((e) => e.round === view.round) : log.filter((e) => e.seq > prevSeq);
  viewState.lastSeq = Number.isFinite(view.moveSeq) ? view.moveSeq : 0;
  clearTimers();
  viewState.resultsKey = resultsKey(view);
  viewState.resultsDelay = null;

  const roundEntry = newEntries.find((e) => e.type === 'round');
  const hitEntry = newEntries.find((e) => e.type === 'hit');
  const doubleEntry = newEntries.find((e) => e.type === 'double');
  const revealEntry = newEntries.find((e) => e.type === 'dealerReveal');
  const roundEndEntry = newEntries.find((e) => e.type === 'roundEnd');

  const dealEvent = animate && !!roundEntry;
  const pendingReveal = animate && !!revealEntry;
  const actionEntry = !dealEvent ? hitEntry || doubleEntry || null : null;
  const actionPlayer = actionEntry ? view.players.find((p) => p.id === actionEntry.playerId) || null : null;
  const actionCardCount = actionPlayer ? (actionPlayer.cards || []).length + (Number(actionPlayer.hidden) || 0) : 0;
  const actionCardIndex = actionCardCount > 0 ? actionCardCount - 1 : -1;
  const drawCount = pendingReveal ? Math.max(0, (view.dealer.cards || []).length - 2) : 0;

  const seatCount = view.players.length;
  const dealStep = seatCount >= 5 ? 115 : 135;
  const dealCount = seatCount * 2 + 2;
  const tDealEnd = dealEvent ? 40 + (dealCount - 1) * dealStep + 430 : 0;
  const tActionEnd = actionEntry ? (actionCardIndex >= 0 ? 30 + 440 : 30) : 0;
  const baseEnd = dealEvent ? tDealEnd : tActionEnd;
  const tReveal = pendingReveal ? baseEnd + (baseEnd > 0 ? 150 : 30) : null;
  const tDrawStart = tReveal !== null ? tReveal + 620 : null;
  const tRevealEnd = tReveal !== null ? tDrawStart + drawCount * 390 : null;
  let tResults = null;
  if (roundEndEntry) {
    if (!animate) tResults = 140;
    else if (tRevealEnd !== null) tResults = tRevealEnd + 150;
    else tResults = baseEnd > 0 ? baseEnd + 220 : 60;
  }
  const resultOrder = [view.myId, ...view.players.filter((p) => p.id !== view.myId).map((p) => p.id)];
  const pendingBadge = animate && tResults !== null;
  if (roundEndEntry && !animate) viewState.resultsDelay = 300;
  else if (tResults !== null) viewState.resultsDelay = tResults + resultOrder.length * 150 + 420;

  // tahapan total bandar saat kartu tertutup dibuka lalu menarik kartu satu per satu
  const dealerSteps = [];
  if (pendingReveal && Array.isArray(view.dealer.cards) && view.dealer.cards.length >= 2) {
    const dCards = view.dealer.cards;
    const firstTwo = handValue(dCards.slice(0, 2));
    dealerSteps.push({
      label: firstTwo.total === 21 ? 'BLACKJACK 21' : formatTotal(firstTwo),
      cls: firstTwo.total === 21 ? 'bj' : firstTwo.soft ? 'soft' : '',
    });
    for (let i = 2; i < dCards.length; i += 1) {
      const v = handValue(dCards.slice(0, i + 1));
      dealerSteps.push({
        label: v.total > 21 ? `BUST ${v.total}` : formatTotal(v),
        cls: v.total > 21 ? 'bust' : v.soft ? 'soft' : '',
      });
    }
  }

  const hideDealer = view.dealer.hidden > 0 || pendingReveal;
  const showResultStyles = view.phase !== 'playing' && !pendingReveal;
  const myTurn = view.phase === 'playing' && view.turn === view.myId && view.myStatus === 'playing';
  const pendingHit = !!actionEntry && actionCardIndex >= 0 && actionEntry.playerId === view.myId;

  const meIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[meIndex] || {
    id: view.myId,
    name: app.name || 'Kamu',
    score: 0,
    connected: true,
    isBot: false,
  };

  // header chips
  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Target <b>${view.target}</b>`;
  $('chip-ace').innerHTML = `Taruhan <b>${BLACKJACK_BET}</b>`;

  $('opponents').innerHTML = view.players
    .filter((p) => p.id !== view.myId)
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), ctx))
    .join('');

  const tableEl = $('table-rows');
  tableEl.innerHTML = buildStageHtml(view, ctx, {
    hideDealer,
    dealPending: dealEvent,
    pendingReveal,
    pendingBadge,
    showResultStyles,
  });

  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-zone').classList.toggle('bj-win', showResultStyles && (view.myResult === 'win' || view.myResult === 'blackjack'));
  $('me-avatar').textContent = ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(meIndex < 0 ? 0 : meIndex);
  $('me-name').textContent = me.name;
  const roleTag = meIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  $('me-sub').textContent = `${roleTag}Skor ${me.score} · Taruhan ${view.myBet}${connTag}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (view.phase === 'roundEnd') {
    hint.textContent = 'Putaran selesai — lihat hasil';
  } else if (myTurn) {
    hint.classList.add('active');
    hint.textContent = view.canDouble ? 'Giliranmu: Hit, Stand, atau Double.' : 'Giliranmu: Hit atau Stand.';
  } else if (view.myStatus !== 'playing') {
    hint.textContent = view.myStatus === 'bust'
      ? 'Bust — menunggu pemain lain'
      : view.myStatus === 'blackjack'
        ? 'Blackjack! Menunggu pemain lain'
        : 'Giliranmu selesai — menunggu pemain lain';
  } else {
    const turnPlayer = view.players.find((p) => p.id === view.turn);
    hint.textContent = turnPlayer ? `Menunggu ${turnPlayer.name}...` : '';
  }

  const passBtn = $('btn-pass');
  if (passBtn) passBtn.classList.add('hidden');

  const handEl = $('hand');
  handEl.innerHTML = buildHandHtml(view, ctx, {
    dealPending: dealEvent,
    pendingHit,
    pendingBadge,
    myTurn,
    myControls: controlsHtml(view),
  });
  handEl.querySelectorAll('[data-bj-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!view.canAct || app.actionPending) return;
      const type = btn.dataset.bjAct;
      if (type === 'double' && !view.canDouble) return;
      unlockAudio();
      ctx.dispatchWithAnimation(btn, { type }, { delay: 70 });
    });
  });

  /* ---------- timeline animasi & suara ---------- */

  if (!animate) {
    if (doubleEntry && !roundEndEntry) later(() => playChipSound(), 30);
    if (roundEndEntry) later(() => playMyResultSound(view.myResult), 140);
    else if (roundEntry || actionEntry) later(() => playCardDealSound(), 40);
    return;
  }

  const stageEl = tableEl.querySelector('.bj-stage');
  const shoeEl = tableEl.querySelector('#bj-shoe');
  const meZone = $('me-zone');
  const findCardEl = (key) => handEl.querySelector(`[data-bj-card="${key}"]`) || tableEl.querySelector(`[data-bj-card="${key}"]`);

  if (dealEvent) {
    const order = [];
    for (let pass = 0; pass < 2; pass += 1) {
      for (const p of view.players) order.push(`${p.id}:${pass}`);
      order.push(`dealer:${pass}`);
    }
    order.forEach((key, idx) => {
      later(() => {
        const el = findCardEl(key);
        if (!el) return;
        el.classList.remove('bj-pending');
        const isHole = key === 'dealer:1' || el.classList.contains('is-back');
        animateFly(el, shoeEl, { flip: !isHole, duration: 380, flipDelay: 90 });
        playCardDealSound();
      }, 40 + idx * dealStep);
    });
  } else if (actionEntry) {
    if (doubleEntry) {
      later(() => {
        const chipEl = document.querySelector(`[data-bj-chip="${doubleEntry.playerId}"]`);
        pulseChip(chipEl);
        playChipSound();
      }, 20);
    }
    if (actionCardIndex >= 0) {
      const key = `${actionEntry.playerId}:${actionCardIndex}`;
      later(() => {
        const el = findCardEl(key);
        if (!el) return;
        el.classList.remove('bj-pending');
        animateFly(el, shoeEl, { flip: !el.classList.contains('is-back'), duration: 400, flipDelay: 95 });
        playCardDealSound();
      }, 30);
    }
  }

  const applyDealerStep = (step) => {
    const totalEl = stageEl.querySelector('[data-bj-dealer-total]');
    if (!totalEl || !step) return;
    totalEl.textContent = step.label;
    totalEl.className = `bj-total bj-dealer-total ${step.cls || ''}`.trim();
    totalEl.classList.remove('bj-total-reveal');
    void totalEl.offsetWidth;
    totalEl.classList.add('bj-total-reveal');
  };

  if (pendingReveal) {
    later(() => {
      const holeEl = stageEl.querySelector('[data-bj-card="dealer:1"]');
      flipHoleCard(holeEl);
      applyDealerStep(dealerSteps[0]);
      const dealerEl = stageEl.querySelector('.bj-dealer');
      if (dealerEl) dealerEl.classList.add('revealed');
      // Buka kartu tertutup pemain lain secara bersamaan
      for (const p of view.players) {
        if (p.id === view.myId) continue;
        (p.cards || []).forEach((_, idx) => {
          if (idx === 0) return;
          const cardEl = stageEl.querySelector(`[data-bj-card="${p.id}:${idx}"]`);
          if (cardEl && cardEl.classList.contains('is-back')) flipHoleCard(cardEl);
        });
        const totalEl = stageEl.querySelector(`[data-bj-seat-total="${p.id}"]`);
        if (totalEl) {
          const info = playerTotalInfo(p);
          totalEl.textContent = info.label;
          totalEl.className = info.cls;
        }
      }
      playCardFlipSound();
    }, tReveal);
    for (let i = 0; i < drawCount; i += 1) {
      const key = `dealer:${i + 2}`;
      later(() => {
        const el = stageEl.querySelector(`[data-bj-card="${key}"]`);
        if (!el) return;
        el.classList.remove('bj-pending');
        animateFly(el, shoeEl, { flip: true, duration: 380, flipDelay: 95 });
        applyDealerStep(dealerSteps[i + 1]);
        playCardDealSound();
      }, tDrawStart + i * 390);
    }
  }

  if (tResults !== null) {
    resultOrder.forEach((pid, i) => {
      later(() => {
        const isMe = pid === view.myId;
        const player = view.players.find((p) => p.id === pid);
        const res = player ? player.result : null;
        const el = isMe ? handEl.querySelector('#bj-me-badge') : stageEl.querySelector(`[data-bj-badge="${pid}"]`);
        if (el) {
          popBadge(el);
          const win = res === 'win' || res === 'blackjack';
          const seatEl = isMe ? null : el.closest('.bj-seat');
          if (win) {
            if (isMe) meZone.classList.add('bj-win');
            else if (seatEl) seatEl.classList.add('win');
            spawnConfetti(isMe ? meZone : seatEl, el, { strong: res === 'blackjack' });
          } else if (res === 'push' && seatEl) {
            seatEl.classList.add('push');
          }
        }
        if (isMe) playMyResultSound(res);
      }, tResults + i * 150);
    });
  }
}

/* ---------- modal ---------- */

function nameOf(view, playerId) {
  const player = view.players.find((p) => p.id === playerId);
  return player ? player.name : 'Pemain';
}

function fmtTotal(total, soft) {
  if (soft && total > 11 && total < 21) return `${total - 10}/${total}`;
  return String(total);
}

export function openHistory(ctx) {
  const view = ctx.view;
  if (!view) return;
  const nameOfId = (id) => ctx.escapeHtml(nameOf(view, id));
  const items = (view.log || [])
    .slice()
    .reverse()
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return '';
      if (entry.type === 'round') return `Putaran ${entry.round} dimulai · target ${entry.target} poin`;
      if (entry.type === 'shuffle') return `Sepatu dikocok ulang (${entry.deck} kartu)`;
      if (entry.type === 'blackjack') return `<b>${nameOfId(entry.playerId)}</b> mendapat <b>Blackjack</b> alami!`;
      if (entry.type === 'hit') {
        const extra = entry.bust ? ' — <b>BUST!</b>' : entry.autoStand ? ' — otomatis stand' : '';
        if (entry.hidden || !entry.card) {
          return `<b>${nameOfId(entry.playerId)}</b> hit kartu tertutup${extra}`;
        }
        return `<b>${nameOfId(entry.playerId)}</b> hit ${cardInline(entry.card)} · total ${fmtTotal(entry.total, entry.soft)}${extra}`;
      }
      if (entry.type === 'stand') {
        if (entry.hidden || !Number.isFinite(entry.total)) return `<b>${nameOfId(entry.playerId)}</b> stand`;
        return `<b>${nameOfId(entry.playerId)}</b> stand di ${entry.total}`;
      }
      if (entry.type === 'double') {
        const bust = entry.bust ? ' — <b>BUST!</b>' : '';
        if (entry.hidden || !entry.card) {
          return `<b>${nameOfId(entry.playerId)}</b> double · taruhan ${entry.bet} · kartu tertutup${bust}`;
        }
        return `<b>${nameOfId(entry.playerId)}</b> double · taruhan ${entry.bet} · kartu ${cardInline(entry.card)} · total ${fmtTotal(entry.total, entry.soft)}${bust}`;
      }
      if (entry.type === 'dealerReveal') return `Bandar membuka kartu tertutup ${cardInline(entry.card)} · total ${entry.total}`;
      if (entry.type === 'dealerDraw') return `Bandar menarik ${cardInline(entry.card)} · total ${entry.total}`;
      if (entry.type === 'roundEnd') {
        const champ = entry.championId ? ` · juara sementara: <b>${nameOfId(entry.championId)}</b>` : '';
        return `Putaran ${entry.round} selesai · bandar ${entry.dealerTotal}${champ}`;
      }
      return '';
    })
    .filter(Boolean);
  const bodyHtml = items.length
    ? `<ul class="result-list">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
    : '<p class="hint">Belum ada riwayat.</p>';
  ctx.openModal({
    title: 'Riwayat Permainan',
    subtitle: `Kamar ${ctx.escapeHtml(ctx.app.code || '')} · Putaran ${view.round}`,
    bodyHtml,
  });
}

export function openRules(ctx) {
  ctx.openModal({
    title: 'Cara Bermain Blackjack',
    subtitle: 'Kalahkan bandar tanpa melewati 21, kumpulkan poin hingga target!',
    bodyHtml: `<ul class="rules-modal-list">
      <li>Semua pemain melawan <strong>bandar otomatis</strong>. Setiap putaran kamu bertaruh <strong>${BLACKJACK_BET} poin</strong> dan skor bisa berkurang (sampai minus).</li>
      <li>Kartu memakai <strong>sepatu 6 set (312 kartu)</strong>. Nilai kartu: angka 2–10 = nilainya, <strong>J / Q / K = 10</strong>, dan <strong>As = 1 atau 11</strong> (dihitung otomatis agar total tidak melewati 21).</li>
      <li>Di giliranmu pilih <strong>Hit</strong> (tambah 1 kartu), <strong>Stand</strong> (selesai), atau <strong>Double</strong> (hanya di 2 kartu pertama: taruhan lipat menjadi 20 poin, dapat 1 kartu, lalu otomatis stand). Split belum tersedia.</li>
      <li><strong>Bust</strong> jika total kartumu melewati 21 — langsung kalah.</li>
      <li><strong>Blackjack alami</strong> (2 kartu pertama = 21) membayar <strong>+15</strong> (3:2). Menang biasa <strong>+10</strong>, double menang <strong>+20</strong>, kalah −10 (double −20), seri (push) 0.</li>
      <li>Sama seperti bandar, <strong>kartu pemain lain hanya terlihat 1 kartu</strong> selama putaran berlangsung; kartu lainnya tertutup dan baru dibuka di akhir putaran.</li>
      <li>Bandar membagikan 1 kartu tertutup yang <strong>dibuka di akhir putaran</strong>, lalu menarik kartu sampai totalnya <strong>17 atau lebih</strong> (termasuk soft 17). Bandar yang bust membuat semua pemain yang tidak bust menang.</li>
      <li>Bandar dengan Blackjack alami mengalahkan semua pemain, kecuali pemain dengan Blackjack alami (seri).</li>
      <li>Pemain dengan total skor tertinggi yang mencapai <strong>target</strong> menjadi juara (target bisa diatur 50–1000, default 100). Tekan <strong>Hasil</strong> kapan saja untuk melihat rincian putaran terakhir.</li>
    </ul>`,
  });
}

export function openResults(ctx) {
  const view = ctx.view;
  const lr = view && view.lastRound;
  if (!lr) return;
  const gameEnd = view.phase === 'gameEnd';
  const players = view.players;
  const order = players.map((p) => p.id);
  const rows = (Array.isArray(lr.rows) ? lr.rows.slice() : []).sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const aw = (lr.winners || []).includes(a.playerId) ? 1 : 0;
    const bw = (lr.winners || []).includes(b.playerId) ? 1 : 0;
    if (bw !== aw) return bw - aw;
    return order.indexOf(a.playerId) - order.indexOf(b.playerId);
  });
  const champion = lr.championId ? players.find((p) => p.id === lr.championId) : null;
  let subtitle;
  if (gameEnd && champion) {
    subtitle = `<b>${ctx.escapeHtml(champion.name)}</b> menjadi juara dengan ${lr.championTotal ?? champion.score} poin!`;
  } else {
    const dealerNote = lr.dealerBlackjack ? ' (Blackjack!)' : lr.dealerBust ? ' (Bust)' : '';
    subtitle = `Putaran ${lr.round} selesai · Bandar ${lr.dealerTotal}${dealerNote}`;
  }
  const rowsHtml = rows
    .map((row) => {
      const p = players.find((x) => x.id === row.playerId) || { id: row.playerId, name: row.name, isBot: false };
      const idx = players.findIndex((x) => x.id === row.playerId);
      const isChampion = gameEnd && lr.championId === row.playerId;
      const resCls = row.result === 'win' || row.result === 'blackjack' ? 'badge-win' : row.result === 'push' ? 'badge-push' : 'badge-burn';
      const tags = [`<span class="badge ${resCls}">${resultLabel(row.result)}</span>`];
      if (isChampion) tags.push('<span class="badge badge-win">Juara</span>');
      const deltaCls = row.delta > 0 ? 'good' : row.delta < 0 ? 'bad' : '';
      const deltaText = row.delta > 0 ? `+${row.delta}` : row.delta < 0 ? `−${Math.abs(row.delta)}` : '0';
      const cardsHtml = (row.cards || [])
        .map(
          (card) =>
            `<span class="card mini ${isRed(card) ? 'red' : ''} ${isRoyalRank(cardRank(card)) ? 'royal' : ''}">${playingCardFaceHtml(card, { mini: true })}</span>`
        )
        .join('');
      const totalLabel = row.natural ? 'BJ 21' : row.result === 'bust' ? `Bust ${row.total}` : `${row.total}`;
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isChampion ? 'winner' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(idx < 0 ? 0 : idx)}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead bj-res-cards">${cardsHtml}<span class="bj-res-total">${totalLabel}</span></div>
        <div class="result-points">
          <span class="delta ${deltaCls}">${deltaText}</span>
          <span class="total">Total ${row.totalScore}</span>
        </div>
      </div>`;
    })
    .join('');
  const isHost = ctx.app.role === 'host';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Meja</button>
    ${isHost
      ? `<button type="button" class="btn btn-primary" id="btn-bj-next">${gameEnd ? 'Main Lagi' : 'Putaran Berikutnya'}</button>`
      : '<span class="hint" style="align-self:center">Menunggu host...</span>'}`;
  ctx.openModal({
    title: gameEnd ? 'Permainan Selesai' : `Hasil Putaran ${lr.round}`,
    subtitle,
    bodyHtml: `<div class="results">${rowsHtml}</div>`,
    footerHtml,
    kind: 'results',
    onMount(root) {
      const btn = root.querySelector('#btn-bj-next');
      if (btn) {
        btn.addEventListener('click', () => {
          ctx.closeModal();
          ctx.dispatchAction({ type: gameEnd ? 'reset' : 'nextRound' });
        });
      }
    },
  });
}
