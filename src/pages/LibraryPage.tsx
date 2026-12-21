import {
  ArrowsDownUp,
  CaretDown,
  CaretRight,
  DiceFive,
  Folders,
  FunnelSimple,
  ListBullets,
  MagnifyingGlass,
  Plus,
  Rows,
  SquaresFour,
  Star,
  Tag,
  X,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { CategoryIcon } from '@/components/CategoryIcon';
import { CoverImage } from '@/components/CoverImage';
import { CategoryManagerModal } from '@/components/CategoryManagerModal';
import { ItemFormModal } from '@/components/ItemFormModal';
import { WishlistBlindBoxModal } from '@/components/WishlistBlindBoxModal';
import { getRepository } from '@/services/repository';
import { useAppStore } from '@/stores/useAppStore';
import type { Item, ItemStatus, SortField } from '@/types/domain';
import { resolveItemCoverSrc } from '@/utils/file';

const STATUS_LABEL: Record<ItemStatus, string> = {
  wishlist: '想看',
  in_progress: '进行中',
  completed: '已完成',
  on_hold: '搁置',
  dropped: '抛弃',
};

const STATUS_FILTERS: { id: ItemStatus | null; label: string }[] = [
  { id: null, label: '全部' },
  { id: 'wishlist', label: '想看' },
  { id: 'in_progress', label: '进行中' },
  { id: 'completed', label: '已完成' },
  { id: 'on_hold', label: '搁置' },
  { id: 'dropped', label: '抛弃' },
];

const SORT_OPTIONS: { id: SortField; label: string }[] = [
  { id: 'time', label: '时间' },
  { id: 'rating', label: '评分' },
  { id: 'count', label: '次数' },
  { id: 'alpha', label: '字母' },
];

type ReleaseYearFilter = 'all' | 'recent3' | '2020s' | '2010s' | '2000s' | 'earlier';
type ProgressFilter = 'all' | 'ongoing' | 'rewatched' | 'unwatched';
type GroupByMode = 'none' | 'record_year' | 'rating_tier' | 'status';

const RELEASE_YEAR_OPTIONS: { id: ReleaseYearFilter; label: string }[] = [
  { id: 'all', label: '发行：全部' },
  { id: 'recent3', label: '近三年发行' },
  { id: '2020s', label: '2020 年代' },
  { id: '2010s', label: '2010 年代' },
  { id: '2000s', label: '2000 年代' },
  { id: 'earlier', label: '2000 年前' },
];

const PROGRESS_OPTIONS: { id: ProgressFilter; label: string }[] = [
  { id: 'all', label: '进度：全部' },
  { id: 'ongoing', label: '进行中轮次' },
  { id: 'rewatched', label: '重刷 ≥ 2 次' },
  { id: 'unwatched', label: '未品鉴' },
];

const GROUP_BY_OPTIONS: { id: GroupByMode; label: string }[] = [
  { id: 'none', label: '不分组' },
  { id: 'record_year', label: '按品鉴年份' },
  { id: 'rating_tier', label: '按评分档次' },
  { id: 'status', label: '按状态' },
];

const STATUS_GROUP_ORDER: ItemStatus[] = ['in_progress', 'wishlist', 'completed', 'on_hold', 'dropped'];

function pickItemRating(item: Item, metric: 'latest' | 'max' | 'avg'): number | null {
  if (metric === 'max') return item.maxRating;
  if (metric === 'avg') return item.avgRating;
  return item.latestRating;
}

function getRatingTier(score: number | null): { key: string; label: string; order: number } {
  if (score === null) return { key: 'unrated', label: '未评分', order: 5 };
  if (score >= 9.0) return { key: '9+', label: '9.0+ · 极佳', order: 1 };
  if (score >= 8.0) return { key: '8+', label: '8.0–8.9 · 优秀', order: 2 };
  if (score >= 7.0) return { key: '7+', label: '7.0–7.9 · 良好', order: 3 };
  return { key: '<7', label: '7.0 以下', order: 4 };
}

function extractYear(dateStr: string | null | undefined): string | null {
  if (!dateStr || dateStr.length < 4) return null;
  const y = dateStr.slice(0, 4);
  return /^\d{4}$/.test(y) ? y : null;
}

function aspectClass(ratio: string | undefined): string {
  if (ratio === '1:1') return 'aspect-square';
  if (ratio === '3:4') return 'aspect-[3/4]';
  return 'aspect-[2/3]';
}

export function LibraryPage() {
  const repo = getRepository();
  const queryClient = useQueryClient();
  const activeCategoryId = useAppStore((s) => s.activeCategoryId);
  const setActiveCategoryId = useAppStore((s) => s.setActiveCategoryId);
  const statusFilter = useAppStore((s) => s.statusFilter);
  const setStatusFilter = useAppStore((s) => s.setStatusFilter);
  const openItemDetail = useAppStore((s) => s.openItemDetail);
  const viewMode = useAppStore((s) => s.viewMode);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const sortBy = useAppStore((s) => s.sortBy);
  const sortDir = useAppStore((s) => s.sortDir);
  const ratingMetric = useAppStore((s) => s.ratingMetric);
  const setSort = useAppStore((s) => s.setSort);
  const enableWishlistBlindBox = useAppStore((s) => s.enableWishlistBlindBox);
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [showBlindBox, setShowBlindBox] = useState(false);
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [tagLogic, setTagLogic] = useState<'and' | 'or'>('and');
  const [releaseYearFilter, setReleaseYearFilter] = useState<ReleaseYearFilter>('all');
  const [recordYearFilter, setRecordYearFilter] = useState<string>('all');
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('all');
  const [groupBy, setGroupBy] = useState<GroupByMode>('none');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchAllCategories, setSearchAllCategories] = useState(true);
  const [searchItemsOnly, setSearchItemsOnly] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => repo.listCategories(false),
  });

  const { data: tags = [] } = useQuery({
    queryKey: ['tags'],
    queryFn: () => repo.listTags(),
  });

  const builtinCategories = useMemo(() => categories.filter((c) => c.isBuiltin), [categories]);
  const customCategories = useMemo(() => categories.filter((c) => !c.isBuiltin), [categories]);
  const archiveCategories = useMemo(
    () => categories.filter((c) => c.recordMode !== 'log'),
    [categories],
  );
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );
  const activeCategory = categories.find((c) => c.id === activeCategoryId) ?? categories[0];

  const isSearchingLocal = searchQuery.trim().length > 0;
  const { data: rawSearchHits = [], isFetching: searchingLocal } = useQuery({
    queryKey: ['libraryLocalSearch', searchQuery],
    queryFn: () => repo.globalSearch(searchQuery, 50),
    enabled: isSearchingLocal,
  });

  const localSearchHits = useMemo(() => {
    return rawSearchHits.filter((hit) => {
      if (searchItemsOnly && hit.entityType !== 'item') return false;
      if (!searchAllCategories && activeCategory?.id && hit.categoryId !== activeCategory.id) {
        return false;
      }
      return true;
    });
  }, [activeCategory?.id, rawSearchHits, searchAllCategories, searchItemsOnly]);

  const { data: rawItems = [] } = useQuery({
    queryKey: [
      'items',
      activeCategory?.id,
      statusFilter,
      sortBy,
      sortDir,
      ratingMetric,
    ],
    queryFn: () =>
      repo.listItems({
        categoryId: activeCategory!.id,
        status: statusFilter ?? undefined,
        sortBy,
        sortDir,
        ratingMetric,
        limit: 500,
      }),
    enabled: Boolean(activeCategory?.id),
  });

  const isArchiveMode = activeCategory?.recordMode !== 'log';
  const currentYear = new Date().getFullYear();

  const availableRecordYears = useMemo(() => {
    const years = new Set<string>();
    for (const item of rawItems) {
      const y = extractYear(isArchiveMode ? item.lastOccurredOn : (item.lastOccurredOn ?? item.createdAt));
      if (y) years.add(y);
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [isArchiveMode, rawItems]);

  const items = useMemo(() => {
    return rawItems.filter((item) => {
      if (selectedTagIds.length > 0) {
        const itemTags = item.tagIds ?? [];
        const matched =
          tagLogic === 'and'
            ? selectedTagIds.every((tid) => itemTags.includes(tid))
            : selectedTagIds.some((tid) => itemTags.includes(tid));
        if (!matched) return false;
      }

      if (isArchiveMode && releaseYearFilter !== 'all') {
        const ry = item.releaseYear;
        if (ry === null) return false;
        if (releaseYearFilter === 'recent3' && ry < currentYear - 2) return false;
        if (releaseYearFilter === '2020s' && (ry < 2020 || ry > 2029)) return false;
        if (releaseYearFilter === '2010s' && (ry < 2010 || ry > 2019)) return false;
        if (releaseYearFilter === '2000s' && (ry < 2000 || ry > 2009)) return false;
        if (releaseYearFilter === 'earlier' && ry >= 2000) return false;
      }

      if (recordYearFilter !== 'all') {
        const y = extractYear(
          isArchiveMode ? item.lastOccurredOn : (item.lastOccurredOn ?? item.createdAt),
        );
        if (recordYearFilter === 'unrecorded') {
          if (y !== null) return false;
        } else if (y !== recordYearFilter) {
          return false;
        }
      }

      if (isArchiveMode && progressFilter !== 'all') {
        const ongoing = Boolean(item.hasOngoingRound);
        if (progressFilter === 'ongoing' && !ongoing) return false;
        if (progressFilter === 'rewatched' && item.completedCount < 2) return false;
        if (progressFilter === 'unwatched' && (item.completedCount > 0 || ongoing)) return false;
      }

      return true;
    });
  }, [
    currentYear,
    isArchiveMode,
    progressFilter,
    rawItems,
    recordYearFilter,
    releaseYearFilter,
    selectedTagIds,
    tagLogic,
  ]);

  const effectiveGroupBy: GroupByMode =
    !isArchiveMode
      ? 'none'
      : groupBy === 'rating_tier' && !activeCategory?.enableRating
        ? 'none'
        : groupBy;

  const archiveGroups = useMemo(() => {
    if (!isArchiveMode || effectiveGroupBy === 'none') return [];

    if (effectiveGroupBy === 'record_year') {
      const map = new Map<string, Item[]>();
      for (const item of items) {
        const y = extractYear(item.lastOccurredOn) ?? '未品鉴';
        const arr = map.get(y) ?? [];
        arr.push(item);
        map.set(y, arr);
      }
      return Array.from(map.entries())
        .sort(([a], [b]) => {
          if (a === '未品鉴') return 1;
          if (b === '未品鉴') return -1;
          return b.localeCompare(a);
        })
        .map(([key, list]) => ({
          key: `year-${key}`,
          label: key === '未品鉴' ? '未品鉴' : `${key} 年`,
          items: list,
        }));
    }

    if (effectiveGroupBy === 'rating_tier') {
      const buckets = new Map<string, { label: string; order: number; items: Item[] }>();
      for (const item of items) {
        const tier = getRatingTier(pickItemRating(item, ratingMetric));
        const cur = buckets.get(tier.key) ?? { label: tier.label, order: tier.order, items: [] };
        cur.items.push(item);
        buckets.set(tier.key, cur);
      }
      return Array.from(buckets.entries())
        .sort(([, a], [, b]) => a.order - b.order)
        .map(([key, bucket]) => ({
          key: `rating-${key}`,
          label: bucket.label,
          items: bucket.items,
        }));
    }

    const byStatus = new Map<ItemStatus, Item[]>();
    for (const item of items) {
      const arr = byStatus.get(item.status) ?? [];
      arr.push(item);
      byStatus.set(item.status, arr);
    }
    return STATUS_GROUP_ORDER.filter((st) => (byStatus.get(st)?.length ?? 0) > 0).map((st) => ({
      key: `status-${st}`,
      label: STATUS_LABEL[st],
      items: byStatus.get(st)!,
    }));
  }, [effectiveGroupBy, isArchiveMode, items, ratingMetric]);

  const logGroupsByMonth = useMemo(() => {
    if (activeCategory?.recordMode !== 'log') return [];
    const map = new Map<string, Item[]>();
    for (const item of items) {
      const dateStr = item.lastOccurredOn ?? item.createdAt;
      const ym = dateStr.length >= 7 ? dateStr.slice(0, 7) : '未归档';
      const arr = map.get(ym) ?? [];
      arr.push(item);
      map.set(ym, arr);
    }
    return Array.from(map.entries());
  }, [activeCategory?.recordMode, items]);

  const cardAspect = aspectClass(activeCategory?.coverAspectRatio);
  const hasNarrowingFilter = Boolean(
    statusFilter ||
      selectedTagIds.length > 0 ||
      (isArchiveMode && releaseYearFilter !== 'all') ||
      recordYearFilter !== 'all' ||
      (isArchiveMode && progressFilter !== 'all') ||
      effectiveGroupBy !== 'none',
  );
  const hasActiveFilter = Boolean(hasNarrowingFilter || sortBy !== 'time' || sortDir !== 'desc');
  const selectedTagObjects = useMemo(
    () => tags.filter((t) => selectedTagIds.includes(t.id)),
    [selectedTagIds, tags],
  );

  const toggleTagSelection = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const resetAllFilters = () => {
    setStatusFilter(null);
    setSelectedTagIds([]);
    setTagLogic('and');
    setReleaseYearFilter('all');
    setRecordYearFilter('all');
    setProgressFilter('all');
    setGroupBy('none');
    setCollapsedGroups({});
    setSort('time', 'desc');
  };

  const renderArchiveCollection = (list: Item[]) => {
    if (viewMode === 'grid') {
      if (isHakimi) {
        return (
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {list.map((item, idx) => {
              const displayRating = pickItemRating(item, ratingMetric);
              const serialNum = String(idx + 1).padStart(2, '0');
              const mountMode = idx % 2 === 0 ? 'tape' : 'corners';
              const itemCoverSrc = resolveItemCoverSrc(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  data-mount={mountMode}
                  onClick={() => openItemDetail(item.id)}
                  className="hakimi-poster-card group relative flex flex-col text-left"
                >
                  <div className={`hakimi-poster-frame relative flex ${cardAspect} w-full items-end overflow-hidden p-2.5`} style={{ backgroundColor: 'var(--surface-subtle)' }}>
                    {itemCoverSrc ? (
                      <CoverImage src={itemCoverSrc} alt={item.title} className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                        <CategoryIcon slug={activeCategory?.slug} icon={activeCategory?.icon} weight="duotone" className="h-9 w-9 opacity-50" />
                        <span className="line-clamp-2 text-xs font-medium opacity-75">{item.title}</span>
                      </div>
                    )}
                    <span className="absolute right-0 top-0 z-10 px-1.5 py-0.5 font-mono text-[10px] font-black text-white" style={{ backgroundColor: 'var(--hakimi-ink)' }}>
                      #{serialNum}
                    </span>
                    {activeCategory?.enableRating && displayRating !== null && (
                      <span className="relative z-10 inline-flex items-center gap-1 px-2 py-0.5 font-mono text-xs font-bold text-white" style={{ backgroundColor: 'var(--accent)' }}>
                        ★ {displayRating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="hakimi-poster-caption w-full">
                    <h2 className="truncate text-sm font-semibold">{item.title}</h2>
                    <div className="mt-0.5 flex items-center justify-between font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      <span>{STATUS_LABEL[item.status]}</span>
                      {item.releaseYear && <span>{item.releaseYear}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        );
      }
      if (isGlitch) {
        return (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {list.map((item, idx) => {
              const displayRating = pickItemRating(item, ratingMetric);
              const frameNo = String(idx + 1).padStart(2, '0');
              const itemCoverSrc = resolveItemCoverSrc(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openItemDetail(item.id)}
                  className="glitch-poster-card group relative flex flex-col text-left"
                >
                  <div
                    className={`glitch-poster-frame relative flex ${cardAspect} w-full items-end overflow-hidden p-2.5`}
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                  >
                    {itemCoverSrc ? (
                      <CoverImage
                        src={itemCoverSrc}
                        alt={item.title}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                        <CategoryIcon slug={activeCategory?.slug} icon={activeCategory?.icon} weight="duotone" className="h-9 w-9 opacity-50" />
                        <span className="line-clamp-2 text-xs font-medium opacity-75">{item.title}</span>
                      </div>
                    )}
                    <span
                      className="absolute right-1.5 top-1.5 z-10 border px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider"
                      style={{
                        backgroundColor: 'var(--surface-elevated)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--glitch-cyan)',
                      }}
                    >
                      FRM·{frameNo}
                    </span>
                    {activeCategory?.enableRating && displayRating !== null && (
                      <span
                        className="relative z-10 inline-flex items-center gap-1 px-2 py-0.5 font-mono text-xs font-bold"
                        style={{ backgroundColor: 'var(--glitch-magenta)', color: '#ffffff' }}
                      >
                        ★ {displayRating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="w-full pt-2">
                    <h2 className="truncate text-sm font-semibold">{item.title}</h2>
                    <div
                      className="mt-0.5 flex items-center justify-between font-mono text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>[{STATUS_LABEL[item.status]}]</span>
                      {item.releaseYear && <span>{item.releaseYear}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        );
      }
      return (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {list.map((item) => {
            const displayRating = pickItemRating(item, ratingMetric);
            const isSquareSleeve = activeCategory?.coverAspectRatio === '1:1';
            const itemCoverSrc = resolveItemCoverSrc(item);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openItemDetail(item.id)}
                className="hakimi-poster-card elevated-card poster-card-interactive group relative flex flex-col overflow-hidden rounded-2xl text-left"
              >
                <div
                  className={`hakimi-poster-frame relative flex ${cardAspect} w-full items-end overflow-hidden p-2.5 ${
                    isSquareSleeve ? 'ring-1 ring-inset ring-black/10 dark:ring-white/10' : ''
                  }`}
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  {itemCoverSrc ? (
                    <>
                      <CoverImage
                        src={itemCoverSrc}
                        alt={item.title}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                    </>
                  ) : (
                    <div
                      className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center"
                      style={{
                        background:
                          'linear-gradient(145deg, var(--accent-soft) 0%, var(--surface-subtle) 100%)',
                      }}
                    >
                      <CategoryIcon
                        slug={activeCategory?.slug}
                        icon={activeCategory?.icon}
                        weight="duotone"
                        className="h-9 w-9 opacity-50"
                      />
                      <span className="line-clamp-2 text-xs font-medium opacity-75">
                        {item.title}
                      </span>
                    </div>
                  )}

                  <span
                    className="absolute left-2 top-2 z-10 rounded-lg px-2 py-0.5 text-[10px] font-medium backdrop-blur-md"
                    style={{
                      backgroundColor: 'rgba(18, 20, 26, 0.56)',
                      color: '#ffffff',
                    }}
                  >
                    {STATUS_LABEL[item.status] ?? item.status}
                  </span>

                  {activeCategory?.enableRating && displayRating !== null && (
                    <span
                      className="relative z-10 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold shadow-sm backdrop-blur-md"
                      style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
                    >
                      <Star weight="fill" className="h-3 w-3" />
                      {displayRating.toFixed(1)}
                    </span>
                  )}
                </div>

                <div className="hakimi-poster-caption w-full p-3">
                  <h2 className="truncate text-sm font-semibold">{item.title}</h2>
                  <div
                    className="mt-1 flex items-center justify-between text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span>
                      {activeCategory?.enableCount
                        ? item.hasOngoingRound
                          ? '本轮进行中'
                          : item.completedCount > 0
                            ? `品鉴 ${item.completedCount} 次`
                            : '未品鉴'
                        : item.lastOccurredOn ?? '待记录'}
                    </span>
                    {item.releaseYear && <span>{item.releaseYear}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-2.5">
        {list.map((item) => {
          const displayRating = pickItemRating(item, ratingMetric);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => openItemDetail(item.id)}
              className="elevated-card elevated-card-interactive flex w-full items-center justify-between gap-3.5 rounded-2xl p-3.5 text-left"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <div
                  className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${
                    activeCategory?.coverAspectRatio === '1:1' ? 'h-14 w-14' : 'h-16 w-11'
                  }`}
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  <CoverImage
                    src={resolveItemCoverSrc(item)}
                    alt={item.title}
                    className="h-full w-full object-cover"
                    fallback={
                      <CategoryIcon
                        slug={activeCategory?.slug}
                        icon={activeCategory?.icon}
                        weight="duotone"
                        className="h-5 w-5 opacity-45"
                      />
                    }
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-sm font-semibold">{item.title}</h2>
                    <span
                      className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px]"
                      style={{
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {STATUS_LABEL[item.status]}
                    </span>
                  </div>
                  <p
                    className="mt-1 truncate text-xs"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {item.synopsis ?? item.lastOccurredOn ?? '暂无简介'}
                  </p>
                </div>
              </div>
              {activeCategory?.enableRating && displayRating !== null && (
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Star weight="fill" className="h-3.5 w-3.5" />
                  {displayRating.toFixed(1)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="animate-page-enter flex h-full flex-col">
      {/* 精简通透的顶栏：标题 + 快捷工具 + 分类条（适配移动端状态栏安全区与双行拇指触控） */}
      <header
        className="safe-header-pt sticky top-0 z-20 border-b px-4 pb-3 backdrop-blur-xl md:px-6"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">一份记录</h1>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-medium tabular-nums"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
            >
              {activeCategory?.name ?? ''} ·{' '}
              {items.length !== rawItems.length ? `${items.length} / ${rawItems.length}` : items.length}
            </span>
          </div>

          <div className="flex w-full min-w-0 items-center justify-end gap-1.5 sm:w-auto sm:flex-initial">
            {/* 库内实时搜索栏 */}
            <div
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs transition-colors focus-within:border-[var(--accent)] sm:w-64 sm:flex-initial sm:py-1.5"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                borderColor: isSearchingLocal ? 'var(--accent)' : 'transparent',
              }}
            >
              <MagnifyingGlass
                weight="duotone"
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: isSearchingLocal ? 'var(--accent)' : 'var(--text-secondary)' }}
              />
              <input
                type="search"
                aria-label="库内搜索"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchQuery('');
                }}
                placeholder="搜库内作品、作者、#标签、拼音..."
                className="min-w-0 flex-1 bg-transparent text-xs outline-none"
              />
              {isSearchingLocal && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清空库内搜索"
                  className="rounded p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFilterPanel((v) => !v)}
              className="pressable relative inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
              style={{
                backgroundColor:
                  showFilterPanel || hasActiveFilter
                    ? 'var(--accent-soft)'
                    : 'var(--surface-subtle)',
                color:
                  showFilterPanel || hasActiveFilter ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              <FunnelSimple weight={showFilterPanel || hasActiveFilter ? 'duotone' : 'regular'} className="h-4 w-4" />
              <span className="hidden sm:inline">筛选排序</span>
              {hasActiveFilter && (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </button>

            {activeCategory?.recordMode === 'archive' && (
              <>
                {enableWishlistBlindBox && (
                  <button
                    type="button"
                    onClick={() => setShowBlindBox(true)}
                    className="pressable inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
                    style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
                    title="从想看清单随机抽取一部"
                  >
                    <DiceFive weight="duotone" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                    <span className="hidden lg:inline">想看盲盒</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                  className="pressable shrink-0 rounded-xl p-2"
                  style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
                  aria-label="切换视图"
                  title={viewMode === 'grid' ? '切换列表视图' : '切换海报网格'}
                >
                  {viewMode === 'grid' ? (
                    <ListBullets weight="regular" className="h-4 w-4" />
                  ) : (
                    <SquaresFour weight="duotone" className="h-4 w-4" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowCategoryManager(true)}
              className="pressable inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
            >
              <Folders weight="duotone" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <span className="hidden sm:inline">管理分类</span>
            </button>
          </div>
        </div>

        {/* 库内搜索控制条（仅在输入检索词时出现） */}
        {isSearchingLocal && (
          <div className="mx-auto mt-2.5 flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span style={{ color: 'var(--text-secondary)' }}>范围：</span>
              <button
                type="button"
                onClick={() => setSearchAllCategories(true)}
                className="pressable rounded-lg px-2.5 py-1 font-medium"
                style={{
                  backgroundColor: searchAllCategories ? 'var(--accent)' : 'var(--surface-subtle)',
                  color: searchAllCategories ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                全库
              </button>
              <button
                type="button"
                onClick={() => setSearchAllCategories(false)}
                className="pressable rounded-lg px-2.5 py-1 font-medium"
                style={{
                  backgroundColor: !searchAllCategories ? 'var(--accent)' : 'var(--surface-subtle)',
                  color: !searchAllCategories ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                仅「{activeCategory?.name}」
              </button>
              <button
                type="button"
                onClick={() => setSearchItemsOnly((v) => !v)}
                className="pressable rounded-lg px-2.5 py-1 font-medium"
                style={{
                  backgroundColor: searchItemsOnly ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                  color: searchItemsOnly ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {searchItemsOnly ? '仅作品与创作者 ✓' : '含我的感受正文'}
              </button>
            </div>
            <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span>
                {searchingLocal ? '检索中…' : `找到 ${localSearchHits.length} 条匹配（不匹配简介）`}
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="font-medium"
                style={{ color: 'var(--accent)' }}
              >
                返回藏品库
              </button>
            </div>
          </div>
        )}

        {/* 分类条：作品与自定义视觉分隔（已移除冗余新建按钮） */}
        <div className="no-scrollbar mx-auto mt-3 flex max-w-6xl items-center gap-1.5 overflow-x-auto pb-0.5">
          {builtinCategories.map((cat) => {
            const selected = cat.id === activeCategory?.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-active={selected}
                onClick={() => setActiveCategoryId(cat.id)}
                className="hakimi-cat-tab glitch-cat-tab pressable inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium"
                style={{
                  backgroundColor: selected ? 'var(--accent)' : 'var(--surface-subtle)',
                  color: selected ? '#ffffff' : 'var(--text-secondary)',
                  boxShadow: selected ? '0 4px 12px -4px var(--accent-glow)' : 'none',
                }}
              >
                <CategoryIcon
                  slug={cat.slug}
                  icon={cat.icon}
                  weight={selected ? 'fill' : 'duotone'}
                  className="h-4 w-4"
                />
                <span>{cat.name}</span>
              </button>
            );
          })}

          {customCategories.length > 0 && (
            <>
              <span
                aria-hidden="true"
                className="mx-1.5 h-4 w-px shrink-0"
                style={{ backgroundColor: 'var(--border-strong)' }}
              />
              {customCategories.map((cat) => {
                const selected = cat.id === activeCategory?.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-active={selected}
                    onClick={() => setActiveCategoryId(cat.id)}
                    className="hakimi-cat-tab glitch-cat-tab pressable inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium"
                    style={{
                      backgroundColor: selected ? 'var(--accent)' : 'transparent',
                      borderColor: selected ? 'var(--accent)' : 'var(--border-strong)',
                      color: selected ? '#ffffff' : 'var(--text-secondary)',
                    }}
                  >
                    <CategoryIcon
                      slug={cat.slug}
                      icon={cat.icon}
                      weight={selected ? 'fill' : 'duotone'}
                      className="h-4 w-4"
                    />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* 折叠式筛选与排序抽屉（释放主内容呼吸感） */}
        {showFilterPanel && (
          <div
            className="animate-panel-enter mx-auto mt-3 flex max-w-6xl flex-col gap-2.5 rounded-2xl border p-3 text-xs"
            style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
          >
            {activeCategory?.recordMode === 'archive' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  状态
                </span>
                {STATUS_FILTERS.map((f) => {
                  const active = statusFilter === f.id;
                  return (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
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
            )}

            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="mr-1 inline-flex items-center gap-1 font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Tag weight="duotone" className="h-3.5 w-3.5" />
                  标签
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTagIds([])}
                  className="pressable rounded-full px-2.5 py-0.5"
                  style={{
                    backgroundColor:
                      selectedTagIds.length === 0 ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    color: selectedTagIds.length === 0 ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  全部
                </button>
                {tags.map((t) => {
                  const active = selectedTagIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTagSelection(t.id)}
                      className="pressable rounded-full px-2.5 py-0.5"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      #{t.name}
                    </button>
                  );
                })}
                {selectedTagIds.length >= 2 && (
                  <div
                    className="ml-1 inline-flex items-center rounded-lg p-0.5 text-[11px]"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                    role="group"
                    aria-label="多标签匹配逻辑"
                  >
                    <button
                      type="button"
                      onClick={() => setTagLogic('and')}
                      title="同时包含所有已选标签"
                      className="rounded-md px-2 py-0.5 font-medium transition-colors"
                      style={{
                        backgroundColor: tagLogic === 'and' ? 'var(--accent)' : 'transparent',
                        color: tagLogic === 'and' ? '#ffffff' : 'var(--text-secondary)',
                      }}
                    >
                      且
                    </button>
                    <button
                      type="button"
                      onClick={() => setTagLogic('or')}
                      title="包含任一已选标签"
                      className="rounded-md px-2 py-0.5 font-medium transition-colors"
                      style={{
                        backgroundColor: tagLogic === 'or' ? 'var(--accent)' : 'transparent',
                        color: tagLogic === 'or' ? '#ffffff' : 'var(--text-secondary)',
                      }}
                    >
                      或
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 双时间轴年份 + 品鉴进度与重刷 */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-0.5 font-medium" style={{ color: 'var(--text-secondary)' }}>
                筛选
              </span>
              {isArchiveMode && (
                <select
                  aria-label="按作品发行年份筛选"
                  value={releaseYearFilter}
                  onChange={(e) => setReleaseYearFilter(e.target.value as ReleaseYearFilter)}
                  className="rounded-lg border px-2.5 py-1 text-xs outline-none"
                  style={{
                    backgroundColor:
                      releaseYearFilter !== 'all' ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    borderColor:
                      releaseYearFilter !== 'all' ? 'var(--accent)' : 'transparent',
                    color:
                      releaseYearFilter !== 'all' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {RELEASE_YEAR_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label={isArchiveMode ? '按品鉴年份筛选' : '按记录年份筛选'}
                value={recordYearFilter}
                onChange={(e) => setRecordYearFilter(e.target.value)}
                className="rounded-lg border px-2.5 py-1 text-xs outline-none"
                style={{
                  backgroundColor:
                    recordYearFilter !== 'all' ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                  borderColor: recordYearFilter !== 'all' ? 'var(--accent)' : 'transparent',
                  color: recordYearFilter !== 'all' ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <option value="all">{isArchiveMode ? '品鉴：全部年份' : '记录：全部年份'}</option>
                {availableRecordYears.map((y) => (
                  <option key={y} value={y}>
                    {y} 年
                  </option>
                ))}
                {isArchiveMode && <option value="unrecorded">尚未品鉴</option>}
              </select>

              {isArchiveMode && (
                <select
                  aria-label="按品鉴进度与重刷筛选"
                  value={progressFilter}
                  onChange={(e) => setProgressFilter(e.target.value as ProgressFilter)}
                  className="rounded-lg border px-2.5 py-1 text-xs outline-none"
                  style={{
                    backgroundColor:
                      progressFilter !== 'all' ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    borderColor: progressFilter !== 'all' ? 'var(--accent)' : 'transparent',
                    color: progressFilter !== 'all' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {PROGRESS_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="mr-0.5 inline-flex items-center gap-1 font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <ArrowsDownUp weight="duotone" className="h-3.5 w-3.5" />
                    排序
                  </span>
                  {SORT_OPTIONS.filter((opt) => {
                    if (opt.id === 'rating' && !activeCategory?.enableRating) return false;
                    if (opt.id === 'count' && !activeCategory?.enableCount) return false;
                    return true;
                  }).map((opt) => {
                    const active = sortBy === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSort(opt.id)}
                        className="pressable rounded-lg px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {opt.label}
                        {active ? (sortDir === 'desc' ? ' ↓' : ' ↑') : ''}
                      </button>
                    );
                  })}
                </div>

                {isArchiveMode && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="mr-0.5 inline-flex items-center gap-1 font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <Rows weight="duotone" className="h-3.5 w-3.5" />
                      分组
                    </span>
                    {GROUP_BY_OPTIONS.filter(
                      (opt) => !(opt.id === 'rating_tier' && !activeCategory?.enableRating),
                    ).map((opt) => {
                      const active = effectiveGroupBy === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setGroupBy(opt.id);
                            setCollapsedGroups({});
                          }}
                          className="pressable rounded-lg px-2.5 py-1 font-medium"
                          style={{
                            backgroundColor: active
                              ? 'var(--accent-soft)'
                              : 'var(--surface-subtle)',
                            color: active ? 'var(--accent)' : 'var(--text-secondary)',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 text-[11px] font-medium"
                  style={{ color: 'var(--accent)' }}
                >
                  <X className="h-3 w-3" />
                  重置
                </button>
              )}
            </div>
          </div>
        )}

        {/* 收起状态下的激活筛选轻提示 */}
        {!showFilterPanel && hasNarrowingFilter && (
          <div className="mx-auto mt-2 flex max-w-6xl flex-wrap items-center gap-1.5 text-[11px]">
            {statusFilter && (
              <button
                type="button"
                onClick={() => setStatusFilter(null)}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {STATUS_LABEL[statusFilter]}
                <X className="h-3 w-3" />
              </button>
            )}
            {selectedTagObjects.map((tag, idx) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => toggleTagSelection(tag.id)}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {idx > 0 && (
                  <span className="opacity-70">{tagLogic === 'and' ? '且' : '或'}</span>
                )}
                #{tag.name}
                <X className="h-3 w-3" />
              </button>
            ))}
            {isArchiveMode && releaseYearFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setReleaseYearFilter('all')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {RELEASE_YEAR_OPTIONS.find((o) => o.id === releaseYearFilter)?.label}
                <X className="h-3 w-3" />
              </button>
            )}
            {recordYearFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setRecordYearFilter('all')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {recordYearFilter === 'unrecorded' ? '尚未品鉴' : `品鉴 ${recordYearFilter} 年`}
                <X className="h-3 w-3" />
              </button>
            )}
            {isArchiveMode && progressFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setProgressFilter('all')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {PROGRESS_OPTIONS.find((o) => o.id === progressFilter)?.label}
                <X className="h-3 w-3" />
              </button>
            )}
            {effectiveGroupBy !== 'none' && (
              <button
                type="button"
                onClick={() => setGroupBy('none')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
              >
                {GROUP_BY_OPTIONS.find((o) => o.id === effectiveGroupBy)?.label}
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </header>

      {/* 主内容画布 */}
      <div className="safe-page-pb flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
        <div className="mx-auto max-w-6xl">
          {isSearchingLocal ? (
            localSearchHits.length === 0 ? (
              <div className="elevated-card flex flex-col items-center justify-center rounded-3xl py-20 text-center">
                <MagnifyingGlass
                  weight="duotone"
                  className="mb-2.5 h-9 w-9 opacity-45"
                  style={{ color: 'var(--accent)' }}
                />
                <p className="text-sm font-semibold">未找到与 “{searchQuery.trim()}” 匹配的库内记录</p>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  支持作品名、原名、作者/导演、#标签、拼音与我的感受正文（不匹配简介）
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {localSearchHits.map((hit) => (
                  <button
                    key={`${hit.entityType}-${hit.entityId}`}
                    type="button"
                    onClick={() => openItemDetail(hit.itemId)}
                    className="elevated-card elevated-card-interactive flex w-full flex-col rounded-2xl p-4 text-left"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{hit.itemTitle}</span>
                        {categoryNameById.get(hit.categoryId) && (
                          <span
                            className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            {categoryNameById.get(hit.categoryId)}
                          </span>
                        )}
                      </div>
                      <span
                        className="rounded-md px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {hit.entityType === 'entry' ? '感受正文' : '作品档案'}
                      </span>
                    </div>
                    <p
                      className="mt-1.5 line-clamp-2 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {hit.snippet}
                    </p>
                  </button>
                ))}
              </div>
            )
          ) : items.length === 0 ? (
            <div className="elevated-card flex flex-col items-center justify-center rounded-3xl py-20 text-center">
              <div
                className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <CategoryIcon
                  slug={activeCategory?.slug}
                  icon={activeCategory?.icon}
                  weight="duotone"
                  className="h-7 w-7"
                />
              </div>
              {hasNarrowingFilter && rawItems.length > 0 ? (
                <>
                  <p className="text-sm font-semibold">当前筛选条件下暂无匹配记录</p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="pressable mt-3 rounded-xl px-3.5 py-1.5 text-xs font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    重置筛选条件
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold">「{activeCategory?.name}」还没有记录</p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {activeCategory?.recordMode === 'log'
                      ? '点击右下角写下第一篇日志'
                      : '点击右下角新建，或在「发现」中搜索入库'}
                  </p>
                </>
              )}
            </div>
          ) : activeCategory?.recordMode === 'log' ? (
            <div className="flex flex-col gap-6">
              {logGroupsByMonth.map(([month, groupItems]) => (
                <section key={month}>
                  <div className="mb-2.5 flex items-center gap-2 px-1">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                    <span className="text-xs font-semibold tracking-wide">{month}</span>
                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {groupItems.length} 篇
                    </span>
                  </div>
                  <div className="flex flex-col gap-2.5">
                    {groupItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openItemDetail(item.id)}
                        className="elevated-card elevated-card-interactive flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h2 className="truncate text-sm font-semibold">{item.title}</h2>
                            {item.lastOccurredOn && (
                              <span
                                className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px]"
                                style={{
                                  backgroundColor: 'var(--surface-subtle)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {item.lastOccurredOn}
                              </span>
                            )}
                          </div>
                          <p
                            className="mt-1.5 line-clamp-2 text-xs leading-relaxed"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {item.synopsis ?? '暂无正文'}
                          </p>
                        </div>
                        {activeCategory.enableRating && item.latestRating !== null && (
                          <span
                            className="inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Star weight="fill" className="h-3.5 w-3.5" />
                            {item.latestRating.toFixed(1)}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : effectiveGroupBy !== 'none' ? (
            <div className="flex flex-col gap-6">
              {archiveGroups.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.key]);
                return (
                  <section key={group.key}>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                      }
                      className="mb-3 flex w-full items-center gap-2 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                    >
                      {isCollapsed ? (
                        <CaretRight weight="bold" className="h-3.5 w-3.5 opacity-60" />
                      ) : (
                        <CaretDown weight="bold" className="h-3.5 w-3.5 opacity-60" />
                      )}
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: 'var(--accent)' }}
                      />
                      <span className="text-xs font-semibold tracking-wide">{group.label}</span>
                      <span
                        className="text-[11px] tabular-nums"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {group.items.length} 项
                      </span>
                      <span
                        className="ml-1 h-px flex-1"
                        style={{ backgroundColor: 'var(--border-subtle)' }}
                      />
                    </button>
                    {!isCollapsed && renderArchiveCollection(group.items)}
                  </section>
                );
              })}
            </div>
          ) : (
            renderArchiveCollection(items)
          )}
        </div>
      </div>

      {/* 悬浮新建按钮 */}
      <button
        type="button"
        onClick={() => setShowCreateModal(true)}
        aria-label="新建记录"
        className="hakimi-fab glitch-fab safe-fab-bottom pressable-tactile fixed right-5 z-20 flex h-14 w-14 items-center justify-center rounded-2xl text-white md:right-7"
        style={{
          backgroundColor: 'var(--accent)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <Plus weight="bold" className="hakimi-fab-icon h-6 w-6" />
      </button>

      {showCreateModal && activeCategory && (
        <ItemFormModal
          category={activeCategory}
          onClose={() => setShowCreateModal(false)}
          onSaved={async (createdId) => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['items'] }),
              queryClient.invalidateQueries({ queryKey: ['review'] }),
            ]);
            setShowCreateModal(false);
            openItemDetail(createdId);
          }}
          onJumpExisting={(existingId) => {
            setShowCreateModal(false);
            openItemDetail(existingId);
          }}
        />
      )}

      {showCategoryManager && (
        <CategoryManagerModal onClose={() => setShowCategoryManager(false)} />
      )}

      {showBlindBox && activeCategory && (
        <WishlistBlindBoxModal
          activeCategory={activeCategory}
          archiveCategories={archiveCategories}
          onOpenItem={(id) => openItemDetail(id)}
          onClose={() => setShowBlindBox(false)}
        />
      )}
    </div>
  );
}
