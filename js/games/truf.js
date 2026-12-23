import { cardSuit, cardRank, rankLabel } from '../rules.js';
import {
  SUIT_SYMBOLS,
  SUIT_NAMES,
  TRUF_HAND_SIZE,
  bidValueOfCard,
  createTrufMatch,
  startNextTrufRound,
  resetTrufMatch,
  placeTrufBid,
  playTrufCard,
  trufViewForPlayer,
} from '../truf-rules.js';
import { chooseTrufBotAction } from '../truf-bot.js';
import { isRoyalRank, playingCardFaceHtml, opponentFanHtml } from '../card-art.js';
import {
  playCardPlaySound,
  playBidRevealSound,
  playTrickWinSound,
  unlockAudio,
} from '../sound.js';

export const meta = {
  id: 'truf',
  title: 'Truf',
  tagline: 'Tawar trik & potong kembang truf · 2–4 pemain, bisa lawan bot',
  icon: '🃏',
  minPlayers: 2,
  maxPlayers: 4,
};

const viewState = {
  lastSeqKey: null,
  lastTrickKey: null,
  revealRound: null,
  handRound: null,
  sweepTimer: null,
  settleTimer: null,
  revealTimer: null,
  showingTrickPause: false,
  showingRevealBanner: false,
};

function clearTimers() {
  clearTimeout(viewState.sweepTimer);
  clearTimeout(viewState.settleTimer);
  clearTimeout(viewState.revealTimer);
  viewState.sweepTimer = null;
  viewState.settleTimer = null;
  viewState.revealTimer = null;
}

export function resetViewState() {
  clearTimers();
  viewState.lastSeqKey = null;
  viewState.lastTrickKey = null;
  viewState.revealRound = null;
  viewState.handRound = null;
  viewState.showingTrickPause = false;
  viewState.showingRevealBanner = false;
}

export function defaultSettings() {
  return { target: 100 };
}

