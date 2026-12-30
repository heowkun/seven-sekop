import { GAMES, GAME_LIST, DEFAULT_GAME_ID } from './games/index.js';
import { canKickPlayer, kickModeForGame, applyKickToGameState, planReturnToLobby } from './room-flow.js';
import { createHostRelay, createRelayGuestConnection } from './net-relay.js';
import { isMuted, toggleMuted, unlockAudio } from './sound.js';
import {
  AVATAR_STORAGE_KEY,
  DEFAULT_AVATAR_ID,
  normalizeAvatarId,
  getAvatarEmoji,
  pickBotAvatar,
  avatarPickerHtml,
} from './avatars.js';

const PREFIX = 'sevenskop-v1-';
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const NAME_KEY = 'seven-sekop:name';
const BOT_NAMES = ['Bot Andi', 'Bot Sari', 'Bot Budi', 'Bot Rina', 'Bot Joko', 'Bot Dewi', 'Bot Tono', 'Bot Wati'];
const BOT_DELAY_MS = 850;
const PEER_CONFIG = {
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:stun.relay.metered.ca:80' },
    ],
    iceCandidatePoolSize: 4,
  },
};

const $ = (id) => document.getElementById(id);

const app = {
  screen: 'home',
  role: null,
  name: '',
  avatar: DEFAULT_AVATAR_ID,
  code: null,
  peer: null,
  myId: null,
  hostId: null,
  token: null,
  gameId: DEFAULT_GAME_ID,
  game: GAMES[DEFAULT_GAME_ID],
  settings: GAMES[DEFAULT_GAME_ID].defaultSettings(),
  view: null,
  lastLobby: null,
  hostState: null,
  hostPlayers: [],
  hostTokens: new Map(),
  hostConns: new Map(),
  hostConnected: new Map(),
  hostRelay: null,
  keepaliveTimer: null,
  guestConn: null,
  guestAttempt: null,
  botTimer: null,
  gameTimer: null,
  actionPending: false,
  resultsShownKey: null,
  resultsTimer: null,
  resultsPendingKey: null,
  modalDismissible: true,
  modalKind: null,
  onModalClose: null,
  celebrateCanvas: null,
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function initialOf(name) {
  const text = String(name || '?').trim();
  return text ? text[0].toUpperCase() : '?';
}

function avatarClass(seatIndex) {
  return 'avatar alt-' + (seatIndex % 4);
}

function avatarOf(playerOrId, fallbackName = '?') {
  let id = null;
  let name = fallbackName;
  if (playerOrId && typeof playerOrId === 'object') {
    id = normalizeAvatarId(playerOrId.avatar);
    name = playerOrId.name || fallbackName;
    if (!id && playerOrId.id) {
      const fromView = app.view && app.view.avatars ? app.view.avatars[playerOrId.id] : null;
      id = normalizeAvatarId(fromView);
      if (!id && app.lastLobby && Array.isArray(app.lastLobby.players)) {
        const lp = app.lastLobby.players.find((p) => p.id === playerOrId.id);
        if (lp) id = normalizeAvatarId(lp.avatar);
      }
      if (!id && app.role === 'host') {
        const hp = app.hostPlayers.find((p) => p.id === playerOrId.id);
        if (hp) id = normalizeAvatarId(hp.avatar);
      }
    }
  } else {
    id = normalizeAvatarId(playerOrId);
  }
  return getAvatarEmoji(id) || initialOf(name);
}

function avatarsMap() {
  const out = {};
  for (const p of app.hostPlayers) {
    if (p.avatar) out[p.id] = p.avatar;
  }
  return out;
}

function renderAvatarPickers() {
  const selected = normalizeAvatarId(app.avatar) || DEFAULT_AVATAR_ID;
  app.avatar = selected;
  const homePicker = $('home-avatar-picker');
  const joinPicker = $('join-avatar-picker');
  if (homePicker) homePicker.innerHTML = avatarPickerHtml(selected, 'home');
  if (joinPicker) joinPicker.innerHTML = avatarPickerHtml(selected, 'join');
}

function setSelectedAvatar(avatarId) {
  const valid = normalizeAvatarId(avatarId);
  if (!valid) return;
  app.avatar = valid;
  try {
    localStorage.setItem(AVATAR_STORAGE_KEY, valid);
  } catch (e) {
    void e;
  }
  renderAvatarPickers();
}

function randomId(length = 16) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function generateCode() {
  const bytes = new Uint32Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => ROOM_ALPHABET[n % ROOM_ALPHABET.length]).join('');
}

function normalizeCode(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

function readName(input) {
  return String(input.value || '').trim().replace(/\s+/g, ' ').slice(0, 16);
}

function buildInviteLink(code) {
  const base = location.origin + location.pathname;
  return `${base}?room=${code}`;
}

function toast(message, type = 'info') {
  const root = $('toast-root');
  if (!root || !message) return;
  while (root.children.length >= 3) root.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }, 2800);
}

function showScreen(name) {
  app.screen = name;
  document.querySelectorAll('.screen').forEach((el) => {
    el.classList.toggle('active', el.id === 'screen-' + name);
  });
  if (name === 'lobby') renderLobby();
  if (name === 'game') renderGame();
}

function openModal({ title, subtitle = '', bodyHtml = '', footerHtml = '', narrow = false, dismissible = true, onMount = null, onClose = null, kind = 'generic' }) {
  const root = $('modal-root');
  root.classList.remove('hidden');
  root.innerHTML = `
    <div class="modal ${narrow ? 'narrow' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>
          <h2 class="modal-title">${title}</h2>
          ${subtitle ? `<p class="modal-sub">${subtitle}</p>` : ''}
        </div>
        ${dismissible ? '<button type="button" class="modal-close" data-modal-close="1" aria-label="Tutup">×</button>' : ''}
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>`;
  app.modalDismissible = dismissible;
  app.modalKind = kind;
  app.onModalClose = onClose;
  root.onclick = (event) => {
    if (event.target === root && app.modalDismissible) closeModal();
  };
  root.querySelectorAll('[data-modal-close]').forEach((btn) => btn.addEventListener('click', closeModal));
  root.querySelectorAll('[data-modal-dismiss]').forEach((btn) => btn.addEventListener('click', closeModal));
  if (onMount) onMount(root);
}

function closeModal() {
  const root = $('modal-root');
  if (!root || root.classList.contains('hidden')) return;
  root.classList.add('hidden');
  root.innerHTML = '';
  root.onclick = null;
  app.modalKind = null;
  const cb = app.onModalClose;
  app.onModalClose = null;
  if (cb) cb();
  if (app.resultsPendingKey) {
    const pending = app.resultsPendingKey;
    app.resultsPendingKey = null;
    if (app.view && app.game && app.game.resultsKey(app.view) === pending) {
      app.resultsShownKey = null;
      maybeShowResults();
    }
  }
}

function isModalOpen() {
  const root = $('modal-root');
  return root && !root.classList.contains('hidden');
}

function showNetOverlay(title, message) {
  const overlay = $('net-overlay');
  overlay.innerHTML = `
    <div class="modal narrow">
      <h2 class="modal-title">${escapeHtml(title)}</h2>
      <p class="modal-sub">${escapeHtml(message)}</p>
      <div class="modal-footer" style="justify-content:center">
        <button type="button" class="btn btn-primary" id="btn-net-home">Kembali ke Beranda</button>
      </div>
    </div>`;
  overlay.classList.remove('hidden');
  overlay.querySelector('#btn-net-home').addEventListener('click', leaveRoom);
}

function hideNetOverlay() {
  const overlay = $('net-overlay');
  if (!overlay) return;
  overlay.classList.add('hidden');
  overlay.innerHTML = '';
}

