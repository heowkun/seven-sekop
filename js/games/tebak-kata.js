import {
  DURATIONS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  clampDuration,
  clampTarget,
  normalizeSettings as normalizeTebakKataSettings,
  createTebakKataMatch,
  startNextTebakKataRound,
  resetTebakKataMatch,
  submitGuess,
  timeoutRound,
  tebakKataViewForPlayer,
} from '../tebak-kata-rules.js';
import { chooseTebakKataBotAction } from '../tebak-kata-bot.js';
import {
  unlockAudio,
  playCardDrawSound,
  playCardPlaySound,
  playPassSound,
  playTrickWinSound,
} from '../sound.js';

export const meta = {
  id: 'tebak-kata',
  title: 'Tebak Kata',
  tagline: 'Acak huruf, rebutan menjawab · 2–6 pemain, bisa lawan bot',
  icon: '🔤',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
};

const viewState = {
  lastRoundSeen: null,
  lastLogLength: null,
  deadlineLocal: 0,
  durationMs: 45000,
  tickTimer: null,
  formKey: null,
};

function stopTicking() {
  if (viewState.tickTimer) {
    clearInterval(viewState.tickTimer);
    viewState.tickTimer = null;
  }
}

export function resetViewState() {
  stopTicking();
  viewState.lastRoundSeen = null;
  viewState.lastLogLength = null;
  viewState.deadlineLocal = 0;
  viewState.durationMs = 45000;
  viewState.formKey = null;
}

export function defaultSettings() {
  return { target: 300, duration: 45 };
}

export function normalizeSettings(raw) {
  return normalizeTebakKataSettings(raw);
}

export function renderSettings(container, { settings, isHost, onChange }) {
  if (container.dataset.game !== meta.id) {
    container.dataset.game = meta.id;
    container.innerHTML = `
      <h3 class="section-title">Target Skor</h3>
      <div class="target-row">
        <input id="tk-target" type="number" min="50" max="1000" step="10" value="300" class="input target-input">
        <div class="preset-row" id="tk-target-presets">
          <button type="button" data-target="100">100</button>
          <button type="button" data-target="200">200</button>
          <button type="button" data-target="300">300</button>
          <button type="button" data-target="500">500</button>
        </div>
      </div>
      <h3 class="section-title">Waktu per Putaran</h3>
      <div class="preset-row" id="tk-duration-presets">
        <button type="button" data-duration="30">30 dtk</button>
        <button type="button" data-duration="45">45 dtk</button>
        <button type="button" data-duration="60">60 dtk</button>
      </div>
      <p class="hint">Huruf kata rahasia diacak — semua pemain berebut mengetik jawaban yang benar. Yang pertama benar mendapat 10 poin per huruf. Salah tebak = terkunci &amp; skor -10. Pemain pertama mencapai target skor menang!</p>`;
    const input = container.querySelector('#tk-target');
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) onChange({ target: value }, { live: true });
    });
    input.addEventListener('change', () => {
      const target = clampTarget(input.value);
      input.value = target;
      onChange({ target }, { live: false });
    });
    container.querySelectorAll('#tk-target-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ target: clampTarget(btn.dataset.target) }, { live: false }));
    });
    container.querySelectorAll('#tk-duration-presets button').forEach((btn) => {
      btn.addEventListener('click', () => onChange({ duration: clampDuration(btn.dataset.duration) }, { live: false }));
    });
  }
  const norm = normalizeTebakKataSettings(settings);
  const input = container.querySelector('#tk-target');
  input.disabled = !isHost;
  if (document.activeElement !== input) input.value = norm.target;
  container.querySelectorAll('#tk-target-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.target) === norm.target);
  });
  container.querySelectorAll('#tk-duration-presets button').forEach((btn) => {
    btn.disabled = !isHost;
    btn.classList.toggle('active', Number(btn.dataset.duration) === norm.duration);
  });
}

export function createState(players, settings, rng = Math.random) {
  return createTebakKataMatch(players, normalizeTebakKataSettings(settings), rng);
}

export function nextRound(state, rng = Math.random) {
  return startNextTebakKataRound(state, rng);
}

export function reset(state, rng = Math.random) {
  return resetTebakKataMatch(state, rng);
}

export function handleAction(state, playerId, action) {
  if (!action || typeof action !== 'object') return { ok: false, error: 'Aksi tidak valid' };
  if (action.type === 'guess') return submitGuess(state, playerId, action.text);
  if (action.type === 'timeout') return timeoutRound(state);
  return { ok: false, error: 'Aksi tidak dikenal' };
}

