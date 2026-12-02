export interface ParamDef { symbol: string; min: number; max: number; step: number; def: number; }

export interface SystemDef {
  id: string; name: string; ru: string;
  params: ParamDef[]; formula: string[];
  dt: number; scale: number; center: [number, number, number]; speedNorm: number;
  seedCenter: [number, number, number]; seedRadius: number;
  presets: { name: string; values: number[] }[];
}

export const SYSTEMS: SystemDef[] = [
  {
    id: 'lorenz', name: 'LORENZ', ru: 'Лоренц',
    params: [
      { symbol: 'σ', min: 0, max: 20, step: 0.01, def: 10 },
      { symbol: 'ρ', min: 0, max: 50, step: 0.01, def: 28 },
      { symbol: 'β', min: 0, max: 6, step: 0.001, def: 2.667 },
    ],
    formula: ['ẋ = σ(y − x)', 'ẏ = x(ρ − z) − y', 'ż = xy − βz'],
    dt: 0.006, scale: 0.55, center: [0, 0, 24.5], speedNorm: 210,
    seedCenter: [0, 0, 24], seedRadius: 6,
    presets: [{ name: 'Классика', values: [10, 28, 2.667] }, { name: 'Шторм', values: [14, 45, 3.0] }],
  },
  {
    id: 'thomas', name: 'THOMAS', ru: 'Томас',
    params: [{ symbol: 'b', min: 0.05, max: 0.35, step: 0.001, def: 0.19 }],
    formula: ['ẋ = sin y − b·x', 'ẏ = sin z − b·y', 'ż = sin x − b·z'],
    dt: 0.05, scale: 2.8, center: [0, 0, 0], speedNorm: 1.6,
    seedCenter: [0.6, 1.1, -0.4], seedRadius: 1.6,
    presets: [{ name: 'Хаос', values: [0.19] }, { name: 'Затухание', values: [0.32] }],
  },
  {
    id: 'aizawa', name: 'AIZAWA', ru: 'Айзава',
    params: [
      { symbol: 'a', min: 0, max: 1.2, step: 0.001, def: 0.95 },
      { symbol: 'b', min: 0, max: 1.5, step: 0.001, def: 0.7 },
      { symbol: 'c', min: 0, max: 1.5, step: 0.001, def: 0.6 },
      { symbol: 'd', min: 0, max: 5, step: 0.01, def: 3.5 },
      { symbol: 'e', min: 0, max: 1, step: 0.001, def: 0.25 },
      { symbol: 'f', min: 0, max: 0.5, step: 0.001, def: 0.1 },
    ],
    formula: ['ẋ = (z−b)x − d·y', 'ẏ = d·x + (z−b)y', 'ż = c + az − z³/3 − (x²+y²)(1+ez) + f·z·x³'],
    dt: 0.01, scale: 8.0, center: [0, 0, 0.75], speedNorm: 5.2,
    seedCenter: [0.1, 0, 0.7], seedRadius: 0.5,
    presets: [{ name: 'Классика', values: [0.95, 0.7, 0.6, 3.5, 0.25, 0.1] }, { name: 'Сфера-тор', values: [0.95, 0.8, 0.6, 3.5, 0.25, 0.1] }],
  },
  {
    id: 'halvorsen', name: 'HALVORSEN', ru: 'Халворсен',
    params: [{ symbol: 'a', min: 0.5, max: 3, step: 0.01, def: 1.4 }],
    formula: ['ẋ = −a·x − 4y − 4z − y²', 'ẏ = −a·y − 4z − 4x − z²', 'ż = −a·z − 4x − 4y − x²'],
    dt: 0.004, scale: 1.23, center: [-3.1, -3.15, -3.1], speedNorm: 80,
    seedCenter: [-4, -2, -3], seedRadius: 3,
    presets: [{ name: 'Классика', values: [1.4] }, { name: 'Жёсткий', values: [1.8] }],
  },
  {
    id: 'dadras', name: 'DADRAS', ru: 'Дадрас',
    params: [
      { symbol: 'a', min: 0, max: 8, step: 0.01, def: 3 },
      { symbol: 'b', min: 0, max: 5, step: 0.01, def: 2.7 },
      { symbol: 'c', min: 0, max: 4, step: 0.01, def: 1.7 },
      { symbol: 'd', min: 0, max: 4, step: 0.01, def: 2 },
      { symbol: 'e', min: 1, max: 15, step: 0.01, def: 9 },
    ],
    formula: ['ẋ = y − a·x + b·y·z', 'ẏ = c·y − x·z + z', 'ż = d·x·y − e·z'],
    dt: 0.008, scale: 1.24, center: [0.9, -0.6, 0.5], speedNorm: 44,
    seedCenter: [1, -0.5, 0.5], seedRadius: 2.5,
    presets: [{ name: 'Классика', values: [3, 2.7, 1.7, 2, 9] }, { name: 'Тугая спираль', values: [3, 2.7, 1.7, 2, 4] }],
  },
  {
    id: 'chenlee', name: 'CHEN-LEE', ru: 'Чэнь — Ли',
    params: [
      { symbol: 'a', min: 0, max: 10, step: 0.01, def: 5 },
      { symbol: 'b', min: -20, max: 0, step: 0.01, def: -10 },
      { symbol: 'c', min: -2, max: 1, step: 0.001, def: -0.38 },
    ],
    formula: ['ẋ = a·x − y·z', 'ẏ = b·y + x·z', 'ż = c·z + x·y/3'],
    dt: 0.003, scale: 0.79, center: [0, 0, 9], speedNorm: 92,
    seedCenter: [0.5, 0.5, 9], seedRadius: 4,
    presets: [{ name: 'Классика', values: [5, -10, -0.38] }, { name: 'Двойной вихрь', values: [3, -8, -0.5] }],
  },
  {
    id: 'rossler', name: 'RÖSSLER', ru: 'Рёсслер',
    params: [
      { symbol: 'a', min: 0, max: 0.5, step: 0.001, def: 0.2 },
      { symbol: 'b', min: 0, max: 2, step: 0.001, def: 0.2 },
      { symbol: 'c', min: 2, max: 12, step: 0.01, def: 5.7 },
    ],
    formula: ['ẋ = −y − z', 'ẏ = x + a·y', 'ż = b + z(x − c)'],
    dt: 0.02, scale: 1.0, center: [0, 0, 3], speedNorm: 12,
    seedCenter: [1, 1, 1], seedRadius: 3,
    presets: [{ name: 'Классика', values: [0.2, 0.2, 5.7] }, { name: 'Воронка', values: [0.3, 0.2, 8.5] }],
  },
  {
    id: 'lu', name: 'LÜ', ru: 'Лю',
    params: [
      { symbol: 'a', min: 0, max: 60, step: 0.01, def: 36 },
      { symbol: 'b', min: 0, max: 10, step: 0.01, def: 3 },
      { symbol: 'c', min: 0, max: 40, step: 0.01, def: 20 },
    ],
    formula: ['ẋ = a(y − x)', 'ẏ = −x·z + c·y', 'ż = x·y − b·z'],
    dt: 0.002, scale: 0.44, center: [0, 0, 22], speedNorm: 150,
    seedCenter: [1, 1, 20], seedRadius: 5,
    presets: [{ name: 'Классика', values: [36, 3, 20] }, { name: 'Мост', values: [36, 3, 28] }],
  },
  {
    id: 'burkeshaw', name: 'BURKE–SHAW', ru: 'Бёрк — Шоу',
    params: [
      { symbol: 'a', min: 1, max: 20, step: 0.01, def: 10 },
      { symbol: 'b', min: 0, max: 10, step: 0.001, def: 4.272 },
    ],
    formula: ['ẋ = −a(x + y)', 'ẏ = −y − a·x·z', 'ż = a·x·y + b'],
    dt: 0.004, scale: 5.5, center: [0, 0, 0], speedNorm: 25,
    seedCenter: [0.5, 0.5, 0.5], seedRadius: 0.8,
    presets: [{ name: 'Классика', values: [10, 4.272] }, { name: 'Тесный', values: [14, 4.272] }],
  },
  {
    id: 'arneodo', name: 'ARNEODO', ru: 'Арнеодо',
    params: [
      { symbol: 'a', min: -8, max: -2, step: 0.01, def: -5.5 },
      { symbol: 'b', min: 0, max: 6, step: 0.01, def: 3.5 },
      { symbol: 'c', min: -3, max: 1, step: 0.01, def: -1 },
    ],
    formula: ['ẋ = y', 'ẏ = z', 'ż = −a·x − b·y − c·z − x³'],
    dt: 0.01, scale: 1.83, center: [0, 0, 0], speedNorm: 12,
    seedCenter: [1, 0.5, 0.5], seedRadius: 1,
    presets: [{ name: 'Классика', values: [-5.5, 3.5, -1] }, { name: 'Качели', values: [-5.5, 3.5, -0.6] }],
  },
  {
    id: 'dequanli', name: 'DEQUAN LI', ru: 'Деқан Ли',
    params: [
      { symbol: 'a', min: 10, max: 60, step: 0.01, def: 40 },
      { symbol: 'k', min: 20, max: 80, step: 0.01, def: 55 },
      { symbol: 'c', min: 0, max: 5, step: 0.001, def: 1.833 },
      { symbol: 'd', min: 0, max: 1, step: 0.001, def: 0.16 },
      { symbol: 'e', min: 0, max: 2, step: 0.001, def: 0.65 },
      { symbol: 'f', min: 0, max: 40, step: 0.01, def: 20 },
    ],
    formula: ['ẋ = a(y − x) + d·x·z', 'ẏ = k·x + f·y − x·z', 'ż = c·z + x·y − e·x²'],
    dt: 0.0012, scale: 0.18, center: [0, 0, 50], speedNorm: 600,
    seedCenter: [1, 1, 1], seedRadius: 5,
    presets: [{ name: 'Классика', values: [40, 55, 1.833, 0.16, 0.65, 20] }, { name: 'Шторм', values: [40, 55, 1.833, 0.16, 0.65, 26] }],
  },
  {
    id: 'nosehoover', name: 'NOSÉ–HOOVER', ru: 'Нозе — Гувер',
    params: [{ symbol: 'a', min: 0.5, max: 3, step: 0.001, def: 1.5 }],
    formula: ['ẋ = y', 'ẏ = −x + y·z', 'ż = a − y²'],
    dt: 0.02, scale: 3.67, center: [0, 0, 0], speedNorm: 3,
    seedCenter: [1, 1, 1], seedRadius: 1,
    presets: [{ name: 'Классика', values: [1.5] }, { name: 'Море', values: [2.2] }],
  },
];

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY_PRESETS: Record<Quality, { sim: number; label: string }> = {
  low: { sim: 512, label: '262K' },
  medium: { sim: 768, label: '590K' },
  high: { sim: 1024, label: '1.05M' },
  ultra: { sim: 1408, label: '1.98M' },
};

