import { SUIT_SYMBOLS, cardRank, rankLabel } from './rules.js';

export function isRoyalRank(rank) {
  return rank === 11 || rank === 12 || rank === 13;
}

function royalSvg(rank, red, suitSymbol) {
  const accent = red ? '#b92626' : '#1b2c25';
  const robe = red ? '#991f24' : '#1e3930';
  const robeLight = red ? '#d44242' : '#2f594b';
  const gold = '#d8a93c';
  const goldBright = '#f7d877';
  const skin = '#f5d4b1';
  const hair = rank === 11 ? '#4a3020' : rank === 12 ? '#59331f' : '#3a2c24';

  if (rank === 11) {
    // Jack: Ksatria / Bangsawan muda bertopi bulu + perisai kecil
    return `<svg class="c-royal-svg" viewBox="0 0 48 60" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="3" y="3" width="42" height="54" rx="4" fill="#faf3df" stroke="${gold}" stroke-width="1.5"/>
      <path d="M12 55C12 43 17 38 24 38C31 38 36 43 36 55H12Z" fill="${robe}"/>
      <path d="M19 39L24 49L29 39" fill="${goldBright}" opacity="0.9"/>
      <circle cx="24" cy="27" r="7.5" fill="${skin}" stroke="${accent}" stroke-width="1.2"/>
      <path d="M16.5 24C17.5 18 30.5 18 31.5 24C29 22 19 22 16.5 24Z" fill="${hair}"/>
      <path d="M15 22L24 14L33 22H15Z" fill="${robeLight}" stroke="${gold}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M29 16C34 11 38 11 40 14C36 15 33 17 31 19" stroke="${gold}" stroke-width="2" stroke-linecap="round"/>
      <circle cx="21.5" cy="27" r="1" fill="${accent}"/>
      <circle cx="26.5" cy="27" r="1" fill="${accent}"/>
      <path d="M22 30.5C23.2 31.5 24.8 31.5 26 30.5" stroke="${accent}" stroke-width="1.1" stroke-linecap="round"/>
      <circle cx="24" cy="48.2" r="6.4" fill="#fffaf0" stroke="${gold}" stroke-width="1"/>
      <text x="24" y="52.3" text-anchor="middle" font-size="11.5" font-weight="900" fill="${accent}">${suitSymbol}</text>
    </svg>`;
  }

  if (rank === 12) {
    // Queen: Ratu bermahkota tiara + kerah kerajaan
    return `<svg class="c-royal-svg" viewBox="0 0 48 60" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="3" y="3" width="42" height="54" rx="4" fill="#faf3df" stroke="${gold}" stroke-width="1.5"/>
      <path d="M10 55C10 43 16 37 24 37C32 37 38 43 38 55H10Z" fill="${robe}"/>
      <path d="M15 38L24 44L33 38L30 47L24 49L18 47L15 38Z" fill="#fffdf6" stroke="${gold}" stroke-width="1"/>
      <path d="M15 28C14 21 18 16 24 16C30 16 34 21 33 28" fill="${hair}"/>
      <circle cx="24" cy="27" r="7.2" fill="${skin}" stroke="${accent}" stroke-width="1.2"/>
      <path d="M16 19L19 11L24 15L29 11L32 19H16Z" fill="${goldBright}" stroke="#8a6212" stroke-width="1.2" stroke-linejoin="round"/>
      <circle cx="24" cy="15.5" r="1.5" fill="${robeLight}"/>
      <circle cx="21.6" cy="27" r="1" fill="${accent}"/>
      <circle cx="26.4" cy="27" r="1" fill="${accent}"/>
      <path d="M22.2 30.6C23.4 31.4 24.6 31.4 25.8 30.6" stroke="${robeLight}" stroke-width="1.2" stroke-linecap="round"/>
      <circle cx="24" cy="48.5" r="6.4" fill="#fffaf0" stroke="${gold}" stroke-width="1"/>
      <text x="24" y="52.6" text-anchor="middle" font-size="11.5" font-weight="900" fill="${accent}">${suitSymbol}</text>
    </svg>`;
  }

  // King: Raja bermahkota agung + janggut + jubah
  return `<svg class="c-royal-svg" viewBox="0 0 48 60" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="3" y="3" width="42" height="54" rx="4" fill="#faf3df" stroke="${gold}" stroke-width="1.5"/>
    <path d="M9 55C9 42 15 37 24 37C33 37 39 42 39 55H9Z" fill="${robe}"/>
    <path d="M14 40H34L31 55H17L14 40Z" fill="${robeLight}" opacity="0.7"/>
    <rect x="22" y="39" width="4" height="16" fill="${goldBright}" opacity="0.85"/>
    <circle cx="24" cy="26.5" r="7.5" fill="${skin}" stroke="${accent}" stroke-width="1.2"/>
    <path d="M16.8 28.5C17.5 34.5 21 36.5 24 36.5C27 36.5 30.5 34.5 31.2 28.5C29 31.5 19 31.5 16.8 28.5Z" fill="${hair}"/>
    <path d="M15 19L17.5 9.5L21.5 14.5L24 8.5L26.5 14.5L30.5 9.5L33 19H15Z" fill="${goldBright}" stroke="#8a6212" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="24" cy="14.5" r="1.4" fill="${robeLight}"/>
    <circle cx="21.5" cy="25.5" r="1" fill="${accent}"/>
    <circle cx="26.5" cy="25.5" r="1" fill="${accent}"/>
    <path d="M20.5 29.2C22.5 28.3 25.5 28.3 27.5 29.2" stroke="${hair}" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="24" cy="48.2" r="6.4" fill="#fffaf0" stroke="${gold}" stroke-width="1"/>
    <text x="24" y="52.3" text-anchor="middle" font-size="11.5" font-weight="900" fill="${accent}">${suitSymbol}</text>
  </svg>`;
}