export function botAction(state, playerId) {
  return chooseTebakKataBotAction(state, playerId);
}

function pendingBots(state) {
  if (!state || state.phase !== 'playing' || !state.botPlans) return [];
  const out = [];
  for (const p of state.players) {
    if (!p.isBot) continue;
    if ((state.roundStatus[p.id] || 'active') !== 'active') continue;
    const at = state.botPlans[p.id];
    if (!Number.isFinite(at)) continue;
    out.push({ id: p.id, at });
  }
  return out;
}

export function nextBotTurn(state, isBot) {
  const pending = pendingBots(state).filter((b) => !isBot || isBot(b.id));
  if (!pending.length) return null;
  let best = pending[0];
  for (const item of pending) {
    if (item.at < best.at) best = item;
  }
  return best.id;
}

export function botDelayMs(state) {
  if (!state || state.phase !== 'playing') return 850;
  const pending = pendingBots(state);
  if (!pending.length) return 850;
  let soonest = Infinity;
  for (const item of pending) {
    if (item.at < soonest) soonest = item.at;
  }
  return Math.max(0, Math.min(soonest - Date.now(), 2147483000));
}

export function nextTimer(state) {
  if (!state || state.phase !== 'playing') return null;
  return { ms: Math.max(0, state.deadline - Date.now()), action: { type: 'timeout' } };
}

export function viewForPlayer(state, playerId, metaInfo) {
  return tebakKataViewForPlayer(state, playerId, metaInfo);
}

export function resultsKey(view) {
  if (!view || !view.lastRound) return null;
  if (view.phase !== 'roundEnd' && view.phase !== 'gameEnd') return null;
  return `tebak-kata:${view.round}:${view.phase}:${view.lastRound.round}`;
}

function opponentHtml(player, seatIndex, view, ctx) {
  const tags = [];
  if (player.isBot) tags.push('<span class="tag-bot">Bot</span>');
  else if (seatIndex === 0) tags.push('<span class="tag-host">Host</span>');
  let status = `Skor ${player.score}`;
  let cls = '';
  if (view.phase === 'playing') {
    if (player.status === 'wrong') {
      status += ' · Salah, terkunci';
      cls = ' tk-wrong';
    } else if (player.status === 'correct') {
      status += ' · Benar!';
    } else {
      status += ' · Mencari jawaban...';
      cls = ' tk-thinking';
    }
  } else if (view.lastRound && view.lastRound.winnerId === player.id) {
    status += ' · Benar!';
  }
  return `<div class="opponent${cls} ${player.connected === false ? 'offline' : ''}">
    <span class="${ctx.avatarClass(seatIndex)}">${ctx.escapeHtml(ctx.initialOf(player.name))}</span>
    <div class="opp-info">
      <span class="opp-name">${ctx.escapeHtml(player.name)}${tags.join('')}</span>
      <span class="opp-stats">${status}${player.connected === false ? ' · offline' : ''}</span>
    </div>
    <div class="score-badge" title="Total skor">${player.score}</div>
  </div>`;
}

function tickClock() {
  const msLeft = Math.max(0, viewState.deadlineLocal - Date.now());
  const secs = Math.ceil(msLeft / 1000);
  const timeEl = document.getElementById('tk-time');
  const fillEl = document.getElementById('tk-timer-fill');
  const wrapEl = document.querySelector('.tk-timer');
  if (timeEl) timeEl.textContent = String(secs);
  if (fillEl) fillEl.style.width = `${Math.max(0, Math.min(100, (msLeft / viewState.durationMs) * 100))}%`;
  if (wrapEl) wrapEl.classList.toggle('urgent', msLeft <= 10000);
  if (msLeft <= 0) stopTicking();
}

