export const AVATAR_STORAGE_KEY = 'seven-sekop:avatar';

export const ANIMAL_AVATARS = [
  { id: 'cat', emoji: '🐱', label: 'Kucing' },
  { id: 'dog', emoji: '🐶', label: 'Anjing' },
  { id: 'fox', emoji: '🦊', label: 'Rubah' },
  { id: 'wolf', emoji: '🐺', label: 'Serigala' },
  { id: 'lion', emoji: '🦁', label: 'Singa' },
  { id: 'tiger', emoji: '🐯', label: 'Harimau' },
  { id: 'panda', emoji: '🐼', label: 'Panda' },
  { id: 'koala', emoji: '🐨', label: 'Koala' },
  { id: 'rabbit', emoji: '🐰', label: 'Kelinci' },
  { id: 'bear', emoji: '🐻', label: 'Beruang' },
  { id: 'owl', emoji: '🦉', label: 'Burung Hantu' },
  { id: 'frog', emoji: '🐸', label: 'Katak' },
  { id: 'penguin', emoji: '🐧', label: 'Penguin' },
  { id: 'octopus', emoji: '🐙', label: 'Gurita' },
  { id: 'dragon', emoji: '🐉', label: 'Naga' },
  { id: 'unicorn', emoji: '🦄', label: 'Unicorn' },
  { id: 'hamster', emoji: '🐹', label: 'Hamster' },
  { id: 'chick', emoji: '🐥', label: 'Anak Ayam' },
  { id: 'hatching', emoji: '🐣', label: 'Cicit' },
  { id: 'duck', emoji: '🦆', label: 'Bebek' },
  { id: 'hedgehog', emoji: '🦔', label: 'Landak' },
  { id: 'otter', emoji: '🦦', label: 'Berang-berang' },
  { id: 'sloth', emoji: '🦥', label: 'Kungkang' },
  { id: 'raccoon', emoji: '🦝', label: 'Rakun' },
  { id: 'pig', emoji: '🐷', label: 'Babi Imut' },
  { id: 'dolphin', emoji: '🐬', label: 'Lumba-lumba' },
  { id: 'whale', emoji: '🐳', label: 'Paus' },
  { id: 'alpaca', emoji: '🦙', label: 'Alpaka' },
  { id: 'mouse', emoji: '🐭', label: 'Tikus Imut' },
  { id: 'butterfly', emoji: '🦋', label: 'Kupu-kupu' },
  { id: 'snail', emoji: '🐌', label: 'Siput' },
  { id: 'bee', emoji: '🐝', label: 'Lebah' },
];

const AVATAR_MAP = new Map(ANIMAL_AVATARS.map((item) => [item.id, item]));

export const DEFAULT_AVATAR_ID = ANIMAL_AVATARS[0].id;

export function normalizeAvatarId(value) {
  const key = String(value || '').trim().toLowerCase();
  return AVATAR_MAP.has(key) ? key : null;
}

export function getAvatarEmoji(id) {
  const item = AVATAR_MAP.get(normalizeAvatarId(id));
  return item ? item.emoji : null;
}

export function pickBotAvatar(usedIds = []) {
  const used = new Set(Array.from(usedIds, (x) => normalizeAvatarId(x)).filter(Boolean));
  const free = ANIMAL_AVATARS.find((item) => !used.has(item.id));
  if (free) return free.id;
  return ANIMAL_AVATARS[used.size % ANIMAL_AVATARS.length].id;
}

export function avatarPickerHtml(selectedId = DEFAULT_AVATAR_ID, prefix = 'home') {
  const active = normalizeAvatarId(selectedId) || DEFAULT_AVATAR_ID;
  return ANIMAL_AVATARS.map((item) => {
    const isSelected = item.id === active;
    return `<button type="button" class="avatar-pick ${isSelected ? 'active' : ''}" data-avatar-pick="${item.id}" data-picker="${prefix}" aria-label="Pilih avatar ${item.label}" aria-pressed="${isSelected ? 'true' : 'false'}" title="${item.label}">${item.emoji}</button>`;
  }).join('');
}
