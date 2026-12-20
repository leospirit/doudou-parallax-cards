import type { CardRarity, ParallaxCardConfig } from '../types/card';

interface LookSeed {
  id: string;
  gender: 'male' | 'female';
  lookIndex: number;
  name: string;
  role: string;
  rarity: CardRarity;
}

const RARITY_META: Record<
  CardRarity,
  {
    rarityTitle: string;
    rarityIndex: number;
    backgroundUrl: string;
    midgroundUrl: string;
    accentColor: string;
  }
> = {
  R: {
    rarityTitle: '典藏银翠',
    rarityIndex: 0,
    backgroundUrl: '/assets/bg-r.jpg',
    midgroundUrl: '/assets/mid-r.png',
    accentColor: '#5ea856',
  },
  SR: {
    rarityTitle: '霞光粉金',
    rarityIndex: 1,
    backgroundUrl: '/assets/bg-sr.jpg',
    midgroundUrl: '/assets/mid-sr.png',
    accentColor: '#f06c86',
  },
  SSR: {
    rarityTitle: '炫彩全息',
    rarityIndex: 2,
    backgroundUrl: '/assets/bg-ssr.jpg',
    midgroundUrl: '/assets/mid-ssr.png',
    accentColor: '#48b8f0',
  },
  UR: {
    rarityTitle: '黑金秘境',
    rarityIndex: 3,
    backgroundUrl: '/assets/bg-ur.jpg',
    midgroundUrl: '/assets/mid-ur.png',
    accentColor: '#d9a43b',
  },
};

/**
 * 14 套男/女豆豆职业图鉴（按 UR -> SSR -> SR -> R 稀缺度排列）
 */
const LOOK_SEEDS: LookSeed[] = [
  // UR · 黑金秘境（2 张）
  { id: 'male-06', gender: 'male', lookIndex: 6, name: '豆豆 · 艺术家', role: '男版 · 艺术家', rarity: 'UR' },
  { id: 'female-06', gender: 'female', lookIndex: 6, name: '豆豆 · 艺术家', role: '女版 · 艺术家', rarity: 'UR' },

  // SSR · 炫彩全息（4 张）
  { id: 'male-01', gender: 'male', lookIndex: 1, name: '豆豆 · 医生', role: '男版 · 医生', rarity: 'SSR' },
  { id: 'female-01', gender: 'female', lookIndex: 1, name: '豆豆 · 护士', role: '女版 · 护士', rarity: 'SSR' },
  { id: 'male-05', gender: 'male', lookIndex: 5, name: '豆豆 · 工程师', role: '男版 · 工程师', rarity: 'SSR' },
  { id: 'female-05', gender: 'female', lookIndex: 5, name: '豆豆 · 工程师', role: '女版 · 工程师', rarity: 'SSR' },

  // SR · 霞光粉金（4 张）
  { id: 'male-02', gender: 'male', lookIndex: 2, name: '豆豆 · 教师', role: '男版 · 教师', rarity: 'SR' },
  { id: 'female-02', gender: 'female', lookIndex: 2, name: '豆豆 · 教师', role: '女版 · 教师', rarity: 'SR' },
  { id: 'male-04', gender: 'male', lookIndex: 4, name: '豆豆 · 厨师', role: '男版 · 厨师', rarity: 'SR' },
  { id: 'female-04', gender: 'female', lookIndex: 4, name: '豆豆 · 厨师', role: '女版 · 厨师', rarity: 'SR' },

  // R · 典藏银翠（4 张）
  { id: 'male-00', gender: 'male', lookIndex: 0, name: '豆豆 · 经典', role: '男版 · 经典', rarity: 'R' },
  { id: 'female-00', gender: 'female', lookIndex: 0, name: '豆豆 · 经典', role: '女版 · 经典', rarity: 'R' },
  { id: 'male-03', gender: 'male', lookIndex: 3, name: '豆豆 · 工人', role: '男版 · 工人', rarity: 'R' },
  { id: 'female-03', gender: 'female', lookIndex: 3, name: '豆豆 · 工人', role: '女版 · 工人', rarity: 'R' },
];

export const PARALLAX_CARDS: ParallaxCardConfig[] = LOOK_SEEDS.map((seed, idx) => {
  const meta = RARITY_META[seed.rarity];
  const padded = String(seed.lookIndex).padStart(2, '0');
  const cardNo = String(idx + 1).padStart(3, '0');

  return {
    id: seed.id,
    name: seed.name,
    subtitle: `NO.${cardNo} · ${seed.role}`,
    rarity: seed.rarity,
    rarityTitle: meta.rarityTitle,
    rarityIndex: meta.rarityIndex,
    foregroundUrl: `/assets/looks/${seed.gender}-look-${padded}-fg.webp`,
    midgroundUrl: meta.midgroundUrl,
    backgroundUrl: meta.backgroundUrl,
    zonesUrl: `/assets/looks/${seed.gender}-look-${padded}-zones.webp`,
    backUrl: '/assets/card-back.jpg',
    accentColor: meta.accentColor,
  };
});