function renderStageHtml(view, ctx) {
  const revealed = view.phase !== 'playing';
  const letters = revealed && view.word ? view.word : (view.scrambled || '');
  const tiles = letters
    .split('')
    .map((ch, i) => `<span class="tk-tile ${revealed ? 'reveal' : ''}" style="--i:${i}">${ctx.escapeHtml(ch)}</span>`)
    .join('');
  const points = view.wordLength * 10;
  const secs = Math.max(0, Math.ceil((view.endsInMs || 0) / 1000));
  const pct = view.phase === 'playing' && view.durationMs
    ? Math.max(0, Math.min(100, ((view.endsInMs || 0) / view.durationMs) * 100))
    : 0;

  let statusText = '';
  let statusClass = '';
  if (view.phase === 'playing') {
    if (view.myStatus === 'wrong') {
      statusText = 'Kamu salah tebak — terkunci sampai putaran selesai.';
      statusClass = ' danger';
    } else {
      statusText = 'Rebutan! Ketik jawaban lalu tekan <b>Enter</b> atau tombol <b>Jawab</b>.';
    }
  } else if (view.lastRound) {
    const lr = view.lastRound;
    const winner = view.players.find((p) => p.id === lr.winnerId);
    if (lr.reason === 'solved') {
      statusText = `<b>${ctx.escapeHtml(winner ? winner.name : 'Pemain')}</b> menjawab benar! +${lr.points} poin`;
    } else if (lr.reason === 'locked') {
      statusText = 'Semua pemain salah tebak — jawaban dibuka.';
    } else {
      statusText = 'Waktu habis — jawaban dibuka.';
    }
  }

  return `<div class="tk-stage">
    <div class="tk-topbar">
      <span class="tk-pill">Kategori: <b>${ctx.escapeHtml(view.clue || '-')}</b></span>
      <span class="tk-pill">${view.wordLength} huruf</span>
      <span class="tk-pill">${points} poin</span>
    </div>
    <div class="tk-board">
      <div class="tk-tiles" aria-label="${revealed ? 'Jawaban' : 'Huruf acak'}: ${ctx.escapeHtml(letters.split('').join(' '))}">${tiles}</div>
      <div class="tk-timer ${secs <= 10 && view.phase === 'playing' ? 'urgent' : ''}">
        <div class="tk-timer-bar"><i id="tk-timer-fill" style="width:${pct}%"></i></div>
        <span class="tk-timer-text"><b id="tk-time">${secs}</b> dtk</span>
      </div>
      <div class="tk-status${statusClass}">${statusText}</div>
    </div>
  </div>`;
}

