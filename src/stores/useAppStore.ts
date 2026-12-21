import { create } from 'zustand';
import type { ArtThemeId, ClassicThemeId, ThemePresetId } from '@/constants/themes';
import type { ItemStatus, RatingMetric, SortDirection, SortField, ViewMode } from '@/types/domain';

export type { ArtThemeId, ClassicThemeId, ThemePresetId };
export type NavTab = 'library' | 'review' | 'explore' | 'more';
export type ColorMode = 'light' | 'dark' | 'amoled';
export type ReviewModuleId = 'rediscovery' | 'monthly_report' | 'calendar' | 'heatmap' | 'cover_wall';
export type ReviewModuleSlot = 'left' | 'right' | 'full';
export type MonthlyReportVisualStyle = 'journal' | 'film';

export interface ReviewModuleConfig {
  id: ReviewModuleId;
  visible: boolean;
  slot: ReviewModuleSlot;
}

export const DEFAULT_REVIEW_MODULES: ReviewModuleConfig[] = [
  { id: 'rediscovery', visible: true, slot: 'left' },
  { id: 'monthly_report', visible: true, slot: 'left' },
  { id: 'calendar', visible: true, slot: 'right' },
  { id: 'heatmap', visible: true, slot: 'full' },
  { id: 'cover_wall', visible: true, slot: 'full' },
];

const PREFS_STORAGE_KEY = 'arecord-prefs-v1';

interface PersistedPrefs {
  themePreset?: ThemePresetId;
  colorMode?: ColorMode;
  ratingMetric?: RatingMetric;
  backgroundImageUrl?: string | null;
  backgroundBlurPx?: number;
  backgroundScrimOpacity?: number;
  customBackupDir?: string;
  reducedMotion?: boolean;
  serifReading?: boolean;
  enableKeepsakeCard?: boolean;
  enableWishlistBlindBox?: boolean;
  enablePosterHoverLift?: boolean;
  monthlyReportStyle?: MonthlyReportVisualStyle;
  reviewModules?: ReviewModuleConfig[];
}

function normalizeReviewModules(raw?: ReviewModuleConfig[]): ReviewModuleConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) return structuredClone(DEFAULT_REVIEW_MODULES);
  const validIds = new Set<ReviewModuleId>([
    'rediscovery',
    'monthly_report',
    'calendar',
    'heatmap',
    'cover_wall',
  ]);
  const seen = new Set<ReviewModuleId>();
  const normalized: ReviewModuleConfig[] = [];
  for (const item of raw) {
    if (!item || !validIds.has(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    const slot: ReviewModuleSlot =
      item.slot === 'left' || item.slot === 'right' || item.slot === 'full' ? item.slot : 'left';
    normalized.push({ id: item.id, visible: Boolean(item.visible), slot });
  }
  for (const def of DEFAULT_REVIEW_MODULES) {
    if (!seen.has(def.id)) normalized.push({ ...def });
  }
  return normalized;
}

function loadPrefs(): PersistedPrefs {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Omit<PersistedPrefs, 'themePreset'> & {
      themePreset?: string;
    };
    // 兼容旧版将 amoled 作为主题预设的存储数据
    if (parsed.themePreset === 'amoled') {
      parsed.themePreset = 'indigo';
      parsed.colorMode = 'amoled';
    }
    return parsed as PersistedPrefs;
  } catch {
    return {};
  }
}

function savePrefs(patch: PersistedPrefs) {
  if (typeof window === 'undefined') return;
  try {
    const current = loadPrefs();
    const next = { ...current, ...patch };
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略大图超出 localStorage 配额等情况，内存状态仍立即生效
  }
}

const initialPrefs = loadPrefs();