function cleanupConnection() {
  if (app.keepaliveTimer) {
    clearInterval(app.keepaliveTimer);
    app.keepaliveTimer = null;
  }
  if (app.hostRelay) {
    const relay = app.hostRelay;
    app.hostRelay = null;
    try {
      relay.close();
    } catch (e) {
      void e;
    }
  }
  if (app.guestAttempt) {
    app.guestAttempt.done = true;
    clearTimeout(app.guestAttempt.timer);
    clearTimeout(app.guestAttempt.rtcTimer);
  }
  app.guestAttempt = null;
  if (app.guestConn) {
    const conn = app.guestConn;
    app.guestConn = null;
    try {
      conn.close();
    } catch (e) {
      void e;
    }
  }
  if (app.peer) {
    const peer = app.peer;
    app.peer = null;
    try {
      peer.destroy();
    } catch (e) {
      void e;
    }
  }
}

function ensureHostConnected() {
  if (app.role !== 'host') return;
  if (app.peer && !app.peer.destroyed && app.peer.disconnected) {
    try {
      app.peer.reconnect();
    } catch (e) {
      void e;
    }
  }
  if (app.hostRelay) {
    app.hostRelay.ensureConnected();
  }
}

function startHostKeepalive() {
  if (app.keepaliveTimer) clearInterval(app.keepaliveTimer);
  app.keepaliveTimer = setInterval(ensureHostConnected, 15000);
}

function clearGameTimer() {
  if (app.gameTimer) {
    clearTimeout(app.gameTimer);
    app.gameTimer = null;
  }
}

function clearResultsTimer() {
  if (app.resultsTimer) {
    clearTimeout(app.resultsTimer);
    app.resultsTimer = null;
  }
  app.resultsPendingKey = null;
}

function setGame(gameId) {
  const game = GAMES[gameId];
  if (!game) return false;
  clearGameTimer();
  if (app.game && app.game !== game && typeof app.game.resetViewState === 'function') app.game.resetViewState();
  app.gameId = game.meta.id;
  app.game = game;
  clearResultsTimer();
  app.resultsShownKey = null;
  return true;
}

function resetRoomState() {
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  clearGameTimer();
  cleanupConnection();
  hideNetOverlay();
  if (app.game && typeof app.game.resetViewState === 'function') app.game.resetViewState();
  app.role = null;
  app.code = null;
  app.myId = null;
  app.hostId = null;
  app.token = null;
  app.view = null;
  app.lastLobby = null;
  app.hostState = null;
  app.hostPlayers = [];
  app.hostTokens = new Map();
  app.hostConns = new Map();
  app.hostConnected = new Map();
  app.actionPending = false;
  clearResultsTimer();
  app.resultsShownKey = null;
  setGame(DEFAULT_GAME_ID);
  app.settings = app.game.defaultSettings();
  if (app.celebrateCanvas) {
    app.celebrateCanvas.remove();
    app.celebrateCanvas = null;
  }
}

function leaveRoom() {
  resetRoomState();
  closeModal();
  setCreateBusy(false);
  try {
    history.replaceState(null, '', location.pathname);
  } catch (e) {
    void e;
  }
  showScreen('home');
}

function sendTo(conn, message) {
  try {
    if (conn && conn.open) conn.send(message);
  } catch (e) {
    void e;
  }
}

function setCreateBusy(busy) {
  const btn = $('btn-create');
  if (!btn) return;
  btn.disabled = busy;
  btn.textContent = busy ? 'Membuat kamar...' : 'Buat Kamar Baru';
}

function createRoom(rawName) {
  const name = rawName.trim();
  if (!name) {
    toast('Isi nama kamu dulu ya', 'error');
    $('home-name').focus();
    return;
  }
  resetRoomState();
  app.role = 'host';
  app.name = name;
  app.myId = 'p1';
  app.hostId = 'p1';
  app.hostPlayers = [{ id: 'p1', name, isHost: true, token: 'host', avatar: app.avatar }];
  app.hostTokens = new Map([['host', 'p1']]);
  app.hostConns = new Map();
  app.hostConnected = new Map([['p1', true]]);
  localStorage.setItem(NAME_KEY, name);
  setCreateBusy(true);
  attemptHostPeer(0);
}

function attemptHostPeer(attempt) {
  if (app.role !== 'host') return;
  const code = generateCode();
  const peerId = PREFIX + code;

  function openHostLobby(withPeer) {
    app.code = code;
    app.hostId = 'p1';
    app.myId = 'p1';
    if (!app.hostRelay) {
      app.hostRelay = createHostRelay(code, {
        onConnection: (conn) => onGuestConnection(conn),
      });
    }
    startHostKeepalive();
    setCreateBusy(false);
    showScreen('lobby');
    broadcastLobby();
    if (!withPeer) {
      toast('Terhubung lewat jalur cadangan (relay). Teman tetap bisa bergabung.');
    }
  }

  function fallbackHostRelayOnly(reasonMessage) {
    if (app.role !== 'host') return;
    if (app.peer) {
      try {
        app.peer.destroy();
      } catch (e) {
        void e;
      }
      app.peer = null;
    }
    let settledRelay = false;
    const relayTimer = setTimeout(() => {
      if (settledRelay || app.role !== 'host') return;
      settledRelay = true;
      cleanupConnection();
      app.role = null;
      setCreateBusy(false);
      toast(reasonMessage || 'Server koneksi tidak merespons. Coba lagi.', 'error');
      showScreen('home');
    }, 5500);
    app.hostRelay = createHostRelay(code, {
      onConnection: (conn) => onGuestConnection(conn),
      onReady() {
        if (settledRelay || app.role !== 'host') return;
        settledRelay = true;
        clearTimeout(relayTimer);
        openHostLobby(false);
      },
      onError() {
        if (settledRelay || app.role !== 'host') return;
        settledRelay = true;
        clearTimeout(relayTimer);
        cleanupConnection();
        app.role = null;
        setCreateBusy(false);
        toast(reasonMessage || 'Gagal membuat kamar. Periksa koneksi internetmu.', 'error');
        showScreen('home');
      },
    });
  }

  if (typeof Peer === 'undefined') {
    fallbackHostRelayOnly('Modul koneksi gagal dimuat. Muat ulang halaman.');
    return;
  }
  let peer;
  try {
    peer = new Peer(peerId, PEER_CONFIG);
  } catch (err) {
    fallbackHostRelayOnly('Gagal membuat koneksi: ' + (err.message || 'error'));
    return;
  }
  app.peer = peer;
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    if (app.peer === peer && app.role === 'host') {
      fallbackHostRelayOnly('Server koneksi tidak merespons. Coba lagi.');
    }
  }, 9000);

  peer.on('open', () => {
    if (settled) {
      try {
        peer.destroy();
      } catch (e) {
        void e;
      }
      return;
    }
    if (app.role !== 'host' || app.peer !== peer) {
      settled = true;
      clearTimeout(timer);
      try {
        peer.destroy();
      } catch (e) {
        void e;
      }
      return;
    }
    settled = true;
    clearTimeout(timer);
    peer.on('connection', (conn) => onGuestConnection(conn));
    peer.on('disconnected', () => {
      if (app.peer === peer) {
        try {
          peer.reconnect();
        } catch (e) {
          void e;
        }
      }
    });
    openHostLobby(true);
  });

  peer.on('error', (err) => {
    if (settled) {
      if (app.peer === peer && err && (err.type === 'network' || err.type === 'server-error')) {
        toast('Koneksi ke server terganggu. Mencoba menyambung ulang...', 'error');
      }
      return;
    }
    settled = true;
    clearTimeout(timer);
    try {
      peer.destroy();
    } catch (e) {
      void e;
    }
    if (app.peer === peer) app.peer = null;
    if (app.role !== 'host') return;
    if (err && err.type === 'unavailable-id' && attempt < 5) {
      attemptHostPeer(attempt + 1);
      return;
    }
    fallbackHostRelayOnly('Gagal membuat kamar: ' + ((err && (err.type || err.message)) || 'error'));
  });
}

function connectedMap() {
  const out = {};
  for (const p of app.hostPlayers) out[p.id] = app.hostConnected.get(p.id) !== false;
  return out;
}

function buildLobby() {
  return {
    code: app.code,
    hostId: app.hostId,
    gameId: app.gameId,
    settings: app.settings,
    players: app.hostPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar || null,
      isHost: !!p.isHost,
      isBot: !!p.isBot,
      connected: app.hostConnected.get(p.id) !== false,
    })),
  };
}

