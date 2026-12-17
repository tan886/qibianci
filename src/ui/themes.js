export const THEMES = [
  {
    id: 'dark',
    name: '曜石夜紫',
    tone: 'dark',
    glass: false,
    desc: '经典深空靛紫',
    swatches: ['#1a1b21', '#8b93f8'],
  },
  {
    id: 'claude-dark',
    name: 'Claude 暖炭',
    tone: 'dark',
    glass: false,
    desc: '暖炭黑 + 赤陶橙',
    swatches: ['#262624', '#d97757'],
  },
  {
    id: 'forest',
    name: '森林墨绿',
    tone: 'dark',
    glass: false,
    desc: '低饱和松绿护眼',
    swatches: ['#111c18', '#52b788'],
  },
  {
    id: 'glass-dark',
    name: '液态玻璃 · 暗夜',
    tone: 'dark',
    glass: true,
    desc: '极光流体 + 暗夜磨砂',
    swatches: ['#0d1322', '#7dd3fc'],
  },
  {
    id: 'light',
    name: '晴空白昼',
    tone: 'light',
    glass: false,
    desc: '清爽日间白蓝',
    swatches: ['#f3f4f8', '#6e76e0'],
  },
  {
    id: 'claude-light',
    name: 'Claude 暖陶',
    tone: 'light',
    glass: false,
    desc: '暖米纸 + 赤陶橙',
    swatches: ['#faf9f5', '#d97757'],
  },
  {
    id: 'paper',
    name: '暖纸护眼',
    tone: 'light',
    glass: false,
    desc: '羊皮纸 + 深松绿',
    swatches: ['#f5f1e6', '#215d4a'],
  },
  {
    id: 'glass-light',
    name: '液态玻璃 · 冰透',
    tone: 'light',
    glass: true,
    desc: '清透极光 + 冰感磨砂',
    swatches: ['#e8f1ff', '#2563eb'],
  },
];

const THEME_MAP = new Map(THEMES.map((t) => [t.id, t]));

export function normalizeTheme(theme) {
  return THEME_MAP.has(theme) ? theme : 'dark';
}

export function getThemeMeta(theme) {
  return THEME_MAP.get(normalizeTheme(theme));
}

export function applyTheme(theme) {
  if (typeof document === 'undefined') return getThemeMeta(theme);
  const meta = getThemeMeta(theme);
  const root = document.documentElement;
  root.dataset.theme = meta.tone;
  root.dataset.themePreset = meta.id;
  root.dataset.glass = meta.glass ? '1' : '0';
  return meta;
}

export function applyMotionPreference(enabled) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.motion = enabled === false ? 'reduced' : 'full';
}
