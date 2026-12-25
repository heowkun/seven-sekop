import { SUITS, SUIT_SYMBOLS, SUIT_NAMES, cardSuit, cardRank, rankLabel } from '../rules.js';
import {
  CARD41_TARGET,
  KARTU41_MIN_TARGET,
  KARTU41_MAX_TARGET,
  createKartu41Match,
  kartu41Action,
  kartu41View,
  nextKartu41Round,
  resetKartu41Match,
} from '../kartu41-rules.js';
import { chooseKartu41BotAction } from '../kartu41-bot.js';
import { isRoyalRank, playingCardFaceHtml, opponentFanHtml } from '../card-art.js';
import {
  playCardDrawSound,
  playCardSlamSound,
  playTrickWinSound,
  unlockAudio,
} from '../sound.js';

export const meta = {
  id: 'kartu41',
  title: 'Kartu 41',
  tagline: 'Kejar skor 41 dari satu kembang · 2–6 pemain, bisa lawan bot',
  icon: '🎴',
  minPlayers: 2,
  maxPlayers: 6,
};

const SUIT_ORDER = { S: 0, H: 1, D: 2, C: 3 };

const viewState = {
  lastSeqKey: null,
  handRound: null,
  sparkTimer: null,
  winTimer: null,
};

function clearTimers() {
  clearTimeout(viewState.sparkTimer);
  clearTimeout(viewState.winTimer);
  viewState.sparkTimer = null;
  viewState.winTimer = null;
}

export function resetViewState() {
  clearTimers();
  viewState.lastSeqKey = null;
  viewState.handRound = null;
}

export function defaultSettings() {
  return { target: 100 };
}

export function clampTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = 100;
  n = Math.round(n);
  if (n < KARTU41_MIN_TARGET) n = KARTU41_MIN_TARGET;
  if (n > KARTU41_MAX_TARGET) n = KARTU41_MAX_TARGET;
  return n;
}

export function normalizeSettings(raw) {
  return { target: clampTarget(raw && raw.target) };
}

