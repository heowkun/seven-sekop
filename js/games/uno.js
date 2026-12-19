import {
  COLORS,
  COLOR_NAMES,
  isWild,
  cardColor,
  cardLabel,
  normalizeUnoRuleset,
  createUnoMatch,
  startNextUnoRound,
  resetUnoMatch,
  legalMoves,
  playUnoCard,
  drawUnoCard,
  passUnoTurn,
  takeDrawStack,
  callUno,
  unoViewForPlayer,
} from '../uno-rules.js';
import { chooseUnoBotAction } from '../uno-bot.js';
import { playCardPlaySound, playCardDrawSound, playPassSound, playUnoCallSound, unlockAudio } from '../sound.js';

export const meta = {
  id: 'uno',
  title: 'Kartu Warna',
  tagline: 'Uno-style 2+ pemain · UNO Biasa atau UNO No Mercy, tanpa batas pemain',
  icon: '🎨',
  minPlayers: 2,
  maxPlayers: Infinity,
};

const COLOR_HEX = { R: '#e0453f', Y: '#e8b823', G: '#2fa35a', B: '#3373d6' };

let lastTopKey = null;
let lastEventKey = null;
let handRound = null;

export function resetViewState() {
  lastTopKey = null;
  lastEventKey = null;
  handRound = null;
}

export function defaultSettings() {
  return { target: 500, ruleset: 'classic' };
}

export function clampTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = 500;
  n = Math.round(n);
  if (n < 50) n = 50;
  if (n > 2000) n = 2000;
  return n;
}

export function normalizeSettings(raw) {
  return {
    target: clampTarget(raw && raw.target),
    ruleset: normalizeUnoRuleset(raw && raw.ruleset),
  };
}

