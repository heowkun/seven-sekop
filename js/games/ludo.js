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

export function resetViewState() {}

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

function layoutTokens(view) {
  const groups = new Map();
  for (const token of view.boardTokens) {
    if (token.home) continue;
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
  const layout = [];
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

function boardHtml(view) {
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
  const tokens = layoutTokens(view)
    .map((token) => {
      const own = token.playerId === view.myId;
      const movable = own && myTurn && view.dice !== null && legalSet.has(token.token);
      const cls = [
        'ludo-token',
        `ludo-token-${token.color}`,
        own ? 'own' : 'enemy',
        movable ? 'can-move' : '',
        token.stacked ? 'stacked' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const style = `left:${token.left.toFixed(4)}%;top:${token.top.toFixed(4)}%`;
      return `<button type="button" class="${cls}" style="${style}" data-token="${token.token}" aria-label="${tokenAria(token)}" ${movable ? '' : 'disabled'}>${token.token + 1}</button>`;
    })
    .join('');

  return `<div class="ludo-board">
    <div class="ludo-base-layer">${bases}</div>
    ${cells.join('')}
    <div class="ludo-center"><span class="ludo-center-mark">★</span></div>
    ${tokens}
  </div>`;
}

function dieFaceHtml(value) {
  if (!value) {
    return `<span class="ludo-die ludo-die-empty" aria-label="Belum ada dadu"><span>?</span></span>`;
  }
  const pips = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  }[value] || [];
  const dots = Array.from({ length: 9 }, (_, i) => `<i class="${pips.includes(i) ? 'on' : ''}"></i>`).join('');
  return `<span class="ludo-die" aria-label="Dadu ${value}">${dots}</span>`;
}

function dicePanelHtml(view, myTurn, ctx) {
  const canRoll = view.phase === 'playing' && myTurn && view.dice === null;
  const waitingMove = view.phase === 'playing' && myTurn && view.dice !== null;
  const turnName = view.turnName ? ctx.escapeHtml(view.turnName) : '';
  let label = 'Menunggu';
  if (view.phase === 'gameEnd') label = 'Selesai';
  else if (canRoll) label = 'Lempar Dadu';
  else if (waitingMove) label = 'Pilih bidak';
  else if (turnName) label = `Menunggu ${turnName}`;
  const die = view.dice !== null ? view.dice : view.lastDice;
  const status = view.phase === 'gameEnd'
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
  return `<div class="ludo-side">
    <button type="button" id="ludo-roll" class="ludo-roll" ${canRoll ? '' : 'disabled'}>
      ${dieFaceHtml(die)}
      <span class="ludo-roll-label">${label}</span>
    </button>
    <p class="ludo-status">${status}</p>
    ${streak}
    <div class="ludo-legend">
      <span><i class="ludo-legend-dot ludo-legend-safe"></i>Petak aman</span>
      <span><i class="ludo-legend-dot ludo-legend-star"></i>Bintang</span>
    </div>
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

export function render(ctx) {
  const { view, app, $ } = ctx;
  const myTurn = view.phase === 'playing' && view.turn === view.myId;
  const me = view.players.find((p) => p.id === view.myId) || { id: view.myId, name: app.name, home: 0, yard: 4, connected: true };
  const myIndex = view.players.findIndex((p) => p.id === view.myId);

  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Giliran <b>${view.phase === 'gameEnd' ? 'Selesai' : ctx.escapeHtml(view.turnName || '-')}</b>`;
  $('chip-target').innerHTML = `Pulang <b>${me.home}/4</b>`;
  const lastDie = view.dice !== null ? view.dice : view.lastDice;
  $('chip-ace').innerHTML = `Dadu <b>${lastDie || '-'}</b>`;

  $('opponents').innerHTML = view.players
    .filter((p) => p.id !== view.myId)
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id, ctx))
    .join('');

  $('table-rows').innerHTML = `<div class="ludo-stage">
    <div class="ludo-board-wrap">${boardHtml(view)}</div>
    ${dicePanelHtml(view, myTurn, ctx)}
  </div>`;

  const rollBtn = $('ludo-roll');
  if (rollBtn) {
    rollBtn.addEventListener('click', () => {
      if (!myTurn || view.dice !== null || view.phase !== 'playing') return;
      ctx.dispatchAction({ type: 'roll' });
    });
  }
  const board = $('table-rows').querySelector('.ludo-board');
  if (board) {
    board.querySelectorAll('.ludo-token.can-move').forEach((btn) => {
      btn.addEventListener('click', () => onTokenClick(ctx, Number(btn.dataset.token)));
    });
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
      return `<button type="button" class="${classes}" data-token="${token.token}" ${movable ? '' : 'disabled'}>
        <span class="ludo-hand-pip" style="--token-color:${colorHex(token.color)}">${token.token + 1}</span>
        <span class="ludo-hand-text">
          <span class="ludo-hand-label">Bidak ${token.token + 1}</span>
          <span class="ludo-hand-state">${tokenStateLabel(token)}</span>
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
