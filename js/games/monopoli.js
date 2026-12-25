import {
  MONO_DEFAULT_CASH,
  MONO_MIN_CASH,
  MONO_MAX_CASH,
  MONO_MIN_PLAYERS,
  MONO_MAX_PLAYERS,
  MONO_BAIL,
  MONO_ZONES,
  MONO_TILES,
  clampMonoCash,
  createMonopolyMatch,
  monopolyAction,
  monopolyView,
  resetMonopolyMatch,
  tileAt,
} from '../monopoli-rules.js';
import { chooseMonopolyBotAction } from '../monopoli-bot.js';
import {
  playCardDrawSound,
  playCardPlaySound,
  playCardSlamSound,
  playTrickWinSound,
  playPassSound,
  unlockAudio,
} from '../sound.js';

export const meta = {
  id: 'monopoli',
  title: 'Monopoli 2.5D',
  tagline: 'Alam & Dungeon · 2–4 pemain, bangun Rumah → Menara → Kastil',
  icon: '🏰',
  minPlayers: MONO_MIN_PLAYERS,
  maxPlayers: MONO_MAX_PLAYERS,
};

const LEVEL_NAMES = ['Tanah', 'Rumah', 'Menara', 'Kastil'];
const COLOR_HEX = {
  blue: '#4da3ff',
  red: '#ff6b63',
  yellow: '#f6c84e',
  purple: '#b883ff',
};

const viewState = {
  lastSeq: null,
  rolling: false,
  rollTimer: null,
};

export function resetViewState() {
  clearTimeout(viewState.rollTimer);
  viewState.rollTimer = null;
  viewState.lastSeq = null;
  viewState.rolling = false;
}

export function defaultSettings() {
  return { startCash: MONO_DEFAULT_CASH };
}

export function normalizeSettings(raw) {
  return { startCash: clampMonoCash(raw && raw.startCash) };
}