function broadcastLobby() {
  if (app.role !== 'host' || !app.code) return;
  const lobby = buildLobby();
  app.lastLobby = lobby;
  for (const conn of app.hostConns.values()) {
    sendTo(conn, { type: 'lobby', lobby });
  }
  renderLobby();
}

function nextPlayerId() {
  let seq = 2;
  while (app.hostPlayers.some((p) => p.id === 'p' + seq)) seq++;
  return 'p' + seq;
}

function isUnlimitedMax(max) {
  return !Number.isFinite(max);
}

function addBots(count = 1) {
  if (app.role !== 'host' || app.hostState) return;
  const max = app.game.meta.maxPlayers;
  const unlimited = isUnlimitedMax(max);
  const safeCount = Math.max(1, Math.min(Number.isFinite(count) ? Math.floor(count) : 1, unlimited ? 32 : max));
  let added = 0;
  while (added < safeCount && (unlimited || app.hostPlayers.length < max)) {
    const id = nextPlayerId();
    const used = new Set(app.hostPlayers.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) || 'Bot ' + id.slice(1);
    const avatar = pickBotAvatar(app.hostPlayers.map((p) => p.avatar));
    app.hostPlayers.push({ id, name, isHost: false, isBot: true, token: null, avatar });
    app.hostConnected.set(id, true);
    added++;
  }
  if (added > 0) broadcastLobby();
}

function removeBot(playerId) {
  if (app.role !== 'host' || app.hostState) return;
  const bot = app.hostPlayers.find((p) => p.id === playerId && p.isBot);
  if (!bot) return;
  app.hostPlayers = app.hostPlayers.filter((p) => p.id !== playerId);
  app.hostConnected.delete(playerId);
  broadcastLobby();
}

function broadcastNotice(message) {
  if (app.role !== 'host' || !message) return;
  for (const conn of app.hostConns.values()) {
    sendTo(conn, { type: 'notice', message });
  }
}

// Kembali ke lobby kamar yang sama dari tengah permainan: koneksi PeerJS,
// relay, kode kamar, roster, dan token dipertahankan; state game dibuang.
function returnToLobby(noticeMessage = '') {
  if (app.role !== 'host' || !app.code) return false;
  const plan = planReturnToLobby({ code: app.code, hostPlayers: app.hostPlayers });
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  clearGameTimer();
  clearResultsTimer();
  app.resultsShownKey = null;
  app.actionPending = false;
  if (app.game && typeof app.game.resetViewState === 'function') app.game.resetViewState();
  if (plan.clearHostState) app.hostState = null;
  if (plan.clearView) app.view = null;
  closeModal();
  if (noticeMessage) broadcastNotice(noticeMessage);
  app.lastLobby = buildLobby();
  showScreen('lobby');
  broadcastLobby();
  if (noticeMessage) toast(noticeMessage);
  return true;
}

function openChangeGameConfirm() {
  if (app.role !== 'host' || !app.hostState) return;
  openModal({
    title: 'Ganti Game?',
    subtitle: 'Permainan saat ini akan diakhiri dan semua pemain kembali ke lobby kamar yang sama. Kode kamar dan pemain tidak berubah, host tinggal memilih game lain.',
    narrow: true,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>
      <button type="button" class="btn btn-primary" id="btn-confirm-change-game">Ganti Game</button>`,
    onMount(root) {
      root.querySelector('#btn-confirm-change-game').addEventListener('click', () => {
        returnToLobby('Host mengakhiri permainan. Kembali ke lobby kamar yang sama untuk memilih game lain.');
      });
    },
  });
}

function openPlayersModal() {
  if (app.role !== 'host' || !app.hostState) return;
  const rows = app.hostPlayers.map((p, index) => {
    const tags = [];
    if (p.isHost) tags.push('<span class="tag-host">Host</span>');
    if (p.isBot) tags.push('<span class="tag-bot">Bot</span>');
    if (p.id === app.myId) tags.push('<span class="tag-you">Kamu</span>');
    const connected = app.hostConnected.get(p.id) !== false;
    let status = 'Siap bermain';
    if (!connected) status = 'Terputus';
    else if (p.isHost) status = 'Host kamar';
    else if (p.isBot) status = 'Bot otomatis';
    const kickBtn = canKickPlayer({ role: app.role, hostId: app.hostId, target: p })
      ? `<button type="button" class="bot-remove player-kick" data-kick-player="${p.id}">Kick</button>`
      : '';
    return `<div class="lobby-player ${connected ? '' : 'offline'}">
      <span class="${avatarClass(index)}">${escapeHtml(avatarOf(p))}</span>
      <div class="lobby-player-info">
        <span class="lobby-player-name">${escapeHtml(p.name)}${tags.join('')}</span>
        <span class="lobby-player-role">${status}</span>
      </div>
      ${kickBtn}
    </div>`;
  }).join('');
  openModal({
    title: 'Pemain',
    subtitle: `Kamar ${app.code || ''} · ${app.game.meta.title}`,
    bodyHtml: `<div class="game-player-list">${rows}</div>`,
    kind: 'players',
    onMount(root) {
      root.querySelectorAll('[data-kick-player]').forEach((btn) => {
        btn.addEventListener('click', () => openKickConfirm(btn.dataset.kickPlayer));
      });
    },
  });
}

function kickPlayer(playerId) {
  if (app.role !== 'host') return;
  const target = app.hostPlayers.find((p) => p.id === playerId);
  if (!target) return;
  if (target.isBot) {
    if (!app.hostState) removeBot(playerId);
    return;
  }
  if (!canKickPlayer({ role: app.role, hostId: app.hostId, target })) return;

  const inGame = !!app.hostState;
  const mode = inGame ? kickModeForGame(app.gameId) : 'remove';
  let kickResult = null;
  if (inGame) {
    kickResult = applyKickToGameState(app.gameId, app.hostState, playerId, {
      minPlayers: app.game.meta.minPlayers,
    });
    if (!kickResult || !kickResult.ok) {
      toast((kickResult && kickResult.error) || 'Gagal mengeluarkan pemain.', 'error');
      return;
    }
  }

  const conn = app.hostConns.get(playerId);
  if (conn) {
    conn.__playerId = null;
    sendTo(conn, { type: 'kicked', message: 'Kamu telah dikeluarkan dari kamar oleh host.' });
    setTimeout(() => {
      try {
        conn.close();
      } catch (e) {
        void e;
      }
    }, 250);
  }
  app.hostConns.delete(playerId);
  for (const [token, pid] of Array.from(app.hostTokens.entries())) {
    if (pid === playerId) app.hostTokens.delete(token);
  }

  if (!inGame) {
    app.hostConnected.delete(playerId);
    app.hostPlayers = app.hostPlayers.filter((p) => p.id !== playerId);
    broadcastLobby();
    toast(`${target.name} dikeluarkan dari kamar`);
    return;
  }

  if (mode === 'bot-takeover') {
    target.isBot = true;
    target.token = null;
    target.name = kickResult.botName || target.name;
    app.hostConnected.set(playerId, true);
    const notice = `${removedNameOf(target)} dikeluarkan oleh host dan kursinya diambil alih bot.`;
    broadcastNotice(notice);
    toast(notice);
    broadcastState();
    scheduleBotTurn();
    scheduleGameTimer();
    return;
  }

  app.hostConnected.delete(playerId);
  app.hostPlayers = app.hostPlayers.filter((p) => p.id !== playerId);
  if (kickResult.endedToLobby) {
    returnToLobby(`${target.name} dikeluarkan oleh host. Pemain tersisa tidak cukup, permainan diakhiri dan kembali ke lobby kamar yang sama.`);
    return;
  }
  const notice = `${target.name} dikeluarkan oleh host.`;
  broadcastNotice(notice);
  toast(notice);
  broadcastState();
  scheduleBotTurn();
  scheduleGameTimer();
}

function removedNameOf(target) {
  return String(target.name || 'Pemain').replace(/^Bot\s+/i, '');
}

function openKickConfirm(playerId) {
  if (app.role !== 'host') return;
  const target = app.hostPlayers.find((p) => p.id === playerId);
  if (!canKickPlayer({ role: app.role, hostId: app.hostId, target })) return;
  let subtitle = `Keluarkan ${target.name} dari kamar ini?`;
  if (app.hostState) {
    if (kickModeForGame(app.gameId) === 'bot-takeover') {
      subtitle = `Keluarkan ${target.name} dari permainan? Kursinya akan diambil alih bot agar permainan tetap lanjut.`;
    } else if (app.hostPlayers.length - 1 < app.game.meta.minPlayers) {
      subtitle = `Keluarkan ${target.name} dari permainan? Pemain tersisa tidak cukup, jadi permainan akan diakhiri dan semua kembali ke lobby kamar yang sama.`;
    } else {
      subtitle = `Keluarkan ${target.name} dari permainan? Dia langsung keluar tanpa digantikan bot.`;
    }
  }
  openModal({
    title: 'Kick Pemain?',
    subtitle,
    narrow: true,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>
      <button type="button" class="btn btn-danger" id="btn-confirm-kick">Kick</button>`,
    onMount(root) {
      root.querySelector('#btn-confirm-kick').addEventListener('click', () => {
        closeModal();
        kickPlayer(playerId);
      });
    },
  });
}