export function renderSettings(container, { settings, isHost, onChange }) {
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">Mode Aturan</h3>
      <div class="preset-row ruleset-row" id="uno-rulesets">
        <button type="button" data-ruleset="classic">UNO Biasa</button>
        <button type="button" data-ruleset="noMercy">UNO No Mercy</button>
      </div>
      <p class="hint" id="uno-ruleset-hint"></p>
      <h3 class="section-title">Target Skor</h3>
      <div class="target-row">
        <input id="uno-target" type="number" min="50" max="2000" step="10" value="500" class="input target-input">
        <div class="preset-row" id="uno-presets">
          <button type="button" data-target="100">100</button>
          <button type="button" data-target="200">200</button>
          <button type="button" data-target="300">300</button>
          <button type="button" data-target="500">500</button>
          <button type="button" data-target="1000">1000</button>
        </div>
      </div>
      <p class="hint">Pemain yang menang putaran mendapat poin dari sisa kartu lawan. Yang pertama mencapai target skor jadi juara.</p>`;
    const input = container.querySelector('#uno-target');
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) onChange({ target: value }, { live: true });
    });
    input.addEventListener('change', () => {
      const target = clampTarget(input.value);
      input.value = target;
      onChange({ target }, { live: false });
    });
    container.querySelectorAll('#uno-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ target: clampTarget(btn.dataset.target) }, { live: false }));
    });
    container.querySelectorAll('#uno-rulesets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ ruleset: btn.dataset.ruleset }, { live: false }));
    });
  }
  const normalized = normalizeSettings(settings);
  const target = normalized.target;
  const ruleset = normalized.ruleset;
  const input = container.querySelector('#uno-target');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = target;
  container.querySelectorAll('#uno-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === target);
  });
  container.querySelectorAll('#uno-rulesets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', btn.dataset.ruleset === ruleset);
  });
  const hint = container.querySelector('#uno-ruleset-hint');
  if (hint) {
    hint.textContent =
      ruleset === 'noMercy'
        ? 'UNO No Mercy: tumpuk kartu tarik, kartu 0/7 punya efek khusus, tangan 25 kartu tersingkir, bonus 250 poin per pemain tersingkir.'
        : 'UNO Biasa: aturan klasik 108 kartu. Tidak ada tumpukan kartu tarik dan tidak ada kartu khusus No Mercy.';
  }
}

export function createState(players, settings, rng = Math.random) {
  const normalized = normalizeSettings(settings);
  return createUnoMatch(players, normalized.target, rng, normalized.ruleset);
}

export function nextRound(state, rng = Math.random) {
  return startNextUnoRound(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetUnoMatch(state, rng);
}

export function handleAction(state, playerId, action) {
  if (!action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid' };
  if (action.type === 'play') {
    const color = COLORS.includes(action.color) ? action.color : null;
    return playUnoCard(state, playerId, String(action.card || ''), color, Math.random, !!action.uno, {
      swapWith: action.swapWith || null,
    });
  }
  if (action.type === 'draw') return drawUnoCard(state, playerId);
  if (action.type === 'takeDraw') return takeDrawStack(state, playerId);
  if (action.type === 'pass') {
    if (state.ruleset === 'noMercy' && state.drawStack && state.turn === playerId) return takeDrawStack(state, playerId);
    return passUnoTurn(state, playerId);
  }
  if (action.type === 'callUno') return callUno(state, playerId);
  return { ok: false, error: 'Aksi tidak dikenal' };
}

export function botAction(state, playerId) {
  return chooseUnoBotAction(state, playerId);
}

export function viewForPlayer(state, playerId, metaInfo) {
  return unoViewForPlayer(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || !view.lastRound) return null;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return null;
  return `${view.round}:${view.phase}:${view.lastRound.round}`;
}

function colorKeyOf(card) {
  return isWild(card) ? 'W' : cardColor(card);
}

function cornerLabel(card) {
  if (card === 'W') return 'W';
  if (card === 'W+4') return '+4';
  if (card === 'WR4') return '⇄4';
  if (card === 'W+6') return '+6';
  if (card === 'W+10') return '+10';
  if (card === 'WRO') return 'RO';
  const value = card.slice(1);
  if (value === 'X') return '⊘';
  if (value === 'V') return '⇄';
  if (value === 'D') return '✷';
  if (value === 'E') return '⊘⊘';
  return value;
}

function centerLabel(card) {
  if (card === 'W') return 'WILD';
  if (card === 'W+4') return '+4';
  if (card === 'WR4') return '+4 ⇄';
  if (card === 'W+6') return '+6';
  if (card === 'W+10') return '+10';
  if (card === 'WRO') return 'ROULETTE';
  const value = card.slice(1);
  if (value === 'X') return '⊘';
  if (value === 'V') return '⇄';
  if (value === 'D') return 'BUANG';
  if (value === 'E') return 'LEWATI';
  return value;
}

function cardKindClass(card) {
  if (card === 'W+4') return ' uno-plus4';
  if (card === 'WR4') return ' uno-plus4 uno-rev uno-small';
  if (card === 'W+6' || card === 'W+10') return ' uno-plus4 uno-small';
  if (card === 'WRO') return ' uno-wild uno-small';
  if (card === 'W') return ' uno-wild';
  const value = card.slice(1);
  if (value === 'X') return ' uno-skip';
  if (value === 'V') return ' uno-rev';
  if (value === 'D' || value === 'E') return ' uno-small';
  return '';
}

function faceHtml(card) {
  const corner = cornerLabel(card);
  const badge = isWild(card) ? '<span class="u-wild-badge" aria-hidden="true"></span>' : '';
  return `${badge}<span class="u-corner u-tl" aria-hidden="true">${corner}</span><span class="u-main">${centerLabel(card)}</span><span class="u-corner u-br" aria-hidden="true">${corner}</span>`;
}

function cardAria(card) {
  const colorName = isWild(card) ? 'Wild' : COLOR_NAMES[cardColor(card)];
  return `Kartu ${colorName} ${cardLabel(card)}`;
}

function opponentHtml(player, seatIndex, isTurn, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  if (player.eliminated) tags.push('<span class="tag-elim">Tersingkir</span>');
  const stats = player.eliminated
    ? 'Tersingkir · Mercy'
    : `${player.cardCount} kartu${player.connected === false ? ' · offline' : ''}`;
  return `<div class="opponent ${isTurn ? 'turn' : ''} ${player.connected === false ? 'offline' : ''} ${player.eliminated ? 'eliminated' : ''}">
    <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(ctx.initialOf(player.name))}</span>
    <div class="opp-info">
      <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
      <span class="opp-stats">${stats}</span>
    </div>
    <div class="score-badge" title="Total skor">${player.score}</div>
  </div>`;
}

function clientStateFor(view) {
  return {
    phase: view.phase,
    ruleset: view.ruleset,
    turn: view.turn,
    color: view.color,
    discard: [view.top],
    hands: { [view.myId]: view.hand },
    drawnCard: view.drawnCard,
    drawStack: view.drawStack ? { total: view.drawStack.total, last: view.drawStack.last } : null,
    eliminated: Object.fromEntries((view.eliminated || []).map((id) => [id, true])),
  };
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  const noMercy = view.ruleset === 'noMercy';
  const dirText = view.direction === 1 ? 'Berputar ↻' : 'Berbalik ↺';
  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `${noMercy ? 'No Mercy · ' : ''}Target <b>${view.target}</b>`;
  const colorHex = COLOR_HEX[view.color] || '#fff';
  $('chip-ace').innerHTML = `Warna <b style="color:${colorHex}">● ${COLOR_NAMES[view.color] || '-'}</b>`;

  const myIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[myIndex] || { id: view.myId, name: app.name, cardCount: 0, score: 0, connected: true };
  const opponents = view.players.filter((p) => p.id !== view.myId);
  $('opponents').innerHTML = opponents
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id, ctx))
    .join('');

  const myTurn = view.phase === 'playing' && view.turn === view.myId;
  const moves = legalMoves(clientStateFor(view), view.myId);
  const playSet = new Set(moves.plays);
  const turnPlayer = view.players.find((p) => p.id === view.turn);
  const stack = view.drawStack;

  const playEntries = view.log.filter((entry) => entry.type === 'play');
  const lastPlay = playEntries.length ? playEntries[playEntries.length - 1] : null;
  const topKey = lastPlay ? `${view.round}:${lastPlay.playerId}:${lastPlay.card}:${view.discardCount}` : null;
  const justPlayed = topKey && topKey !== lastTopKey;
  lastTopKey = topKey;

  const lastEntry = view.log.length ? view.log[view.log.length - 1] : null;
  const countsKey = view.players.map((p) => `${p.cardCount}:${p.eliminated ? 1 : 0}`).join(',');
  const eventKey = `${view.round}:${lastEntry ? `${lastEntry.type}:${lastEntry.playerId || ''}:${lastEntry.card || ''}:${lastEntry.targetId || ''}` : 'init'}:${view.discardCount}:${view.drawCount}:${countsKey}:${view.turn || ''}:${(view.unoPending || []).join(',')}`;
  if (lastEventKey !== null && eventKey !== lastEventKey && lastEntry) {
    const soundEntry = lastEntry.type === 'roundEnd' && view.log.length >= 2
      ? view.log[view.log.length - 2]
      : lastEntry;
    if (soundEntry.type === 'play') {
      const val = isWild(soundEntry.card) ? soundEntry.card : soundEntry.card.slice(1);
      playCardPlaySound({ special: isWild(soundEntry.card) || val === 'X' || val === 'V' || val === '+2' || val === 'D' || val === 'E' });
    } else if (soundEntry.type === 'draw') {
      playCardDrawSound(1);
    } else if (soundEntry.type === 'takeDraw' || soundEntry.type === 'roulette') {
      playCardDrawSound(soundEntry.total || soundEntry.count || 1);
    } else if (soundEntry.type === 'uno') {
      playUnoCallSound();
    } else if (soundEntry.type === 'unoPenalty' || soundEntry.type === 'drawStack') {
      playCardDrawSound(3);
    } else if (soundEntry.type === 'pass') {
      playPassSound();
    }
  }
  lastEventKey = eventKey;

  const topColorKey = colorKeyOf(view.top);
  const canDraw = myTurn && moves.canDraw;
  const drawDisabled = !canDraw;
  $('table-rows').innerHTML = `
    <div class="uno-table">
      <div class="uno-pile">
        <button type="button" id="uno-draw" class="uno-deck-btn ${drawDisabled ? 'disabled' : ''}" ${drawDisabled ? 'disabled' : ''} aria-label="Tarik kartu">
          <span class="card mini back"></span>
          <span class="uno-deck-text">${myTurn ? (stack ? 'Tumpukan tarik' : view.drawnCard ? 'Sudah menarik' : 'Tarik Kartu') : 'Deck'}</span>
          <span class="uno-deck-count">${view.drawCount > 0 ? `${view.drawCount} kartu` : 'Kocok ulang'}</span>
        </button>
      </div>
      <div class="uno-pile">
        <div class="card mini uno-card uno-${topColorKey}${cardKindClass(view.top)} ${justPlayed ? 'just-played' : ''}" aria-label="${ctx.escapeHtml(cardAria(view.top))}">
          ${faceHtml(view.top)}
        </div>
        <span class="uno-pile-label">Kartu atas · Warna aktif <b style="color:${colorHex}">${COLOR_NAMES[view.color] || '-'}</b></span>
      </div>
      <div class="uno-info">
        <span class="chip">${dirText}</span>
        ${stack ? `<span class="chip uno-stack-chip">Tumpukan +${stack.total} · min +${stack.last}</span>` : ''}
        ${view.drawnCard ? `<span class="chip">Kartu tarikan: <b>${cardLabel(view.drawnCard)}</b></span>` : ''}
      </div>
    </div>`;

  const drawBtn = $('uno-draw');
  if (drawBtn) {
    drawBtn.addEventListener('click', () => {
      if (!canDraw) return;
      unlockAudio();
      ctx.dispatchAction({ type: 'draw' });
    });
  }

  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(myIndex < 0 ? 0 : myIndex);
  $('me-name').textContent = me.name;
  const roleTag = myIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  const elimTag = me.eliminated ? ' · Tersingkir (Mercy)' : '';
  $('me-sub').textContent = `${roleTag}Skor ${me.score} · Sisa ${me.cardCount} kartu${elimTag}${connTag}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (view.phase === 'roundEnd') {
    hint.textContent = 'Putaran selesai — lihat hasil';
  } else if (me.eliminated) {
    hint.textContent = 'Kamu tersingkir karena mencapai 25 kartu — tunggu putaran selesai';
    hint.classList.add('danger');
  } else if (myTurn) {
    if (stack) {
      if (moves.plays.length > 0) {
        hint.textContent = `Tumpukan +${stack.total}: mainkan kartu tarik +${stack.last} atau lebih (boleh tanpa cocok warna), atau ambil ${stack.total} kartu`;
        hint.classList.add('active');
      } else {
        hint.textContent = `Tidak ada kartu tarik yang cukup — tekan Ambil ${stack.total} Kartu`;
        hint.classList.add('danger');
      }
    } else if (view.drawnCard) {
      if (moves.plays.length > 0) {
        hint.textContent = `Kartu tarikan cocok — mainkan kartu yang menyala atau tekan Lewati`;
        hint.classList.add('active');
      } else {
        hint.textContent = 'Kartu tarikan tidak cocok — tekan Lewati';
      }
    } else if (moves.plays.length > 0) {
      hint.textContent = `Giliranmu — mainkan kartu ${COLOR_NAMES[view.color]} atau cocok angka/simbol, atau tarik kartu`;
      hint.classList.add('active');
    } else {
      hint.textContent = 'Tidak ada kartu cocok — tekan Tarik Kartu';
      hint.classList.add('danger');
    }
  } else {
    hint.textContent = view.turn && turnPlayer ? `Menunggu ${turnPlayer.name}...` : '';
  }

  const passBtn = $('btn-pass');
  const showTake = myTurn && moves.canTake;
  passBtn.classList.toggle('hidden', !(myTurn && (moves.canPass || moves.canTake)));
  passBtn.textContent = showTake ? `Ambil ${moves.takeTotal} Kartu` : 'Lewati';

  const unoBtn = $('btn-uno');
  if (unoBtn) {
    const pending = view.unoPending || [];
    const iAmPending = pending.includes(view.myId) && me.cardCount === 1 && !view.unoCalled;
    const canCatch = pending.some((id) => id !== view.myId);
    const showUno = view.phase === 'playing' && !me.eliminated && (iAmPending || canCatch);
    unoBtn.classList.toggle('hidden', !showUno);
    unoBtn.classList.toggle('catch', !iAmPending && canCatch);
    unoBtn.setAttribute('aria-label', iAmPending ? 'Bilang UNO, kartumu tinggal satu' : 'Tangkap pemain yang lupa bilang UNO');
    unoBtn.title = iAmPending ? 'Kartumu tinggal 1 — tekan untuk bilang UNO' : 'Tangkap pemain yang lupa bilang UNO (+3 kartu)';
  }

  const handEl = $('hand');
  const newDeal = handRound !== view.round;
  handRound = view.round;
  handEl.classList.toggle('deal-in', newDeal);
  if (!view.hand.length) {
    handEl.innerHTML = `<div class="hand-empty">${me.eliminated ? 'Tersingkir — tangan dikosongkan.' : 'Tidak ada kartu di tangan.'}</div>`;
  } else {
    handEl.innerHTML = view.hand
      .map((card, index) => {
        const playable = myTurn && playSet.has(card);
        const key = colorKeyOf(card);
        const cls = ['card', 'hand-card', 'uno-card', 'uno-' + key + cardKindClass(card), playable ? 'playable' : '', !playable && myTurn ? 'dim' : '']
          .filter(Boolean)
          .join(' ');
        return `<button type="button" class="${cls}" data-card="${card}" style="--i:${index}" aria-label="${ctx.escapeHtml(cardAria(card))}">
          ${faceHtml(card)}
        </button>`;
      })
      .join('');
  }
  handEl.querySelectorAll('.hand-card').forEach((btn) => {
    btn.addEventListener('click', () => onHandCardClick(ctx, btn, moves, playSet, myTurn));
  });
}

