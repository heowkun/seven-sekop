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
  viewForPlayer,
} from './rules.js';
import { chooseBotAction } from './bot.js';

const PREFIX = 'sevenskop-v1-';
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const NAME_KEY = 'seven-sekop:name';
const BOT_NAMES = ['Bot Andi', 'Bot Sari', 'Bot Budi', 'Bot Rina', 'Bot Joko', 'Bot Dewi'];
const BOT_DELAY_MS = 850;

const $ = (id) => document.getElementById(id);

const app = {
  screen: 'home',
  role: null,
  name: '',
  code: null,
  peer: null,
  myId: null,
  hostId: null,
  token: null,
  target: 100,
  view: null,
  lastLobby: null,
  hostState: null,
  hostPlayers: [],
  hostTokens: new Map(),
  hostConns: new Map(),
  hostConnected: new Map(),
  guestConn: null,
  guestAttempt: null,
  botTimer: null,
  lastPlayKey: null,
  handRound: null,
  actionPending: false,
  resultsShownKey: null,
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

function isRed(card) {
  const suit = card[0];
  return suit === 'H' || suit === 'D';
}

function cardInner(card) {
  return `<span class="c-rank">${rankLabel(cardRank(card))}</span><span class="c-suit">${SUIT_SYMBOLS[card[0]]}</span>`;
}

function cardText(card) {
  return `${rankLabel(cardRank(card))}${SUIT_SYMBOLS[card[0]]}`;
}

function cardInline(card) {
  return `<span class="card-inline ${isRed(card) ? 'red' : ''}">${cardText(card)}</span>`;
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
  if (app.guestAttempt) {
    app.guestAttempt.done = true;
    clearTimeout(app.guestAttempt.timer);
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

function resetRoomState() {
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  cleanupConnection();
  hideNetOverlay();
  app.role = null;
  app.code = null;
  app.myId = null;
  app.hostId = null;
  app.token = null;
  app.target = 100;
  app.view = null;
  app.lastLobby = null;
  app.hostState = null;
  app.hostPlayers = [];
  app.hostTokens = new Map();
  app.hostConns = new Map();
  app.hostConnected = new Map();
  app.lastPlayKey = null;
  app.handRound = null;
  app.actionPending = false;
  app.resultsShownKey = null;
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
  app.target = 100;
  app.hostPlayers = [{ id: 'p1', name, isHost: true, token: 'host' }];
  app.hostTokens = new Map([['host', 'p1']]);
  app.hostConns = new Map();
  app.hostConnected = new Map([['p1', true]]);
  localStorage.setItem(NAME_KEY, name);
  setCreateBusy(true);
  attemptHostPeer(0);
}

function attemptHostPeer(attempt) {
  if (app.role !== 'host') return;
  if (typeof Peer === 'undefined') {
    app.role = null;
    setCreateBusy(false);
    toast('Modul koneksi gagal dimuat. Muat ulang halaman.', 'error');
    return;
  }
  const code = generateCode();
  const peerId = PREFIX + code;
  let peer;
  try {
    peer = new Peer(peerId, { debug: 1 });
  } catch (err) {
    app.role = null;
    setCreateBusy(false);
    toast('Gagal membuat koneksi: ' + (err.message || 'error'), 'error');
    return;
  }
  app.peer = peer;
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    if (app.peer === peer) {
      cleanupConnection();
      app.role = null;
      setCreateBusy(false);
      toast('Server koneksi tidak merespons. Coba lagi.', 'error');
      showScreen('home');
    }
  }, 12000);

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
    app.code = code;
    app.hostId = 'p1';
    app.myId = 'p1';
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
    setCreateBusy(false);
    showScreen('lobby');
    broadcastLobby();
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
    app.role = null;
    setCreateBusy(false);
    toast('Gagal membuat kamar: ' + ((err && (err.type || err.message)) || 'error'), 'error');
    showScreen('home');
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
    target: app.target,
    players: app.hostPlayers.map((p) => ({
      id: p.id,
      name: p.name,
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

function addBots(count = 1) {
  if (app.role !== 'host' || app.hostState) return;
  let added = 0;
  while (added < count && app.hostPlayers.length < 4) {
    const id = nextPlayerId();
    const used = new Set(app.hostPlayers.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) || 'Bot ' + id.slice(1);
    app.hostPlayers.push({ id, name, isHost: false, isBot: true, token: null });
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

function isBotId(playerId) {
  return !!(app.hostPlayers.find((p) => p.id === playerId && p.isBot) || (app.hostState && app.hostState.players.find((p) => p.id === playerId && p.isBot)));
}

function scheduleBotTurn() {
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (app.role !== 'host' || !app.hostState) return;
  const state = app.hostState;
  if (state.phase !== 'playing' || !state.turn || !isBotId(state.turn)) return;
  const botId = state.turn;
  app.botTimer = setTimeout(() => {
    app.botTimer = null;
    if (app.role !== 'host' || app.hostState !== state) return;
    if (state.phase !== 'playing' || state.turn !== botId) return;
    const action = chooseBotAction(state, botId);
    if (!action) return;
    handleAction(botId, action);
  }, BOT_DELAY_MS);
}

function broadcastState() {
  if (app.role !== 'host' || !app.hostState) return;
  const state = app.hostState;
  const connected = connectedMap();
  for (const [pid, conn] of app.hostConns.entries()) {
    const view = viewForPlayer(state, pid, { connected, extra: { code: app.code, hostId: app.hostId } });
    sendTo(conn, { type: 'state', view });
  }
  app.view = viewForPlayer(state, app.myId, { connected, extra: { code: app.code, hostId: app.hostId } });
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
    handleJoin(conn, msg.name, msg.token);
  } else if (msg.type === 'action') {
    if (conn.__playerId) handleAction(conn.__playerId, msg.action);
  }
}

function handleJoin(conn, rawName, rawToken) {
  if (app.role !== 'host') return;
  const name = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 16);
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
      if (lobbyPlayer) lobbyPlayer.name = name;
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
  if (app.hostPlayers.length >= 4) {
    sendTo(conn, { type: 'error', message: 'Kamar sudah penuh (maksimal 4 pemain).' });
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
  app.hostPlayers.push({ id, name, isHost: false, isBot: false, token });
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
  if (action.type === 'play') {
    result = playCard(state, playerId, String(action.card || ''), action.aceSide === 'high' || action.aceSide === 'low' ? action.aceSide : null);
  } else if (action.type === 'discard') {
    result = discardCard(state, playerId, String(action.card || ''));
  } else if (action.type === 'pass') {
    result = passTurn(state, playerId);
  } else if (action.type === 'nextRound') {
    if (playerId !== app.hostId || state.phase !== 'roundEnd') return;
    result = startNextRound(state);
  } else if (action.type === 'reset') {
    if (playerId !== app.hostId || state.phase !== 'gameEnd') return;
    result = resetMatch(state);
  } else {
    return;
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
  scheduleBotTurn();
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

function showJoinLoading() {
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
  showJoinLoading();
  $('btn-join-submit').disabled = true;
  hideJoinError();
  if (typeof Peer === 'undefined') {
    app.role = null;
    $('btn-join-submit').disabled = false;
    showJoinError('Modul koneksi gagal dimuat. Muat ulang halaman.');
    return;
  }
  let peer;
  try {
    peer = new Peer('g-' + randomId(12), { debug: 1 });
  } catch (err) {
    app.role = null;
    $('btn-join-submit').disabled = false;
    showJoinError('Gagal memulai koneksi: ' + (err.message || 'error'));
    return;
  }
  const attempt = { done: false, accepted: false, timer: null, peer };
  app.guestAttempt = attempt;
  app.peer = peer;

  const fail = (message) => {
    if (attempt.done) return;
    attempt.done = true;
    clearTimeout(attempt.timer);
    cleanupConnection();
    app.role = null;
    $('btn-join-submit').disabled = false;
    hideJoinLoading();
    if (app.screen === 'join') showJoinError(message);
    else toast(message, 'error');
  };

  attempt.timer = setTimeout(() => fail('Waktu habis. Pastikan host masih membuka kamar dan kode benar.'), 15000);

  peer.on('open', () => {
    if (app.guestAttempt !== attempt || app.peer !== peer) return;
    let conn;
    try {
      conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    } catch (err) {
      fail('Gagal terhubung ke kamar.');
      return;
    }
    attempt.conn = conn;
    app.guestConn = conn;
    conn.on('open', () => {
      if (app.guestAttempt !== attempt) {
        try {
          conn.close();
        } catch (e) {
          void e;
        }
        return;
      }
      conn.send({ type: 'join', name, token: app.token });
    });
    conn.on('data', (msg) => {
      if (app.guestAttempt !== attempt) return;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'error' && !attempt.accepted) {
        fail(msg.message || 'Tidak bisa bergabung ke kamar.');
        return;
      }
      if (!attempt.accepted && (msg.type === 'welcome' || msg.type === 'lobby' || msg.type === 'state')) {
        attempt.accepted = true;
        attempt.done = true;
        clearTimeout(attempt.timer);
        hideJoinLoading();
        hideJoinError();
        $('btn-join-submit').disabled = false;
      }
      onHostMessage(msg);
    });
    conn.on('close', () => {
      if (app.guestAttempt !== attempt) return;
      if (!attempt.accepted) {
        fail('Koneksi ke kamar ditutup. Mungkin kamar penuh atau permainan sudah mulai.');
        return;
      }
      showNetOverlay('Koneksi Terputus', 'Host menutup kamar atau koneksi internet terputus.');
    });
    conn.on('error', () => {
      if (app.guestAttempt === attempt && !attempt.accepted) fail('Gagal terhubung ke host.');
    });
  });

  peer.on('error', (err) => {
    if (app.guestAttempt !== attempt) return;
    if (attempt.accepted) {
      if (err && err.type === 'network') toast('Koneksi ke server terganggu...', 'error');
      return;
    }
    if (err && err.type === 'peer-unavailable') fail('Kamar tidak ditemukan. Pastikan kode benar dan host masih membuka game.');
    else fail('Koneksi gagal: ' + ((err && (err.message || err.type)) || 'tidak diketahui'));
  });

  peer.on('disconnected', () => {
    if (app.peer === peer && !attempt.done) {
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
    app.lastLobby = msg.lobby;
    app.code = msg.lobby.code;
    app.hostId = msg.lobby.hostId;
    showScreen('lobby');
    renderLobby();
  } else if (msg.type === 'state') {
    app.view = msg.view;
    if (msg.view.code) app.code = msg.view.code;
    if (msg.view.hostId) app.hostId = msg.view.hostId;
    app.lastLobby = null;
    showScreen('game');
    renderGame();
    maybeShowResults();
  } else if (msg.type === 'error') {
    toast(msg.message || 'Terjadi kesalahan', 'error');
  }
}

function hostStartGame() {
  if (app.role !== 'host' || app.hostState) return;
  if (app.hostPlayers.length < 2) {
    toast('Butuh minimal 2 pemain untuk mulai', 'error');
    return;
  }
  const target = clampTarget(app.target);
  app.target = target;
  const players = app.hostPlayers.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot }));
  try {
    app.hostState = createMatch(players, target);
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  app.resultsShownKey = null;
  broadcastState();
  scheduleBotTurn();
}

function clampTarget(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = 100;
  n = Math.round(n);
  if (n < 50) n = 50;
  if (n > 1000) n = 1000;
  return n;
}

function renderLobby() {
  const lobby = app.lastLobby;
  if (app.screen !== 'lobby' || !lobby) return;
  $('lobby-code').textContent = lobby.code;
  const link = buildInviteLink(lobby.code);
  $('lobby-link-text').textContent = link;
  $('btn-share-wa').href = 'https://wa.me/?text=' + encodeURIComponent(`Ayo main Seven Sekop! Gabung ke kamarku lewat link ini: ${link}`);

  const isHost = app.role === 'host';
  const total = lobby.players.length;
  $('lobby-count').textContent = `${total}/4`;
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
    const removeBtn = isHost && p.isBot ? `<button type="button" class="bot-remove" data-remove-bot="${p.id}">Hapus</button>` : '';
    container.insertAdjacentHTML(
      'beforeend',
      `<div class="lobby-player ${p.connected ? '' : 'offline'}">
        <span class="${avatarClass(index)}">${escapeHtml(initialOf(p.name))}</span>
        <div class="lobby-player-info">
          <span class="lobby-player-name">${escapeHtml(p.name)}${tags.join('')}</span>
          <span class="lobby-player-role">${status}</span>
        </div>
        ${removeBtn}
      </div>`
    );
  });
  for (let i = total; i < 4; i++) {
    if (isHost) {
      container.insertAdjacentHTML('beforeend', '<button type="button" class="lobby-player empty add-bot-slot" data-add-bot="1">+ Tambah Bot</button>');
    } else {
      container.insertAdjacentHTML('beforeend', '<div class="lobby-player empty">+ Menunggu pemain...</div>');
    }
  }

  const targetInput = $('lobby-target');
  targetInput.disabled = !isHost;
  if (document.activeElement !== targetInput) targetInput.value = lobby.target;
  document.querySelectorAll('#lobby-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === Number(lobby.target));
  });

  const startBtn = $('btn-start');
  const fillBtn = $('btn-fill-bots');
  const statusEl = $('lobby-status');
  const missing = 4 - total;
  if (isHost) {
    startBtn.classList.remove('hidden');
    startBtn.disabled = total < 2;
    fillBtn.classList.toggle('hidden', missing <= 0);
    fillBtn.disabled = missing <= 0;
    fillBtn.textContent = `Isi ${missing} Bot`;
    if (total < 2) statusEl.textContent = 'Butuh minimal 2 pemain. Tambah bot atau bagikan link undangan ke temanmu.';
    else if (total < 4) statusEl.textContent = `${total} pemain siap. Kamu bisa mulai sekarang, tambah bot, atau tunggu teman bergabung.`;
    else statusEl.textContent = 'Kamar penuh (4 pemain). Siap dimulai!';
  } else {
    startBtn.classList.add('hidden');
    fillBtn.classList.add('hidden');
    statusEl.textContent = `Menunggu host memulai permainan... (${total}/4 pemain)`;
  }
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

function renderTable(view, justPlayedCard = null) {
  const container = $('table-rows');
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
        const played = !item.ghost && justPlayedCard === suit + rankLabel(item.rank);
        return `<div class="card mini ${red ? 'red' : ''} ${item.ghost ? 'ghost' : ''} ${played ? 'just-played' : ''}" title="${rankText}${suitSymbol}">
          <span class="c-rank">${rankText}</span><span class="c-suit">${suitSymbol}</span>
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

function opponentHtml(player, seatIndex, isTurn) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  return `<div class="opponent ${isTurn ? 'turn' : ''} ${player.connected === false ? 'offline' : ''}">
    <span class="${avatarClass(seatIndex)}">${escapeHtml(initialOf(player.name))}</span>
    <div class="opp-info">
      <span class="opp-name">${escapeHtml(player.name)}${tags.join('')}</span>
      <span class="opp-stats">${player.cardCount} kartu · ${player.deadCount} mati${player.connected === false ? ' · offline' : ''}</span>
    </div>
    <div class="score-badge" title="Total skor terbakar">${player.score}</div>
  </div>`;
}

function renderGame() {
  const view = app.view;
  if (!view) return;
  $('chip-room').innerHTML = `Kamar <b>${escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Target <b>${view.target}</b>`;
  if (view.aceMode === 'high') $('chip-ace').innerHTML = 'As <b>↑ 15</b>';
  else if (view.aceMode === 'low') $('chip-ace').innerHTML = 'As <b>↓ 1</b>';
  else $('chip-ace').innerHTML = 'As <b>?</b>';

  const hasResults = !!(view.lastRound && (view.phase === 'roundEnd' || view.phase === 'gameEnd'));
  $('btn-results').classList.toggle('hidden', !hasResults);

  const myIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[myIndex] || { id: view.myId, name: app.name, cardCount: 0, deadCount: 0, score: 0, connected: true };
  const opponents = view.players.filter((p) => p.id !== view.myId);
  $('opponents').innerHTML = opponents
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view.turn === p.id))
    .join('');

  const playEntries = view.log.filter((entry) => entry.type === 'play');
  const lastPlay = playEntries.length ? playEntries[playEntries.length - 1] : null;
  const playKey = lastPlay ? `${view.round}:${lastPlay.playerId}:${lastPlay.card}` : null;
  const justPlayedCard = playKey && playKey !== app.lastPlayKey ? lastPlay.card : null;
  app.lastPlayKey = playKey;
  renderTable(view, justPlayedCard);

  const myTurn = view.phase === 'playing' && view.turn === view.myId;
  const turnPlayer = view.players.find((p) => p.id === view.turn);
  $('me-zone').classList.toggle('my-turn', myTurn);
  $('me-avatar').textContent = initialOf(me.name);
  $('me-avatar').className = avatarClass(myIndex < 0 ? 0 : myIndex);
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
  const newDeal = app.handRound !== view.round;
  app.handRound = view.round;
  handEl.classList.toggle('deal-in', newDeal);
  if (!view.hand.length) {
    handEl.innerHTML = '<div class="hand-empty">Tidak ada kartu di tangan.</div>';
  } else {
    handEl.innerHTML = view.hand
      .map((card, index) => {
        const isPlayable = playMap.has(card);
        const isKillable = discardMode && discardSet.has(card);
        const cls = ['card', 'hand-card', isRed(card) ? 'red' : '', isPlayable ? 'playable' : isKillable ? 'killable' : 'dim'].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-card="${card}" style="--i:${index}" aria-label="Kartu ${cardText(card)}">${cardInner(card)}</button>`;
      })
      .join('');
  }
  handEl.querySelectorAll('.hand-card').forEach((btn) => {
    btn.addEventListener('click', () => onHandCardClick(btn.dataset.card, playMap, discardSet, discardMode, btn));
  });
}

function dispatchWithCardAnimation(button, action) {
  if (app.actionPending) return;
  app.actionPending = true;
  if (button) {
    button.classList.add('playing');
    button.disabled = true;
  }
  window.setTimeout(() => {
    app.actionPending = false;
    dispatchAction(action);
  }, 160);
}

function onHandCardClick(card, playMap, discardSet, discardMode, button) {
  const view = app.view;
  if (!view || view.phase !== 'playing') return;
  if (view.turn !== view.myId) {
    toast('Bukan giliranmu');
    return;
  }
  const options = playMap.get(card);
  if (options && options.length > 0) {
    if (options.length === 1) {
      dispatchWithCardAnimation(button, { type: 'play', card, aceSide: options[0].aceSide });
    } else {
      openAceChoice(card, options, button);
    }
    return;
  }
  if (discardMode && discardSet.has(card)) {
    openDiscardConfirm(card, button);
    return;
  }
  const rank = cardRank(card);
  if (rank === 6 || rank === 8) toast('Kartu 6 dan 8 tidak boleh dibuang mati', 'error');
  else toast('Kartu ini belum bisa dimainkan sekarang');
}

function openAceChoice(card, options, button) {
  const buttons = options
    .map((opt) => {
      const side = opt.aceSide;
      const label = side === 'high' ? 'Letakkan di atas (setelah K)' : 'Letakkan di bawah (setelah 2)';
      const value = side === 'high' ? 'Nilai mati 15' : 'Nilai mati 1';
      return `<button type="button" class="ace-btn" data-side="${side}"><span>${label}</span><b>${value}</b></button>`;
    })
    .join('');
  openModal({
    title: `Pilih Posisi ${cardInline(card)}`,
    subtitle: 'Posisi As pertama akan mengunci semua As berikutnya sampai kartu habis.',
    narrow: true,
    bodyHtml: `<div class="ace-choice">${buttons}</div>`,
    footerHtml: '<button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>',
    onMount(root) {
      root.querySelectorAll('.ace-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const side = btn.dataset.side;
          closeModal();
          dispatchWithCardAnimation(button, { type: 'play', card, aceSide: side });
        });
      });
    },
  });
}