function isBotId(playerId) {
  return !!(app.hostPlayers.find((p) => p.id === playerId && p.isBot) || (app.hostState && app.hostState.players.find((p) => p.id === playerId && p.isBot)));
}

function switchGame(gameId) {
  if (app.role !== 'host' || app.hostState) return;
  const game = GAMES[gameId];
  if (!game || game.meta.id === app.gameId) return;
  const max = game.meta.maxPlayers;
  if (!isUnlimitedMax(max) && app.hostPlayers.length > max) {
    let excess = app.hostPlayers.length - max;
    const trimmed = [];
    for (let i = app.hostPlayers.length - 1; i >= 0 && excess > 0; i--) {
      const p = app.hostPlayers[i];
      if (p.isBot) {
        trimmed.push(p.id);
        excess--;
      }
    }
    if (excess > 0) {
      toast(`Game ${game.meta.title} maksimal ${max} pemain. Keluarkan pemain dulu.`, 'error');
      return;
    }
    for (const pid of trimmed) {
      app.hostPlayers = app.hostPlayers.filter((p) => p.id !== pid);
      app.hostConnected.delete(pid);
    }
  }
  clearGameTimer();
  if (typeof app.game.resetViewState === 'function') app.game.resetViewState();
  app.gameId = game.meta.id;
  app.game = game;
  app.settings = game.defaultSettings();
  clearResultsTimer();
  app.resultsShownKey = null;
  broadcastLobby();
}

function applySettings(patch, { live = false } = {}) {
  if (app.role !== 'host' || app.hostState) return;
  app.settings = app.game.normalizeSettings({ ...app.settings, ...patch });
  if (live) return;
  broadcastLobby();
}

function scheduleBotTurn(delayMs = BOT_DELAY_MS) {
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (app.role !== 'host' || !app.hostState) return;
  const state = app.hostState;
  let botId = null;
  if (typeof app.game.nextBotTurn === 'function') {
    botId = app.game.nextBotTurn(state, isBotId);
  } else if (state.phase === 'playing' && state.turn && isBotId(state.turn)) {
    botId = state.turn;
  }
  if (!botId) return;
  app.botTimer = setTimeout(() => {
    app.botTimer = null;
    if (app.role !== 'host' || app.hostState !== state) return;
    const activeBot = typeof app.game.nextBotTurn === 'function'
      ? app.game.nextBotTurn(state, isBotId)
      : (state.phase === 'playing' && state.turn && isBotId(state.turn) ? state.turn : null);
    if (!activeBot) return;
    const action = app.game.botAction(state, activeBot);
    if (!action) return;
    handleAction(activeBot, action);
  }, delayMs);
}

function scheduleGameTimer() {
  clearGameTimer();
  if (app.role !== 'host' || !app.hostState) return;
  if (typeof app.game.nextTimer !== 'function') return;
  const state = app.hostState;
  const next = app.game.nextTimer(state);
  if (!next || !Number.isFinite(next.ms)) return;
  app.gameTimer = setTimeout(() => {
    app.gameTimer = null;
    if (app.role !== 'host' || app.hostState !== state) return;
    handleAction(app.hostId, next.action || { type: 'timeout' });
  }, Math.max(0, next.ms));
}

function buildCtx() {
  const view = app.view;
  const myId = view ? view.myId : app.myId;
  const me = view && view.players ? view.players.find((p) => p.id === myId) || null : null;
  return {
    app,
    view,
    me,
    myId,
    $,
    escapeHtml,
    initialOf,
    avatarOf,
    avatarClass,
    toast,
    openModal,
    closeModal,
    celebrate,
    dispatchAction,
    dispatchWithAnimation,
  };
}

function renderGame() {
  const view = app.view;
  if (!view || !app.game) return;
  const screenEl = $('screen-game');
  if (screenEl) screenEl.dataset.game = app.gameId;
  const brandEl = $('game-brand');
  if (brandEl) brandEl.innerHTML = `<span class="spade">${escapeHtml(app.game.meta.icon)}</span> ${escapeHtml(app.game.meta.title.toUpperCase())}`;
  const key = app.game.resultsKey(view);
  $('btn-results').classList.toggle('hidden', !key);
  const isHost = app.role === 'host';
  $('btn-players').classList.toggle('hidden', !isHost);
  $('btn-change-game').classList.toggle('hidden', !isHost);
  const unoBtn = $('btn-uno');
  if (unoBtn) {
    unoBtn.classList.add('hidden');
    unoBtn.classList.remove('catch');
  }
  app.game.render(buildCtx());
}

function broadcastState() {
  if (app.role !== 'host' || !app.hostState) return;
  const state = app.hostState;
  const connected = connectedMap();
  const extra = { code: app.code, hostId: app.hostId, gameId: app.gameId, avatars: avatarsMap() };
  for (const [pid, conn] of app.hostConns.entries()) {
    const view = app.game.viewForPlayer(state, pid, { connected, extra });
    sendTo(conn, { type: 'state', view });
  }
  app.view = app.game.viewForPlayer(state, app.myId, { connected, extra });
  if (app.screen !== 'game') showScreen('game');
  else renderGame();
  maybeShowResults();
}

function onGuestConnection(conn) {
  if (app.role !== 'host') {
    try {
      conn.close();
    } catch (e) {
      void e;
    }
    return;
  }
  conn.__playerId = null;
  conn.on('data', (msg) => onGuestMessage(conn, msg));
  conn.on('close', () => onGuestDisconnected(conn));
  conn.on('error', () => {
    void conn;
  });
}

function onGuestMessage(conn, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'join') {
    handleJoin(conn, msg.name, msg.token, msg.avatar);
  } else if (msg.type === 'action') {
    if (conn.__playerId) handleAction(conn.__playerId, msg.action);
  }
}