export function renderSettings(container, { settings, isHost, onChange }) {
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">Target Skor</h3>
      <div class="target-row">
        <input id="k41-target" type="number" min="41" max="1000" step="10" value="100" class="input target-input">
        <div class="preset-row" id="k41-presets">
          <button type="button" data-target="50">50</button>
          <button type="button" data-target="100">100</button>
          <button type="button" data-target="150">150</button>
          <button type="button" data-target="200">200</button>
          <button type="button" data-target="300">300</button>
        </div>
      </div>
      <p class="hint">Setiap putaran semua pemain menambah poin dari kembang terbaiknya. Pemain dengan total tertinggi yang mencapai target menjadi juara.</p>`;
    const input = container.querySelector('#k41-target');
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) onChange({ target: value }, { live: true });
    });
    input.addEventListener('change', () => {
      const target = clampTarget(input.value);
      input.value = target;
      onChange({ target }, { live: false });
    });
    container.querySelectorAll('#k41-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ target: clampTarget(btn.dataset.target) }, { live: false }));
    });
  }
  const target = normalizeSettings(settings).target;
  const input = container.querySelector('#k41-target');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = target;
  container.querySelectorAll('#k41-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === target);
  });
}

export function createState(players, settings, rng = Math.random) {
  return createKartu41Match(players, normalizeSettings(settings).target, rng);
}

export function nextRound(state, rng = Math.random) {
  return nextKartu41Round(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetKartu41Match(state, rng);
}

export function handleAction(state, playerId, action) {
  return kartu41Action(state, playerId, action);
}

export function botAction(state, playerId) {
  return chooseKartu41BotAction(state, playerId);
}

export function botDelayMs(state, action) {
  if (!action) return 850;
  if (action.type === 'draw') return 620;
  return 720;
}

export function viewForPlayer(state, playerId, metaInfo) {
  return kartu41View(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || !view.lastRound) return null;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return null;
  return `kartu41:${view.round}:${view.phase}:${view.lastRound.round}`;
}

function isRed(card) {
  const suit = cardSuit(card);
  return suit === 'H' || suit === 'D';
}

function cardText(card) {
  return `${rankLabel(cardRank(card))}${SUIT_SYMBOLS[cardSuit(card)]}`;
}

function cardInline(card) {
  return `<span class="card-inline ${isRed(card) ? 'red' : ''}">${cardText(card)}</span>`;
}

function sortedHand(hand) {
  return hand.slice().sort((a, b) => {
    const sa = SUIT_ORDER[cardSuit(a)];
    const sb = SUIT_ORDER[cardSuit(b)];
    if (sa !== sb) return sa - sb;
    return cardRank(b) - cardRank(a);
  });
}

function playingCardHtml(card, extraClass = '') {
  const royal = isRoyalRank(cardRank(card));
  return `<div class="card k41-pile-card ${isRed(card) ? 'red' : ''} ${royal ? 'royal' : ''} ${extraClass}" aria-label="Kartu ${cardText(card)}">${playingCardFaceHtml(card, { mini: false })}</div>`;
}

function nameOf(view, playerId) {
  const player = view.players.find((p) => p.id === playerId);
  return player ? player.name : 'Pemain';
}

function spawnSparks(stageEl, anchorEl, { strong = false } = {}) {
  if (typeof window === 'undefined' || !stageEl || !anchorEl || !anchorEl.isConnected) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stageRect = stageEl.getBoundingClientRect();
  const cardRect = anchorEl.getBoundingClientRect();
  if (!stageRect.width || !cardRect.width) return;
  const layer = document.createElement('div');
  layer.className = 'k41-sparks' + (strong ? ' strong' : '');
  layer.style.left = `${cardRect.left - stageRect.left + cardRect.width / 2}px`;
  layer.style.top = `${cardRect.top - stageRect.top + cardRect.height * 0.62}px`;
  const count = strong ? 16 : 9;
  const colors = strong
    ? ['#fff6d8', '#ffe08a', '#f6c85c', '#ffffff', '#ffd36e']
    : ['#fff3cf', '#ffe08a', '#f9e2a8', '#ffffff'];
  for (let i = 0; i < count; i += 1) {
    const dot = document.createElement('i');
    const angle = -Math.PI * (0.06 + Math.random() * 0.88);
    const spread = strong ? 30 + Math.random() * 46 : 16 + Math.random() * 26;
    const dx = Math.cos(angle) * spread;
    const dy = Math.sin(angle) * spread + (strong ? 10 : 8);
    const size = (strong ? 2.4 : 1.8) + Math.random() * (strong ? 2.2 : 1.5);
    dot.style.setProperty('--dx', `${dx.toFixed(1)}px`);
    dot.style.setProperty('--dy', `${dy.toFixed(1)}px`);
    dot.style.setProperty('--s', `${size.toFixed(1)}px`);
    dot.style.setProperty('--d', `${Math.round((strong ? 460 : 400) + Math.random() * 200)}ms`);
    dot.style.setProperty('--delay', `${Math.round(Math.random() * 70)}ms`);
    dot.style.setProperty('--c', colors[Math.floor(Math.random() * colors.length)]);
    layer.appendChild(dot);
  }
  stageEl.appendChild(layer);
  window.setTimeout(() => layer.remove(), 900);
}

function opponentHtml(player, seatIndex, isTurn, view, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  const av = ctx.avatarOf ? ctx.avatarOf(player) : ctx.initialOf(player.name);
  return `<div class="opponent opp-seated ${isTurn ? 'turn' : ''} ${player.connected === false ? 'offline' : ''}">
    <div class="opp-top-row">
      <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(av)}</span>
      <div class="opp-info">
        <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
        <span class="opp-stats">${player.cardCount} kartu${player.connected === false ? ' · offline' : ''}</span>
      </div>
      <div class="score-badge" title="Total skor">${player.score}</div>
    </div>
    ${opponentFanHtml(player.cardCount, { theme: 'classic', maxVisible: 6, emptyLabel: 'KOSONG' })}
  </div>`;
}

function suitPanelHtml(view) {
  const bestSuit = view.bestSuit || null;
  const rows = SUITS.map((suit) => {
    const value = view.suitScores ? view.suitScores[suit] || 0 : 0;
    const isBest = bestSuit ? bestSuit.suit === suit && bestSuit.gross > 0 : value > 0 && value === view.myScore;
    const red = suit === 'H' || suit === 'D';
    return `<div class="k41-suit-row ${isBest ? 'best' : ''}">
      <span class="k41-suit-name"><span class="sym ${red ? 'red' : ''}">${SUIT_SYMBOLS[suit]}</span> ${SUIT_NAMES[suit]}</span>
      <b>${value}</b>
    </div>`;
  }).join('');
  const netNote = bestSuit && bestSuit.penalty > 0
    ? `<div class="k41-suit-net">Utama ${SUIT_SYMBOLS[bestSuit.suit]} ${bestSuit.gross} − ${bestSuit.penalty} = <b>${bestSuit.net}</b></div>`
    : '';
  return `<div class="k41-suit-panel">
    <div class="k41-suit-title">Skor Tangan · ${view.myScore}/41</div>
    ${rows}
    ${netNote}
  </div>`;
}

function renderStage(view, ctx, { newDiscardCard = null, slam = false, impact = false, knockPulse = false, myTurn = false } = {}) {
  const canDraw = myTurn && view.phase === 'playing' && !view.drawn;
  const canTakeDiscard = !!(myTurn && view.phase === 'playing' && view.canTakeDiscard);
  const top = view.top;
  const pileClass = ['k41-pile', 'k41-discard'];
  if (knockPulse) pileClass.push('knock-pulse');
  if (canTakeDiscard) pileClass.push('takeable');
  let pileHtml;
  if (top) {
    const extra = [slam ? 'slam' : '', newDiscardCard === top ? 'landed' : ''].filter(Boolean).join(' ');
    const cardHtml = playingCardHtml(top, extra);
    pileHtml = canTakeDiscard
      ? `<button type="button" class="k41-pile-take" id="k41-take-pile" aria-label="Ambil kartu teratas buangan: ${cardText(top)}">${cardHtml}</button>`
      : cardHtml;
  } else {
    pileHtml = '<div class="k41-empty-pile">Kosong</div>';
  }
  const turnPlayer = view.players.find((p) => p.id === view.turn);
  const turnName = turnPlayer ? turnPlayer.name : '-';
  const turnRed = view.turn === view.myId;

  const actions = [];
  if (canDraw) {
    actions.push('<button type="button" class="btn btn-primary" id="k41-draw-btn">Ambil Kartu</button>');
    if (canTakeDiscard) {
      actions.push(`<button type="button" class="btn btn-ghost k41-take-btn" id="k41-take-discard" aria-label="Ambil kartu teratas buangan: ${cardText(top)}">Ambil Buangan ${cardInline(top)}</button>`);
    }
  }
  if (myTurn && view.phase === 'playing' && !view.drawn) {
    if (view.myScore === CARD41_TARGET) {
      actions.push('<button type="button" class="btn k41-knock-btn" id="k41-knock">Knock 41!</button>');
    } else {
      actions.push(`<button type="button" class="btn k41-knock-btn k41-pd-btn" id="k41-knock">Tutup (PD) · ${view.myScore}</button>`);
    }
  }
  if (myTurn && view.phase === 'playing' && view.drawn) {
    actions.push('<span class="k41-tip">Pilih 1 kartu di tanganmu untuk dibuang ke meja</span>');
  }
  const actionsHtml = actions.length ? `<div class="k41-actions">${actions.join('')}</div>` : '';

  return `<div class="k41-stage ${impact ? 'impact' : ''}">
    <div class="k41-topbar">
      <div class="k41-meta">Giliran: <b>${ctx.escapeHtml(turnName)}</b>${turnRed ? ' <span class="k41-you-tag">(Kamu)</span>' : ''}</div>
      <div class="k41-meta">Tumpukan: <b>${view.deckCount}</b> kartu</div>
      <div class="k41-meta">Skor tanganmu: <b>${view.myScore}</b>/41</div>
    </div>
    <div class="k41-board">
      <div class="k41-pile">
        <button type="button" class="k41-deck-btn ${canDraw ? 'active' : ''}" id="k41-deck" ${canDraw ? '' : 'disabled'} aria-label="Ambil kartu dari tumpukan">
          <span class="k41-deck-stack" aria-hidden="true">
            <span class="card back"></span><span class="card back"></span><span class="card back"></span>
          </span>
          <span class="k41-deck-text">${canDraw ? 'Ambil Kartu' : 'Tumpukan'}</span>
          <span class="k41-deck-count">${view.deckCount} kartu</span>
        </button>
      </div>
      <div class="k41-pile ${pileClass.join(' ')}">
        <span class="k41-ripple" aria-hidden="true"></span>
        ${pileHtml}
        <span class="k41-pile-label">${slam ? 'Buangan · dibanting!' : canTakeDiscard ? 'Buangan · bisa diambil' : 'Buangan'}</span>
      </div>
      ${suitPanelHtml(view)}
    </div>
    ${actionsHtml}
  </div>`;
}

function renderHand(view, ctx, { canDiscard, myTurn, myScore }) {
  const hand = sortedHand(view.hand || []);
  if (!hand.length) return '<div class="hand-empty">Tidak ada kartu di tangan.</div>';
  return hand
    .map((card, index) => {
      const royal = isRoyalRank(cardRank(card));
      const cls = [
        'card',
        'hand-card',
        'k41-hand-card',
        isRed(card) ? 'red' : '',
        royal ? 'royal' : '',
        canDiscard ? 'playable' : 'dim',
        view.drawnCard === card ? 'k41-new-card' : '',
        myTurn && myScore === CARD41_TARGET ? 'k41-hand-41' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<button type="button" class="${cls}" data-card="${card}" style="--i:${index}" aria-label="Kartu ${cardText(card)}">${playingCardFaceHtml(card, { mini: false })}</button>`;
    })
    .join('');
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  const meIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[meIndex] || { id: view.myId, name: app.name, score: 0, connected: true };
  const myTurn = view.phase === 'playing' && view.turn === view.myId;

  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Target <b>${view.target}</b>`;
  $('chip-ace').innerHTML = `Kembang <b>${view.myScore}</b>/41`;

  $('opponents').innerHTML = view.players
    .filter((p) => p.id !== view.myId)
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id, view, ctx))
    .join('');

  const lastEntry = view.lastEntry || (view.log && view.log.length ? view.log[view.log.length - 1] : null);
  const prevEntry = view.log && view.log.length > 1 ? view.log[view.log.length - 2] : null;
  const seqKey = `${view.round}:${view.moveSeq}:${view.phase}`;
  const isNew = viewState.lastSeqKey !== null && viewState.lastSeqKey !== seqKey;
  viewState.lastSeqKey = seqKey;

  let eventEntry = lastEntry;
  let roundJustEnded = false;
  if (lastEntry && lastEntry.type === 'roundEnd') {
    roundJustEnded = true;
    if (prevEntry && (prevEntry.type === 'discard' || prevEntry.type === 'knock')) eventEntry = prevEntry;
  }

  let slam = false;
  let slamStrong = false;
  let impact = false;
  let knockPulse = false;
  let newDiscardCard = null;
  if (isNew && eventEntry) {
    if (eventEntry.type === 'discard') {
      slam = true;
      slamStrong = !!eventEntry.fortyOne;
      impact = true;
      newDiscardCard = eventEntry.card;
      playCardSlamSound({ strong: slamStrong });
    } else if (eventEntry.type === 'knock') {
      slamStrong = true;
      impact = true;
      knockPulse = true;
      playCardSlamSound({ strong: true });
    } else if (eventEntry.type === 'draw' || eventEntry.type === 'takeDiscard') {
      playCardDrawSound();
    }
    if (roundJustEnded) {
      clearTimeout(viewState.winTimer);
      viewState.winTimer = setTimeout(() => playTrickWinSound(), 220);
    }
  }

  const tableEl = $('table-rows');
  tableEl.innerHTML = renderStage(view, ctx, {
    newDiscardCard,
    slam,
    impact,
    knockPulse,
    myTurn,
  });

  if (isNew && (slam || knockPulse)) {
    const stageEl = tableEl.querySelector('.k41-stage');
    clearTimeout(viewState.sparkTimer);
    viewState.sparkTimer = setTimeout(() => {
      if (!stageEl || !stageEl.isConnected) return;
      const anchor = stageEl.querySelector('.k41-pile-card') || stageEl.querySelector('.k41-discard');
      spawnSparks(stageEl, anchor, { strong: slamStrong });
      if (knockPulse) {
        const pile = stageEl.querySelector('.k41-discard');
        if (pile) {
          pile.classList.remove('knock-pulse');
          void pile.offsetWidth;
          pile.classList.add('knock-pulse');
        }
      }
    }, 165);
  }

  const deckBtn = tableEl.querySelector('#k41-deck');
  if (deckBtn) {
    deckBtn.addEventListener('click', () => {
      if (!myTurn || view.drawn || view.phase !== 'playing') return;
      unlockAudio();
      ctx.dispatchAction({ type: 'draw' });
    });
  }
  const drawBtn = tableEl.querySelector('#k41-draw-btn');
  if (drawBtn) {
    drawBtn.addEventListener('click', () => {
      if (!myTurn || view.drawn || view.phase !== 'playing') return;
      unlockAudio();
      ctx.dispatchAction({ type: 'draw' });
    });
  }
  const takeDiscard = () => {
    if (!myTurn || !view.canTakeDiscard || view.phase !== 'playing') return;
    unlockAudio();
    ctx.dispatchAction({ type: 'takeDiscard' });
  };
  tableEl.querySelectorAll('#k41-take-discard, #k41-take-pile').forEach((el) => {
    el.addEventListener('click', takeDiscard);
  });
  const knockBtn = tableEl.querySelector('#k41-knock');
  if (knockBtn) {
    knockBtn.addEventListener('click', () => {
      if (!myTurn || view.drawn || view.phase !== 'playing') return;
      unlockAudio();
      ctx.dispatchAction({ type: 'knock' });
    });
  }

  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.avatarOf ? ctx.avatarOf(me) : ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(meIndex < 0 ? 0 : meIndex);
  $('me-name').textContent = me.name;
  const roleTag = meIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  $('me-sub').textContent = `${roleTag}Skor ${me.score} · Kembang ${view.myScore}/41${connTag}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (view.phase === 'roundEnd') {
    hint.textContent = 'Putaran selesai — lihat hasil';
  } else if (myTurn) {
    hint.classList.add('active');
    if (view.myScore === CARD41_TARGET) {
      hint.textContent = 'Skormu 41! Tekan Knock 41 untuk menang, atau ambil kartu dulu.';
    } else if (!view.drawn) {
      hint.textContent = view.canTakeDiscard
        ? 'Giliranmu: ambil dari tumpukan/buangan, atau tekan Tutup (PD) jika yakin paling tinggi.'
        : 'Giliranmu: ambil kartu dari tumpukan, atau tekan Tutup (PD) jika yakin paling tinggi.';
    } else {
      hint.textContent = 'Buang 1 kartu ke meja. Skor 41 langsung memenangkan putaran!';
    }
  } else {
    const turnPlayer = view.players.find((p) => p.id === view.turn);
    hint.textContent = turnPlayer ? `Menunggu ${turnPlayer.name}...` : '';
  }

  const passBtn = $('btn-pass');
  if (passBtn) passBtn.classList.add('hidden');

  const handEl = $('hand');
  const newDeal = viewState.handRound !== view.round;
  viewState.handRound = view.round;
  handEl.classList.toggle('deal-in', newDeal);
  const canDiscard = myTurn && view.phase === 'playing' && view.drawn;
  handEl.innerHTML = renderHand(view, ctx, { canDiscard, myTurn, myScore: view.myScore });

  handEl.querySelectorAll('.hand-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (view.phase !== 'playing') return;
      if (view.turn !== view.myId) {
        ctx.toast('Bukan giliranmu');
        return;
      }
      if (!view.drawn) {
        ctx.toast(view.myScore === CARD41_TARGET ? 'Tekan Knock 41 atau ambil kartu dulu' : 'Ambil kartu dulu atau tekan Tutup (PD)', 'error');
        return;
      }
      unlockAudio();
      ctx.dispatchWithAnimation(btn, { type: 'discard', card: btn.dataset.card });
    });
  });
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
      if (entry.type === 'round') return `Putaran ${entry.round} dimulai`;
      if (entry.type === 'draw') return `<b>${nameOfId(entry.playerId)}</b> mengambil 1 kartu dari tumpukan`;
      if (entry.type === 'takeDiscard') return `<b>${nameOfId(entry.playerId)}</b> mengambil kartu teratas buangan ${cardInline(entry.card)}`;
      if (entry.type === 'discard') {
        const bonus = entry.fortyOne ? ' <b>(41!)</b>' : '';
        return `<b>${nameOfId(entry.playerId)}</b> membuang ${cardInline(entry.card)} · skor ${entry.score}${bonus}`;
      }
      if (entry.type === 'knock') {
        return entry.fortyOne === false
          ? `<b>${nameOfId(entry.playerId)}</b> menutup permainan (PD) · skor ${entry.score}`
          : `<b>${nameOfId(entry.playerId)}</b> mengetok meja — 41!`;
      }
      if (entry.type === 'roundEnd') {
        const winners = (entry.winners || []).map(nameOfId).join(', ');
        const reason = entry.reason === 'stockOut'
          ? 'tumpukan habis'
          : entry.reason === 'knock'
            ? 'knock 41'
            : entry.reason === 'pd'
              ? 'tutup (PD)'
              : 'mencapai 41';
        return `Putaran ${entry.round} selesai (${reason}) · pemenang: <b>${winners || '-'}</b>`;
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
    title: 'Cara Bermain Kartu 41',
    subtitle: 'Kumpulkan kartu satu kembang dengan nilai tertinggi, kejar 41!',
    bodyHtml: `<ul class="rules-modal-list">
      <li>Setiap pemain mendapat <strong>4 kartu</strong>. Di giliranmu, <strong>ambil 1 kartu</strong> dari tumpukan lalu <strong>buang 1 kartu</strong> ke meja.</li>
      <li>Sebagai ganti mengambil dari tumpukan, kamu boleh <strong>mengambil kartu paling atas dari tumpukan buangan</strong> (hanya kartu teratas, bukan kartu di bawahnya) lalu membuang 1 kartu seperti biasa.</li>
      <li>Nilai kartu: <strong>As = 11</strong>, <strong>J / Q / K = 10</strong>, kartu angka (2–10) sesuai nilainya.</li>
      <li>Skor tangan dihitung dari <strong>total nilai kembang utama dikurangi total nilai kartu kembang lain</strong>. Contoh: K♠ Q♠ J♠ A♠ = <strong>41</strong>; K♠ Q♠ H2 H3 = 20 − 5 = <strong>15</strong>.</li>
      <li>Jika skor tanganmu tepat <strong>41</strong>, tekan <strong>Knock 41</strong> (atau langsung menang saat membuang kartu hingga tersisa 41).</li>
      <li>Jika sudah <strong>PD</strong> kartumu paling tinggi di giliranmu (sebelum ambil kartu), tekan <strong>Tutup (PD)</strong> untuk mengakhiri putaran dan membuka skor semua pemain. Jika ternyata bukan yang paling tinggi, nilaimu menjadi <strong>minus</strong> sesuai angka kartumu!</li>
      <li>Jika tumpukan habis, putaran selesai dan semua tangan dihitung.</li>
      <li>Di akhir putaran, <strong>semua pemain menambah poin</strong> sebesar skor tangan masing-masing. Pemain dengan skor tangan tertinggi memenangkan putaran dan memulai putaran berikutnya.</li>
      <li>Pemain dengan total skor tertinggi yang mencapai <strong>target</strong> menjadi juara. Kartu yang dibuang "dibanting" ke meja dengan percikan tipis sebagai penanda kartu mendarat!</li>
    </ul>`,
  });
}

