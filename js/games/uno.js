import {
  COLORS,
  COLOR_NAMES,
  isWild,
  cardColor,
  cardLabel,
  drawValue,
  normalizeUnoRuleset,
  createUnoMatch,
  startNextUnoRound,
  resetUnoMatch,
  legalMoves,
  playUnoCard,
  playUnoCards,
  drawUnoCard,
  passUnoTurn,
  takeDrawStack,
  callUno,
  unoViewForPlayer,
} from '../uno-rules.js';
import { chooseUnoBotAction } from '../uno-bot.js';
import { opponentFanHtml } from '../card-art.js';
import {
  playCardPlaySound,
  playCardSlamSound,
  playCardDrawSound,
  playCardDealSound,
  playPassSound,
  playUnoCallSound,
  unlockAudio,
} from '../sound.js';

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
let handSnapshot = null;
let drawAnimTimers = [];
let drawAnimClones = [];

function clearDrawAnimations() {
  drawAnimTimers.forEach((id) => clearTimeout(id));
  drawAnimTimers = [];
  drawAnimClones.forEach((el) => el.remove());
  drawAnimClones = [];
}

function scheduleAnim(fn, ms) {
  const id = setTimeout(() => {
    drawAnimTimers = drawAnimTimers.filter((x) => x !== id);
    fn();
  }, ms);
  drawAnimTimers.push(id);
  return id;
}