export function renderSettings(container, { settings, isHost, onChange }) {
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">Modal Awal</h3>
      <div class="target-row">
        <input id="mono-cash" type="number" min="${MONO_MIN_CASH}" max="${MONO_MAX_CASH}" step="100" value="${MONO_DEFAULT_CASH}" class="input target-input">
        <div class="preset-row" id="mono-presets">
          <button type="button" data-cash="1000">1000</button>
          <button type="button" data-cash="1500">1500</button>
          <button type="button" data-cash="2000">2000</button>
          <button type="button" data-cash="2500">2500</button>
        </div>
      </div>
      <p class="hint">Papan 2.5D tema Alam &amp; Dungeon dengan sprite pixel-art: beli wilayah, bangun <strong>Rumah → Menara → Kastil</strong>, hindari Kurungan Demon, dan jadilah penguasa terakhir!</p>`;
    const input = container.querySelector('#mono-cash');
    input.addEventListener('change', () => {
      const startCash = clampMonoCash(input.value);
      input.value = startCash;
      onChange({ startCash }, { live: false });
    });
    container.querySelectorAll('#mono-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ startCash: clampMonoCash(btn.dataset.cash) }, { live: false }));
    });
  }
  const startCash = normalizeSettings(settings).startCash;
  const input = container.querySelector('#mono-cash');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = startCash;
  container.querySelectorAll('#mono-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.cash) === startCash);
  });
}

export function createState(players, settings, rng = Math.random) {
  return createMonopolyMatch(players, normalizeSettings(settings), rng);
}

export function nextRound(state, rng = Math.random) {
  return resetMonopolyMatch(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetMonopolyMatch(state, rng);
}

export function handleAction(state, playerId, action) {
  return monopolyAction(state, playerId, action);
}

export function botAction(state, playerId) {
  return chooseMonopolyBotAction(state, playerId);
}

export function botDelayMs(state, action) {
  if (!action) return 800;
  if (action.type === 'roll') return 950;
  if (action.type === 'buy' || action.type === 'upgrade') return 720;
  return 580;
}

export function viewForPlayer(state, playerId, metaInfo) {
  return monopolyView(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || view.phase !== 'gameEnd' || !view.lastRound) return null;
  return `monopoli:gameEnd:${view.winnerId || 'none'}`;
}

/* ---------- 7×7 Ring Grid Coordinates ---------- */
function tileGridPos(id) {
  // Bottom row right->left (0..6), Left col bottom->top (7..12),
  // Top row left->right (13..18), Right col top->bottom (19..23)
  if (id <= 6) return { row: 7, col: 7 - id };
  if (id <= 12) return { row: 7 - (id - 6), col: 1 };
  if (id <= 18) return { row: 1, col: 1 + (id - 12) };
  return { row: 1 + (id - 18), col: 7 };
}

function buildingSpriteHtml(tile, prop, owner) {
  if (tile.type === 'mine') {
    return '<img class="mono-sprite mono-mine" src="assets/monopoli/gold-mine.png" alt="" aria-hidden="true">';
  }
  if (tile.type === 'jail') {
    return '<span class="mono-anim mono-demon" aria-hidden="true"></span>';
  }
  if (tile.type === 'gotojail') {
    return '<span class="mono-anim mono-blood" aria-hidden="true"></span>';
  }
  if (tile.type === 'chest') {
    return '<img class="mono-sprite mono-gold" src="assets/monopoli/gold-bag.png" alt="" aria-hidden="true">';
  }
  if (tile.type === 'free') {
    return '<span class="mono-anim mono-tree" aria-hidden="true"></span>';
  }
  if (tile.type === 'go') {
    return '<img class="mono-sprite mono-go" src="assets/monopoli/castle-yellow.png" alt="" aria-hidden="true">';
  }
  if (tile.type === 'quest') {
    return '<span class="mono-glyph-lg">❓</span>';
  }
  if (tile.type === 'tax') {
    return '<img class="mono-sprite mono-goblin" src="assets/monopoli/goblin-house.png" alt="" aria-hidden="true">';
  }
  if (prop && prop.ownerId && owner) {
    const color = owner.color || 'blue';
    if (prop.level === 1) {
      return `<img class="mono-sprite mono-bld" src="assets/monopoli/house-${color}.png" alt="" aria-hidden="true">`;
    }
    if (prop.level === 2) {
      return `<img class="mono-sprite mono-bld mono-tall" src="assets/monopoli/tower-${color}.png" alt="" aria-hidden="true">`;
    }
    if (prop.level >= 3) {
      return `<img class="mono-sprite mono-bld mono-castle" src="assets/monopoli/castle-${color}.png" alt="" aria-hidden="true">`;
    }
  }
  return '';
}

function diceFaceHtml(value) {
  const pips = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  }[value] || [4];
  const cells = [];
  for (let i = 0; i < 9; i += 1) {
    cells.push(`<i class="${pips.includes(i) ? 'on' : ''}"></i>`);
  }
  return `<span class="mono-die ${viewState.rolling ? 'rolling' : ''}" aria-label="Dadu ${value}">${cells.join('')}</span>`;
}

function tileHtml(tile, view, playersById, pawnsByTile) {
  const { row, col } = tileGridPos(tile.id);
  const prop = view.properties[tile.id] || null;
  const owner = prop && prop.ownerId ? playersById.get(prop.ownerId) : null;
  const zone = tile.zone ? MONO_ZONES[tile.zone] : null;
  const isCorner = tile.id % 6 === 0;
  const isDungeon = tile.zone === 'dungeon' || tile.type === 'jail' || tile.type === 'gotojail';
  const pawns = pawnsByTile.get(tile.id) || [];
  const pawnHtml = pawns.length
    ? `<div class="mono-pawns">${pawns
        .map((p) => `<span class="mono-pawn is-${p.color} ${view.turn === p.id ? 'is-turn' : ''}" title="${p.name}"></span>`)
        .join('')}</div>`
    : '';
  const ownerBar = owner
    ? `<span class="mono-owner-dot" style="background:${COLOR_HEX[owner.color] || '#fff'}" title="Milik ${owner.name} (${LEVEL_NAMES[prop.level || 0]})"></span>`
    : '';
  const priceTag = tile.price ? `<span class="mono-tile-price">${tile.price}</span>` : tile.amount ? `<span class="mono-tile-price neg">-${tile.amount}</span>` : '';
  const zoneStyle = zone ? `--zone-color:${zone.color};--zone-accent:${zone.accent};` : '';
  const cls = [
    'mono-tile',
    `type-${tile.type}`,
    isCorner ? 'is-corner' : '',
    isDungeon ? 'is-dungeon' : 'is-nature',
    owner ? 'owned' : '',
  ].filter(Boolean).join(' ');

  return `<div class="${cls}" style="grid-row:${row};grid-column:${col};${zoneStyle}" data-mono-tile="${tile.id}" title="${tile.name}${tile.price ? ` (${tile.price} emas)` : ''}">
    ${zone ? '<span class="mono-zone-strip"></span>' : ''}
    ${ownerBar}
    <span class="mono-tile-name">${tile.short}</span>
    ${buildingSpriteHtml(tile, prop, owner)}
    ${priceTag}
    ${pawnHtml}
  </div>`;
}

function centerHtml(view, me, myTurn, ctx) {
  const turnPlayer = view.players.find((p) => p.id === view.turn);
  const currentTile = turnPlayer ? tileAt(turnPlayer.pos) : MONO_TILES[0];
  const [d1, d2] = view.lastDice || [1, 1];
  const cardHtml = view.lastCard
    ? `<div class="mono-card-banner ${view.lastCard.deck === 'quest' ? 'quest' : 'chest'}">${ctx.escapeHtml(view.lastCard.text)}</div>`
    : '';

  let actionsHtml = '';
  if (myTurn && view.phase === 'playing' && me && !me.bankrupt) {
    if (view.turnPhase === 'roll') {
      const btns = ['<button type="button" class="btn btn-primary mono-act-btn" id="mono-roll">🎲 Lempar Dadu</button>'];
      if (me.inJail) {
        if (me.escapeCards > 0) {
          btns.push('<button type="button" class="btn btn-ghost mono-act-btn" id="mono-escape">🗝️ Pakai Kartu Bebas</button>');
        }
        if (me.cash >= MONO_BAIL) {
          btns.push(`<button type="button" class="btn btn-danger mono-act-btn" id="mono-bail">Bayar Tebusan (${MONO_BAIL})</button>`);
        }
      }
      actionsHtml = btns.join('');
    } else if (view.turnPhase === 'buy') {
      actionsHtml = `
        <button type="button" class="btn btn-primary mono-act-btn" id="mono-buy">Beli ${ctx.escapeHtml(currentTile.name)} (${currentTile.price})</button>
        <button type="button" class="btn btn-ghost mono-act-btn" id="mono-skip">Lewati</button>`;
    } else if (view.turnPhase === 'upgrade') {
      const prop = view.properties[currentTile.id];
      const nextLv = Math.min(3, (prop ? prop.level : 0) + 1);
      actionsHtml = `
        <button type="button" class="btn btn-primary mono-act-btn" id="mono-upgrade">Bangun ${LEVEL_NAMES[nextLv]} (${currentTile.buildCost})</button>
        <button type="button" class="btn btn-ghost mono-act-btn" id="mono-skip">Lewati</button>`;
    } else if (view.turnPhase === 'end') {
      actionsHtml = '<button type="button" class="btn btn-primary mono-act-btn" id="mono-end">Akhiri Giliran</button>';
    }
  } else if (view.phase === 'playing' && turnPlayer) {
    actionsHtml = `<span class="mono-wait">Menunggu <b>${ctx.escapeHtml(turnPlayer.name)}</b>...</span>`;
  }

  return `<div class="mono-center">
    <div class="mono-center-deco" aria-hidden="true">
      <span class="mono-anim mono-tree small"></span>
      <img src="assets/monopoli/deco-bush.png" alt="" class="mono-deco-img">
      <img src="assets/monopoli/deco-rock.png" alt="" class="mono-deco-img">
    </div>
    <div class="mono-center-title">ALAM &amp; DUNGEON</div>
    <div class="mono-dice-row">${diceFaceHtml(d1)}${diceFaceHtml(d2)}</div>
    <div class="mono-tile-focus">${turnPlayer ? `${ctx.escapeHtml(turnPlayer.name)} · <b>${ctx.escapeHtml(currentTile.name)}</b>` : ''}</div>
    ${cardHtml}
    <div class="mono-actions">${actionsHtml}</div>
  </div>`;
}

function opponentHtml(player, idx, isTurn, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  if (player.inJail) tags.push('<span class="tag-elim">Kurungan</span>');
  if (player.bankrupt) tags.push('<span class="tag-elim">Bangkrut</span>');
  const av = ctx.avatarOf ? ctx.avatarOf(player) : ctx.initialOf(player.name);
  const dot = COLOR_HEX[player.color] || '#fff';
  return `<div class="opponent ${isTurn ? 'turn' : ''} ${player.bankrupt ? 'eliminated' : ''} ${player.connected === false ? 'offline' : ''}">
    <span class="${ctx.avatarClass(idx)}" style="box-shadow:0 0 0 2px ${dot}">${ctx.escapeHtml(av)}</span>
    <div class="opp-info">
      <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
      <span class="opp-stats">💰 ${player.cash} · Kekayaan ${player.netWorth}</span>
    </div>
    <div class="score-badge" title="Emas saat ini">${player.cash}</div>
  </div>`;
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  const myIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[myIndex] || view.players[0];
  const myTurn = view.phase === 'playing' && view.turn === view.myId && !me.bankrupt;

  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Modal <b>${view.startCash}</b>`;
  $('chip-ace').innerHTML = `Emas <b>💰 ${me ? me.cash : 0}</b>`;

  $('opponents').innerHTML = view.players
    .filter((p) => p.id !== view.myId)
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id, ctx))
    .join('');

  // Sound cues on new actions
  if (viewState.lastSeq !== null && view.moveSeq !== viewState.lastSeq && view.log.length) {
    const last = view.log[view.log.length - 1];
    if (last.type === 'roll') playCardDrawSound(2);
    else if (last.type === 'buy' || last.type === 'upgrade') playCardPlaySound({ special: last.type === 'upgrade' });
    else if (last.type === 'rent' || last.type === 'tax' || last.type === 'bankrupt') playCardSlamSound({ strong: true });
    else if (last.type === 'card') playPassSound();
    else if (last.type === 'gameEnd') playTrickWinSound();
  }
  viewState.lastSeq = view.moveSeq;

  const playersById = new Map(view.players.map((p) => [p.id, p]));
  const pawnsByTile = new Map();
  for (const p of view.players) {
    if (p.bankrupt) continue;
    if (!pawnsByTile.has(p.pos)) pawnsByTile.set(p.pos, []);
    pawnsByTile.get(p.pos).push(p);
  }

  const tilesMarkup = MONO_TILES.map((t) => tileHtml(t, view, playersById, pawnsByTile)).join('');
  $('table-rows').innerHTML = `<div class="mono-scene">
    <div class="mono-board-25d">
      ${tilesMarkup}
      ${centerHtml(view, me, myTurn, ctx)}
    </div>
  </div>`;

  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => { unlockAudio(); fn(); });
  };
  bind('mono-roll', () => {
    viewState.rolling = true;
    clearTimeout(viewState.rollTimer);
    viewState.rollTimer = setTimeout(() => { viewState.rolling = false; }, 520);
    ctx.dispatchAction({ type: 'roll' });
  });
  bind('mono-buy', () => ctx.dispatchAction({ type: 'buy' }));
  bind('mono-upgrade', () => ctx.dispatchAction({ type: 'upgrade' }));
  bind('mono-skip', () => ctx.dispatchAction({ type: 'skip' }));
  bind('mono-end', () => ctx.dispatchAction({ type: 'endTurn' }));
  bind('mono-bail', () => ctx.dispatchAction({ type: 'payBail' }));
  bind('mono-escape', () => ctx.dispatchAction({ type: 'useEscape' }));

  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = ctx.avatarOf ? ctx.avatarOf(me) : ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(myIndex < 0 ? 0 : myIndex);
  $('me-avatar').style.boxShadow = `0 0 0 2px ${COLOR_HEX[me.color] || '#fff'}`;
  $('me-name').textContent = me.name;
  $('me-sub').textContent = `💰 ${me.cash} emas · Kekayaan ${me.netWorth}${me.escapeCards ? ` · 🗝 ${me.escapeCards}` : ''}${me.inJail ? ' · Di Kurungan' : ''}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (myTurn) {
    hint.classList.add('active');
    if (view.turnPhase === 'roll') hint.textContent = me.inJail ? 'Kamu di Kurungan Demon — lempar angka kembar atau bayar tebusan' : 'Giliranmu — lempar dadu!';
    else if (view.turnPhase === 'buy') hint.textContent = 'Wilayah kosong — beli atau lewati!';
    else if (view.turnPhase === 'upgrade') hint.textContent = 'Wilayahmu — bangun Rumah/Menara/Kastil atau lewati!';
    else hint.textContent = 'Klik Akhiri Giliran untuk lanjut.';
  } else {
    const tp = view.players.find((p) => p.id === view.turn);
    hint.textContent = tp ? `Menunggu ${tp.name}...` : '';
  }

  $('btn-pass').classList.add('hidden');
  $('hand').innerHTML = '';
}

export function openHistory(ctx) {
  const view = ctx.view;
  if (!view) return;
  const nameOf = (id) => {
    const p = view.players.find((x) => x.id === id);
    return p ? ctx.escapeHtml(p.name) : 'Pemain';
  };
  const items = (view.log || []).slice().reverse().map((e) => {
    if (e.type === 'roll') return `<b>${nameOf(e.playerId)}</b> melempar dadu <b>${e.dice[0]} + ${e.dice[1]}</b>`;
    if (e.type === 'buy') return `<b>${nameOf(e.playerId)}</b> membeli <b>${ctx.escapeHtml(tileAt(e.tileId).name)}</b> (−${e.amount})`;
    if (e.type === 'upgrade') return `<b>${nameOf(e.playerId)}</b> membangun <b>${LEVEL_NAMES[e.level]}</b> di ${ctx.escapeHtml(tileAt(e.tileId).name)} (−${e.amount})`;
    if (e.type === 'rent') return `<b>${nameOf(e.playerId)}</b> bayar sewa <b>${e.amount}</b> ke ${nameOf(e.ownerId)}`;
    if (e.type === 'tax') return `<b>${nameOf(e.playerId)}</b> bayar pajak <b>${e.amount}</b>`;
    if (e.type === 'card') return `<b>${nameOf(e.playerId)}</b> kartu ${e.deck === 'quest' ? 'Quest' : 'Harta'}: ${ctx.escapeHtml(e.text)}`;
    if (e.type === 'passGo') return `<b>${nameOf(e.playerId)}</b> melewati MULAI (+${e.amount})`;
    if (e.type === 'jail') return `<b>${nameOf(e.playerId)}</b> masuk Kurungan Demon!`;
    if (e.type === 'bankrupt') return `<b>${nameOf(e.playerId)}</b> BANGKRUT!`;
    if (e.type === 'gameEnd') return `Permainan selesai — pemenang: <b>${nameOf(e.winnerId)}</b>`;
    return '';
  }).filter(Boolean);
  ctx.openModal({
    title: 'Riwayat Monopoli 2.5D',
    subtitle: `Kamar ${ctx.escapeHtml(ctx.app.code || '')} · Putaran ${view.round}`,
    bodyHtml: items.length ? `<ul class="result-list">${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '<p class="hint">Belum ada riwayat.</p>',
  });
}