export function render(ctx) {
  const { view, app, $ } = ctx;
  const meIndex = view.players.findIndex((p) => p.id === view.myId);
  const me = view.players[meIndex] || { id: view.myId, name: app.name, score: 0, roundsWon: 0, connected: true };

  $('chip-room').innerHTML = `Kamar <b>${ctx.escapeHtml(app.code || '-')}</b>`;
  $('chip-round').innerHTML = `Putaran <b>${view.round}</b>`;
  $('chip-target').innerHTML = `Target <b>${view.target}</b>`;
  $('chip-ace').innerHTML = `Kategori <b>${ctx.escapeHtml(view.clue || '-')}</b>`;

  $('opponents').innerHTML = view.players
    .filter((p) => p.id !== view.myId)
    .map((p) => opponentHtml(p, view.players.findIndex((x) => x.id === p.id), view, ctx))
    .join('');

  if (viewState.lastRoundSeen !== null && viewState.lastRoundSeen !== view.round && view.phase === 'playing') {
    playCardDrawSound(1);
  } else if (viewState.lastLogLength !== null && view.log.length > viewState.lastLogLength) {
    const fresh = view.log.slice(viewState.lastLogLength);
    if (view.phase === 'playing') {
      for (const entry of fresh) {
        if (entry.type === 'wrong') playPassSound();
      }
    } else {
      for (const entry of fresh) {
        if (entry.type !== 'roundEnd') continue;
        if (entry.reason === 'solved') playTrickWinSound();
        else playPassSound();
      }
    }
  }
  viewState.lastRoundSeen = view.round;
  viewState.lastLogLength = view.log.length;

  $('table-rows').innerHTML = renderStageHtml(view, ctx);

  const canGuess = view.phase === 'playing' && view.myStatus !== 'wrong';
  $('me-zone').classList.toggle('my-turn', canGuess);
  $('me-avatar').textContent = ctx.initialOf(me.name);
  $('me-avatar').className = ctx.avatarClass(meIndex < 0 ? 0 : meIndex);
  $('me-name').textContent = me.name;
  const roleTag = meIndex === 0 ? 'Host · ' : '';
  const connTag = me.connected === false ? ' · terputus' : '';
  $('me-sub').textContent = `${roleTag}Skor ${me.score} · Benar ${me.roundsWon}×${connTag}`;

  const hint = $('action-hint');
  hint.className = 'action-hint';
  if (view.phase === 'gameEnd') {
    hint.textContent = 'Permainan selesai — lihat hasil';
  } else if (view.phase === 'roundEnd') {
    hint.textContent = 'Putaran selesai — lihat hasil';
  } else if (view.myStatus === 'wrong') {
    hint.textContent = 'Jawabanmu salah — terkunci sampai putaran selesai';
    hint.classList.add('danger');
  } else {
    hint.textContent = `Ketik jawabanmu (${view.wordLength} huruf, kategori ${view.clue}) lalu tekan Enter / Jawab`;
    hint.classList.add('active');
  }

  const passBtn = $('btn-pass');
  if (passBtn) passBtn.classList.add('hidden');

  const handEl = $('hand');
  const formKey = `${view.round}:${view.phase}`;
  if (viewState.formKey !== formKey || !handEl.querySelector('#tk-answer')) {
    viewState.formKey = formKey;
    handEl.innerHTML = `<form id="tk-form" class="tk-form" autocomplete="off">
      <input id="tk-answer" class="input tk-input" type="text" maxlength="16" placeholder="Ketik jawaban..." aria-label="Jawabanmu" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send">
      <button type="submit" id="tk-submit" class="btn btn-primary tk-submit">Jawab</button>
    </form>`;
    const form = handEl.querySelector('#tk-form');
    const input = handEl.querySelector('#tk-answer');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (input.disabled) return;
      const text = input.value.trim();
      if (!text) {
        input.focus();
        return;
      }
      unlockAudio();
      ctx.dispatchAction({ type: 'guess', text });
      input.value = '';
      input.focus();
    });
    if (canGuess) {
      window.setTimeout(() => {
        try {
          input.focus({ preventScroll: true });
        } catch (err) {
          void err;
        }
      }, 40);
    }
  }
  const input = handEl.querySelector('#tk-answer');
  const submitBtn = handEl.querySelector('#tk-submit');
  if (input) {
    input.disabled = !canGuess;
    input.classList.toggle('tk-locked', !canGuess);
    if (view.phase === 'playing') {
      input.placeholder = canGuess ? `Ketik jawaban (${view.wordLength} huruf)...` : 'Terkunci — salah tebak';
    } else {
      input.placeholder = 'Putaran selesai';
    }
    if (!canGuess) input.value = '';
  }
  if (submitBtn) submitBtn.disabled = !canGuess;

  stopTicking();
  if (view.phase === 'playing') {
    viewState.deadlineLocal = Date.now() + view.endsInMs;
    viewState.durationMs = view.durationMs || 45000;
    tickClock();
    viewState.tickTimer = window.setInterval(tickClock, 120);
  }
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
      if (entry.type === 'round') {
        return `Putaran ${entry.round} dimulai · ${entry.length} huruf · kategori ${ctx.escapeHtml(entry.clue)}`;
      }
      if (entry.type === 'wrong') return `<b>${nameOf(entry.playerId)}</b> salah tebak (${-(entry.penalty || 10)} poin) — terkunci`;
      if (entry.type === 'roundEnd') {
        if (entry.reason === 'solved') {
          return `<b>${nameOf(entry.winnerId)}</b> menjawab benar! Jawaban: <b>${ctx.escapeHtml(entry.word)}</b> · +${entry.points} poin`;
        }
        const why = entry.reason === 'locked' ? 'semua salah tebak' : 'waktu habis';
        return `Putaran ${entry.round} selesai (${why}) — jawaban: <b>${ctx.escapeHtml(entry.word)}</b>`;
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
    title: 'Cara Bermain Tebak Kata',
    subtitle: 'Huruf kata diacak — siapa cepat menebak, dia dapat poin!',
    bodyHtml: `<ul class="rules-modal-list">
      <li>Setiap putaran satu <strong>kata rahasia</strong> diambil dari kamus dan huruf-hurufnya <strong>diacak</strong>. Kategori kata menjadi petunjuk.</li>
      <li><strong>Semua pemain berebut</strong> mengetik jawaban di kolom bawah, lalu tekan <strong>Enter</strong> atau tombol <strong>Jawab</strong> (tidak peka huruf besar/kecil).</li>
      <li>Pemain <strong>pertama yang menjawab benar</strong> mendapat <strong>10 poin × jumlah huruf</strong> (contoh: kata 6 huruf = 60 poin) dan putaran langsung selesai.</li>
      <li><strong>Salah tebak = terkunci &amp; skor -10</strong> sampai putaran selesai — tidak bisa menebak lagi di putaran itu, jadi pikir dulu sebelum menjawab!</li>
      <li>Jika <strong>waktu habis</strong> atau semua pemain salah tebak, putaran selesai tanpa poin dan jawaban dibuka.</li>
      <li>Pemain pertama yang mencapai <strong>target skor</strong> menjadi juara! Bot juga ikut berebut menjawab (kadang bisa meleset).</li>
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
  const champion = lr.championId ? players.find((p) => p.id === lr.championId) : null;
  let subtitle;
  if (gameEnd) {
    subtitle = `<b>${ctx.escapeHtml(champion ? champion.name : 'Pemain')}</b> mencapai target ${view.target} poin dan menang!`;
  } else if (lr.reason === 'solved') {
    subtitle = `<b>${ctx.escapeHtml(winner ? winner.name : 'Pemain')}</b> menjawab benar! +${lr.points} poin`;
  } else if (lr.reason === 'locked') {
    subtitle = 'Semua pemain salah tebak — tidak ada yang mendapat poin.';
  } else {
    subtitle = 'Waktu habis — tidak ada yang menjawab.';
  }
  const sorted = players.slice().sort((a, b) => {
    const ra = lr.rows.find((r) => r.playerId === a.id) || {};
    const rb = lr.rows.find((r) => r.playerId === b.id) || {};
    return (rb.total ?? b.score) - (ra.total ?? a.score);
  });
  const rowsHtml = sorted
    .map((p) => {
      const row = lr.rows.find((r) => r.playerId === p.id) || { delta: 0, total: p.score, status: 'active' };
      const isChampion = gameEnd && p.id === lr.championId;
      const tags = [];
      if (row.status === 'correct') tags.push('<span class="badge badge-win">Benar!</span>');
      if (row.status === 'wrong') tags.push('<span class="badge badge-low">Terkunci</span>');
      if (isChampion) tags.push('<span class="badge badge-win">Juara</span>');
      const deltaHtml = row.delta > 0
        ? `<span class="delta good">+${row.delta}</span>`
        : row.delta < 0
          ? `<span class="delta bad">${row.delta}</span>`
          : '<span class="delta">0</span>';
      return `<div class="result-row ${p.id === view.myId ? 'me' : ''} ${isChampion ? 'winner' : ''}">
        <div class="result-player">
          <span class="${ctx.avatarClass(players.findIndex((x) => x.id === p.id))}">${ctx.escapeHtml(ctx.initialOf(p.name))}</span>
          <div class="result-name">${ctx.escapeHtml(p.name)}${p.isBot ? ' <span class="tag-bot">Bot</span>' : ''}${p.id === view.myId ? ' <span class="tag-you">Kamu</span>' : ''}<div class="result-tags">${tags.join('')}</div></div>
        </div>
        <div class="result-dead">
          <span>Skor <b>${row.total}</b> · Benar <b>${p.roundsWon}×</b></span>
        </div>
        <div class="result-points">
          ${deltaHtml}
          <span class="total">Total ${row.total}</span>
        </div>
      </div>`;
    })
    .join('');
  const isHost = ctx.app.role === 'host';
  const footerHtml = `
    <button type="button" class="btn btn-ghost" data-modal-dismiss="1">Lihat Meja</button>
    ${isHost
      ? `<button type="button" class="btn btn-primary" id="btn-tebak-next">${gameEnd ? 'Main Lagi' : 'Putaran Berikutnya'}</button>`
      : '<span class="hint" style="align-self:center">Menunggu host...</span>'}`;
  ctx.openModal({
    title: gameEnd ? 'Permainan Selesai' : `Hasil Putaran ${lr.round}`,
    subtitle,
    bodyHtml: `<div class="tk-result-answer"><span>Jawaban</span> <b>${ctx.escapeHtml(lr.word)}</b> <span class="tk-result-clue">Kategori: ${ctx.escapeHtml(lr.clue)}</span></div><div class="results">${rowsHtml}</div>`,
    footerHtml,
    kind: 'results',
    onMount(root) {
      const btn = root.querySelector('#btn-tebak-next');
      if (btn) {
        btn.addEventListener('click', () => {
          ctx.closeModal();
          ctx.dispatchAction({ type: gameEnd ? 'reset' : 'nextRound' });
        });
      }
    },
  });
}