export function resetViewState() {
  clearDrawAnimations();
  lastTopKey = null;
  lastEventKey = null;
  handRound = null;
  handSnapshot = null;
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
        : 'UNO Biasa: aturan klasik 108 kartu. Saat kena kartu +2/+4, tekan tombol Ambil Kartu untuk menarik penalti (tanpa tumpuk).';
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
  if (action.type === 'playMany') {
    const cards = Array.isArray(action.cards) ? action.cards.map((card) => String(card || '')) : [];
    const color = COLORS.includes(action.color) ? action.color : null;
    return playUnoCards(state, playerId, cards, color, Math.random, !!action.uno);
  }
  if (action.type === 'draw') return drawUnoCard(state, playerId);
  if (action.type === 'takeDraw') return takeDrawStack(state, playerId);
  if (action.type === 'pass') {
    if (state.drawStack && state.turn === playerId) return takeDrawStack(state, playerId);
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

function glyphHtml(card) {
  if (card === 'W') return '<span class="u-glyph u-word">WILD</span>';
  if (card === 'W+4') return '<span class="u-glyph">+4</span>';
  if (card === 'WR4') return '<span class="u-glyph u-tight">+4⇄</span>';
  if (card === 'W+6') return '<span class="u-glyph">+6</span>';
  if (card === 'W+10') return '<span class="u-glyph">+10</span>';
  if (card === 'WRO') return '<span class="u-glyph u-roulette" aria-hidden="true"></span>';
  const value = card.slice(1);
  if (value === 'X') return '<span class="u-glyph u-skip">⊘</span>';
  if (value === 'V') return '<span class="u-glyph">⇄</span>';
  if (value === 'D') return '<span class="u-glyph u-fan" aria-hidden="true"><i></i><i></i><i></i></span>';
  if (value === 'E') return '<span class="u-glyph u-skipall">⊘⊘</span>';
  return `<span class="u-glyph">${value}</span>`;
}

function powerLabel(card) {
  if (card === 'W') return 'PILIH WARNA';
  if (card === 'W+4') return 'TARIK 4';
  if (card === 'WR4') return 'BALIK +4';
  if (card === 'W+6') return 'TARIK 6';
  if (card === 'W+10') return 'TARIK 10';
  if (card === 'WRO') return 'ROULETTE';
  const value = card.slice(1);
  if (value === '7') return 'TUKAR';
  if (value === '0') return 'PUTAR';
  if (value === 'X') return 'LEWATI';
  if (value === 'V') return 'BALIK';
  if (value === 'D') return 'BUANG SEMUA';
  if (value === 'E') return 'LEWATI SEMUA';
  if (value === '+2' || value === '+4') return `TARIK ${value.slice(1)}`;
  return '';
}

function powerShortLabel(card) {
  if (card === 'W') return 'WARNA';
  if (card.slice(1) === 'D') return 'BUANG';
  if (card.slice(1) === 'E') return 'LEWATI';
  return powerLabel(card);
}

function isSpecialCard(card) {
  if (isWild(card)) return true;
  const value = card.slice(1);
  return value === 'X' || value === 'V' || value === '+2' || value === 'D' || value === 'E';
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
  if (value === 'D') return ' uno-small uno-discard';
  if (value === 'E') return ' uno-small uno-skipall';
  return '';
}

function faceHtml(card, noMercy = false) {
  const corner = cornerLabel(card);
  const fan = isWild(card)
    ? '<span class="u-wild-fan" aria-hidden="true"><i></i><i></i><i></i><i></i></span>'
    : '';
  const power = noMercy ? powerLabel(card) : '';
  const powerHtml = power
    ? `<span class="u-power"><span class="u-power-full">${power}</span><span class="u-power-short">${powerShortLabel(card)}</span></span>`
    : '';
  return `${fan}<span class="u-corner u-tl" aria-hidden="true">${corner}</span><span class="u-main">${glyphHtml(card)}</span>${powerHtml}<span class="u-corner u-br" aria-hidden="true">${corner}</span><span class="u-scuff" aria-hidden="true"></span>`;
}

function cardAria(card, noMercy = false) {
  const colorName = isWild(card) ? 'Wild' : COLOR_NAMES[cardColor(card)];
  const power = noMercy ? powerLabel(card) : '';
  return `Kartu ${colorName} ${cardLabel(card)}${power ? ` — efek ${power}` : ''}`;
}

function powerGuideHtml(noMercy) {
  if (!noMercy) return '';
  return `<div class="uno-power-guide" aria-label="Ringkasan efek kartu No Mercy">
    <span class="uno-power-guide-title">Efek No Mercy</span>
    <span class="uno-power-chip"><b>7</b> Tukar tangan</span>
    <span class="uno-power-chip"><b>0</b> Putar tangan</span>
    <span class="uno-power-chip"><b>+2…+10</b> Bisa ditumpuk</span>
    <span class="uno-power-chip"><b>D</b> Buang semua sewarna</span>
    <span class="uno-power-chip"><b>E</b> Lewati semua</span>
    <span class="uno-power-chip"><b>WRO</b> Roulette warna</span>
    <span class="uno-power-chip danger"><b>25</b> Tersingkir</span>
    <button type="button" class="uno-power-help" id="uno-power-help">Aturan lengkap</button>
  </div>`;
}

function diffHandCards(prev, next) {
  const counts = new Map();
  for (const card of prev || []) counts.set(card, (counts.get(card) || 0) + 1);
  const added = [];
  for (const card of next || []) {
    const left = counts.get(card) || 0;
    if (left > 0) counts.set(card, left - 1);
    else added.push(card);
  }
  return added;
}

function opponentHtml(player, seatIndex, isTurn, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  if (player.eliminated) tags.push('<span class="tag-elim">Tersingkir</span>');
  const stats = player.eliminated
    ? 'Tersingkir · Mercy'
    : `${player.cardCount} kartu${player.connected === false ? ' · offline' : ''}`;
  const fan = player.eliminated
    ? '<div class="opp-fan is-empty is-uno"><span class="opp-fan-empty">OUT</span></div>'
    : opponentFanHtml(player.cardCount, { theme: 'uno', maxVisible: 12, emptyLabel: 'HABIS' });
  const av = ctx.avatarOf ? ctx.avatarOf(player) : ctx.initialOf(player.name);
  return `<div class="opponent opp-seated ${isTurn ? 'turn' : ''} ${player.connected === false ? 'offline' : ''} ${player.eliminated ? 'eliminated' : ''}">
    <div class="opp-top-row">
      <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(av)}</span>
      <div class="opp-info">
        <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
        <span class="opp-stats">${stats}</span>
      </div>
      <div class="score-badge" title="Total skor">${player.score}</div>
    </div>
    ${fan}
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
  clearDrawAnimations();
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
  const groupSet = new Set((moves.groups || []).flatMap((g) => g.cards));
  const turnPlayer = view.players.find((p) => p.id === view.turn);
  const stack = view.drawStack;

  const playEntries = view.log.filter((entry) => entry.type === 'play' || entry.type === 'drawStack');
  const lastPlay = playEntries.length ? playEntries[playEntries.length - 1] : null;
  const topKey = lastPlay ? `${view.round}:${lastPlay.playerId}:${lastPlay.card}:${view.discardCount}` : null;
  const justPlayed = topKey && topKey !== lastTopKey;
  lastTopKey = topKey;

  const lastEntry = view.log.length ? view.log[view.log.length - 1] : null;
  const countsKey = view.players.map((p) => `${p.cardCount}:${p.eliminated ? 1 : 0}`).join(',');
  const eventKey = `${view.round}:${lastEntry ? `${lastEntry.type}:${lastEntry.playerId || ''}:${lastEntry.card || ''}:${lastEntry.targetId || ''}` : 'init'}:${view.discardCount}:${view.drawCount}:${countsKey}:${view.turn || ''}:${(view.unoPending || []).join(',')}`;
  const iDrewCards = !!lastEntry && (
    ((lastEntry.type === 'draw' || lastEntry.type === 'takeDraw') && lastEntry.playerId === view.myId) ||
    (lastEntry.type === 'roulette' && lastEntry.targetId === view.myId) ||
    (lastEntry.type === 'unoPenalty' && lastEntry.targetId === view.myId)
  );
  if (lastEventKey !== null && eventKey !== lastEventKey && lastEntry) {
    const soundEntry = lastEntry.type === 'roundEnd' && view.log.length >= 2
      ? view.log[view.log.length - 2]
      : lastEntry;
    if (soundEntry.type === 'play') {
      playCardSlamSound({ strong: isSpecialCard(soundEntry.card) });
    } else if (soundEntry.type === 'drawStack') {
      playCardSlamSound({ strong: true });
    } else if (soundEntry.type === 'draw') {
      if (!iDrewCards) playCardDrawSound(1);
    } else if (soundEntry.type === 'takeDraw' || soundEntry.type === 'roulette') {
      if (!iDrewCards) playCardDrawSound(soundEntry.total || soundEntry.count || 1);
    } else if (soundEntry.type === 'uno') {
      playUnoCallSound();
    } else if (soundEntry.type === 'unoPenalty') {
      if (!iDrewCards) playCardDrawSound(3);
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
          <span class="uno-deck-text">${myTurn ? (stack ? (noMercy ? 'Tumpukan tarik' : 'Kena penalti') : view.drawnCard ? 'Sudah menarik' : 'Tarik Kartu') : 'Deck'}</span>
          <span class="uno-deck-count">${view.drawCount > 0 ? `${view.drawCount} kartu` : 'Kocok ulang'}</span>
        </button>
      </div>
      <div class="uno-pile">
        <div class="uno-pile-card-wrap">
          <div class="card mini uno-card uno-${topColorKey}${cardKindClass(view.top)} ${justPlayed ? 'just-played' : ''}" aria-label="${ctx.escapeHtml(cardAria(view.top, noMercy))}">
            ${faceHtml(view.top, noMercy)}
          </div>
          ${justPlayed ? '<span class="uno-impact" aria-hidden="true"></span>' : ''}
        </div>
        <span class="uno-pile-label">Kartu atas · Warna aktif <b style="color:${colorHex}">${COLOR_NAMES[view.color] || '-'}</b></span>
      </div>
      <div class="uno-info">
        <span class="chip">${dirText}</span>
        ${stack ? `<span class="chip uno-stack-chip">${noMercy ? `Tumpukan +${stack.total} · min +${stack.last}` : `Penalti tarik +${stack.total}`}</span>` : ''}
        ${view.drawnCard ? `<span class="chip">Kartu tarikan: <b>${cardLabel(view.drawnCard)}</b></span>` : ''}
      </div>
    </div>
    ${powerGuideHtml(noMercy)}`;

  const drawBtn = $('uno-draw');
  if (drawBtn) {
    drawBtn.addEventListener('click', () => {
      if (!canDraw) return;
      unlockAudio();
      ctx.dispatchAction({ type: 'draw' });
    });
  }
  const powerHelp = $('uno-power-help');
  if (powerHelp) powerHelp.addEventListener('click', () => openRules(ctx));

  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.avatarOf ? ctx.avatarOf(me) : ctx.initialOf(me.name);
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
      if (noMercy && moves.plays.length > 0) {
        hint.textContent = `Tumpukan +${stack.total}: mainkan kartu tarik +${stack.last} atau lebih (boleh tanpa cocok warna), atau ambil ${stack.total} kartu`;
        hint.classList.add('active');
      } else if (!noMercy) {
        hint.textContent = `Kamu terkena kartu +${stack.total}! Tekan tombol Ambil ${stack.total} Kartu untuk menarik ke tanganmu`;
        hint.classList.add('danger');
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
  const prevHand = handSnapshot;
  const newDeal = handRound !== view.round;
  handRound = view.round;
  handSnapshot = (view.hand || []).slice();
  handEl.classList.toggle('deal-in', newDeal);
  if (!view.hand.length) {
    handEl.innerHTML = `<div class="hand-empty">${me.eliminated ? 'Tersingkir — tangan dikosongkan.' : 'Tidak ada kartu di tangan.'}</div>`;
  } else {
    handEl.innerHTML = view.hand
      .map((card, index) => {
        const playable = myTurn && (playSet.has(card) || groupSet.has(card));
        const key = colorKeyOf(card);
        const cls = ['card', 'hand-card', 'uno-card', 'uno-' + key + cardKindClass(card), playable ? 'playable' : '', !playable && myTurn ? 'dim' : '']
          .filter(Boolean)
          .join(' ');
        return `<button type="button" class="${cls}" data-card="${card}" style="--i:${index}" aria-label="${ctx.escapeHtml(cardAria(card, noMercy))}">
          ${faceHtml(card, noMercy)}
        </button>`;
      })
      .join('');
  }
  handEl.querySelectorAll('.hand-card').forEach((btn) => {
    btn.addEventListener('click', () => onHandCardClick(ctx, btn, moves, playSet, myTurn));
  });

  const addedCards = !newDeal && prevHand && iDrewCards ? diffHandCards(prevHand, view.hand) : [];
  if (addedCards.length) animateDrawnCards(handEl, addedCards);
}

function animateDrawnCards(handEl, addedCards) {
  const deckEl = document.querySelector('#uno-draw .card.back');
  if (!deckEl || !handEl) return;
  const deckRect = deckEl.getBoundingClientRect();
  if (deckRect.width < 2) return;
  const buttons = Array.from(handEl.querySelectorAll('.hand-card'));
  const used = new Set();
  const targets = [];
  for (const card of addedCards) {
    for (let i = buttons.length - 1; i >= 0; i--) {
      if (!used.has(i) && buttons[i].dataset.card === card) {
        used.add(i);
        targets.push(buttons[i]);
        break;
      }
    }
  }
  if (!targets.length) return;
  targets.forEach((btn) => btn.classList.add('uno-draw-pending'));
  const step = Math.max(34, Math.min(88, 680 / targets.length));
  targets.forEach((btn, index) => {
    const rect = btn.getBoundingClientRect();
    if (!rect.width) return;
    const delay = index * step;
    const clone = btn.cloneNode(true);
    clone.classList.remove('uno-draw-pending', 'playable', 'dim', 'uno-draw-landed');
    clone.classList.add('uno-fly-clone');
    if (typeof clone.animate !== 'function') {
      btn.classList.remove('uno-draw-pending');
      return;
    }
    const dx = deckRect.left + deckRect.width / 2 - (rect.left + rect.width / 2);
    const dy = deckRect.top + deckRect.height / 2 - (rect.top + rect.height / 2);
    const scale = Math.max(0.82, deckRect.width / rect.width);
    Object.assign(clone.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
      zIndex: '70',
      pointerEvents: 'none',
      fontSize: getComputedStyle(btn).fontSize,
    });
    clone.style.setProperty('--i', '0');
    document.body.appendChild(clone);
    drawAnimClones.push(clone);
    const anim = clone.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) rotate(-12deg) scale(${scale})`, opacity: 0 },
        { transform: `translate(${dx * 0.52}px, ${dy * 0.52 - 24}px) rotate(-5deg) scale(${scale * 1.04})`, opacity: 1, offset: 0.46 },
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
      ],
      { duration: 250, delay, easing: 'cubic-bezier(0.2, 0.82, 0.3, 1)', fill: 'both' }
    );
    if (delay === 0) playCardDealSound();
    else scheduleAnim(() => playCardDealSound(), delay);
    scheduleAnim(() => {
      btn.classList.remove('uno-draw-pending');
      btn.classList.add('uno-draw-landed');
      scheduleAnim(() => btn.classList.remove('uno-draw-landed'), 300);
    }, delay + 242);
    anim.finished.then(() => clone.remove()).catch(() => clone.remove());
  });
}

function flyPlayedCard(button, card) {
  if (!button) return;
  const target = document.querySelector('.uno-pile-card-wrap .card.mini.uno-card');
  if (!target) return;
  const from = button.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (!from.width || !to.width) return;
  const clone = button.cloneNode(true);
  clone.classList.remove('playable', 'dim', 'uno-draw-pending', 'uno-draw-landed', 'playing');
  clone.classList.add('uno-fly-play');
  if (typeof clone.animate !== 'function') return;
  Object.assign(clone.style, {
    position: 'fixed',
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    margin: '0',
    zIndex: '70',
    pointerEvents: 'none',
    transformOrigin: '50% 50%',
    fontSize: getComputedStyle(button).fontSize,
  });
  clone.style.setProperty('--i', '0');
  document.body.appendChild(clone);
  button.style.opacity = '0';
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const scale = to.width / from.width;
  const anim = clone.animate(
    [
      { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.38 - 46}px) rotate(-10deg) scale(${Math.max(1, scale * 0.92)})`, opacity: 1, offset: 0.48 },
      { transform: `translate(${dx}px, ${dy}px) rotate(5deg) scale(${scale})`, opacity: 1 },
    ],
    { duration: 320, easing: 'cubic-bezier(0.22, 0.82, 0.3, 1)', fill: 'forwards' }
  );
  anim.finished.then(() => clone.remove()).catch(() => clone.remove());
  playCardPlaySound({ special: isSpecialCard(card) });
}