export function openRules(ctx) {
  ctx.openModal({
    title: 'Cara Bermain Monopoli 2.5D',
    subtitle: 'Tema Alam & Dungeon · 2–4 pemain',
    bodyHtml: `<ul class="rules-modal-list">
      <li>Lempar 2 dadu untuk bergerak mengelilingi 24 petak <strong>Alam &amp; Dungeon</strong>.</li>
      <li>Lewat atau mendarat di <strong>MULAI</strong> mendapat <strong>+200 emas</strong>.</li>
      <li>Mendarat di wilayah kosong → <strong>Beli</strong>. Mendarat di wilayahmu sendiri → <strong>Bangun</strong> naik level: <strong>Rumah → Menara → Kastil</strong>.</li>
      <li>Lawan yang mendarat di wilayahmu wajib membayar <strong>sewa</strong> (semakin tinggi level bangunan, semakin mahal sewanya).</li>
      <li>Hati-hati petak <strong>Jebakan</strong>: kamu masuk ke <strong>Kurungan Demon</strong>! Keluar dengan angka kembar, kartu bebas, atau bayar tebusan 100 emas.</li>
      <li>Pemain dengan emas &lt; 0 langsung <strong>bangkrut</strong>. Pemain terakhir yang bertahan menjadi <strong>juara</strong>!</li>
    </ul>`,
  });
}

