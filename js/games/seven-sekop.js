import {
  SUITS,
  SUIT_SYMBOLS,
  SUIT_NAMES,
  cardRank,
  rankLabel,
  createMatch,
  startNextRound,
  resetMatch,
  playCard,
  discardCard,
  passTurn,
  legalMoves,
  viewForPlayer as rulesViewForPlayer,
} from '../rules.js';
import { chooseBotAction } from '../bot.js';
import { playCardPlaySound, playCardDiscardSound, playPassSound, unlockAudio } from '../sound.js';
import { isRoyalRank, playingCardFaceHtml, opponentFanHtml } from '../card-art.js';

export const meta = {
  id: 'seven-sekop',
  title: 'Seven Sekop',
  tagline: 'Kartu klasik 2–4 pemain · hindari kartu mati',
  icon: '♠',
  minPlayers: 2,
  maxPlayers: 4,
};

let lastPlayKey = null;
let lastEventKey = null;
let handRound = null;

export function resetViewState() {
  lastPlayKey = null;
  lastEventKey = null;
  handRound = null;
}

export function defaultSettings() {
  return { target: 100 };
}

export function clampTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = 100;
  n = Math.round(n);
  if (n < 50) n = 50;
  if (n > 1000) n = 1000;
  return n;
}

export function normalizeSettings(raw) {
  return { target: clampTarget(raw && raw.target) };
}

