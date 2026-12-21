export type ClassicThemeId = 'indigo' | 'sage' | 'terracotta' | 'violet' | 'amber' | 'celadon';
export type ArtThemeId = 'hakimi' | 'glitch';
export type ThemePresetId = ClassicThemeId | ArtThemeId;

export interface ClassicThemeMeta {
  id: ClassicThemeId;
  label: string;
  dot: string;
}

export interface ArtThemeMeta {
  id: ArtThemeId;
  name: string;
  subtitle: string;
  description: string;
  accentColor: string;
  secondaryColor: string;
  tertiaryColor: string;
  emblemText: string;
  badgeLabel: string;
  overridesWallpaper: true;
}

export const CLASSIC_THEMES: ClassicThemeMeta[] = [
  { id: 'indigo', label: '靛青', dot: '#364fc7' },
  { id: 'sage', label: '松黛', dot: '#236e51' },
  { id: 'terracotta', label: '赤陶', dot: '#b84a32' },
  { id: 'violet', label: '暮紫', dot: '#6746a8' },
  { id: 'amber', label: '茶珀', dot: '#b06d15' },
  { id: 'celadon', label: '青瓷', dot: '#1d6f7a' },
];

export const ART_THEMES: ArtThemeMeta[] = [
  {
    id: 'hakimi',
    name: '哈基米之力',
    subtitle: '解构主义画报',
    description: '去框拼贴、和纸胶带与包豪斯撞色舞台',
    accentColor: '#ff2e1a',
    secondaryColor: '#1434cb',
    tertiaryColor: '#f2b705',
    emblemText: '録',
    badgeLabel: 'ACTIVE',
    overridesWallpaper: true,
  },
  {
    id: 'glitch',
    name: '错帧信号',
    subtitle: '受损磁带档案',
    description: 'VHS 追踪标尺与瞬态色散（深色信号暗室 / 浅色印刷错版）',
    accentColor: '#127891',
    secondaryColor: '#e01860',
    tertiaryColor: '#d9ed32',
    emblemText: 'CH',
    badgeLabel: 'SYNCED',
    overridesWallpaper: true,
  },
];

const ART_THEME_SET = new Set<string>(ART_THEMES.map((t) => t.id));

export function isArtTheme(id: ThemePresetId): id is ArtThemeId {
  return ART_THEME_SET.has(id);
}