export function openResults(ctx) {
  const view = ctx.view;
  const lr = view && view.lastRound;
  if (!lr) return;
  const winner = view.players.find((p) => p.id === lr.winnerId);
  const rowsHtml = (lr.standings || []).map((row) => {
    const p = view.players.find((x) => x.id === row.playerId);
    if (!p) return '';
    const isWin = p.id === lr.winnerId;
    return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isWin ? 'winner' : ''}">
      <div class="result-player">
        <span class="${ctx.avatarClass(view.players.findIndex((x) => x.id === p.id))}">${ctx.escapeHtml(ctx.avatarOf ? ctx.avatarOf(p) : ctx.initialOf(p.name))}</span>
        <div class="result-name">${ctx.escapeHtml(p.name)}${isWin ? ' <span class="badge badge-win">Juara!</span>' : ''}${row.bankrupt ? ' <span class="badge badge-danger">Bangkrut</span>' : ''}</div>
      </div>
      <div class="result-dead"><span>Emas <b>${row.cash}</b></span></div>
      <div class="result-points"><span class="total">Kekayaan ${row.netWorth}</span></div>
    </div>`;
  }).join('');
  const isHost = ctx.app.role === 'host';
  ctx.openModal({
    title: 'Permainan Selesai',
    subtitle: winner ? `<b>${ctx.escapeHtml(winner.name)}</b> menguasai Alam &amp; Dungeon!` : 'Permainan selesai.',
    bodyHtml: `<div class="results">${rowsHtml}</div>`,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Papan</button>
      ${isHost ? '<button type="button" class="btn btn-primary" id="btn-mono-reset">Main Lagi</button>' : '<span class="hint">Menunggu host...</span>'}`,
    kind: 'results',
    onMount(root) {
      const btn = root.querySelector('#btn-mono-reset');
      if (btn) btn.addEventListener('click', () => { ctx.closeModal(); ctx.dispatchAction({ type: 'reset' }); });
    },
  });
}