function flyPlayedGroup(buttons, cards) {
  const target = document.querySelector('.uno-pile-card-wrap .card.mini.uno-card');
  const n = Math.min(buttons.length, cards.length);
  const step = n > 1 ? Math.min(90, 360 / (n - 1)) : 0;
  let maxDelay = 0;
  if (target) {
    const to = target.getBoundingClientRect();
    if (to.width) {
      for (let i = 0; i < n; i++) {
        const button = buttons[i];
        const card = cards[i];
        if (!button || typeof button.animate !== 'function') continue;
        const from = button.getBoundingClientRect();
        if (!from.width) continue;
        const clone = button.cloneNode(true);
        clone.classList.remove('playable', 'dim', 'uno-draw-pending', 'uno-draw-landed', 'playing');
        clone.classList.add('uno-fly-play');
        Object.assign(clone.style, {
          position: 'fixed',
          left: `${from.left}px`,
          top: `${from.top}px`,
          width: `${from.width}px`,
          height: `${from.height}px`,
          margin: '0',
          zIndex: `${70 + i}`,
          pointerEvents: 'none',
          transformOrigin: '50% 50%',
          fontSize: getComputedStyle(button).fontSize,
        });
        clone.style.setProperty('--i', '0');
        document.body.appendChild(clone);
        button.style.opacity = '0';
        const delay = i * step;
        maxDelay = Math.max(maxDelay, delay);
        const dx = to.left + to.width / 2 - (from.left + from.width / 2);
        const dy = to.top + to.height / 2 - (from.top + from.height / 2);
        const scale = to.width / from.width;
        const anim = clone.animate(
          [
            { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
            { transform: `translate(${dx * 0.5}px, ${dy * 0.38 - 46}px) rotate(${-10 + (i % 3) * 3}deg) scale(${Math.max(1, scale * 0.92)})`, opacity: 1, offset: 0.48 },
            { transform: `translate(${dx}px, ${dy}px) rotate(${5 - (i % 2) * 4}deg) scale(${scale})`, opacity: 1 },
          ],
          { duration: 320, delay, easing: 'cubic-bezier(0.22, 0.82, 0.3, 1)', fill: 'forwards' }
        );
        anim.finished.then(() => clone.remove()).catch(() => clone.remove());
      }
    }
  }
  playCardPlaySound({ special: true });
  return 320 + maxDelay + 20;
}

function pickGroupButtons(cards) {
  const buttons = Array.from(document.querySelectorAll('#hand .hand-card'));
  const used = new Set();
  const picked = [];
  for (const card of cards) {
    for (let i = 0; i < buttons.length; i++) {
      if (!used.has(i) && buttons[i].dataset.card === card) {
        used.add(i);
        picked.push({ button: buttons[i], card });
        break;
      }
    }
  }
  return picked;
}

function groupSummary(group, noMercy) {
  const n = group.cards.length;
  if (group.kind === 'number') {
    const colors = [...new Set(group.cards.map((card) => cardColor(card)))];
    const colorNote = colors.length > 1 ? ' Karena warnanya berbeda, kamu akan memilih warna aktif setelahnya.' : '';
    return `${n} kartu angka ${group.value} dikeluarkan sekaligus.${colorNote}`;
  }
  if (group.kind === 'plus') {
    const total = group.cards.reduce((sum, card) => sum + drawValue(card), 0);
    const colors = [...new Set(group.cards.map((card) => cardColor(card)))];
    const colorNote = colors.length > 1 ? ' Karena warnanya berbeda, kamu akan memilih warna aktif setelahnya.' : '';
    return `${n} kartu +${group.value} dikeluarkan sekaligus dengan total tarikan +${total}.${colorNote}`;
  }
  const total = group.cards.reduce((sum, card) => sum + drawValue(card), 0);
  const flips = group.cards.filter((card) => card === 'WR4').length;
  const roulettes = group.cards.filter((card) => card === 'WRO').length;
  const parts = [];
  if (total > 0) parts.push(`total tarikan +${total}`);
  if (noMercy && flips > 0) parts.push(flips % 2 ? 'arah permainan dibalik' : 'arah permainan tidak berubah');
  if (noMercy && roulettes > 0) parts.push(roulettes === 1 ? 'roulette dijalankan sekali' : `roulette dijalankan ${roulettes} kali`);
  const detail = parts.length ? ` Efeknya digabung: ${parts.join(', ')}.` : '';
  return `${n} kartu hitam dikeluarkan sekaligus dengan satu warna aktif pilihanmu.${detail}`;
}

function openMultiChoice(ctx, button, card, group, singleCard = card) {
  const noMercy = ctx.view.ruleset === 'noMercy';
  const n = group.cards.length;
  const preview = group.cards
    .map(
      (c) =>
        `<div class="card mini uno-card uno-${colorKeyOf(c)}${cardKindClass(c)}" aria-hidden="true">${faceHtml(c, noMercy)}</div>`
    )
    .join('');
  const title =
    group.kind === 'wild'
      ? `Main Semua ${n} Kartu Hitam?`
      : group.kind === 'number'
        ? `Main Semua ${n} Kartu Angka ${group.value}?`
        : `Main Semua ${n} Kartu +${group.value}?`;
  ctx.openModal({
    title,
    subtitle: 'Kamu punya beberapa kartu yang bisa dimainkan bersamaan. Mau dikeluarkan semua atau satu per satu?',
    narrow: true,
    bodyHtml: `
      <div class="uno-multi-preview">${preview}</div>
      <p class="uno-multi-summary">${groupSummary(group, noMercy)}</p>
      <div class="uno-multi-actions">
        <button type="button" class="btn btn-primary uno-multi-btn" id="uno-multi-all">Main semua (${n} kartu)</button>
        <button type="button" class="btn btn-ghost uno-multi-btn" id="uno-multi-one">Main 1 kartu saja</button>
      </div>`,
    footerHtml: '<button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>',
    onMount(root) {
      const allBtn = root.querySelector('#uno-multi-all');
      const oneBtn = root.querySelector('#uno-multi-one');
      if (allBtn) {
        allBtn.addEventListener('click', () => {
          if (ctx.app && ctx.app.actionPending) return;
          ctx.closeModal();
          startGroupPlay(ctx, group);
        });
      }
      if (oneBtn) {
        oneBtn.addEventListener('click', () => {
          if (ctx.app && ctx.app.actionPending) return;
          ctx.closeModal();
          const singleBtn = singleCard === card
            ? button
            : document.querySelector(`#hand .hand-card[data-card="${singleCard}"]`) || button;
          playSingleCard(ctx, singleBtn, singleCard);
        });
      }
    },
  });
}

function startGroupPlay(ctx, group) {
  if (group.kind === 'wild') {
    openGroupColorChoice(ctx, group, COLORS);
    return;
  }
  const colors = [...new Set(group.cards.map((card) => cardColor(card)))];
  if (colors.length > 1) openGroupColorChoice(ctx, group, colors);
  else dispatchGroupPlay(ctx, group, colors[0]);
}

function openGroupColorChoice(ctx, group, colors) {
  const allWild = group.kind === 'wild';
  const n = group.cards.length;
  const buttons = colors
    .map(
      (color) =>
        `<button type="button" class="uno-color-btn uno-${color}" data-color="${color}"><span class="uno-color-dot" style="background:${COLOR_HEX[color]}"></span>${COLOR_NAMES[color]}</button>`
    )
    .join('');
  ctx.openModal({
    title: allWild ? `Pilih Warna untuk ${n} Kartu Hitam` : 'Pilih Warna Aktif',
    subtitle: allWild
      ? 'Satu warna ini dipakai untuk semua kartu hitam yang dimainkan bersamaan.'
      : 'Kartu berbeda warna dimainkan sekaligus; pilih warna yang aktif di meja setelahnya.',
    narrow: true,
    bodyHtml: `<div class="uno-color-grid">${buttons}</div>`,
    footerHtml: '<button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>',
    onMount(root) {
      root.querySelectorAll('.uno-color-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (ctx.app && ctx.app.actionPending) return;
          const color = btn.dataset.color;
          ctx.closeModal();
          dispatchGroupPlay(ctx, group, color);
        });
      });
    },
  });
}