export function clampTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = 100;
  n = Math.round(n);
  if (n < 50) n = 50;
  if (n > 500) n = 500;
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
        <input id="truf-target" type="number" min="50" max="500" step="10" value="100" class="input target-input">
        <div class="preset-row" id="truf-presets">
          <button type="button" data-target="50">50</button>
          <button type="button" data-target="100">100</button>
          <button type="button" data-target="150">150</button>
          <button type="button" data-target="200">200</button>
          <button type="button" data-target="300">300</button>
        </div>
      </div>
      <p class="hint">Tebak tepat jumlah trik yang kamu menangkan (+10 + 2×bid poin). Meleset dari tawaran mengurangi 1 poin per selisih. Pemain pertama mencapai target menang.</p>`;
    const input = container.querySelector('#truf-target');
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) onChange({ target: value }, { live: true });
    });
    input.addEventListener('change', () => {
      const target = clampTarget(input.value);
      input.value = target;
      onChange({ target }, { live: false });
    });
    container.querySelectorAll('#truf-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ target: clampTarget(btn.dataset.target) }, { live: false }));
    });
  }
  const target = normalizeSettings(settings).target;
  const input = container.querySelector('#truf-target');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = target;
  container.querySelectorAll('#truf-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === target);
  });
}

export function createState(players, settings, rng = Math.random) {
  return createTrufMatch(players, normalizeSettings(settings).target, rng);
}

export function nextRound(state, rng = Math.random) {
  return startNextTrufRound(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetTrufMatch(state, rng);
}

export function handleAction(state, playerId, action) {
  if (!action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid' };
  if (action.type === 'bid') return placeTrufBid(state, playerId, String(action.card || ''));
  if (action.type === 'play') return playTrufCard(state, playerId, String(action.card || ''));
  return { ok: false, error: 'Aksi tidak dikenal' };
}

export function botAction(state, playerId) {
  return chooseTrufBotAction(state, playerId);
}

export function nextBotTurn(state, isBot) {
  if (!state) return null;
  if (state.phase === 'bidding') {
    const pending = state.players.find((p) => isBot(p.id) && state.bidCards[p.id] === null);
    return pending ? pending.id : null;
  }
  if (state.phase === 'playing' && state.turn && isBot(state.turn)) {
    return state.turn;
  }
  return null;
}

export function botDelayMs(state, action, result) {
  if (!action || !result) return 850;
  if (action.type === 'bid') return result.revealed ? 1650 : 420;
  if (action.type === 'play' && result.trickComplete) return 1550;
  return 800;
}

export function viewForPlayer(state, playerId, metaInfo) {
  return trufViewForPlayer(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || !view.lastRound) return null;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return null;
  return `truf:${view.round}:${view.phase}:${view.lastRound.round}`;
}

function isRed(card) {
  const s = cardSuit(card);
  return s === 'H' || s === 'D';
}

function cardText(card) {
  return `${rankLabel(cardRank(card))}${SUIT_SYMBOLS[cardSuit(card)]}`;
}

function cardInline(card) {
  return `<span class="card-inline ${isRed(card) ? 'red' : ''}">${cardText(card)}</span>`;
}

function suitBadgeHtml(suit) {
  if (!suit) return '<span class="truf-suit-pill pending">Belum ditentukan</span>';
  const red = suit === 'H' || suit === 'D';
  return `<span class="truf-suit-pill ${red ? 'red' : ''}"><span>${SUIT_SYMBOLS[suit]}</span> ${SUIT_NAMES[suit]}</span>`;
}

function opponentHtml(player, seatIndex, isTurn, view, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  if (view.bidWinnerId === player.id) tags.push('<span class="tag-truf-lead">Bid Max</span>');
  const bidText = view.phase === 'bidding'
    ? (player.hasBid ? 'Sudah bid' : 'Memilih bid...')
    : `Trik ${player.tricksWon}/${player.bid ?? 0}`;
  const av = ctx.avatarOf ? ctx.avatarOf(player) : ctx.initialOf(player.name);
  return `<div class="opponent opp-seated ${isTurn ? 'turn' : ''} ${player.connected === false ? 'offline' : ''}">
    <div class="opp-top-row">
      <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(av)}</span>
      <div class="opp-info">
        <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
        <span class="opp-stats">${bidText} · ${player.cardCount} kartu${player.connected === false ? ' · offline' : ''}</span>
      </div>
      <div class="score-badge" title="Total skor">${player.score}</div>
    </div>
    ${opponentFanHtml(player.cardCount, { theme: 'classic', maxVisible: 13, emptyLabel: 'HABIS' })}
  </div>`;
}

function tableCardHtml(card, extraClass = '') {
  const royal = isRoyalRank(cardRank(card));
  return `<div class="card truf-card ${isRed(card) ? 'red' : ''} ${royal ? 'royal' : ''} ${extraClass}" aria-label="Kartu ${cardText(card)}">
    ${playingCardFaceHtml(card, { mini: false })}
  </div>`;
}

function renderBiddingBoard(view, ctx) {
  const readyCount = view.players.filter((p) => p.hasBid).length;
  const slots = view.players
    .map((p, idx) => {
      const isMe = p.id === view.myId;
      const card = isMe ? view.myBidCard : null;
      let cardHtml = '<div class="truf-empty-card">Menunggu</div>';
      let note = 'Belum pilih';
      if (card) {
        cardHtml = tableCardHtml(card, 'just-played');
        note = `Bid ${bidValueOfCard(card)} trik`;
      } else if (p.hasBid) {
        cardHtml = '<div class="card truf-card back" aria-label="Kartu bid tertutup"></div>';
        note = 'Siap';
      }
      return `<div class="truf-slot ${p.hasBid ? 'ready' : ''}">
        <span class="truf-slot-name"><span class="${ctx.avatarClass(idx)} truf-mini-av">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>${ctx.escapeHtml(p.name)}</span>
        ${cardHtml}
        <span class="truf-slot-note">${note}</span>
      </div>`;
    })
    .join('');

  return `<div class="truf-stage">
    <div class="truf-banner">
      <div class="truf-banner-title">Fase Penentuan Bid &amp; Truf (${readyCount}/${view.players.length} siap)</div>
      <div class="truf-banner-sub">Pilih 1 kartu di tanganmu sebagai tawaran jumlah trik (As = 1, 2–10 = angka, J = 11, Q = 12, K = 13). Kartu akan kembali ke tangan saat permainan dimulai!</div>
    </div>
    <div class="truf-grid">${slots}</div>
  </div>`;
}

function renderPlayingBoard(view, ctx, { useLastTrick = false, sweeping = false, newCardPlayerId = null } = {}) {
  const activePlays = useLastTrick && view.lastTrick ? view.lastTrick.plays : view.trick;
  const winnerId = useLastTrick && view.lastTrick ? view.lastTrick.winnerId : null;
  const leadSuit = activePlays.length ? cardSuit(activePlays[0].card) : null;
  const playMap = new Map(activePlays.map((p) => [p.playerId, p.card]));
  const turnName = (view.players.find((p) => p.id === view.turn) || {}).name || '';

  let revealHtml = '';
  if (viewState.showingRevealBanner && view.revealedBids) {
    const bidWinner = view.players.find((p) => p.id === view.bidWinnerId);
    const bidChips = view.revealedBids
      .map((b) => {
        const pl = view.players.find((x) => x.id === b.playerId);
        return `<span class="truf-reveal-chip ${b.isWinner ? 'win' : ''}">${ctx.escapeHtml(pl ? pl.name : 'Pemain')}: ${cardInline(b.card)} (${b.value})</span>`;
      })
      .join('');
    revealHtml = `<div class="truf-reveal-banner">
      <div class="truf-reveal-title">Bid Terbuka! ${ctx.escapeHtml(bidWinner ? bidWinner.name : 'Pemain')} menentukan Truf ${suitBadgeHtml(view.trufSuit)}</div>
      <div class="truf-reveal-list">${bidChips}</div>
    </div>`;
  }

  const slots = view.players
    .map((p, idx) => {
      const card = playMap.get(p.id);
      const isWinner = winnerId === p.id;
      const isCurrentTurn = !useLastTrick && view.phase === 'playing' && view.turn === p.id;
      const isTrumpCut = card && leadSuit && leadSuit !== view.trufSuit && cardSuit(card) === view.trufSuit;
      const isJustPlayed = !useLastTrick && newCardPlayerId === p.id;
      const cardMarkup = card
        ? tableCardHtml(card, `${isJustPlayed ? 'just-played' : ''} ${isTrumpCut ? 'truf-cut' : ''}`)
        : `<div class="truf-empty-card">${isCurrentTurn ? 'Giliran...' : '—'}</div>`;
      return `<div class="truf-slot ${isCurrentTurn ? 'turn' : ''} ${isWinner ? 'winner' : ''}">
        <span class="truf-slot-name"><span class="${ctx.avatarClass(idx)} truf-mini-av">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>${ctx.escapeHtml(p.name)}</span>
        ${cardMarkup}
        <span class="truf-slot-note">
          ${isWinner ? '<b class="truf-win-tag">Menang Trik!</b>' : isTrumpCut ? '<b class="truf-cut-tag">TRUF!</b>' : `Trik ${p.tricksWon}/${p.bid ?? 0}`}
        </span>
      </div>`;
    })
    .join('');

  const statusLine = useLastTrick && view.lastTrick
    ? `<b>${ctx.escapeHtml((view.players.find((p) => p.id === winnerId) || {}).name || 'Pemain')}</b> memenangkan Trik ${view.lastTrick.trickNumber}!`
    : view.phase === 'playing'
      ? (leadSuit
        ? `Kembang pembuka: ${suitBadgeHtml(leadSuit)} · Giliran <b>${ctx.escapeHtml(turnName)}</b>`
        : `Trik ${view.trickNumber}/${TRUF_HAND_SIZE} · <b>${ctx.escapeHtml(turnName)}</b> membuka meja`)
      : 'Putaran selesai';

  return `<div class="truf-stage">
    <div class="truf-topbar">
      <div class="truf-meta-item">Truf aktif: ${suitBadgeHtml(view.trufSuit)}</div>
      <div class="truf-meta-item">${statusLine}</div>
    </div>
    ${revealHtml}
    <div class="truf-grid ${sweeping ? 'sweeping' : ''}">${slots}</div>
  </div>`;
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  const meIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[meIndex] || { id: view.myId, name: app.name, tricksWon: 0, bid: 0, score: 0, connected: true };

  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Target <b>${view.target}</b>`;
  if (view.trufSuit) {
    const red = view.trufSuit === 'H' || view.trufSuit === 'D';
    $('chip-ace').innerHTML = `Truf <b style="color:${red ? '#ff8b85' : '#f6d996'}">${SUIT_SYMBOLS[view.trufSuit]} ${SUIT_NAMES[view.trufSuit]}</b>`;
  } else {
    $('chip-ace').innerHTML = `Fase <b>Bid</b>`;
  }

  $('opponents').innerHTML = view.players
    .filter((p) => p.id !== view.myId)
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id, view, ctx))
    .join('');

  const lastEntry = view.log.length ? view.log[view.log.length - 1] : null;
  const seqKey = `${view.round}:${view.moveSeq}:${view.phase}`;
  const isNewSeq = viewState.lastSeqKey !== null && seqKey !== viewState.lastSeqKey;
  viewState.lastSeqKey = seqKey;

  const trickKey = view.lastTrick ? `${view.round}:${view.lastTrick.trickNumber}:${view.lastTrick.winnerId}` : null;
  const trickJustFinished = view.trick.length === 0 && trickKey && trickKey !== viewState.lastTrickKey && isNewSeq;
  if (trickKey) viewState.lastTrickKey = trickKey;

  let newCardPlayerId = null;
  if (isNewSeq && lastEntry) {
    const bidRevealEntry = view.log.find((e) => e.type === 'bidReveal');
    if (view.phase === 'playing' && view.trickNumber === 1 && view.trick.length === 0 && bidRevealEntry && viewState.revealRound !== view.round) {
      viewState.revealRound = view.round;
      viewState.showingRevealBanner = true;
      playBidRevealSound();
      clearTimeout(viewState.revealTimer);
      viewState.revealTimer = setTimeout(() => {
        viewState.showingRevealBanner = false;
        const banner = $('table-rows').querySelector('.truf-reveal-banner');
        if (banner) banner.remove();
      }, 2200);
    } else if (lastEntry.type === 'bidPlaced') {
      playCardPlaySound();
    } else if (lastEntry.type === 'play') {
      newCardPlayerId = lastEntry.playerId;
      playCardPlaySound({ special: !!lastEntry.trumpCut });
    } else if (lastEntry.type === 'trickWin' || (lastEntry.type === 'roundEnd' && view.lastTrick)) {
      const lastPlay = view.lastTrick && view.lastTrick.plays.length
        ? view.lastTrick.plays[view.lastTrick.plays.length - 1]
        : null;
      const cut = lastPlay && view.lastTrick && cardSuit(lastPlay.card) === view.trufSuit && view.lastTrick.leadSuit !== view.trufSuit;
      playCardPlaySound({ special: !!cut });
    }
  }

  if (trickJustFinished) {
    clearTimeout(viewState.sweepTimer);
    clearTimeout(viewState.settleTimer);
    viewState.showingTrickPause = true;
    $('table-rows').innerHTML = renderPlayingBoard(view, ctx, { useLastTrick: true, sweeping: false });
    viewState.sweepTimer = setTimeout(() => {
      const grid = $('table-rows').querySelector('.truf-grid');
      if (grid) grid.classList.add('sweeping');
      playTrickWinSound();
    }, 680);
    viewState.settleTimer = setTimeout(() => {
      viewState.showingTrickPause = false;
      if (ctx.app.view === view) {
        $('table-rows').innerHTML = renderPlayingBoard(view, ctx, { useLastTrick: false });
      }
    }, 1250);
  } else if (view.phase === 'bidding') {
    viewState.showingTrickPause = false;
    $('table-rows').innerHTML = renderBiddingBoard(view, ctx);
  } else {
    if (view.trick.length > 0) {
      clearTimeout(viewState.sweepTimer);
      clearTimeout(viewState.settleTimer);
      viewState.showingTrickPause = false;
    }
    if (!viewState.showingTrickPause) {
      $('table-rows').innerHTML = renderPlayingBoard(view, ctx, { useLastTrick: false, newCardPlayerId });
    }
  }

  const myTurn =
    (view.phase === 'bidding' && !view.myBidCard) ||
    (view.phase === 'playing' && view.turn === view.myId);
  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.avatarOf ? ctx.avatarOf(me) : ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(meIndex < 0 ? 0 : meIndex);
  $('me-name').textContent = me.name;
  const roleTag = meIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  const myBidLabel = view.myBid !== null ? `Bid ${view.myBid}` : 'Belum bid';
  $('me-sub').textContent = `${roleTag}Skor ${me.score} · ${myBidLabel} · Trik ${me.tricksWon}${connTag}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (view.phase === 'roundEnd') {
    hint.textContent = 'Putaran selesai — lihat hasil';
  } else if (view.phase === 'bidding') {
    if (!view.myBidCard) {
      hint.textContent = 'Pilih 1 kartu di tanganmu sebagai kartu bid (menentukan target trik & kembang Truf)';
      hint.classList.add('active');
    } else {
      hint.textContent = `Bid kamu ${view.myBid} (${cardText(view.myBidCard)}) — menunggu pemain lain...`;
    }
  } else if (myTurn) {
    if (view.trick.length === 0) {
      hint.textContent = `Giliranmu membuka Trik ${view.trickNumber} — pilih kartu apa saja`;
    } else {
      const lead = cardSuit(view.trick[0].card);
      hint.textContent = `Giliranmu — ikuti kembang ${SUIT_SYMBOLS[lead]} ${SUIT_NAMES[lead]} bila punya, atau potong dengan Truf ${SUIT_SYMBOLS[view.trufSuit]}`;
    }
    hint.classList.add('active');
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

  const legalSet = new Set(view.legalCards || []);
  if (!view.hand.length) {
    handEl.innerHTML = '<div class="hand-empty">Tidak ada kartu di tangan.</div>';
  } else {
    handEl.innerHTML = view.hand
      .map((card, index) => {
        const canSelect = view.phase === 'bidding'
          ? !view.myBidCard
          : (myTurn && legalSet.has(card));
        const isBidPick = view.phase === 'bidding' && view.myBidCard === card;
        const royal = isRoyalRank(cardRank(card));
        const cls = [
          'card',
          'hand-card',
          isRed(card) ? 'red' : '',
          royal ? 'royal' : '',
          canSelect ? 'playable' : 'dim',
          isBidPick ? 'bid-selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `<button type="button" class="${cls}" data-card="${card}" style="--i:${index}" aria-label="Kartu ${cardText(card)}">${playingCardFaceHtml(card, { mini: false })}</button>`;
      })
      .join('');
  }

  handEl.querySelectorAll('.hand-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudio();
      const card = btn.dataset.card;
      if (view.phase === 'bidding') {
        if (view.myBidCard) {
          ctx.toast('Kamu sudah memasang bid untuk putaran ini');
          return;
        }
        ctx.dispatchWithAnimation(btn, { type: 'bid', card });
        return;
      }
      if (view.phase !== 'playing') return;
      if (view.turn !== view.myId) {
        ctx.toast('Bukan giliranmu');
        return;
      }
      if (!legalSet.has(card)) {
        const lead = view.trick.length ? cardSuit(view.trick[0].card) : null;
        if (lead) ctx.toast(`Wajib mengikuti kembang ${SUIT_NAMES[lead]} ${SUIT_SYMBOLS[lead]}`, 'error');
        return;
      }
      viewState.showingTrickPause = false;
      clearTimeout(viewState.sweepTimer);
      clearTimeout(viewState.settleTimer);
      ctx.dispatchWithAnimation(btn, { type: 'play', card });
    });
  });
}

export function openHistory(ctx) {
  const view = ctx.view;
  if (!view) return;
  const nameOf = (id) => {
    const p = view.players.find((x) => x.id === id);
    return p ? ctx.escapeHtml(p.name) : 'Pemain';
  };
  const items = view.log
    .slice()
    .reverse()
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return '';
      if (entry.type === 'round') return `Putaran ${entry.round} dimulai`;
      if (entry.type === 'bidPlaced') return `<b>${nameOf(entry.playerId)}</b> memasang kartu bid`;
      if (entry.type === 'bidReveal') {
        return `Bid dibuka! <b>${nameOf(entry.bidWinnerId)}</b> menetapkan Truf ${suitBadgeHtml(entry.trufSuit)}`;
      }
      if (entry.type === 'play') {
        const cut = entry.trumpCut ? ' <b>(Potong Truf!)</b>' : '';
        return `<b>${nameOf(entry.playerId)}</b> mengeluarkan ${cardInline(entry.card)}${cut}`;
      }
      if (entry.type === 'trickWin') {
        return `<b>${nameOf(entry.winnerId)}</b> memenangkan Trik ${entry.trickNumber} (${cardInline(entry.card)})`;
      }
      if (entry.type === 'roundEnd') return `Putaran ${entry.round} selesai`;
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
    title: 'Cara Bermain Truf',
    subtitle: 'Tawar jumlah trik dan menangkan putaran tepat sesuai bid.',
    bodyHtml: `<ul class="rules-modal-list">
      <li>Setiap pemain mendapat <strong>13 kartu</strong> untuk 13 trik. Urutan kekuatan kartu: <strong>2 &lt; 3 &lt; ... &lt; 10 &lt; J &lt; Q &lt; K &lt; A</strong>.</li>
      <li><strong>Fase Bid:</strong> semua pemain memilih 1 kartu tertutup sebagai tawaran jumlah trik (<strong>As = 1</strong>, 2–10 = angka, J = 11, Q = 12, K = 13). Kartu bid tetap kembali ke tangan!</li>
      <li>Saat dibuka bersama, kembang dari kartu bid tertinggi menjadi <strong>Kembang Truf</strong> (seri dipecah urutan ♠ &gt; ♥ &gt; ♦ &gt; ♣). Pemenang bid membuka trik pertama.</li>
      <li><strong>Wajib ikut kembang:</strong> pemain harus mengeluarkan kartu kembang yang sama dengan kartu pembuka trik jika punya. Jika tidak punya, bebas buang kartu lain atau memotong dengan <strong>kartu Truf</strong>.</li>
      <li>Kartu Truf tertinggi memenangkan trik; jika tidak ada Truf, kartu tertinggi dari kembang pembuka yang menang dan memimpin trik berikutnya.</li>
      <li><strong>Skor:</strong> menang trik <strong>pas</strong> dengan bid mendapat <strong>+10 + 2×bid</strong> poin. Jika meleset (kurang atau lebih), kena penalti <strong>−1 × selisih</strong>. Pemain pertama mencapai target skor menang!</li>
    </ul>`,
  });
}

export function openResults(ctx) {
  const view = ctx.view;
  const lr = view && view.lastRound;
  if (!lr) return;
  const gameEnd = view.phase === 'gameEnd';
  const players = view.players;
  const winner = lr.winnerId ? players.find((p) => p.id === lr.winnerId) : null;
  const winnerName = winner ? winner.name : 'Pemain';
  const sorted = players
    .slice()
    .sort((a, b) => {
      const ra = lr.rows.find((r) => r.playerId === a.id) || {};
      const rb = lr.rows.find((r) => r.playerId === b.id) || {};
      return (rb.total ?? b.score) - (ra.total ?? a.score);
    });
  const subtitle = gameEnd
    ? `<b>${ctx.escapeHtml(winnerName)}</b> mencapai target ${view.target} poin dan menang!`
    : `Putaran ${lr.round} selesai · Truf: ${SUIT_SYMBOLS[lr.trufSuit] || ''} ${SUIT_NAMES[lr.trufSuit] || ''}`;
  const rowsHtml = sorted
    .map((p) => {
      const row = lr.rows.find((r) => r.playerId === p.id) || { bid: 0, won: 0, exact: false, delta: 0, total: p.score };
      const isWinner = gameEnd && p.id === lr.winnerId;
      const tags = [];
      if (row.exact) tags.push('<span class="badge badge-low">Tepat Bid!</span>');
      if (isWinner) tags.push('<span class="badge badge-win">Juara</span>');
      const sign = row.delta > 0 ? '+' : '';
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isWinner ? 'winner' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(players.findIndex((x) => x.id === p.id))}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead">
          <span>Trik <b>${row.won}</b> / Bid <b>${row.bid}</b></span>
        </div>
        <div class="result-points">
          <span class="delta ${row.delta >= 0 ? 'good' : 'bad'}">${sign}${row.delta}</span>
          <span class="total">Total ${row.total}</span>
        </div>
      </div>`;
    })
    .join('');
  const isHost = ctx.app.role === 'host';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Meja</button>
    ${isHost
      ? `<button type="button" class="btn btn-primary" id="btn-truf-next">${gameEnd ? 'Main Lagi' : 'Putaran Berikutnya'}</button>`
      : '<span class="hint" style="align-self:center">Menunggu host...</span>'}`;
  ctx.openModal({
    title: gameEnd ? 'Permainan Selesai' : `Hasil Putaran ${lr.round}`,
    subtitle,
    bodyHtml: `<div class="results">${rowsHtml}</div>`,
    footerHtml,
    kind: 'results',
    onMount(root) {
      const btn = root.querySelector('#btn-truf-next');
      if (btn) {
        btn.addEventListener('click', () => {
          ctx.closeModal();
          ctx.dispatchAction({ type: gameEnd ? 'reset' : 'nextRound' });
        });
      }
    },
  });
}