export function renderSettings(container, { settings, isHost, onChange }) {
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">Target Skor Terbakar</h3>
      <div class="target-row">
        <input id="lobby-target" type="number" min="50" max="1000" step="10" value="100" class="input target-input">
        <div class="preset-row" id="lobby-presets">
          <button type="button" data-target="50">50</button>
          <button type="button" data-target="100">100</button>
          <button type="button" data-target="200">200</button>
          <button type="button" data-target="300">300</button>
          <button type="button" data-target="500">500</button>
          <button type="button" data-target="1000">1000</button>
        </div>
      </div>
      <p class="hint">Total skor mati diakumulasi tiap putaran. Begitu ada pemain mencapai target, dia <strong>terbakar</strong> dan kalah; pemain dengan total terendah menang.</p>`;
    const input = container.querySelector('#lobby-target');
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) onChange({ target: value }, { live: true });
    });
    input.addEventListener('change', () => {
      const target = clampTarget(input.value);
      input.value = target;
      onChange({ target }, { live: false });
    });
    container.querySelectorAll('#lobby-presets button').forEach((btn) => {
      btn.addEventListener('click', () => {
        onChange({ target: clampTarget(btn.dataset.target) }, { live: false });
      });
    });
  }
  const target = normalizeSettings(settings).target;
  const input = container.querySelector('#lobby-target');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = target;
  container.querySelectorAll('#lobby-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === target);
  });
}

export function createState(players, settings, rng = Math.random) {
  return createMatch(players, normalizeSettings(settings).target, rng);
}

export function nextRound(state, rng = Math.random) {
  return startNextRound(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetMatch(state, rng);
}

export function handleAction(state, playerId, action) {
  if (!action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid' };
  if (action.type === 'play') {
    return playCard(state, playerId, String(action.card || ''), action.aceSide === 'high' || action.aceSide === 'low' ? action.aceSide : null);
  }
  if (action.type === 'discard') return discardCard(state, playerId, String(action.card || ''));
  if (action.type === 'pass') return passTurn(state, playerId);
  return { ok: false, error: 'Aksi tidak dikenal' };
}

export function botAction(state, playerId) {
  return chooseBotAction(state, playerId);
}

export function viewForPlayer(state, playerId, metaInfo) {
  return rulesViewForPlayer(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || !view.lastRound) return null;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return null;
  return `${view.round}:${view.phase}:${view.lastRound.round}`;
}

function isRed(card) {
  const suit = card[0];
  return suit === 'H' || suit === 'D';
}

function cardInner(card) {
  return playingCardFaceHtml(card, { mini: false });
}

function cardText(card) {
  return `${rankLabel(cardRank(card))}${SUIT_SYMBOLS[card[0]]}`;
}

function cardInline(card) {
  return `<span class="card-inline ${isRed(card) ? 'red' : ''}">${cardText(card)}</span>`;
}

function nextLowRank(row, aceMode) {
  if (!row.opened || row.closed || row.lowClosed) return null;
  if (row.low > 2) return row.low - 1;
  if (row.low === 2) return aceMode === null || aceMode === 'low' ? 14 : null;
  return null;
}

function nextHighRank(row, aceMode) {
  if (!row.opened || row.closed || row.highClosed) return null;
  if (row.high < 13) return row.high + 1;
  if (row.high === 13) return aceMode === null || aceMode === 'high' ? 14 : null;
  return null;
}

function renderTable(container, view, justPlayedCard = null) {
  container.innerHTML = '';
  for (const suit of SUITS) {
    const row = view.table[suit];
    const red = suit === 'H' || suit === 'D';
    const rowPlayed = !!justPlayedCard && justPlayedCard[0] === suit;
    const suitHead = (statusText, statusAttr = '') => `<div class="suit-row-head">
      <span class="suit-name"><span class="suit-symbol ${red ? 'red' : ''}">${SUIT_SYMBOLS[suit]}</span>${SUIT_NAMES[suit]}</span>
      <span class="suit-status" ${statusAttr}>${statusText}</span>
    </div>`;
    if (!row.opened) {
      container.insertAdjacentHTML(
        'beforeend',
        `<div class="suit-row" data-suit="${suit}">
          ${suitHead('Belum dibuka')}
          <div class="suit-row-cards">
            <div class="suit-empty"><span class="card mini back"></span> Belum dibuka — tunggu kartu 7</div>
          </div>
        </div>`
      );
      continue;
    }
    const lowNext = nextLowRank(row, view.aceMode);
    const highNext = nextHighRank(row, view.aceMode);
    const cards = [];
    if (lowNext !== null) cards.push({ rank: lowNext, ghost: true });
    if (row.lowClosed && row.low === 1) cards.push({ rank: 14 });
    const lowStart = row.lowClosed && row.low === 1 ? 2 : Math.max(row.low, 2);
    for (let r = lowStart; r <= 6; r++) cards.push({ rank: r });
    cards.push({ rank: 7 });
    for (let r = 8; r <= Math.min(row.high, 13); r++) cards.push({ rank: r });
    if (row.highClosed && row.high === 14) cards.push({ rank: 14 });
    if (highNext !== null) cards.push({ rank: highNext, ghost: true });
    const cardsHtml = cards
      .map((item) => {
        const suitSymbol = SUIT_SYMBOLS[suit];
        const rankText = rankLabel(item.rank);
        const cardCode = suit + rankText;
        const played = !item.ghost && justPlayedCard === cardCode;
        const royal = !item.ghost && isRoyalRank(item.rank);
        const face = royal
          ? playingCardFaceHtml(cardCode, { mini: true })
          : `<span class="c-rank">${rankText}</span><span class="c-suit">${suitSymbol}</span>`;
        return `<div class="card mini ${red ? 'red' : ''} ${royal ? 'royal' : ''} ${item.ghost ? 'ghost' : ''} ${played ? 'just-played' : ''}" title="${rankText}${suitSymbol}">
          ${face}
        </div>`;
      })
      .join('');
    let status = 'Terbuka';
    if (row.closed) status = 'Tertutup';
    else if (lowNext === null && highNext === null) status = 'Lengkap';
    else if (row.highClosed) status = 'Atas tutup';
    else if (row.lowClosed) status = 'Bawah tutup';
    container.insertAdjacentHTML(
      'beforeend',
      `<div class="suit-row ${rowPlayed ? 'played' : ''} ${row.closed ? 'closed' : ''}" data-suit="${suit}">
        ${suitHead('', 'data-status')}
        <div class="suit-row-cards">${cardsHtml}</div>
      </div>`
    );
    container.querySelector(`[data-suit="${suit}"] [data-status]`).textContent = status;
  }
}

function opponentHtml(player, seatIndex, isTurn, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  const av = ctx.avatarOf ? ctx.avatarOf(player) : ctx.initialOf(player.name);
  return `<div class="opponent opp-seated ${isTurn ? 'turn' : ''} ${player.connected === false ? 'offline' : ''}">
    <div class="opp-top-row">
      <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(av)}</span>
      <div class="opp-info">
        <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
        <span class="opp-stats">${player.cardCount} kartu · ${player.deadCount} mati${player.connected === false ? ' · offline' : ''}</span>
      </div>
      <div class="score-badge" title="Total skor terbakar">${player.score}</div>
    </div>
    ${opponentFanHtml(player.cardCount, { theme: 'classic', maxVisible: 13, emptyLabel: 'HABIS' })}
  </div>`;
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Target <b>${view.target}</b>`;
  if (view.aceMode === 'high') $('chip-ace').innerHTML = 'As <b>↑ 15</b>';
  else if (view.aceMode === 'low') $('chip-ace').innerHTML = 'As <b>↓ 1</b>';
  else $('chip-ace').innerHTML = 'As <b>?</b>';

  const myIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[myIndex] || { id: view.myId, name: app.name, cardCount: 0, deadCount: 0, score: 0, connected: true };
  const opponents = view.players.filter((p) => p.id !== view.myId);
  $('opponents').innerHTML = opponents
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id, ctx))
    .join('');

  const playEntries = view.log.filter((entry) => entry.type === 'play');
  const lastPlay = playEntries.length ? playEntries[playEntries.length - 1] : null;
  const playKey = lastPlay ? `${view.round}:${lastPlay.playerId}:${lastPlay.card}` : null;
  const justPlayedCard = playKey && playKey !== lastPlayKey ? lastPlay.card : null;
  lastPlayKey = playKey;

  const lastEntry = view.log.length ? view.log[view.log.length - 1] : null;
  const eventKey = lastEntry
    ? `${view.round}:${view.log.length}:${lastEntry.type}:${lastEntry.playerId || ''}:${lastEntry.card || ''}`
    : `${view.round}:0`;
  if (lastEventKey !== null && eventKey !== lastEventKey && lastEntry) {
    const soundEntry = lastEntry.type === 'roundEnd' && view.log.length >= 2
      ? view.log[view.log.length - 2]
      : lastEntry;
    if (soundEntry.type === 'play') playCardPlaySound({ special: cardRank(soundEntry.card) === 14 });
    else if (soundEntry.type === 'discard') playCardDiscardSound();
    else if (soundEntry.type === 'pass') playPassSound();
  }
  lastEventKey = eventKey;

  renderTable($('table-rows'), view, justPlayedCard);

  const myTurn = view.phase === 'playing' && view.turn === view.myId;
  const turnPlayer = view.players.find((p) => p.id === view.turn);
  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.avatarOf ? ctx.avatarOf(me) : ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(myIndex < 0 ? 0 : myIndex);
  $('me-name').textContent = me.name;
  const roleTag = myIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  $('me-sub').textContent = `${roleTag}Skor ${me.score} · Mati ${me.deadCount} · Sisa ${me.cardCount}${connTag}`;

  const clientState = {
    phase: view.phase,
    turn: view.turn,
    hands: { [view.myId]: view.hand },
    table: view.table,
    aceMode: view.aceMode,
  };
  const moves = legalMoves(clientState, view.myId);
  const playMap = new Map();
  for (const move of moves.plays) {
    if (!playMap.has(move.card)) playMap.set(move.card, []);
    playMap.get(move.card).push(move);
  }
  const discardSet = new Set(moves.discards);
  const discardMode = myTurn && moves.plays.length === 0 && moves.discards.length > 0;
  const passMode = myTurn && moves.plays.length === 0 && moves.canPass;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (view.phase === 'roundEnd') {
    hint.textContent = 'Putaran selesai — lihat hasil';
  } else if (myTurn) {
    if (moves.plays.length > 0) {
      hint.textContent = 'Giliranmu — pilih kartu yang menyala untuk dimainkan';
      hint.classList.add('active');
    } else if (discardMode) {
      hint.textContent = 'Tidak ada kartu bisa dimainkan — pilih 1 kartu untuk dibuang mati (6 & 8 tidak bisa)';
      hint.classList.add('danger');
    } else {
      hint.textContent = 'Tidak ada kartu bisa dimainkan — lewati giliranmu';
      hint.classList.add('danger');
    }
  } else {
    hint.textContent = view.turn && turnPlayer ? `Menunggu ${turnPlayer.name}...` : '';
  }
  $('btn-pass').classList.toggle('hidden', !passMode);

  const handEl = $('hand');
  const newDeal = handRound !== view.round;
  handRound = view.round;
  handEl.classList.toggle('deal-in', newDeal);
  if (!view.hand.length) {
    handEl.innerHTML = '<div class="hand-empty">Tidak ada kartu di tangan.</div>';
  } else {
    handEl.innerHTML = view.hand
      .map((card, index) => {
        const isPlayable = playMap.has(card);
        const isKillable = discardMode && discardSet.has(card);
        const royal = isRoyalRank(cardRank(card));
        const cls = ['card', 'hand-card', isRed(card) ? 'red' : '', royal ? 'royal' : '', isPlayable ? 'playable' : isKillable ? 'killable' : 'dim'].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-card="${card}" style="--i:${index}" aria-label="Kartu ${cardText(card)}">${cardInner(card)}</button>`;
      })
      .join('');
  }
  handEl.querySelectorAll('.hand-card').forEach((btn) => {
    btn.addEventListener('click', () => onHandCardClick(ctx, btn.dataset.card, playMap, discardSet, discardMode, btn));
  });
}

function onHandCardClick(ctx, card, playMap, discardSet, discardMode, button) {
  unlockAudio();
  const { view } = ctx;
  if (!view || view.phase !== 'playing') return;
  if (view.turn !== view.myId) {
    ctx.toast('Bukan giliranmu');
    return;
  }
  const options = playMap.get(card);
  if (options && options.length > 0) {
    if (options.length === 1) {
      ctx.dispatchWithAnimation(button, { type: 'play', card, aceSide: options[0].aceSide });
    } else {
      openAceChoice(ctx, card, options, button);
    }
    return;
  }
  if (discardMode && discardSet.has(card)) {
    openDiscardConfirm(ctx, card, button);
    return;
  }
  const rank = cardRank(card);
  if (rank === 6 || rank === 8) ctx.toast('Kartu 6 dan 8 tidak boleh dibuang mati', 'error');
  else ctx.toast('Kartu ini belum bisa dimainkan sekarang');
}

function openAceChoice(ctx, card, options, button) {
  const buttons = options
    .map((opt) => {
      const side = opt.aceSide;
      const label = side === 'high' ? 'Letakkan di atas (setelah K)' : 'Letakkan di bawah (setelah 2)';
      const value = side === 'high' ? 'Nilai mati 15' : 'Nilai mati 1';
      return `<button type="button" class="ace-btn" data-side="${side}"><span>${label}</span><b>${value}</b></button>`;
    })
    .join('');
  ctx.openModal({
    title: `Pilih Posisi ${cardInline(card)}`,
    subtitle: 'Posisi As pertama akan mengunci semua As berikutnya sampai kartu habis.',
    narrow: true,
    bodyHtml: `<div class="ace-choice">${buttons}</div>`,
    footerHtml: '<button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>',
    onMount(root) {
      root.querySelectorAll('.ace-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const side = btn.dataset.side;
          ctx.closeModal();
          ctx.dispatchWithAnimation(button, { type: 'play', card, aceSide: side });
        });
      });
    },
  });
}

function openDiscardConfirm(ctx, card, button) {
  ctx.openModal({
    title: 'Buang Kartu Mati?',
    subtitle: `Kartu ${cardInline(card)} akan dibuang tertutup. Nilainya dihitung di akhir putaran dan tidak bisa dilihat lagi.`,
    narrow: true,
    bodyHtml: `<div style="display:flex;justify-content:center;padding:8px 0 2px"><div class="card hand-card ${isRed(card) ? 'red' : ''} ${isRoyalRank(cardRank(card)) ? 'royal' : ''}" style="cursor:default;transform:none">${cardInner(card)}</div></div>`,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>
      <button type="button" class="btn btn-danger" id="btn-confirm-discard">Ya, Buang Mati</button>`,
    onMount(root) {
      root.querySelector('#btn-confirm-discard').addEventListener('click', () => {
        ctx.closeModal();
        ctx.dispatchWithAnimation(button, { type: 'discard', card });
      });
    },
  });
}