function dispatchGroupPlay(ctx, group, color) {
  if (ctx.app && ctx.app.actionPending) return;
  const cards = group.cards.slice();
  if (color && group.kind !== 'wild') {
    // Kartu berwarna pilihan ditaruh paling akhir agar kartu atas meja sewarna dengan warna aktif.
    cards.sort((a, b) => (cardColor(a) === color ? 1 : 0) - (cardColor(b) === color ? 1 : 0));
  }
  const picked = pickGroupButtons(cards);
  if (!picked.length) return;
  const delay = flyPlayedGroup(picked.map((x) => x.button), picked.map((x) => x.card));
  ctx.dispatchWithAnimation(
    picked[0].button,
    { type: 'playMany', cards, color: color || null },
    { delay, animate: false }
  );
}

function playSingleCard(ctx, button, card) {
  const { view } = ctx;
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
  flyPlayedCard(button, card);
  ctx.dispatchWithAnimation(button, { type: 'play', card }, { delay: 330, animate: false });
}

function onHandCardClick(ctx, button, moves, playSet, myTurn) {
  unlockAudio();
  if (ctx.app && ctx.app.actionPending) return;
  const { view } = ctx;
  if (!view || view.phase !== 'playing') return;
  if (!myTurn) {
    ctx.toast('Bukan giliranmu');
    return;
  }
  const card = button.dataset.card;
  const group = (moves.groups || []).find((g) => g.cards.includes(card));
  if (!playSet.has(card) && !group) {
    if (view.drawStack) ctx.toast(`Tumpuk kartu tarik +${view.drawStack.last} atau lebih, atau ambil penalti`);
    else if (view.drawnCard) ctx.toast('Setelah menarik, hanya kartu tarikan yang boleh dimainkan');
    else ctx.toast('Kartu harus cocok warna atau angka/simbol dengan kartu atas');
    return;
  }
  if (group) {
    const singleCard = playSet.has(card) ? card : (group.cards.find((c) => playSet.has(c)) || card);
    openMultiChoice(ctx, button, card, group, singleCard);
    return;
  }
  playSingleCard(ctx, button, card);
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
          if (ctx.app && ctx.app.actionPending) return;
          const color = btn.dataset.color;
          ctx.closeModal();
          flyPlayedCard(button, card);
          ctx.dispatchWithAnimation(button, { type: 'play', card, color }, { delay: 330, animate: false });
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
          if (ctx.app && ctx.app.actionPending) return;
          const swapWith = btn.dataset.swap;
          ctx.closeModal();
          flyPlayedCard(button, card);
          ctx.dispatchWithAnimation(button, { type: 'play', card, swapWith }, { delay: 330, animate: false });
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
      <li><strong>Main semua kartu kembar:</strong> jika kamu punya beberapa <strong>kartu angka sama</strong> (warna bebas), beberapa kartu <strong>+2</strong> (warna bebas), atau beberapa kartu hitam (Wild / Wild +4), saat mengklik salah satunya kamu bisa memilih <strong>Main 1 kartu</strong> atau <strong>Main semua</strong>. Cukup salah satu kartu angka itu yang cocok dengan warna aktif atau angka kartu atas; semua kartu angka sama lainnya di tangan ikut dikeluarkan sekaligus. Jika warnanya berbeda, pilih satu warna aktif dari warna kartu yang dimainkan. Semua +2 menagih total tarikan +4 ke pemain berikutnya; kartu hitam memakai satu warna pilihan dan total tarikannya digabung. Kartu + berbeda nilai tidak bisa digabung, dan kartu + berwarna tidak digabung dengan kartu hitam.</li>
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
      <li><strong>Main semua kartu kembar:</strong> beberapa <strong>kartu angka sama</strong> (warna bebas, <strong>kecuali 0 dan 7</strong> karena punya efek khusus), beberapa kartu <strong>+</strong> dengan nilai sama (warna bebas), atau beberapa <strong>kartu hitam</strong> (Wild) bisa dikeluarkan sekaligus lewat pilihan setelah kartu diklik. Cukup salah satu kartu angka sama yang cocok dengan warna aktif atau angka kartu atas; semua kartu angka sama lainnya di tangan ikut dikeluarkan sekaligus. Kartu angka sama yang warnanya berbeda memakai satu warna aktif pilihan dari warna kartu yang dimainkan. Efek kartu + dan hitam digabung: total tarikan dijumlahkan, batas tumpukan memakai nilai tertinggi, +4 Balik membalik arah, Warna Roulette dijalankan, dan semua kartu hitam memakai satu warna pilihan. Saat ada tumpukan tarik, hanya kartu tarik yang memenuhi syarat yang ikut digabung. Kartu + berbeda nilai tidak bisa digabung; kartu + berwarna tidak digabung dengan kartu hitam.</li>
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
                `<div class="card mini uno-card uno-${colorKeyOf(card)}${cardKindClass(card)}">${faceHtml(card, view.ruleset === 'noMercy')}</div>`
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