export const PALETTES = [
  { name: 'Blackbody Plasma', dot: 'linear-gradient(90deg,#7a1e05,#ff9a3c,#cfe4ff)' },
  { name: 'Cherenkov Blue', dot: 'linear-gradient(90deg,#03124d,#0090ff,#c9f6ff)' },
  { name: 'Quantum Emerald', dot: 'linear-gradient(90deg,#01241c,#00d97a,#d2ffe9)' },
  { name: 'Infrared Thermal', dot: 'linear-gradient(90deg,#140000,#e64500,#fff3a0)' },
  { name: 'Monochrome Silver', dot: 'linear-gradient(90deg,#111318,#9aa4b5,#ffffff)' },
];

// Ручные пресеты сцен: только имя, система и палитра. Свет фиксирован оптимумом.
export interface Scene { name: string; system: string; palette: number; }
export const SCENES: Scene[] = [
  { name: 'Крылья бабочки', system: 'lorenz', palette: 1 },
  { name: 'Сфера Айзавы', system: 'aizawa', palette: 2 },
  { name: 'Крылья Халворсена', system: 'halvorsen', palette: 3 },
  { name: 'Спираль Рёсслера', system: 'rossler', palette: 1 },
  { name: 'Мост Лю', system: 'lu', palette: 0 },
  { name: 'Шторм Деқан Ли', system: 'dequanli', palette: 3 },
  { name: 'Коллапс', system: 'chenlee', palette: 4 },
  { name: 'Бёрк — Шоу', system: 'burkeshaw', palette: 1 },
  { name: 'Медитация', system: 'thomas', palette: 2 },
];