function openDiscardConfirm(card, button) {
  openModal({
    title: 'Buang Kartu Mati?',
    subtitle: `Kartu ${cardInline(card)} akan dibuang tertutup. Nilainya dihitung di akhir putaran dan tidak bisa dilihat lagi.`,
    narrow: true,
    bodyHtml: `<div style="display:flex;justify-content:center;padding:8px 0 2px"><div class="card hand-card ${isRed(card) ? 'red' : ''}" style="cursor:default;transform:none">${cardInner(card)}</div></div>`,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Batal</button>
      <button type="button" class="btn btn-danger" id="btn-confirm-discard">Ya, Buang Mati</button>`,
    onMount(root) {
      root.querySelector('#btn-confirm-discard').addEventListener('click', () => {
        closeModal();
        dispatchWithCardAnimation(button, { type: 'discard', card });
      });
    },
  });
}

function logEntryHtml(entry, players) {
  const nameOf = (id) => {
    const p = players.find((x) => x.id === id);
    return p ? escapeHtml(p.name) : 'Pemain';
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

function openHistoryModal() {
  const view = app.view;
  if (!view) return;
  const items = view.log
    .slice()
    .reverse()
    .map((entry) => logEntryHtml(entry, view.players))
    .filter(Boolean);
  const bodyHtml = items.length
    ? `<ul class="result-list">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
    : '<p class="hint">Belum ada riwayat.</p>';
  openModal({
    title: 'Riwayat Permainan',
    subtitle: `Kamar ${escapeHtml(app.code || '')} · Putaran ${view.round}`,
    bodyHtml,
  });
}

function rulesListHtml() {
  return `<ul class="rules-modal-list">
    <li><strong>Tujuan:</strong> buang semua kartu, tapi jangan sampai total kartu matimu paling banyak.</li>
    <li>52 kartu dibagi rata ke 2–4 pemain. Pemegang <strong>7♠</strong> otomatis membuka meja.</li>
    <li>Sambungkan kartu ke deret meja: <strong>6→5→4→3→2</strong> atau <strong>8→9→10→J→Q→K→A</strong>, atau buka suit baru dengan <strong>7</strong>.</li>
    <li><strong>Wajib main kalau bisa.</strong> Kartu 7 selalu dikeluarkan lebih dulu sebelum membuang kartu mati.</li>
    <li>Kalau tidak ada kartu yang bisa dimainkan, buang 1 kartu tertutup sebagai kartu mati. <strong>Kartu 6 dan 8 tidak boleh</strong> dibuang mati, kecuali suitnya sudah ditutup oleh As.</li>
    <li>Kartu mati tertutup untuk semua pemain, termasuk pemiliknya, dan baru dibuka di akhir putaran.</li>
    <li>Nilai mati: 2–10 = angka, J = 11, Q = 12, K = 13. <strong>As</strong> setelah K = 15, setelah 2 = 1. As pertama yang dimainkan menutup <strong>seluruh suit itu</strong>: semua kartu suit tersebut yang belum ada di meja menjadi mati, dan semua As berikutnya mengikuti sisi yang sama.</li>
    <li>Tiap putaran, nilai kartu mati ditambahkan ke total skor. Pemain yang totalnya mencapai target dinyatakan <strong>terbakar</strong> dan kalah; total terendah menang.</li>
  </ul>`;
}

function openRulesModal() {
  openModal({
    title: 'Cara Bermain Seven Sekop',
    subtitle: 'Aturan singkat yang dipakai di meja ini.',
    bodyHtml: rulesListHtml(),
  });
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

function openResultsModal() {
  const view = app.view;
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
    ? `${escapeHtml(burnedNames.join(' & ') || 'Ada pemain')} terbakar! ${escapeHtml(winnerNames.join(' & '))} menang dengan total terendah.`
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
          <span class="${avatarClass(players.findIndex((x) => x.id === p.id))}">${escapeHtml(initialOf(p.name))}</span>
          <div class="result-name">${escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead">${deadHtml}</div>
        <div class="result-points">
          <span class="delta">+${lr.roundPoints[p.id] ?? 0} putaran ini</span>
          <span class="total">${lr.totals[p.id] ?? p.score}</span>
        </div>
      </div>`;
    })
    .join('');
  const isHost = app.role === 'host';
  const primaryLabel = gameEnd ? 'Main Lagi (Reset Skor)' : 'Putaran Berikutnya';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Meja</button>
    ${isHost ? `<button type="button" class="btn btn-primary" id="btn-next-round">${primaryLabel}</button>` : '<span class="hint" style="align-self:center">Menunggu host melanjutkan...</span>'}`;
  openModal({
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
          closeModal();
          app.resultsShownKey = null;
          dispatchAction({ type: gameEnd ? 'reset' : 'nextRound' });
        });
      }
    },
  });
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
  if (!view) return;
  if (view.phase === 'playing') {
    if (app.modalKind === 'results') closeModal();
    return;
  }
  if (!view.lastRound) return;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return;
  const key = `${view.round}:${view.phase}:${view.lastRound.round}`;
  if (app.resultsShownKey === key) return;
  app.resultsShownKey = key;
  celebrate({ big: view.phase === 'gameEnd' });
  openResultsModal();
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

function bindEvents() {
  const savedName = localStorage.getItem(NAME_KEY) || '';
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

  $('lobby-target').addEventListener('input', () => {
    if (app.role !== 'host') return;
    const value = Number($('lobby-target').value);
    if (Number.isFinite(value) && value >= 50 && value <= 1000) {
      app.target = value;
      document.querySelectorAll('#lobby-presets button').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.target) === value);
      });
    }
  });

  $('lobby-target').addEventListener('change', () => {
    if (app.role !== 'host') return;
    app.target = clampTarget($('lobby-target').value);
    $('lobby-target').value = app.target;
    broadcastLobby();
  });

  document.querySelectorAll('#lobby-presets button').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (app.role !== 'host') return;
      app.target = clampTarget(btn.dataset.target);
      $('lobby-target').value = app.target;
      broadcastLobby();
    });
  });

  $('btn-start').addEventListener('click', hostStartGame);
  $('btn-fill-bots').addEventListener('click', () => addBots(4 - app.hostPlayers.length));
  $('lobby-players').addEventListener('click', (event) => {
    if (app.role !== 'host') return;
    const addBtn = event.target.closest('[data-add-bot]');
    if (addBtn) {
      addBots(1);
      return;
    }
    const removeBtn = event.target.closest('[data-remove-bot]');
    if (removeBtn) removeBot(removeBtn.dataset.removeBot);
  });
  $('btn-lobby-leave').addEventListener('click', openLeaveConfirm);
  $('btn-leave').addEventListener('click', openLeaveConfirm);
  $('btn-history').addEventListener('click', openHistoryModal);
  $('btn-rules').addEventListener('click', openRulesModal);
  $('btn-results').addEventListener('click', openResultsModal);
  $('btn-pass').addEventListener('click', () => dispatchAction({ type: 'pass' }));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isModalOpen() && app.modalDismissible) closeModal();
  });

  window.addEventListener('beforeunload', (event) => {
    if (app.role === 'host' && (app.screen === 'lobby' || app.screen === 'game')) {
      event.preventDefault();
      event.returnValue = '';
    }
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