interface AppState {
  activeTab: NavTab;
  activeCategoryId: string;
  selectedItemId: string | null;
  statusFilter: ItemStatus | null;
  viewMode: ViewMode;
  sortBy: SortField;
  sortDir: SortDirection;
  ratingMetric: RatingMetric;
  themePreset: ThemePresetId;
  colorMode: ColorMode;
  backgroundImageUrl: string | null;
  backgroundBlurPx: number;
  backgroundScrimOpacity: number;
  customBackupDir: string;
  lastBackupPath: string | null;
  reducedMotion: boolean;
  serifReading: boolean;
  enableKeepsakeCard: boolean;
  enableWishlistBlindBox: boolean;
  enablePosterHoverLift: boolean;
  monthlyReportStyle: MonthlyReportVisualStyle;
  reviewModules: ReviewModuleConfig[];
  setActiveTab: (tab: NavTab) => void;
  setActiveCategoryId: (id: string) => void;
  openItemDetail: (id: string) => void;
  closeItemDetail: () => void;
  setStatusFilter: (status: ItemStatus | null) => void;
  setViewMode: (mode: ViewMode) => void;
  setSort: (sortBy: SortField, sortDir?: SortDirection) => void;
  setRatingMetric: (metric: RatingMetric) => void;
  setThemePreset: (preset: ThemePresetId) => void;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
  setBackgroundConfig: (patch: {
    backgroundImageUrl?: string | null;
    backgroundBlurPx?: number;
    backgroundScrimOpacity?: number;
  }) => void;
  setCustomBackupDir: (dir: string) => void;
  setLastBackupPath: (path: string | null) => void;
  setReducedMotion: (enabled: boolean) => void;
  setSerifReading: (enabled: boolean) => void;
  setEnableKeepsakeCard: (enabled: boolean) => void;
  setEnableWishlistBlindBox: (enabled: boolean) => void;
  setEnablePosterHoverLift: (enabled: boolean) => void;
  setMonthlyReportStyle: (style: MonthlyReportVisualStyle) => void;
  setReviewModules: (modules: ReviewModuleConfig[]) => void;
  resetReviewModules: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeTab: 'library',
  activeCategoryId: 'cat-movie',
  selectedItemId: null,
  statusFilter: null,
  viewMode: 'grid',
  sortBy: 'time',
  sortDir: 'desc',
  ratingMetric: initialPrefs.ratingMetric ?? 'latest',
  themePreset: initialPrefs.themePreset ?? 'indigo',
  colorMode: initialPrefs.colorMode ?? 'light',
  backgroundImageUrl: initialPrefs.backgroundImageUrl ?? null,
  backgroundBlurPx: initialPrefs.backgroundBlurPx ?? 8,
  backgroundScrimOpacity: initialPrefs.backgroundScrimOpacity ?? 0.55,
  customBackupDir: initialPrefs.customBackupDir ?? '',
  lastBackupPath: null,
  reducedMotion: initialPrefs.reducedMotion ?? false,
  serifReading: initialPrefs.serifReading ?? false,
  enableKeepsakeCard: initialPrefs.enableKeepsakeCard ?? true,
  enableWishlistBlindBox: initialPrefs.enableWishlistBlindBox ?? true,
  enablePosterHoverLift: initialPrefs.enablePosterHoverLift ?? true,
  monthlyReportStyle: initialPrefs.monthlyReportStyle ?? 'journal',
  reviewModules: normalizeReviewModules(initialPrefs.reviewModules),
  setActiveTab: (activeTab) => set({ activeTab, selectedItemId: null }),
  setActiveCategoryId: (activeCategoryId) =>
    set({ activeCategoryId, statusFilter: null, selectedItemId: null }),
  openItemDetail: (selectedItemId) => set({ selectedItemId }),
  closeItemDetail: () => set({ selectedItemId: null }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setViewMode: (viewMode) => set({ viewMode }),
  setSort: (sortBy, sortDir) =>
    set((state) => ({
      sortBy,
      sortDir: sortDir ?? (state.sortBy === sortBy && state.sortDir === 'desc' ? 'asc' : 'desc'),
    })),
  setRatingMetric: (ratingMetric) => {
    savePrefs({ ratingMetric });
    set({ ratingMetric });
  },
  // 切换主题色时绝不改动深浅色模式
  setThemePreset: (themePreset) => {
    savePrefs({ themePreset });
    set({ themePreset });
  },
  setColorMode: (colorMode) => {
    savePrefs({ colorMode });
    set({ colorMode });
  },
  toggleColorMode: () =>
    set((state) => {
      const next: ColorMode = state.colorMode === 'light' ? 'dark' : 'light';
      savePrefs({ colorMode: next });
      return { colorMode: next };
    }),
  setBackgroundConfig: (patch) => {
    savePrefs(patch);
    set((state) => ({ ...state, ...patch }));
  },
  setCustomBackupDir: (customBackupDir) => {
    savePrefs({ customBackupDir });
    set({ customBackupDir });
  },
  setLastBackupPath: (lastBackupPath) => set({ lastBackupPath }),
  setReducedMotion: (reducedMotion) => {
    savePrefs({ reducedMotion });
    set({ reducedMotion });
  },
  setSerifReading: (serifReading) => {
    savePrefs({ serifReading });
    set({ serifReading });
  },
  setEnableKeepsakeCard: (enableKeepsakeCard) => {
    savePrefs({ enableKeepsakeCard });
    set({ enableKeepsakeCard });
  },
  setEnableWishlistBlindBox: (enableWishlistBlindBox) => {
    savePrefs({ enableWishlistBlindBox });
    set({ enableWishlistBlindBox });
  },
  setEnablePosterHoverLift: (enablePosterHoverLift) => {
    savePrefs({ enablePosterHoverLift });
    set({ enablePosterHoverLift });
  },
  setMonthlyReportStyle: (monthlyReportStyle) => {
    savePrefs({ monthlyReportStyle });
    set({ monthlyReportStyle });
  },
  setReviewModules: (reviewModules) => {
    savePrefs({ reviewModules });
    set({ reviewModules });
  },
  resetReviewModules: () => {
    const defaults = structuredClone(DEFAULT_REVIEW_MODULES);
    savePrefs({ reviewModules: defaults });
    set({ reviewModules: defaults });
  },
}));