function onHandCardClick(ctx, button, moves, playSet, myTurn) {
  unlockAudio();
  const { view } = ctx;
  if (!view || view.phase !== 'playing') return;
  if (!myTurn) {
    ctx.toast('Bukan giliranmu');
    return;
  }
  const card = button.dataset.card;
  if (!playSet.has(card)) {
    if (view.drawStack) ctx.toast(`Tumpuk kartu tarik +${view.drawStack.last} atau lebih, atau ambil penalti`);
    else if (view.drawnCard) ctx.toast('Setelah menarik, hanya kartu tarikan yang boleh dimainkan');
    else ctx.toast('Kartu harus cocok warna atau angka/simbol dengan kartu atas');
    return;
  }
  if (isWild(card)) {
    openColorChoice(ctx, card, button);
    return;
  }
  if (view.ruleset === 'noMercy' && card.slice(1) === '7' && view.hand.length > 1) {
    const targets = view.players.filter((p) => p.id !== view.myId && !p.eliminated);
    if (targets.length > 0) {
      openSwapChoice(ctx, card, button, targets);
      return;
    }
  }
  ctx.dispatchWithAnimation(button, { type: 'play', card });
}

function openColorChoice(ctx, card, button) {
  const buttons = COLORS.map(
    (color) =>
      `<button type="button" class="uno-color-btn uno-${color}" data-color="${color}"><span class="uno-color-dot" style="background:${COLOR_HEX[color]}"></span>${COLOR_NAMES[color]}</button>`
  ).join('');
  ctx.openModal({
    title: `Pilih Warna untuk ${cardLabel(card)}`,
    subtitle: card === 'WRO'
      ? 'Pemain berikutnya akan menarik kartu sampai muncul kartu non-wild berwarna pilihanmu.'
      : 'Warna pilihanmu dipakai sebagai warna aktif di meja.',
    narrow: true,
    bodyHtml: `<div class="uno-color-grid">${buttons}</div>`,
    footerHtml: '<button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>',
    onMount(root) {
      root.querySelectorAll('.uno-color-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const color = btn.dataset.color;
          ctx.closeModal();
          ctx.dispatchWithAnimation(button, { type: 'play', card, color });
        });
      });
    },
  });
}