function handleJoin(conn, rawName, rawToken, rawAvatar = null) {
  if (app.role !== 'host') return;
  const name = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 16);
  const avatar = normalizeAvatarId(rawAvatar);
  if (!name) {
    sendTo(conn, { type: 'error', message: 'Nama tidak valid.' });
    return;
  }
  const existingId = rawToken ? app.hostTokens.get(rawToken) : null;
  if (existingId) {
    const old = app.hostConns.get(existingId);
    if (old && old !== conn) {
      old.__playerId = null;
      try {
        old.close();
      } catch (e) {
        void e;
      }
    }
    conn.__playerId = existingId;
    app.hostConns.set(existingId, conn);
    app.hostConnected.set(existingId, true);
    if (app.hostState) {
      const player = app.hostState.players.find((p) => p.id === existingId);
      if (player) player.name = name;
    } else {
      const lobbyPlayer = app.hostPlayers.find((p) => p.id === existingId);
      if (lobbyPlayer) {
        lobbyPlayer.name = name;
        if (avatar) lobbyPlayer.avatar = avatar;
      }
    }
    sendTo(conn, { type: 'welcome', playerId: existingId, hostId: app.hostId, code: app.code, token: rawToken });
    if (app.hostState) broadcastState();
    else broadcastLobby();
    return;
  }
  if (app.hostState) {
    sendTo(conn, { type: 'error', message: 'Permainan sudah berjalan. Minta host membuat kamar baru atau gunakan link yang sama untuk menyambung ulang.' });
    setTimeout(() => {
      try {
        conn.close();
      } catch (e) {
        void e;
      }
    }, 500);
    return;
  }
  const max = app.game.meta.maxPlayers;
  if (!isUnlimitedMax(max) && app.hostPlayers.length >= max) {
    sendTo(conn, { type: 'error', message: `Kamar sudah penuh (maksimal ${max} pemain).` });
    setTimeout(() => {
      try {
        conn.close();
      } catch (e) {
        void e;
      }
    }, 500);
    return;
  }
  const id = nextPlayerId();
  const token = rawToken ? String(rawToken) : 't' + randomId(20);
  app.hostPlayers.push({ id, name, isHost: false, isBot: false, token, avatar: avatar || pickBotAvatar(app.hostPlayers.map((p) => p.avatar)) });
  app.hostTokens.set(token, id);
  app.hostConns.set(id, conn);
  app.hostConnected.set(id, true);
  conn.__playerId = id;
  sendTo(conn, { type: 'welcome', playerId: id, hostId: app.hostId, code: app.code, token });
  broadcastLobby();
  toast(`${name} bergabung ke kamar`);
}

function onGuestDisconnected(conn) {
  const pid = conn.__playerId;
  if (!pid) return;
  if (app.hostConns.get(pid) !== conn) return;
  app.hostConns.delete(pid);
  app.hostConnected.set(pid, false);
  if (!app.hostState) {
    const removed = app.hostPlayers.find((p) => p.id === pid);
    app.hostPlayers = app.hostPlayers.filter((p) => p.id !== pid);
    for (const [token, playerId] of Array.from(app.hostTokens.entries())) {
      if (playerId === pid) app.hostTokens.delete(token);
    }
    app.hostConnected.delete(pid);
    broadcastLobby();
    if (removed) toast(`${removed.name} keluar dari kamar`);
  } else {
    broadcastState();
    const player = app.hostState.players.find((p) => p.id === pid);
    if (player) toast(`${player.name} terputus`);
  }
}

function handleAction(playerId, action) {
  if (app.role !== 'host' || !app.hostState || !action || typeof action !== 'object') return;
  const state = app.hostState;
  let result;
  if (action.type === 'nextRound') {
    if (playerId !== app.hostId || state.phase !== 'roundEnd') return;
    result = app.game.nextRound(state);
  } else if (action.type === 'reset') {
    if (playerId !== app.hostId || state.phase !== 'gameEnd') return;
    result = app.game.reset(state);
  } else if (action.type === 'timeout') {
    if (playerId !== app.hostId) return;
    result = app.game.handleAction(state, playerId, action);
  } else {
    result = app.game.handleAction(state, playerId, action);
  }
  if (!result || !result.ok) {
    const message = (result && result.error) || 'Aksi tidak valid';
    if (playerId === app.hostId) toast(message, 'error');
    else sendTo(app.hostConns.get(playerId), { type: 'error', message });
    return;
  }
  if (action.type === 'nextRound' || action.type === 'reset') {
    app.resultsShownKey = null;
    closeModal();
  }
  broadcastState();
  if (action.type === 'nextRound' || action.type === 'reset') maybeShowResults();
  const nextDelay = typeof app.game.botDelayMs === 'function' ? app.game.botDelayMs(state, action, result) : BOT_DELAY_MS;
  scheduleBotTurn(Number.isFinite(nextDelay) ? nextDelay : BOT_DELAY_MS);
  scheduleGameTimer();
}

function dispatchAction(action) {
  if (app.role === 'host') {
    handleAction(app.myId, action);
  } else if (app.role === 'guest') {
    if (app.guestConn && app.guestConn.open) {
      app.guestConn.send({ type: 'action', action });
    } else {
      toast('Koneksi ke host terputus', 'error');
    }
  }
}

function dispatchWithAnimation(button, action, options = {}) {
  if (app.actionPending) return;
  const { delay = 160, animate = true } = typeof options === 'number' ? { delay: options } : options || {};
  app.actionPending = true;
  if (button) {
    if (animate) button.classList.add('playing');
    button.disabled = true;
  }
  window.setTimeout(() => {
    app.actionPending = false;
    dispatchAction(action);
  }, delay);
}

function showJoinError(message) {
  const el = $('join-error');
  el.textContent = message;
  el.classList.remove('hidden');
}

function hideJoinError() {
  const el = $('join-error');
  el.textContent = '';
  el.classList.add('hidden');
}

function showJoinLoading(text = 'Menghubungkan ke kamar...') {
  const label = $('join-loading-text');
  if (label) label.textContent = text;
  $('join-loading').classList.remove('hidden');
}

function hideJoinLoading() {
  $('join-loading').classList.add('hidden');
}