function logEntryHtml(entry, players, ctx) {
  const nameOf = (id) => {
    const p = players.find((x) => x.id === id);
    return p ? ctx.escapeHtml(p.name) : 'Pemain';
  };
  if (!entry || typeof entry !== 'object') return '';
  if (entry.type === 'play') {
    const verb = entry.opening ? 'membuka' : 'memainkan';
    let suffix = '';
    if (entry.aceSide === 'high') suffix = ' di atas';
    else if (entry.aceSide === 'low') suffix = ' di bawah';
    return `<b>${nameOf(entry.playerId)}</b> ${verb} ${cardInline(entry.card)}${suffix}`;
  }
  if (entry.type === 'kill') return `<b>${nameOf(entry.playerId)}</b> membuang 1 kartu mati`;
  if (entry.type === 'pass') return `<b>${nameOf(entry.playerId)}</b> melewati giliran`;
  if (entry.type === 'round') return `Putaran ${entry.round} dimulai`;
  if (entry.type === 'roundEnd') return `Putaran ${entry.round} selesai`;
  return '';
}

export function openHistory(ctx) {
  const view = ctx.view;
  if (!view) return;
  const items = view.log
    .slice()
    .reverse()
    .map((entry) => logEntryHtml(entry, view.players, ctx))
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

function rulesListHtml() {
  return `<ul class="rules-modal-list">
    <li><strong>Tujuan:</strong> buang semua kartu, tapi jangan sampai total kartu matimu paling banyak.</li>
    <li>52 kartu dibagi rata ke 2–4 pemain. Pemegang <strong>7♠</strong> otomatis membuka meja.</li>
    <li>Sambungkan kartu ke deret meja: <strong>6→5→4→3→2</strong> atau <strong>8→9→10→J→Q→K→A</strong>, atau buka suit baru dengan kartu <strong>7</strong>.</li>
    <li><strong>Wajib main kalau bisa.</strong> Kartu 7 selalu dikeluarkan lebih dulu sebelum membuang kartu mati.</li>
    <li>Kalau tidak ada kartu yang bisa dimainkan, buang 1 kartu tertutup sebagai kartu mati. <strong>Kartu 6 dan 8 tidak boleh</strong> dibuang mati, kecuali suitnya sudah ditutup oleh As.</li>
    <li>Kartu mati tertutup untuk semua pemain, termasuk pemiliknya, dan baru dibuka di akhir putaran.</li>
    <li>Nilai mati: 2–10 = angka, J = 11, Q = 12, K = 13. <strong>As</strong> setelah K = 15, setelah 2 = 1. As pertama yang dimainkan menutup <strong>seluruh suit itu</strong>: semua kartu suit tersebut yang belum ada di meja menjadi mati, dan semua As berikutnya mengikuti sisi yang sama.</li>
    <li>Tiap putaran, nilai kartu mati ditambahkan ke total skor. Pemain yang totalnya mencapai target dinyatakan <strong>terbakar</strong> dan kalah; total terendah menang.</li>
  </ul>`;
}

export function openRules(ctx) {
  ctx.openModal({
    title: 'Cara Bermain Seven Sekop',
    subtitle: 'Aturan singkat yang dipakai di meja ini.',
    bodyHtml: rulesListHtml(),
  });
}

export function openResults(ctx) {
  const view = ctx.view;
  const lr = view && view.lastRound;
  if (!lr) return;
  const gameEnd = view.phase === 'gameEnd';
  const players = view.players;
  const totalOf = (p) => lr.totals[p.id] ?? p.score;
  const sorted = players.slice().sort((a, b) => totalOf(a) - totalOf(b));
  const minTotal = Math.min(...players.map(totalOf));
  const winners = players.filter((p) => totalOf(p) === minTotal);
  const burnedNames = (lr.burned || [])
    .map((id) => {
      const p = players.find((x) => x.id === id);
      return p ? p.name : '';
    })
    .filter(Boolean);
  const winnerNames = winners.map((p) => p.name);
  const subtitle = gameEnd
    ? `${ctx.escapeHtml(burnedNames.join(' & ') || 'Ada pemain')} terbakar! ${ctx.escapeHtml(winnerNames.join(' & '))} menang dengan total terendah.`
    : `Belum ada yang mencapai target ${view.target}. Lanjut ke putaran berikutnya.`;
  const aceText = lr.aceMode === 'high'
    ? 'As di atas (nilai 15)'
    : lr.aceMode === 'low'
      ? 'As di bawah (nilai 1)'
      : 'As belum dimainkan (mati = 1)';
  const rowsHtml = sorted
    .map((p) => {
      const deadCards = lr.deadRevealed[p.id] || [];
      const deadHtml = deadCards.length
        ? deadCards.map((card) => `<div class="card mini ${isRed(card) ? 'red' : ''}">${cardInner(card)}</div>`).join('')
        : '<span class="none">Tidak ada kartu mati</span>';
      const burned = (lr.burned || []).includes(p.id);
      const tags = [];
      if (burned) tags.push('<span class="badge badge-burn">Terbakar</span>');
      if (gameEnd && totalOf(p) === minTotal) tags.push('<span class="badge badge-win">Terendah</span>');
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${burned ? 'burned' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(players.findIndex((x) => x.id === p.id))}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead">${deadHtml}</div>
        <div class="result-points">
          <span class="delta">+${lr.roundPoints[p.id] ?? 0} putaran ini</span>
          <span class="total">${lr.totals[p.id] ?? p.score}</span>
        </div>
      </div>`;
    })
    .join('');
  const isHost = ctx.app.role === 'host';
  const primaryLabel = gameEnd ? 'Main Lagi (Reset Skor)' : 'Putaran Berikutnya';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Meja</button>
    ${isHost ? `<button type="button" class="btn btn-primary" id="btn-next-round">${primaryLabel}</button>` : '<span class="hint" style="align-self:center">Menunggu host melanjutkan...</span>'}`;
  ctx.openModal({
    title: gameEnd ? 'Permainan Selesai' : `Putaran ${lr.round} Selesai`,
    subtitle,
    bodyHtml: `
      <div class="result-meta">
        <span class="chip">Target <b>${view.target}</b></span>
        <span class="chip">${aceText}</span>
      </div>
      <div class="results">${rowsHtml}</div>`,
    footerHtml,
    kind: 'results',
    onMount(root) {
      const nextBtn = root.querySelector('#btn-next-round');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          ctx.closeModal();
          ctx.dispatchAction({ type: gameEnd ? 'reset' : 'nextRound' });
        });
      }
    },
  });
}