function openSwapChoice(ctx, card, button, targets) {
  const buttons = targets.map((p) => {
    const idx = ctx.view.players.findIndex((x) => x.id === p.id);
    return `<button type="button" class="uno-color-btn uno-swap-btn" data-swap="${p.id}">
      <span class="${ctx.avatarClass(idx < 0 ? 0 : idx)}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
      <span class="uno-swap-name">${ctx.escapeHtml(p.name)}</span>
      <span class="uno-swap-count">${p.cardCount} kartu</span>
    </button>`;
  }).join('');
  ctx.openModal({
    title: `Tukar Kartu dengan Siapa? (${cardLabel(card)})`,
    subtitle: 'Kartu 7 mewajibkanmu menukar seluruh kartu di tangan dengan pemain aktif pilihanmu.',
    narrow: true,
    bodyHtml: `<div class="uno-color-grid uno-swap-grid">${buttons}</div>`,
    footerHtml: '<button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>',
    onMount(root) {
      root.querySelectorAll('.uno-swap-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const swapWith = btn.dataset.swap;
          ctx.closeModal();
          ctx.dispatchWithAnimation(button, { type: 'play', card, swapWith });
        });
      });
    },
  });
}

export function openHistory(ctx) {
  const view = ctx.view;
  if (!view) return;
  const nameOf = (id) => {
    const p = view.players.find((x) => x.id === id);
    return p ? ctx.escapeHtml(p.name) : 'Pemain';
  };
  const cardTag = (card) => {
    const key = colorKeyOf(card);
    return `<span class="uno-log-card uno-${key}">${cardLabel(card)}</span>`;
  };
  const items = view.log
    .slice()
    .reverse()
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return '';
      if (entry.type === 'round') return `Putaran ${entry.round} dimulai`;
      if (entry.type === 'play') {
        const colorNote = entry.color ? ` → warna ${COLOR_NAMES[entry.color]}` : '';
        return `<b>${nameOf(entry.playerId)}</b> memainkan ${cardTag(entry.card)}${colorNote}`;
      }
      if (entry.type === 'draw') return `<b>${nameOf(entry.playerId)}</b> menarik 1 kartu`;
      if (entry.type === 'pass') return `<b>${nameOf(entry.playerId)}</b> melewati giliran`;
      if (entry.type === 'uno') return `<b>${nameOf(entry.playerId)}</b> bilang <b>UNO!</b>`;
      if (entry.type === 'unoPenalty') {
        return `<b>${nameOf(entry.playerId)}</b> menangkap <b>${nameOf(entry.targetId)}</b> — <b>${nameOf(entry.targetId)}</b> lupa bilang UNO dan menarik 3 kartu`;
      }
      if (entry.type === 'drawStack') {
        const name = entry.card ? cardTag(entry.card) : '';
        return `<b>${nameOf(entry.playerId)}</b> menumpuk ${name} → total +${entry.total}`;
      }
      if (entry.type === 'takeDraw') {
        return `<b>${nameOf(entry.playerId)}</b> mengambil <b>${entry.total} kartu</b> dari tumpukan tarik`;
      }
      if (entry.type === 'discardAll') {
        return `<b>${nameOf(entry.playerId)}</b> membuang semua kartu ${COLOR_NAMES[entry.color] || ''} (${entry.cards.length} kartu)`;
      }
      if (entry.type === 'passZero') {
        return `<b>${nameOf(entry.playerId)}</b> memutar semua tangan pemain aktif (0)`;
      }
      if (entry.type === 'swapHands') {
        return `<b>${nameOf(entry.playerId)}</b> menukar tangan dengan <b>${nameOf(entry.targetId)}</b> (7)`;
      }
      if (entry.type === 'roulette') {
        return `<b>${nameOf(entry.playerId)}</b> memutar warna ${COLOR_NAMES[entry.color] || ''} — <b>${nameOf(entry.targetId)}</b> menarik ${entry.count} kartu`;
      }
      if (entry.type === 'mercy') {
        return `<b>${nameOf(entry.playerId)}</b> tersingkir karena mencapai ${entry.cards} kartu (Mercy!)`;
      }
      if (entry.type === 'roundEnd') {
        const bonus = entry.bonus ? ` (termasuk bonus Mercy +${entry.bonus})` : '';
        return `<b>${nameOf(entry.winnerId)}</b> menang putaran (+${entry.gained} poin)${bonus}`;
      }
      return '';
    })
    .filter(Boolean);
  const bodyHtml = items.length
    ? `<ul class="result-list">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
    : '<p class="hint">Belum ada riwayat.</p>';
  ctx.openModal({
    title: 'Riwayat Permainan',
    subtitle: `Kamar ${ctx.escapeHtml(ctx.app.code || '')} · Putaran ${view.round}${view.ruleset === 'noMercy' ? ' · UNO No Mercy' : ''}`,
    bodyHtml,
  });
}

export function openRules(ctx) {
  const view = ctx.view;
  const noMercy = view && view.ruleset === 'noMercy';
  const body = noMercy ? noMercyRulesHtml() : classicRulesHtml();
  ctx.openModal({
    title: 'Cara Bermain Kartu Warna',
    subtitle: 'Aturan Uno-style yang dipakai di meja ini.',
    bodyHtml: body,
  });
}

function classicRulesHtml() {
  return `<ul class="rules-modal-list">
      <li><strong>Mode UNO Biasa:</strong> deck klasik 108 kartu, tanpa tumpukan kartu tarik.</li>
      <li><strong>Tujuan:</strong> habiskan semua kartu di tanganmu dulu. Pemenang putaran mendapat poin dari sisa kartu lawan; pemain pertama yang mencapai <strong>target skor</strong> jadi juara.</li>
      <li>Tiap pemain dapat <strong>7 kartu</strong>. Satu kartu dibuka jadi kartu atas; warna aktif mengikuti kartu itu (jika Wild, warna dipilih acak).</li>
      <li>Mainkan kartu yang <strong>warnanya sama</strong> dengan warna aktif, atau <strong>angka/simbolnya sama</strong> dengan kartu atas. Kartu <strong>Wild</strong> dan <strong>Wild +4</strong> selalu bisa dimainkan.</li>
      <li><strong>Skip</strong> (⊘) melewati pemain berikutnya. <strong>Putar</strong> (⇄) membalik arah; jika hanya 2 pemain, berarti pemain itu main lagi.</li>
      <li><strong>+2</strong>: pemain berikutnya menarik 2 kartu dan gilirannya dilewati. <strong>Wild +4</strong>: pilih warna, pemain berikutnya menarik 4 kartu dan dilewati.</li>
      <li>Tidak punya kartu cocok? Tekan <strong>Tarik Kartu</strong>. Kalau kartu tarikan cocok, kamu boleh langsung memainkannya atau menekan <strong>Lewati</strong>; kalau tidak cocok, giliran otomatis lewat. Boleh juga menarik walau punya kartu cocok.</li>
      <li><strong>UNO!</strong> Saat kartumu tinggal 1, tekan tombol <strong>UNO!</strong> untuk aman. Tidak ada pengumuman otomatis — kalau kamu lupa, pemain lain bisa menekan tombol UNO! dan kamu dihukum menarik <strong>3 kartu</strong>. Pantau jumlah kartu lawan!</li>
      <li><strong>Poin kartu sisa</strong> (diberikan ke pemenang putaran): angka = nilainya, Skip/Putar/+2 = 20, Wild & Wild +4 = 50.</li>
      <li><strong>Deck tidak pernah habis:</strong> saat kartu tarik habis, kartu buangan (kecuali kartu atas) dikocok ulang jadi deck baru; jika masih kurang, deck baru langsung disiapkan. Jumlah pemain tidak dibatasi — deck digandakan otomatis sesuai jumlah pemain.</li>
    </ul>`;
}

function noMercyRulesHtml() {
  return `<ul class="rules-modal-list">
      <li><strong>Mode UNO No Mercy:</strong> deck 168 kartu tanpa Wild biasa. Properti per warna: angka 0–9 dua kali; Skip ×3, Putar ×3, +2 ×3, +4 ×2, Buang Semua ×3, Lewati Semua ×2. Wild: +4 Balik ×8, Warna Roulette ×8, +6 ×4, +10 ×4.</li>
      <li><strong>Tujuan:</strong> habiskan kartu di tanganmu atau jadilah satu-satunya pemain yang belum tersingkir. Pemenang putaran mendapat poin dari sisa kartu lawan yang masih aktif, <strong>ditambah bonus 250 poin untuk setiap pemain yang tersingkir</strong>. Pertama mencapai target skor jadi juara.</li>
      <li><strong>7</strong>: wajib menukar seluruh kartu di tanganmu dengan pemain aktif pilihanmu (pilih lewat daftar saat menekan kartu 7).</li>
      <li><strong>0</strong>: semua pemain aktif menggeser tangan ke pemain aktif berikutnya searah permainan.</li>
      <li><strong>Buang Semua</strong> (✷): buang semua kartu lain sewarna dengan kartu ini; kartu yang baru dimainkan tetap jadi kartu atas.</li>
      <li><strong>Lewati Semua</strong> (⊘⊘): semua pemain lain dilewati — kamu main lagi.</li>
      <li><strong>Kartu tarik &amp; tumpukan:</strong> +2, +4 berwarna, +4 Balik, +6, +10. Saat ada tumpukan, pemain yang terkena giliran wajib menumpuk kartu tarik bernilai <strong>sama atau lebih tinggi</strong> (+2 &lt; +4/+4 Balik &lt; +6 &lt; +10; tidak perlu cocok warna) atau mengambil seluruh tumpukan lalu gilirannya lewat. Nilai tumpukan yang harus dilampaui adalah nilai kartu terakhir.</li>
      <li><strong>+4 Balik</strong>: membalik arah permainan lalu menumpuk +4. Bila aktif hanya 2 pemain, giliran tumpukan kembali kepadamu sendiri.</li>
      <li><strong>Warna Roulette</strong>: pilih warna; pemain berikutnya menarik kartu satu per satu sampai muncul kartu non-wild berwarna itu (lalu gilirannya diteruskan).</li>
      <li><strong>Mercy:</strong> siapa pun yang tangannya mencapai <strong>25 kartu</strong> langsung tersingkir dari putaran itu (tangannya dibuang). Ronde berakhir saat tinggal satu pemain aktif. Semua pemain kembali ikut di putaran berikutnya.</li>
      <li>Aturan umum lain sama: cocokkan warna/angka/simbol, kartu Wild selalu bisa dimainkan, tarik 1 kartu bila tidak ada yang cocok, dan hukum <strong>UNO!</strong> +3 kartu bila lupa. Poin kartu sisa: angka = nilainya, Skip/Putar/+2/+4/Buang Semua/Lewati Semua = 20, semua Wild = 50.</li>
      <li>Jumlah pemain tidak dibatasi — deck digandakan otomatis sesuai jumlah pemain.</li>
    </ul>`;
}

export function openResults(ctx) {
  const view = ctx.view;
  const lr = view && view.lastRound;
  if (!lr) return;
  const gameEnd = view.phase === 'gameEnd';
  const players = view.players;
  const winner = players.find((p) => p.id === lr.winnerId);
  const winnerName = winner ? winner.name : 'Pemain';
  const sorted = players
    .slice()
    .sort((a, b) => (lr.totals[b.id] ?? b.score) - (lr.totals[a.id] ?? a.score));
  const bonusNote = lr.bonus ? ` (termasuk bonus Mercy +${lr.bonus})` : '';
  const subtitle = gameEnd
    ? `<b>${ctx.escapeHtml(winnerName)}</b> mencapai target ${view.target} dan menang!${bonusNote}`
    : `<b>${ctx.escapeHtml(winnerName)}</b> menang putaran ini dengan +${lr.points[lr.winnerId] ?? 0} poin.${bonusNote}`;
  const rowsHtml = sorted
    .map((p) => {
      const handCards = lr.handsRevealed[p.id] || [];
      const isWinner = p.id === lr.winnerId;
      const isElim = (lr.eliminatedIds || []).includes(p.id);
      const handHtml = handCards.length
        ? handCards
            .map(
              (card) =>
                `<div class="card mini uno-card uno-${colorKeyOf(card)}${cardKindClass(card)}">${faceHtml(card)}</div>`
            )
            .join('')
        : `<span class="none">${isWinner ? 'Habis! 🎉' : isElim ? 'Tersingkir (Mercy)' : 'Tidak ada kartu'}</span>`;
      const tags = [];
      if (isWinner) tags.push(`<span class="badge badge-win">${gameEnd ? 'Juara' : 'Menang'}</span>`);
      if (isElim) tags.push('<span class="badge badge-elim">Tersingkir</span>');
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isWinner ? 'winner' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(players.findIndex((x) => x.id === p.id))}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead">${handHtml}</div>
        <div class="result-points">
          <span class="delta">+${lr.points[p.id] ?? 0} poin</span>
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
        ${view.ruleset === 'noMercy' ? '<span class="chip">UNO No Mercy</span>' : '<span class="chip">UNO Biasa</span>'}
        <span class="chip">Target <b>${view.target}</b></span>
        <span class="chip">Putaran <b>${lr.round}</b></span>
        ${lr.bonus ? `<span class="chip">Bonus Mercy <b>+${lr.bonus}</b></span>` : ''}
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