export function playingCardFaceHtml(card, { mini = false } = {}) {
  const suit = card[0];
  const suitSymbol = SUIT_SYMBOLS[suit] || '';
  const rank = cardRank(card);
  const label = rankLabel(rank);
  const red = suit === 'H' || suit === 'D';

  if (isRoyalRank(rank)) {
    if (mini) {
      return `<span class="c-royal-mini-art">${royalSvg(rank, red, suitSymbol)}</span>
        <span class="c-corner c-tl"><span class="c-rank">${label}</span><span class="c-suit-sm">${suitSymbol}</span></span>`;
    }
    return `<span class="c-corner c-tl"><span class="c-rank">${label}</span><span class="c-suit-sm">${suitSymbol}</span></span>
      <span class="c-royal-center">${royalSvg(rank, red, suitSymbol)}</span>
      <span class="c-corner c-br" aria-hidden="true"><span class="c-rank">${label}</span><span class="c-suit-sm">${suitSymbol}</span></span>`;
  }

  return `<span class="c-rank">${label}</span><span class="c-suit">${suitSymbol}</span>`;
}

/**
 * Render kipas kartu tertutup milik pemain lain agar terasa seperti duduk semeja.
 * @param {number} count Jumlah kartu di tangan lawan
 * @param {{ theme?: 'classic'|'uno', maxVisible?: number, emptyLabel?: string }} [options]
 */
export function opponentFanHtml(count, { theme = 'classic', maxVisible = 13, emptyLabel = 'HABIS' } = {}) {
  const safeCount = Math.max(0, Math.floor(Number(count) || 0));
  if (!safeCount) {
    return `<div class="opp-fan is-empty ${theme === 'uno' ? 'is-uno' : ''}"><span class="opp-fan-empty">${emptyLabel}</span></div>`;
  }
  const shown = Math.min(maxVisible, safeCount);
  const spread = shown <= 4 ? 14 : shown <= 7 ? 24 : 38;
  const maxStep = shown > 1 ? Math.min(13, (spread * 2.2) / (shown - 1)) : 0;
  const cards = [];
  for (let i = 0; i < shown; i += 1) {
    const mid = (shown - 1) / 2;
    const offset = (i - mid) * maxStep;
    const tilt = (i - mid) * (shown > 9 ? 2.1 : 3.2);
    cards.push(
      `<span class="opp-back-card card back" style="--off:${offset.toFixed(1)}px;--rot:${tilt.toFixed(1)}deg;--idx:${i};" aria-hidden="true"></span>`
    );
  }
  const extra = safeCount > maxVisible ? `<span class="opp-fan-more">+${safeCount - maxVisible}</span>` : '';
  return `<div class="opp-fan ${theme === 'uno' ? 'is-uno' : ''}" data-count="${safeCount}" aria-label="${safeCount} kartu tertutup">${cards.join('')}${extra}</div>`;
}