function connectAsGuest(name, code) {
  resetRoomState();
  app.role = 'guest';
  app.code = code;
  app.name = name;
  app.myId = null;
  app.hostId = null;
  app.token = localStorage.getItem('seven-sekop:token:' + code) || ('t' + randomId(20));
  showJoinLoading('Menghubungkan ke kamar...');
  $('btn-join-submit').disabled = true;
  hideJoinError();

  const attempt = {
    done: false,
    accepted: false,
    viaRelay: false,
    timer: null,
    rtcTimer: null,
    peer: null,
    conn: null,
  };
  app.guestAttempt = attempt;

  const fail = (message) => {
    if (attempt.done) return;
    attempt.done = true;
    clearTimeout(attempt.timer);
    clearTimeout(attempt.rtcTimer);
    cleanupConnection();
    app.role = null;
    $('btn-join-submit').disabled = false;
    hideJoinLoading();
    if (app.screen === 'join') showJoinError(message);
    else toast(message, 'error');
  };

  function wireConnection(conn) {
    attempt.conn = conn;
    app.guestConn = conn;
    conn.on('open', () => {
      if (app.guestAttempt !== attempt || attempt.conn !== conn) {
        try {
          conn.close();
        } catch (e) {
          void e;
        }
        return;
      }
      clearTimeout(attempt.rtcTimer);
      conn.send({ type: 'join', name, token: app.token, avatar: app.avatar });
    });
    conn.on('data', (msg) => {
      if (app.guestAttempt !== attempt || attempt.conn !== conn) return;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'error' && !attempt.accepted) {
        fail(msg.message || 'Tidak bisa bergabung ke kamar.');
        return;
      }
      if (!attempt.accepted && (msg.type === 'welcome' || msg.type === 'lobby' || msg.type === 'state')) {
        attempt.accepted = true;
        attempt.done = true;
        clearTimeout(attempt.timer);
        clearTimeout(attempt.rtcTimer);
        hideJoinLoading();
        hideJoinError();
        $('btn-join-submit').disabled = false;
      }
      onHostMessage(msg);
    });
    conn.on('close', () => {
      if (app.guestAttempt !== attempt || attempt.conn !== conn) return;
      if (!attempt.accepted) {
        if (!attempt.viaRelay) {
          tryRelayFallback('Koneksi langsung tertutup, menyambung lewat jalur cadangan...');
          return;
        }
        fail('Koneksi ke kamar ditutup. Mungkin kamar penuh atau permainan sudah mulai.');
        return;
      }
      showNetOverlay('Koneksi Terputus', 'Host menutup kamar atau koneksi internet terputus.');
    });
    conn.on('error', () => {
      if (app.guestAttempt !== attempt || attempt.conn !== conn || attempt.accepted) return;
      if (!attempt.viaRelay) {
        tryRelayFallback('Jalur langsung terhalang, menyambung lewat jalur cadangan...');
      } else {
        fail('Kamar tidak ditemukan atau host sudah menutup kamar. Pastikan kode benar.');
      }
    });
  }

  function teardownPeerOnly() {
    if (attempt.conn && !attempt.conn.isRelay) {
      const oldConn = attempt.conn;
      attempt.conn = null;
      app.guestConn = null;
      try {
        oldConn.close();
      } catch (e) {
        void e;
      }
    }
    if (attempt.peer) {
      const oldPeer = attempt.peer;
      attempt.peer = null;
      if (app.peer === oldPeer) app.peer = null;
      try {
        oldPeer.destroy();
      } catch (e) {
        void e;
      }
    }
  }

  function tryRelayFallback(statusText) {
    if (attempt.done || attempt.accepted || attempt.viaRelay || app.guestAttempt !== attempt) return;
    attempt.viaRelay = true;
    clearTimeout(attempt.rtcTimer);
    clearTimeout(attempt.timer);
    teardownPeerOnly();
    showJoinLoading(statusText || 'Jalur langsung terhalang, menyambung lewat jalur cadangan...');
    const relayConn = createRelayGuestConnection(code, { timeoutMs: 11000 });
    attempt.timer = setTimeout(() => {
      fail('Waktu habis. Pastikan host masih membuka kamar dan kode benar.');
    }, 12000);
    wireConnection(relayConn);
  }

  if (typeof Peer === 'undefined') {
    tryRelayFallback('Menghubungkan lewat jalur cadangan...');
    return;
  }

  let peer;
  try {
    peer = new Peer('g-' + randomId(12), PEER_CONFIG);
  } catch (err) {
    void err;
    tryRelayFallback('Menghubungkan lewat jalur cadangan...');
    return;
  }
  attempt.peer = peer;
  app.peer = peer;
  attempt.rtcTimer = setTimeout(() => {
    if (!attempt.accepted && !attempt.viaRelay) {
      tryRelayFallback('Koneksi antar jaringan butuh relay, menyambung lewat jalur cadangan...');
    }
  }, 7500);
  attempt.timer = setTimeout(() => fail('Waktu habis. Pastikan host masih membuka kamar dan kode benar.'), 22000);

  peer.on('open', () => {
    if (app.guestAttempt !== attempt || app.peer !== peer || attempt.viaRelay) return;
    let conn;
    try {
      conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    } catch (err) {
      void err;
      tryRelayFallback('Menghubungkan lewat jalur cadangan...');
      return;
    }
    wireConnection(conn);
    const pc = conn && conn.peerConnection;
    if (pc && typeof pc.addEventListener === 'function') {
      pc.addEventListener('iceconnectionstatechange', () => {
        if (attempt.done || attempt.accepted || attempt.viaRelay || attempt.conn !== conn) return;
        if (pc.iceConnectionState === 'failed') {
          tryRelayFallback('Jalur langsung terhalang NAT, menyambung lewat jalur cadangan...');
        }
      });
    }
  });

  peer.on('error', (err) => {
    if (app.guestAttempt !== attempt || attempt.viaRelay) return;
    if (attempt.accepted) {
      if (err && err.type === 'network') toast('Koneksi ke server terganggu...', 'error');
      return;
    }
    if (err && err.type === 'peer-unavailable') {
      tryRelayFallback('Mengecek kamar lewat jalur cadangan...');
    } else {
      tryRelayFallback('Menghubungkan lewat jalur cadangan...');
    }
  });

  peer.on('disconnected', () => {
    if (app.peer === peer && !attempt.done && !attempt.viaRelay) {
      try {
        peer.reconnect();
      } catch (e) {
        void e;
      }
    }
  });
}

function onHostMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'welcome') {
    app.myId = msg.playerId;
    app.hostId = msg.hostId;
    app.code = msg.code;
    app.token = msg.token || app.token;
    if (app.token) localStorage.setItem('seven-sekop:token:' + msg.code, app.token);
    if (app.screen !== 'game') showScreen('lobby');
  } else if (msg.type === 'lobby') {
    const returningFromGame = app.screen === 'game' || !!app.view;
    if (returningFromGame) {
      if (app.game && typeof app.game.resetViewState === 'function') app.game.resetViewState();
      app.view = null;
      app.actionPending = false;
      clearResultsTimer();
      app.resultsShownKey = null;
      closeModal();
      if (app.celebrateCanvas) {
        app.celebrateCanvas.remove();
        app.celebrateCanvas = null;
      }
    }
    app.lastLobby = msg.lobby;
    app.code = msg.lobby.code;
    app.hostId = msg.lobby.hostId;
    if (msg.lobby.gameId && GAMES[msg.lobby.gameId]) {
      if (app.gameId !== msg.lobby.gameId) {
        if (typeof app.game.resetViewState === 'function') app.game.resetViewState();
        app.gameId = msg.lobby.gameId;
        app.game = GAMES[app.gameId];
        clearResultsTimer();
        app.resultsShownKey = null;
      }
    }
    app.settings = app.game.normalizeSettings(msg.lobby.settings || {});
    if (app.screen !== 'lobby') showScreen('lobby');
    else renderLobby();
  } else if (msg.type === 'state') {
    app.view = msg.view;
    if (msg.view.code) app.code = msg.view.code;
    if (msg.view.hostId) app.hostId = msg.view.hostId;
    if (msg.view.gameId && GAMES[msg.view.gameId]) {
      if (app.gameId !== msg.view.gameId) {
        if (typeof app.game.resetViewState === 'function') app.game.resetViewState();
        app.gameId = msg.view.gameId;
        app.game = GAMES[app.gameId];
        clearResultsTimer();
        app.resultsShownKey = null;
      }
    }
    app.lastLobby = null;
    if (app.screen !== 'game') showScreen('game');
    else renderGame();
    maybeShowResults();
  } else if (msg.type === 'kicked') {
    const kickedCode = app.code;
    if (kickedCode) {
      try {
        localStorage.removeItem('seven-sekop:token:' + kickedCode);
      } catch (e) {
        void e;
      }
    }
    resetRoomState();
    closeModal();
    setCreateBusy(false);
    try {
      history.replaceState(null, '', location.pathname);
    } catch (e) {
      void e;
    }
    showScreen('home');
    toast(msg.message || 'Kamu telah dikeluarkan dari kamar oleh host.', 'error');
  } else if (msg.type === 'notice') {
    toast(msg.message || '');
  } else if (msg.type === 'error') {
    toast(msg.message || 'Terjadi kesalahan', 'error');
  }
}

function hostStartGame() {
  if (app.role !== 'host' || app.hostState) return;
  const min = app.game.meta.minPlayers;
  if (app.hostPlayers.length < min) {
    toast(`Butuh minimal ${min} pemain untuk mulai`, 'error');
    return;
  }
  app.settings = app.game.normalizeSettings(app.settings);
  const players = app.hostPlayers.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot }));
  try {
    app.hostState = app.game.createState(players, app.settings);
  } catch (err) {
    toast(err.message || 'Gagal memulai permainan', 'error');
    return;
  }
  clearResultsTimer();
  app.resultsShownKey = null;
  if (typeof app.game.resetViewState === 'function') app.game.resetViewState();
  broadcastState();
  const startDelay = typeof app.game.botDelayMs === 'function' ? app.game.botDelayMs(app.hostState, { type: 'start' }, null) : BOT_DELAY_MS;
  scheduleBotTurn(Number.isFinite(startDelay) ? startDelay : BOT_DELAY_MS);
  scheduleGameTimer();
}