export function openResults(ctx) {
  const view = ctx.view;
  const lr = view && view.lastRound;
  if (!lr) return;
  const gameEnd = view.phase === 'gameEnd';
  const players = view.players;
  const champion = lr.championId ? players.find((p) => p.id === lr.championId) : null;
  const sorted = players.slice().sort((a, b) => {
    const ta = lr.totals ? lr.totals[a.id] : a.score;
    const tb = lr.totals ? lr.totals[b.id] : b.score;
    return tb - ta;
  });
  let subtitle;
  if (gameEnd && champion) {
    subtitle = `<b>${ctx.escapeHtml(champion.name)}</b> menjadi juara dengan ${lr.championTotal ?? champion.score} poin!`;
  } else {
    const reasonText = lr.reason === 'knock'
      ? `<b>${ctx.escapeHtml(nameOf(view, lr.knocker))}</b> mengetok meja dengan 41!`
      : lr.reason === 'pd'
        ? (lr.pdFailed
          ? `<b>${ctx.escapeHtml(nameOf(view, lr.knocker))}</b> gagal PD (bukan tertinggi) — kena minus!`
          : `<b>${ctx.escapeHtml(nameOf(view, lr.knocker))}</b> menutup permainan (PD) — skor tertinggi menang!`)
        : lr.reason === '41'
          ? `<b>${ctx.escapeHtml(nameOf(view, lr.knocker))}</b> mencapai 41 dan menang putaran!`
          : 'Tumpukan habis — skor tertinggi memenangkan putaran.';
    subtitle = `Putaran ${lr.round} selesai · ${reasonText}`;
  }
  const rowsHtml = sorted
    .map((p) => {
      const roundScore = lr.scores ? lr.scores[p.id] ?? 0 : 0;
      const total = lr.totals ? lr.totals[p.id] ?? p.score : p.score;
      const isRoundWinner = (lr.winners || []).includes(p.id);
      const isChampion = gameEnd && lr.championId === p.id;
      const isKnocker = lr.knocker === p.id;
      const tags = [];
      if (isRoundWinner) tags.push('<span class="badge badge-low">Menang Putaran</span>');
      if (isKnocker) {
        tags.push(
          lr.reason === 'pd'
            ? (lr.pdFailed ? '<span class="badge badge-danger">Gagal PD!</span>' : '<span class="badge badge-win">Tutup (PD)</span>')
            : '<span class="badge badge-win">41!</span>'
        );
      }
      if (isChampion) tags.push('<span class="badge badge-win">Juara</span>');
      const deltaText = roundScore >= 0 ? `+${roundScore}` : `${roundScore}`;
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isChampion ? 'winner' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(players.findIndex((x) => x.id === p.id))}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead">
          <span>Skor <b>${roundScore}</b> / 41</span>
        </div>
        <div class="result-points">
          <span class="delta ${roundScore >= 0 ? 'good' : 'bad'}">${deltaText}</span>
          <span class="total">Total ${total}</span>
        </div>
      </div>`;
    })
    .join('');
  const isHost = ctx.app.role === 'host';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Meja</button>
    ${isHost
      ? `<button type="button" class="btn btn-primary" id="btn-k41-next">${gameEnd ? 'Main Lagi' : 'Putaran Berikutnya'}</button>`
      : '<span class="hint" style="align-self:center">Menunggu host...</span>'}`;
  ctx.openModal({
    title: gameEnd ? 'Permainan Selesai' : `Hasil Putaran ${lr.round}`,
    subtitle,
    bodyHtml: `<div class="results">${rowsHtml}</div>`,
    footerHtml,
    kind: 'results',
    onMount(root) {
      const btn = root.querySelector('#btn-k41-next');
      if (btn) {
        btn.addEventListener('click', () => {
          ctx.closeModal();
          ctx.dispatchAction({ type: gameEnd ? 'reset' : 'nextRound' });
        });
      }
    },
  });
}
