import {
  ArrowSquareOut,
  BookmarkSimple,
  Check,
  CheckCircle,
  Compass,
  Fire,
  FunnelSimple,
  Image as ImageIcon,
  MagnifyingGlass,
  PlugsConnected,
  Rows,
  Sliders,
  SquaresFour,
  Star,
} from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { CategoryIcon } from '@/components/CategoryIcon';
import { CoverImage } from '@/components/CoverImage';
import { ImportMetadataModal } from '@/components/ImportMetadataModal';
import { MetadataDetailModal } from '@/components/MetadataDetailModal';
import { PluginManagerModal } from '@/components/PluginManagerModal';
import {
  matchesOnlineSearchField,
  scoreFuzzyRelevance,
  type OnlineMatchField,
} from '@/services/pluginEngine';
import { getRepository } from '@/services/repository';
import { useAppStore } from '@/stores/useAppStore';
import type { Item, NormalizedMetadata, ProviderSearchBatch } from '@/types/domain';
import { safeExternalHref } from '@/utils/url';

function normDedupTitle(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

const SEARCH_SCOPES: { slug: string; label: string }[] = [
  { slug: 'all', label: '全部' },
  { slug: 'screen', label: '影视' },
  { slug: 'comic', label: '漫画' },
  { slug: 'book', label: '书籍' },
  { slug: 'music', label: '音乐' },
  { slug: 'game', label: '游戏' },
  { slug: 'performance', label: '演出' },
];

const MATCH_FIELDS: { id: OnlineMatchField; label: string }[] = [
  { id: 'all', label: '作品与创作者' },
  { id: 'title', label: '仅按作品名' },
  { id: 'creator', label: '作者/导演/制作方' },
];

type YearFilterId = 'all' | 'recent3' | '2020s' | '2010s' | '2000s' | 'earlier';
type OnlineSortId = 'relevance' | 'popularity' | 'rating' | 'year_desc' | 'year_asc';

const YEAR_FILTERS: { id: YearFilterId; label: string }[] = [
  { id: 'all', label: '全部年份' },
  { id: 'recent3', label: '近 3 年' },
  { id: '2020s', label: '2020s' },
  { id: '2010s', label: '2010s' },
  { id: '2000s', label: '2000s' },
  { id: 'earlier', label: '2000 前' },
];

const SORT_OPTIONS: { id: OnlineSortId; label: string }[] = [
  { id: 'relevance', label: '综合相关' },
  { id: 'popularity', label: '按热度' },
  { id: 'rating', label: '按评分' },
  { id: 'year_desc', label: '最新年份' },
  { id: 'year_asc', label: '最早年份' },
];

const CATEGORY_HINT_LABEL: Record<string, string> = {
  movie: '电影',
  tv: '剧集',
  anime: '动画',
  comic: '漫画',
  book: '书籍',
  music: '音乐',
  game: '游戏',
  performance: '演出',
};

function matchesYearFilter(year: number | null, filter: YearFilterId): boolean {
  if (filter === 'all') return true;
  if (!year) return false;
  const currentYear = new Date().getFullYear();
  if (filter === 'recent3') return year >= currentYear - 2;
  if (filter === '2020s') return year >= 2020 && year <= 2029;
  if (filter === '2010s') return year >= 2010 && year <= 2019;
  if (filter === '2000s') return year >= 2000 && year <= 2009;
  return year < 2000;
}

function formatCompactCount(num: number): string {
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(Math.round(num));
}

export function ExplorePage() {
  const repo = getRepository();
  const queryClient = useQueryClient();
  const openItemDetail = useAppStore((s) => s.openItemDetail);
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';

  const [query, setQuery] = useState('');
  const [searchScope, setSearchScope] = useState<string>('all');
  const [matchField, setMatchField] = useState<OnlineMatchField>('all');
  const [yearFilter, setYearFilter] = useState<YearFilterId>('all');
  const [minRating, setMinRating] = useState<0 | 7 | 8>(0);
  const [sortBy, setSortBy] = useState<OnlineSortId>('relevance');

  const [resultLayout, setResultLayout] = useState<'merged' | 'grouped'>('merged');
  const [pluginBatches, setPluginBatches] = useState<ProviderSearchBatch[]>([]);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [searchingPlugins, setSearchingPlugins] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showSourceDrawer, setShowSourceDrawer] = useState(false);
  const [showPluginManager, setShowPluginManager] = useState(false);
  const [inspectingMeta, setInspectingMeta] = useState<NormalizedMetadata | null>(null);
  const [importingMeta, setImportingMeta] = useState<NormalizedMetadata | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => repo.listCategories(false),
  });

  const archiveCategories = useMemo(
    () => categories.filter((c) => c.recordMode === 'archive'),
    [categories],
  );

  const { data: libraryArchiveItems = [] } = useQuery({
    queryKey: ['items', 'exploreDedupIndex', archiveCategories.map((c) => c.id).join(',')],
    queryFn: async () => {
      const lists = await Promise.all(
        archiveCategories.map((c) => repo.listItems({ categoryId: c.id, limit: 500 })),
      );
      return lists.flat();
    },
    enabled: archiveCategories.length > 0,
  });

  const findExistingItem = useMemo(() => {
    const byExternal = new Map<string, Item>();
    const bySourceUrl = new Map<string, Item>();
    const byNormTitle = new Map<string, Item[]>();
    const slugByCatId = new Map(archiveCategories.map((c) => [c.id, c.slug]));
    const screenSet = new Set(['movie', 'tv', 'anime']);

    for (const item of libraryArchiveItems) {
      if (item.providerId && item.externalId) {
        byExternal.set(`${item.providerId}::${item.externalId}`, item);
      }
      if (item.sourceUrl) {
        bySourceUrl.set(item.sourceUrl.trim().replace(/\/+$/, ''), item);
      }
      for (const t of [normDedupTitle(item.title), normDedupTitle(item.originalTitle)]) {
        if (!t) continue;
        const arr = byNormTitle.get(t) ?? [];
        arr.push(item);
        byNormTitle.set(t, arr);
      }
    }

    return (meta: NormalizedMetadata): Item | null => {
      const extHit = byExternal.get(`${meta.providerId}::${meta.externalId}`);
      if (extHit) return extHit;
      if (meta.sourceUrl) {
        const urlHit = bySourceUrl.get(meta.sourceUrl.trim().replace(/\/+$/, ''));
        if (urlHit) return urlHit;
      }
      for (const key of [normDedupTitle(meta.title), normDedupTitle(meta.originalTitle)]) {
        if (!key) continue;
        const candidates = byNormTitle.get(key);
        if (!candidates) continue;
        const hit = candidates.find((cand) => {
          if (meta.releaseYear && cand.releaseYear && Math.abs(meta.releaseYear - cand.releaseYear) > 1) {
            return false;
          }
          const candSlug = slugByCatId.get(cand.categoryId);
          if (!meta.categoryHint || !candSlug) return true;
          if (candSlug === meta.categoryHint) return true;
          if (screenSet.has(candSlug) && screenSet.has(meta.categoryHint)) return true;
          return false;
        });
        if (hit) return hit;
      }
      return null;
    };
  }, [archiveCategories, libraryArchiveItems]);

  const { data: plugins = [] } = useQuery({
    queryKey: ['plugins'],
    queryFn: () => repo.listPlugins(),
  });

  const togglePluginMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      repo.togglePlugin(id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['plugins'] }),
  });

  const scopePlugins = useMemo(
    () =>
      plugins.filter(
        (p) =>
          searchScope === 'all' ||
          p.supportedCategories.length === 0 ||
          p.supportedCategories.includes(searchScope),
      ),
    [plugins, searchScope],
  );

  const enabledScopeCount = scopePlugins.filter((p) => p.enabled).length;

  const filterAndSortItems = useMemo(() => {
    return (items: NormalizedMetadata[]) => {
      const filtered = items.filter((item) => {
        if (!matchesOnlineSearchField(item, lastSearchedQuery, matchField)) return false;
        if (!matchesYearFilter(item.releaseYear, yearFilter)) return false;
        if (minRating > 0 && (item.sourceRating ?? 0) < minRating) return false;
        return true;
      });

      return [...filtered].sort((a, b) => {
        if (sortBy === 'popularity') {
          const diff = (b.popularity ?? -1) - (a.popularity ?? -1);
          if (diff !== 0) return diff;
        } else if (sortBy === 'rating') {
          const diff = (b.sourceRating ?? -1) - (a.sourceRating ?? -1);
          if (diff !== 0) return diff;
          const cntDiff = (b.sourceRatingCount ?? -1) - (a.sourceRatingCount ?? -1);
          if (cntDiff !== 0) return cntDiff;
        } else if (sortBy === 'year_desc') {
          const diff = (b.releaseYear ?? -1) - (a.releaseYear ?? -1);
          if (diff !== 0) return diff;
        } else if (sortBy === 'year_asc') {
          const diff = (a.releaseYear ?? 99999) - (b.releaseYear ?? 99999);
          if (diff !== 0) return diff;
        }
        return (
          scoreFuzzyRelevance(b, lastSearchedQuery, matchField) -
          scoreFuzzyRelevance(a, lastSearchedQuery, matchField)
        );
      });
    };
  }, [lastSearchedQuery, matchField, minRating, sortBy, yearFilter]);

  const rawTotalCount = useMemo(
    () => pluginBatches.reduce((sum, b) => sum + b.items.length, 0),
    [pluginBatches],
  );

  const mergedResults = useMemo(
    () => filterAndSortItems(pluginBatches.flatMap((b) => b.items)),
    [filterAndSortItems, pluginBatches],
  );

  const filteredBatches = useMemo(
    () =>
      pluginBatches.map((b) => ({
        ...b,
        items: filterAndSortItems(b.items),
      })),
    [filterAndSortItems, pluginBatches],
  );

  const errorBatches = useMemo(
    () => pluginBatches.filter((b) => Boolean(b.error)),
    [pluginBatches],
  );

  const hasActiveResultFilters =
    matchField !== 'all' || yearFilter !== 'all' || minRating > 0 || sortBy !== 'relevance';

  const resetResultFilters = () => {
    setMatchField('all');
    setYearFilter('all');
    setMinRating(0);
    setSortBy('relevance');
  };

  const executePluginSearch = async (searchText: string, scope: string) => {
    const trimmed = searchText.trim();
    if (!trimmed) return;
    setSearchingPlugins(true);
    setStatusMessage(null);
    setLastSearchedQuery(trimmed);
    try {
      const batches = await repo.searchMetadataPlugins(
        trimmed,
        scope === 'all' ? undefined : scope,
      );
      setPluginBatches(batches);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : '搜索失败');
    } finally {
      setSearchingPlugins(false);
    }
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await executePluginSearch(query, searchScope);
  };

  const renderMetaCard = (meta: NormalizedMetadata, idx = 0) => {
    const isSquare = meta.categoryHint === 'music';
    const safeSourceHref = safeExternalHref(meta.sourceUrl);
    const existingItem = findExistingItem(meta);
    return (
      <div
        key={`${meta.providerId}-${meta.externalId}`}
        role="button"
        tabIndex={0}
        onClick={() => setInspectingMeta(meta)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setInspectingMeta(meta);
          }
        }}
        className={
          isHakimi
            ? 'hakimi-dispatch-card group relative flex cursor-pointer items-start gap-3.5 p-4 text-left'
            : isGlitch
              ? 'glitch-explore-card group relative flex cursor-pointer items-start gap-3.5 p-4 text-left'
              : 'elevated-card elevated-card-interactive group relative flex cursor-pointer items-start gap-3.5 overflow-hidden rounded-2xl p-3.5 text-left'
        }
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute right-3 top-1.5 font-mono font-black ${
            isHakimi
              ? 'text-3xl italic opacity-12'
              : isGlitch
                ? 'text-xs tracking-widest opacity-30'
                : 'text-2xl italic opacity-[0.055]'
          }`}
          style={isGlitch ? { color: 'var(--glitch-cyan)' } : undefined}
        >
          {isGlitch ? `SIG·${String(idx + 1).padStart(2, '0')}` : String(idx + 1).padStart(2, '0')}
        </span>
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden ${
            isHakimi
              ? '-rotate-2 border-2 border-[var(--hakimi-mat)] shadow-[4px_4px_0_var(--hakimi-cobalt)]'
              : isGlitch
                ? 'glitch-poster-frame shadow-[-2px_-2px_0_var(--glitch-cyan),2px_2px_0_var(--glitch-magenta)]'
                : 'rounded-xl'
          } ${
            isSquare ? 'h-16 w-16' : 'h-[88px] w-[60px]'
          }`}
          style={{ backgroundColor: 'var(--surface-subtle)' }}
        >
          <CoverImage
            src={meta.coverUrl}
            alt={meta.title}
            className="h-full w-full object-cover"
            fallback={<ImageIcon weight="duotone" className="h-5 w-5 opacity-35" />}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-sm font-semibold">
              {meta.title}
              {meta.releaseYear ? (
                <span className="ml-1 font-normal opacity-65">({meta.releaseYear})</span>
              ) : null}
            </h3>
            {meta.categoryHint && (
              <span
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {CATEGORY_HINT_LABEL[meta.categoryHint] ?? meta.categoryHint}
              </span>
            )}
            {meta.sourceRating !== null && meta.sourceRating !== undefined && (
              <span
                className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                style={{ backgroundColor: 'var(--hl-yellow)', color: 'var(--text-primary)' }}
                title={`${meta.providerName} 评分`}
              >
                <Star weight="fill" className="h-2.5 w-2.5" style={{ color: 'var(--accent)' }} />
                {meta.sourceRating.toFixed(1)}
              </span>
            )}
            {meta.popularity !== null && meta.popularity !== undefined && meta.popularity > 0 && (
              <span
                className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] tabular-nums"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Fire weight="duotone" className="h-2.5 w-2.5" />
                {formatCompactCount(meta.popularity)}
              </span>
            )}
          </div>

          <div
            className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span>{meta.providerName}</span>
            {meta.creator && (
              <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                · {meta.creator}
              </span>
            )}
            {meta.originalTitle && meta.originalTitle !== meta.title && (
              <span className="truncate opacity-80">· {meta.originalTitle}</span>
            )}
          </div>

          {meta.synopsis && (
            <p
              className="mt-1.5 line-clamp-2 text-xs leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {meta.synopsis}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              点击查看详情
            </span>
            {safeSourceHref && (
              <a
                href={safeSourceHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 font-medium hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                <span>来源页面</span>
                <ArrowSquareOut weight="bold" className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>

        {existingItem ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openItemDetail(existingItem.id);
            }}
            className="pressable inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
              border: '1px solid var(--border-subtle)',
            }}
            title="已在藏品库中，点击查看我的记录"
          >
            <CheckCircle weight="duotone" className="h-4 w-4" />
            已入库
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setImportingMeta(meta);
            }}
            className="pressable-tactile inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-medium text-white shadow-sm"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <BookmarkSimple weight="duotone" className="h-4 w-4" />
            入库
          </button>
        )}
      </div>
    );
  };

  const searchPlaceholder =
    matchField === 'creator'
      ? '输入作者、导演、歌手、开发商或制作公司名...'
      : matchField === 'title'
        ? '仅按作品名称精确检索...'
        : '搜索作品名、作者、导演或制作公司（不匹配简介）...';

  return (
    <div className="safe-page-pt safe-page-pb animate-page-enter flex h-full flex-col overflow-y-auto px-4 md:px-6">
      <div className="mx-auto flex w-full max-w-5xl flex-col">
        {/* 顶栏 */}
        <header className="mb-5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-semibold tracking-tight">在线发现</h1>
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              从外部数据源检索并入库
            </span>
          </div>

          {/* 聚焦型搜索栏 */}
          <form onSubmit={(e) => void handleSearchSubmit(e)} className="mt-4 flex gap-2">
            <div className="elevated-card flex flex-1 items-center gap-2.5 rounded-2xl px-4 py-2.5">
              <MagnifyingGlass
                weight="duotone"
                className="h-5 w-5 shrink-0"
                style={{ color: 'var(--accent)' }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searchingPlugins}
              className="pressable rounded-2xl px-5 text-sm font-medium text-white shadow-sm disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {searchingPlugins ? '搜索中' : '搜索'}
            </button>
          </form>

          <div className="mt-3 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* 范围胶囊 */}
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                  {SEARCH_SCOPES.map((s) => {
                    const active = searchScope === s.slug;
                    return (
                      <button
                        key={s.slug}
                        type="button"
                        onClick={() => {
                          setSearchScope(s.slug);
                          if (query.trim()) void executePluginSearch(query, s.slug);
                        }}
                        className="pressable inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'var(--surface-subtle)',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        {s.slug !== 'all' && (
                          <CategoryIcon
                            slug={s.slug === 'screen' ? 'movie' : s.slug}
                            weight={active ? 'fill' : 'duotone'}
                            className="h-3.5 w-3.5"
                          />
                        )}
                        <span>{s.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* 精简工具组：折叠式数据源开关 + 排序视图切换 */}
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowSourceDrawer((v) => !v)}
                    className="pressable inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-medium"
                    style={{
                      backgroundColor: showSourceDrawer
                        ? 'var(--accent-soft)'
                        : 'var(--surface-subtle)',
                      color: showSourceDrawer ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <PlugsConnected weight="duotone" className="h-3.5 w-3.5" />
                    <span>
                      来源 {enabledScopeCount}/{scopePlugins.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setResultLayout((l) => (l === 'merged' ? 'grouped' : 'merged'))
                    }
                    className="pressable inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5"
                    style={{
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                    title="切换结果排布"
                  >
                    {resultLayout === 'merged' ? (
                      <Rows weight="duotone" className="h-3.5 w-3.5" />
                    ) : (
                      <SquaresFour weight="duotone" className="h-3.5 w-3.5" />
                    )}
                    <span>{resultLayout === 'merged' ? '综合' : '按源'}</span>
                  </button>
                </div>
              </div>

              {/* 匹配维度切换（支持作者/导演/制作方聚焦，不匹配简介） */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span style={{ color: 'var(--text-secondary)' }}>匹配范围：</span>
                {MATCH_FIELDS.map((f) => {
                  const active = matchField === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMatchField(f.id)}
                      className="pressable rounded-lg px-2.5 py-1 font-medium"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {/* 结果二次筛选与排序条（年份、最低评分、热度/评分/年份排序） */}
              {pluginBatches.length > 0 && (
                <div
                  className="elevated-card animate-page-enter flex flex-col gap-2 rounded-2xl p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <FunnelSimple weight="duotone" className="h-3.5 w-3.5" />
                        筛选
                      </span>
                      <select
                        aria-label="按年份筛选"
                        value={yearFilter}
                        onChange={(e) => setYearFilter(e.target.value as YearFilterId)}
                        className="rounded-xl border px-2.5 py-1 text-xs outline-none"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {YEAR_FILTERS.map((y) => (
                          <option key={y.id} value={y.id}>
                            {y.label}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="按最低评分筛选"
                        value={minRating}
                        onChange={(e) => setMinRating(Number(e.target.value) as 0 | 7 | 8)}
                        className="rounded-xl border px-2.5 py-1 text-xs outline-none"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <option value={0}>不限评分</option>
                        <option value={7}>评分 ≥ 7.0</option>
                        <option value={8}>评分 ≥ 8.0</option>
                      </select>

                      <select
                        aria-label="结果排序方式"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as OnlineSortId)}
                        className="rounded-xl border px-2.5 py-1 text-xs outline-none"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {SORT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            排序：{opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      <span className="tabular-nums">
                        显示 {mergedResults.length} / {rawTotalCount} 条
                      </span>
                      {hasActiveResultFilters && (
                        <button
                          type="button"
                          onClick={resetResultFilters}
                          className="font-medium"
                          style={{ color: 'var(--accent)' }}
                        >
                          重置筛选
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 折叠式数据源快捷开关 */}
              {showSourceDrawer && (
                <div className="elevated-card animate-page-enter rounded-2xl p-3 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                      勾选启用本次检索的数据源
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPluginManager(true)}
                      className="inline-flex items-center gap-1 font-medium"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Sliders weight="duotone" className="h-3.5 w-3.5" />
                      导入或管理插件
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {scopePlugins.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          togglePluginMutation.mutate({ id: p.id, enabled: !p.enabled })
                        }
                        className="pressable inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium"
                        style={{
                          backgroundColor: p.enabled
                            ? 'var(--accent-soft)'
                            : 'var(--surface-subtle)',
                          color: p.enabled ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {p.enabled && <Check weight="bold" className="h-3 w-3" />}
                        <span>{p.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
        </header>

        {statusMessage && (
          <div
            className="animate-page-enter mb-4 rounded-2xl px-4 py-2.5 text-xs font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {statusMessage}
          </div>
        )}

        {/* 结果区 */}
        <section className="flex flex-col gap-3">
            {pluginBatches.length === 0 ? (
              <div className="elevated-card flex flex-col items-center justify-center rounded-3xl py-16 text-center">
                <Compass
                  weight="duotone"
                  className="mb-2.5 h-10 w-10 opacity-50"
                  style={{ color: 'var(--accent)' }}
                />
                <p className="text-sm font-medium">发现新作品并归入藏品库</p>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  支持按作品名、作者、导演或制作公司检索，结果可按年份/热度/评分筛选
                </p>
              </div>
            ) : resultLayout === 'merged' ? (
              <>
                {errorBatches.length > 0 && (
                  <div
                    className="rounded-xl px-3.5 py-2 text-[11px]"
                    style={{
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    部分来源暂不可用：{errorBatches.map((b) => b.providerName).join('、')}
                  </div>
                )}
                {mergedResults.length === 0 ? (
                  <p
                    className="py-12 text-center text-xs"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {rawTotalCount > 0
                      ? '当前筛选条件下无匹配结果，可调整年份/评分条件或点击「重置筛选」'
                      : '当前范围下暂无结果，可切换至「全部」或启用更多数据源'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    {mergedResults.map((m, i) => renderMetaCard(m, i))}
                  </div>
                )}
              </>
            ) : (
              filteredBatches.map((batch) => (
                <div key={batch.providerId} className="elevated-card rounded-2xl p-4">
                  <div className="mb-3 flex items-center justify-between text-xs font-semibold">
                    <span>{batch.providerName}</span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {batch.error ? '暂不可用' : `${batch.items.length} 条`}
                    </span>
                  </div>
                  {batch.error ? (
                    <p className="text-xs text-red-500">{batch.error}</p>
                  ) : batch.items.length === 0 ? (
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      当前筛选条件下无匹配结果
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {batch.items.map((m, i) => renderMetaCard(m, i))}
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
      </div>

      {showPluginManager && <PluginManagerModal onClose={() => setShowPluginManager(false)} />}

      {inspectingMeta && (() => {
        const matched = findExistingItem(inspectingMeta);
        return (
          <MetadataDetailModal
            meta={inspectingMeta}
            categories={categories}
            fallbackScopeSlug={searchScope}
            existingItemId={matched?.id ?? null}
            existingCompletedCount={matched?.completedCount}
            onClose={() => setInspectingMeta(null)}
            onImport={(enriched) => {
              setInspectingMeta(null);
              setImportingMeta(enriched);
            }}
            onJumpExisting={(existingId) => {
              setInspectingMeta(null);
              openItemDetail(existingId);
            }}
          />
        );
      })()}

      {importingMeta && (
        <ImportMetadataModal
          meta={importingMeta}
          categories={categories}
          fallbackScopeSlug={searchScope}
          onClose={() => setImportingMeta(null)}
          onImported={(itemId, shouldOpen, catName) => {
            setImportingMeta(null);
            setStatusMessage(`已将《${importingMeta.title}》存入「${catName}」`);
            if (shouldOpen) openItemDetail(itemId);
          }}
          onJumpExisting={(existingId) => {
            setImportingMeta(null);
            openItemDetail(existingId);
          }}
        />
      )}
    </div>
  );
}