function renderLobby() {
  const lobby = app.lastLobby;
  if (app.screen !== 'lobby' || !lobby) return;
  const game = app.game;
  const max = game.meta.maxPlayers;
  const min = game.meta.minPlayers;
  const unlimited = isUnlimitedMax(max);
  const maxLabel = unlimited ? '∞' : max;
  const isHost = app.role === 'host';
  $('lobby-code').textContent = lobby.code;
  const link = buildInviteLink(lobby.code);
  $('lobby-link-text').textContent = link;
  $('btn-share-wa').href = 'https://wa.me/?text=' + encodeURIComponent(`Ayo main ${game.meta.title} di Daily Fraud! Gabung ke kamarku lewat link ini: ${link}`);

  const picker = $('lobby-games');
  picker.innerHTML = GAME_LIST.map((g) => {
    const active = g.meta.id === app.gameId;
    return `<button type="button" class="game-pick ${active ? 'active' : ''}" data-game="${g.meta.id}" ${isHost ? '' : 'disabled'}>
      <span class="game-pick-icon" aria-hidden="true">${escapeHtml(g.meta.icon)}</span>
      <span class="game-pick-body">
        <span class="game-pick-name">${escapeHtml(g.meta.title)}</span>
        <span class="game-pick-sub">${escapeHtml(g.meta.tagline)}</span>
      </span>
      <span class="game-pick-players">${isUnlimitedMax(g.meta.maxPlayers) ? `${g.meta.minPlayers}+ pemain` : `${g.meta.minPlayers}–${g.meta.maxPlayers} pemain`}</span>
    </button>`;
  }).join('');

  const total = lobby.players.length;
  $('lobby-count').textContent = unlimited ? `${total} pemain` : `${total}/${max}`;
  const container = $('lobby-players');
  container.innerHTML = '';
  lobby.players.forEach((p, index) => {
    const tags = [];
    if (p.isHost) tags.push('<span class="tag-host">Host</span>');
    if (p.isBot) tags.push('<span class="tag-bot">Bot</span>');
    if (p.id === app.myId) tags.push('<span class="tag-you">Kamu</span>');
    let status = 'Siap bermain';
    if (!p.connected) status = 'Terputus';
    else if (p.isHost) status = 'Host kamar';
    else if (p.isBot) status = 'Bot otomatis';
    const actionBtn = isHost && p.isBot
      ? `<button type="button" class="bot-remove" data-remove-bot="${p.id}">Hapus</button>`
      : isHost && !p.isHost && !p.isBot
        ? `<button type="button" class="bot-remove player-kick" data-kick-player="${p.id}">Kick</button>`
        : '';
    container.insertAdjacentHTML(
      'beforeend',
      `<div class="lobby-player ${p.connected ? '' : 'offline'}">
        <span class="${avatarClass(index)}">${escapeHtml(avatarOf(p))}</span>
        <div class="lobby-player-info">
          <span class="lobby-player-name">${escapeHtml(p.name)}${tags.join('')}</span>
          <span class="lobby-player-role">${status}</span>
        </div>
        ${actionBtn}
      </div>`
    );
  });
  if (unlimited) {
    if (isHost) {
      container.insertAdjacentHTML('beforeend', '<button type="button" class="lobby-player empty add-bot-slot" data-add-bot="1">+ Tambah Bot</button>');
    } else {
      container.insertAdjacentHTML('beforeend', '<div class="lobby-player empty">+ Menunggu pemain...</div>');
    }
  } else {
    for (let i = total; i < max; i++) {
      if (isHost) {
        container.insertAdjacentHTML('beforeend', '<button type="button" class="lobby-player empty add-bot-slot" data-add-bot="1">+ Tambah Bot</button>');
      } else {
        container.insertAdjacentHTML('beforeend', '<div class="lobby-player empty">+ Menunggu pemain...</div>');
      }
    }
  }

  const settingsEl = $('lobby-settings');
  if (settingsEl) {
    game.renderSettings(settingsEl, { settings: app.settings, isHost, onChange: applySettings });
  }

  const startBtn = $('btn-start');
  const fillBtn = $('btn-fill-bots');
  const statusEl = $('lobby-status');
  const missing = unlimited ? null : max - total;
  if (isHost) {
    startBtn.classList.remove('hidden');
    startBtn.disabled = total < min;
    if (unlimited) {
      fillBtn.classList.remove('hidden');
      fillBtn.disabled = false;
      fillBtn.textContent = '+ Tambah Bot';
    } else {
      fillBtn.classList.toggle('hidden', missing <= 0);
      fillBtn.disabled = missing <= 0;
      fillBtn.textContent = `Isi ${missing} Bot`;
    }
    if (total < min) statusEl.textContent = `Butuh minimal ${min} pemain. Tambah bot atau bagikan link undangan ke temanmu.`;
    else if (unlimited) statusEl.textContent = `${total} pemain siap. Kamu bisa mulai sekarang, tambah bot, atau tunggu teman bergabung — jumlah pemain tidak dibatasi.`;
    else if (total < max) statusEl.textContent = `${total} pemain siap. Kamu bisa mulai sekarang, tambah bot, atau tunggu teman bergabung.`;
    else statusEl.textContent = `Kamar penuh (${max} pemain). Siap dimulai!`;
  } else {
    startBtn.classList.add('hidden');
    fillBtn.classList.add('hidden');
    statusEl.textContent = unlimited
      ? `Menunggu host memulai permainan... (${total} pemain, tanpa batas)`
      : `Menunggu host memulai permainan... (${total}/${max} pemain)`;
  }
}

function celebrate({ big = false } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (app.celebrateCanvas) {
    app.celebrateCanvas.remove();
    app.celebrateCanvas = null;
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'celebrate-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  app.celebrateCanvas = canvas;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    app.celebrateCanvas = null;
    return;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const colors = ['#f6d996', '#e8c574', '#fff4d0', '#ffe9a8', '#9be7c4', '#8ec9ff', '#ff9db0'];

  const cx = w / 2;
  const cy = h * 0.4;
  const stars = [];
  const starCount = big ? 96 : 50;
  for (let i = 0; i < starCount; i++) {
    const angle = rand(0, Math.PI * 2);
    const speed = rand(big ? 210 : 140, big ? 640 : 430);
    stars.push({
      x: cx + rand(-24, 24),
      y: cy + rand(-18, 18),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed * 0.72 - rand(40, 160),
      size: rand(big ? 7 : 5, big ? 15 : 11),
      rot: rand(0, Math.PI * 2),
      spin: rand(-6, 6),
      color: pick(colors),
      delay: rand(0, big ? 0.3 : 0.18),
    });
  }
  const confetti = [];
  const confettiCount = big ? 150 : 70;
  for (let i = 0; i < confettiCount; i++) {
    confetti.push({
      x: rand(0, w),
      y: rand(-h * 0.6, -10),
      vx: rand(-35, 35),
      vy: rand(big ? 95 : 75, big ? 230 : 175),
      w: rand(5, 10),
      h: rand(8, 15),
      rot: rand(0, Math.PI * 2),
      spin: rand(-5, 5),
      sway: rand(0.7, 1.8),
      phase: rand(0, Math.PI * 2),
      color: pick(colors),
    });
  }

  function starPath(x, y, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? r : r * 0.42;
      const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
      const px = x + Math.cos(a) * radius;
      const py = y + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  const duration = big ? 3200 : 2100;
  const start = performance.now();
  let last = start;

  function frame(now) {
    if (!canvas.isConnected) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const t = (now - start) / 1000;
    const fade = Math.max(0, 1 - t / (duration / 1000));
    ctx.clearRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'lighter';
    for (const s of stars) {
      if (t < s.delay) continue;
      s.vy += 380 * dt;
      s.vx *= 0.992;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.spin * dt;
      ctx.globalAlpha = Math.min(1, fade * 1.6);
      ctx.fillStyle = s.color;
      starPath(s.x, s.y, s.size * (0.55 + 0.45 * fade), s.rot);
    }

    ctx.globalCompositeOperation = 'source-over';
    for (const c of confetti) {
      c.vy += 55 * dt;
      c.phase += c.sway * dt * 4;
      c.x += (c.vx + Math.sin(c.phase) * 42) * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
      if (c.y > h + 30) {
        c.y = -20;
        c.x = rand(0, w);
        c.phase = rand(0, Math.PI * 2);
      }
      ctx.globalAlpha = Math.min(1, fade * 1.9);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (now - start < duration) {
      requestAnimationFrame(frame);
    } else {
      if (app.celebrateCanvas === canvas) app.celebrateCanvas = null;
      canvas.remove();
    }
  }
  requestAnimationFrame(frame);
}

function maybeShowResults() {
  const view = app.view;
  const game = app.game;
  if (!view || !game) return;
  const key = game.resultsKey(view);
  if (!key) {
    clearResultsTimer();
    if (view.phase === 'playing' && app.modalKind === 'results') closeModal();
    return;
  }
  if (app.resultsShownKey === key) return;
  clearResultsTimer();
  app.resultsShownKey = key;
  const rawDelay = typeof game.resultsDelayMs === 'function' ? Number(game.resultsDelayMs(view)) : 0;
  const delay = Number.isFinite(rawDelay) ? Math.max(0, rawDelay) : 0;
  const reveal = () => {
    clearResultsTimer();
    if (app.game !== game || !app.view) return;
    const current = app.view;
    if (game.resultsKey(current) !== key) return;
    app.resultsShownKey = key;
    celebrate({ big: current.phase === 'gameEnd' });
    game.openResults(buildCtx());
  };
  if (delay > 0) {
    app.resultsTimer = setTimeout(() => {
      app.resultsTimer = null;
      if (app.game !== game || !app.view) return;
      if (game.resultsKey(app.view) !== key) return;
      if (isModalOpen()) {
        if (app.modalKind === 'results') return;
        app.resultsPendingKey = key;
        app.resultsShownKey = null;
        return;
      }
      reveal();
    }, delay);
    return;
  }
  reveal();
}

function openLeaveConfirm() {
  const isHost = app.role === 'host';
  openModal({
    title: 'Keluar dari Kamar?',
    subtitle: isHost
      ? 'Kamu adalah host. Jika keluar, kamar akan ditutup dan semua pemain terputus.'
      : 'Kamu bisa bergabung lagi lewat link undangan selama host masih membuka kamar.',
    narrow: true,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>
      <button type="button" class="btn btn-danger" id="btn-confirm-leave">Keluar</button>`,
    onMount(root) {
      root.querySelector('#btn-confirm-leave').addEventListener('click', leaveRoom);
    },
  });
}

function updateInviteText(code) {
  const el = $('join-invite-text');
  if (code && code.length === 4) {
    el.textContent = `Kamu diundang ke kamar ${code}. Masukkan namamu untuk bergabung.`;
  } else {
    el.textContent = 'Masukkan kode kamar dari temanmu.';
  }
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (ok) resolve();
      else reject(new Error('copy failed'));
    } catch (err) {
      reject(err);
    }
  });
}

function syncSoundButton() {
  const btn = $('btn-sound');
  if (!btn) return;
  const muted = isMuted();
  btn.textContent = muted ? '🔇' : '🔊';
  btn.setAttribute('aria-label', muted ? 'Nyalakan suara' : 'Matikan suara');
  btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  btn.title = muted ? 'Suara mati (klik untuk nyalakan)' : 'Suara aktif (klik untuk matikan)';
}

function bindEvents() {
  syncSoundButton();
  const soundBtn = $('btn-sound');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      toggleMuted();
      syncSoundButton();
    });
  }
  const savedName = localStorage.getItem(NAME_KEY) || '';
  const savedAvatar = normalizeAvatarId(localStorage.getItem(AVATAR_STORAGE_KEY)) || DEFAULT_AVATAR_ID;
  app.avatar = savedAvatar;
  renderAvatarPickers();
  document.querySelectorAll('#home-avatar-picker, #join-avatar-picker').forEach((picker) => {
    picker.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-avatar-pick]');
      if (btn) setSelectedAvatar(btn.dataset.avatarPick);
    });
  });
  $('home-name').value = savedName;
  $('join-name').value = savedName;

  $('btn-create').addEventListener('click', () => {
    const name = readName($('home-name'));
    if (!name) {
      $('home-name').focus();
      toast('Isi nama kamu dulu ya', 'error');
      return;
    }
    $('home-name').value = name;
    createRoom(name);
  });

  $('home-name').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('btn-create').click();
  });

  $('btn-show-join').addEventListener('click', () => {
    hideJoinError();
    hideJoinLoading();
    $('btn-join-submit').disabled = false;
    $('join-name').value = readName($('home-name')) || localStorage.getItem(NAME_KEY) || '';
    $('join-code').value = '';
    updateInviteText('');
    showScreen('join');
    ($('join-name').value ? $('join-code') : $('join-name')).focus();
  });

  $('btn-join-back').addEventListener('click', () => {
    cleanupConnection();
    app.role = null;
    hideJoinError();
    hideJoinLoading();
    $('btn-join-submit').disabled = false;
    try {
      history.replaceState(null, '', location.pathname);
    } catch (e) {
      void e;
    }
    showScreen('home');
  });

  $('join-code').addEventListener('input', () => {
    const input = $('join-code');
    input.value = normalizeCode(input.value);
    updateInviteText(input.value);
    hideJoinError();
  });

  $('join-name').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('btn-join-submit').click();
  });
  $('join-code').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('btn-join-submit').click();
  });

  $('btn-join-submit').addEventListener('click', () => {
    const name = readName($('join-name'));
    if (!name) {
      showJoinError('Isi nama kamu dulu.');
      $('join-name').focus();
      return;
    }
    const code = normalizeCode($('join-code').value);
    if (code.length !== 4) {
      showJoinError('Kode kamar harus 4 huruf.');
      $('join-code').focus();
      return;
    }
    $('join-name').value = name;
    localStorage.setItem(NAME_KEY, name);
    connectAsGuest(name, code);
  });

  $('btn-copy-link').addEventListener('click', () => {
    if (!app.code) return;
    const link = buildInviteLink(app.code);
    copyText(link)
      .then(() => toast('Link undangan disalin!'))
      .catch(() => toast('Gagal menyalin link. Salin manual dari kotak link.', 'error'));
  });

  $('lobby-games').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-game]');
    if (!btn || app.role !== 'host' || app.hostState) return;
    switchGame(btn.dataset.game);
  });

  $('btn-start').addEventListener('click', hostStartGame);
  $('btn-fill-bots').addEventListener('click', () => {
    const max = app.game.meta.maxPlayers;
    addBots(isUnlimitedMax(max) ? 1 : max - app.hostPlayers.length);
  });
  $('lobby-players').addEventListener('click', (event) => {
    if (app.role !== 'host') return;
    const addBtn = event.target.closest('[data-add-bot]');
    if (addBtn) {
      addBots(1);
      return;
    }
    const removeBtn = event.target.closest('[data-remove-bot]');
    if (removeBtn) {
      removeBot(removeBtn.dataset.removeBot);
      return;
    }
    const kickBtn = event.target.closest('[data-kick-player]');
    if (kickBtn) openKickConfirm(kickBtn.dataset.kickPlayer);
  });
  $('btn-lobby-leave').addEventListener('click', openLeaveConfirm);
  $('btn-leave').addEventListener('click', openLeaveConfirm);
  $('btn-players').addEventListener('click', openPlayersModal);
  $('btn-change-game').addEventListener('click', openChangeGameConfirm);
  $('btn-history').addEventListener('click', () => {
    if (app.view && app.game && typeof app.game.openHistory === 'function') app.game.openHistory(buildCtx());
  });
  $('btn-rules').addEventListener('click', () => {
    if (app.view && app.game && typeof app.game.openRules === 'function') app.game.openRules(buildCtx());
  });
  $('btn-results').addEventListener('click', () => {
    if (app.view && app.game && typeof app.game.openResults === 'function') app.game.openResults(buildCtx());
  });
  $('btn-pass').addEventListener('click', () => {
    unlockAudio();
    dispatchAction({ type: 'pass' });
  });
  $('btn-uno').addEventListener('click', () => {
    unlockAudio();
    dispatchAction({ type: 'callUno' });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isModalOpen() && app.modalDismissible) closeModal();
  });

  window.addEventListener('beforeunload', (event) => {
    if (app.role === 'host' && (app.screen === 'lobby' || app.screen === 'game')) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ensureHostConnected();
  });
}

function init() {
  bindEvents();
  const params = new URLSearchParams(location.search);
  const room = normalizeCode(params.get('room') || '');
  if (room.length === 4) {
    $('join-code').value = room;
    $('join-name').value = localStorage.getItem(NAME_KEY) || '';
    updateInviteText(room);
    showScreen('join');
    ($('join-name').value ? $('btn-join-submit') : $('join-name')).focus();
  } else {
    showScreen('home');
  }
}

init();
