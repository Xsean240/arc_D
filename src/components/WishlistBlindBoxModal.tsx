import { ArrowRight, ArrowsClockwise, DiceFive } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { CategoryIcon } from '@/components/CategoryIcon';
import { CoverImage } from '@/components/CoverImage';
import { ModalShell } from '@/components/ModalShell';
import { getRepository } from '@/services/repository';
import { useAppStore } from '@/stores/useAppStore';
import type { Category, Item } from '@/types/domain';
import { resolveItemCoverSrc } from '@/utils/file';

interface WishlistBlindBoxModalProps {
  activeCategory: Category;
  archiveCategories: Category[];
  onOpenItem: (itemId: string) => void;
  onClose: () => void;
}

function pickRandomItem(pool: Item[], excludeId?: string | null): Item | null {
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];
  const candidates = excludeId ? pool.filter((i) => i.id !== excludeId) : pool;
  const list = candidates.length > 0 ? candidates : pool;
  return list[Math.floor(Math.random() * list.length)];
}

export function WishlistBlindBoxModal({
  activeCategory,
  archiveCategories,
  onOpenItem,
  onClose,
}: WishlistBlindBoxModalProps) {
  const repo = getRepository();
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const [scope, setScope] = useState<'category' | 'all'>('category');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [drawTick, setDrawTick] = useState(0);

  const categoryIdsToFetch = useMemo(
    () =>
      scope === 'category'
        ? [activeCategory.id]
        : archiveCategories.map((c) => c.id),
    [activeCategory.id, archiveCategories, scope],
  );

  const { data: wishlistPool = [], isLoading } = useQuery({
    queryKey: ['wishlistBlindBox', scope, categoryIdsToFetch.join(',')],
    queryFn: async () => {
      const lists = await Promise.all(
        categoryIdsToFetch.map((categoryId) =>
          repo.listItems({ categoryId, status: 'wishlist', limit: 200 }),
        ),
      );
      return lists.flat();
    },
  });

  const categoryById = useMemo(
    () => new Map(archiveCategories.map((c) => [c.id, c])),
    [archiveCategories],
  );

  useEffect(() => {
    if (wishlistPool.length === 0) {
      setPickedId(null);
      return;
    }
    if (!pickedId || !wishlistPool.some((i) => i.id === pickedId)) {
      const first = pickRandomItem(wishlistPool);
      setPickedId(first?.id ?? null);
    }
  }, [pickedId, wishlistPool]);

  const pickedItem = useMemo(
    () => wishlistPool.find((i) => i.id === pickedId) ?? wishlistPool[0] ?? null,
    [pickedId, wishlistPool],
  );
  const pickedCat = pickedItem ? categoryById.get(pickedItem.categoryId) : activeCategory;

  const handleReroll = () => {
    const next = pickRandomItem(wishlistPool, pickedItem?.id);
    if (next) {
      setPickedId(next.id);
      setDrawTick((n) => n + 1);
    }
  };

  return (
    <ModalShell
      title="想看盲盒"
      ariaLabel="想看盲盒"
      hakimiTag="ORACLE // FORTUNE DRAW"
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        pickedItem ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={wishlistPool.length <= 1}
              onClick={handleReroll}
              className="pressable inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium disabled:opacity-45"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
            >
              <ArrowsClockwise weight="bold" className="h-3.5 w-3.5" />
              <span>{wishlistPool.length <= 1 ? '仅此一部' : '换一部'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenItem(pickedItem.id);
              }}
              className="pressable-tactile inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <span>就看这部</span>
              <ArrowRight weight="bold" className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="pressable rounded-xl px-4 py-2 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
            >
              关闭
            </button>
          </div>
        )
      }
    >
      {/* 抽取范围切换 */}
      <div className="flex items-center justify-between gap-2">
        <div
          className="inline-flex rounded-xl p-0.5 text-xs font-medium"
          style={{ backgroundColor: 'var(--surface-subtle)' }}
          role="group"
          aria-label="盲盒抽取范围"
        >
          <button
            type="button"
            onClick={() => {
              setScope('category');
              setPickedId(null);
            }}
            className="rounded-lg px-2.5 py-1 transition-colors"
            style={{
              backgroundColor: scope === 'category' ? 'var(--surface-card)' : 'transparent',
              color: scope === 'category' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            仅「{activeCategory.name}」
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('all');
              setPickedId(null);
            }}
            className="rounded-lg px-2.5 py-1 transition-colors"
            style={{
              backgroundColor: scope === 'all' ? 'var(--surface-card)' : 'transparent',
              color: scope === 'all' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            全库想看
          </button>
        </div>

        <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          候选 {wishlistPool.length} 项
        </span>
      </div>

      {/* 抽取结果卡片 */}
      <div className="mt-4">
        {isLoading ? (
          <div
            className="rounded-2xl border py-12 text-center text-xs"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            正在翻找想看清单...
          </div>
        ) : !pickedItem ? (
          <div
            className="flex flex-col items-center justify-center rounded-2xl border px-6 py-12 text-center"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--surface-subtle)' }}
          >
            <DiceFive
              weight="duotone"
              className="mb-2.5 h-8 w-8 opacity-45"
              style={{ color: 'var(--accent)' }}
            />
            <p className="text-sm font-semibold">
              {scope === 'category' ? `「${activeCategory.name}」暂无想看作品` : '全库暂无想看作品'}
            </p>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              将感兴趣的作品标记为「想看」后，即可随机抽取今日片单。
            </p>
          </div>
        ) : isGlitch ? (
          <div
            key={`${pickedItem.id}-${drawTick}`}
            className="animate-card-draw relative overflow-hidden border p-5"
            style={{
              backgroundColor: 'var(--surface-card)',
              borderColor: 'var(--glitch-cyan)',
              boxShadow: '-3px -3px 0px var(--glitch-cyan), 3px 3px 0px var(--glitch-magenta)',
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-2 font-mono text-4xl font-black opacity-12"
              style={{ color: 'var(--glitch-cyan)' }}
            >
              0x{String((drawTick % wishlistPool.length) + 1).padStart(2, '0')}
            </span>
            <div className="relative flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <div className="relative shrink-0">
                <div
                  className={`glitch-poster-frame overflow-hidden ${
                    pickedCat?.coverAspectRatio === '1:1' ? 'h-28 w-28' : 'h-36 w-24'
                  }`}
                  style={{
                    boxShadow: '-2px -2px 0px var(--glitch-cyan), 3px 3px 0px var(--glitch-magenta)',
                  }}
                >
                  <CoverImage
                    src={resolveItemCoverSrc(pickedItem)}
                    alt={pickedItem.title}
                    className="h-full w-full object-cover"
                    fallback={
                      <CategoryIcon
                        slug={pickedCat?.slug}
                        icon={pickedCat?.icon}
                        weight="duotone"
                        className="h-8 w-8 opacity-45"
                      />
                    }
                  />
                </div>
                <span
                  className="absolute -bottom-2 -right-2 px-1.5 py-0.5 font-mono text-[10px] font-black"
                  style={{ backgroundColor: 'var(--glitch-acid-bg)', color: '#080a0f' }}
                >
                  [MATCHED]
                </span>
              </div>

              <div className="min-w-0 flex-1 text-center sm:text-left">
                <div
                  className="font-mono text-[10px] font-bold tracking-[0.18em] uppercase"
                  style={{ color: 'var(--glitch-cyan)' }}
                >
                  SIGNAL_LOCK // {pickedCat?.name ?? activeCategory.name}
                  {pickedItem.releaseYear ? ` · ${pickedItem.releaseYear}` : ''}
                </div>
                <h3 className="mt-1.5 font-mono text-lg font-bold leading-snug">
                  《{pickedItem.title}》
                </h3>
                {pickedItem.creators.length > 0 && (
                  <p className="mt-1 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    SRC :: {pickedItem.creators.map((c) => c.name).join(' / ')}
                  </p>
                )}
                {pickedItem.synopsis && (
                  <p
                    className="mt-2.5 line-clamp-3 border-t border-dashed pt-2 text-xs leading-relaxed"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {pickedItem.synopsis}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : isHakimi ? (
          <div
            key={`${pickedItem.id}-${drawTick}`}
            className="animate-card-draw relative overflow-hidden p-5"
            style={{
              backgroundColor: 'var(--surface-card)',
              borderLeft: '4px solid var(--accent)',
            }}
          >
            {/* 包豪斯太阳圆盘与斜切克莱因蓝光柱舞台 */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -left-4 top-3 h-28 w-28 rounded-full opacity-35"
              style={{ backgroundColor: 'var(--hakimi-ochre)' }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-2 font-mono text-5xl font-black italic opacity-10"
            >
              #{String((drawTick % wishlistPool.length) + 1).padStart(2, '0')}
            </span>

            <div className="relative flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <div className="relative shrink-0">
                <div
                  className={`-rotate-3 overflow-hidden border-2 ${
                    pickedCat?.coverAspectRatio === '1:1' ? 'h-28 w-28' : 'h-36 w-24'
                  }`}
                  style={{
                    borderColor: 'var(--hakimi-mat)',
                    boxShadow: '6px 6px 0px var(--hakimi-cobalt)',
                  }}
                >
                  <CoverImage
                    src={resolveItemCoverSrc(pickedItem)}
                    alt={pickedItem.title}
                    className="h-full w-full object-cover"
                    fallback={
                      <CategoryIcon
                        slug={pickedCat?.slug}
                        icon={pickedCat?.icon}
                        weight="duotone"
                        className="h-8 w-8 opacity-45"
                      />
                    }
                  />
                </div>
                <span
                  className="absolute -bottom-2 -right-2 rotate-6 px-1.5 py-0.5 font-editorial text-[10px] font-black text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  御籤
                </span>
              </div>

              <div className="min-w-0 flex-1 text-center sm:text-left">
                <div className="font-mono text-[10px] font-bold tracking-[0.2em] uppercase" style={{ color: 'var(--accent)' }}>
                  DESTINY PICK // {pickedCat?.name ?? activeCategory.name}{' '}
                  {pickedItem.releaseYear ? `· ${pickedItem.releaseYear}` : ''}
                </div>
                <h3 className="font-editorial mt-1.5 text-xl font-black leading-snug">
                  《{pickedItem.title}》
                </h3>
                {pickedItem.creators.length > 0 && (
                  <p className="mt-1 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    BY {pickedItem.creators.map((c) => c.name).join(' / ')}
                  </p>
                )}
                {pickedItem.synopsis && (
                  <p className="mt-2.5 line-clamp-3 border-t border-dashed pt-2 text-xs leading-relaxed" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    {pickedItem.synopsis}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            key={`${pickedItem.id}-${drawTick}`}
            className="animate-card-draw overflow-hidden rounded-2xl border p-4"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface-subtle)',
            }}
          >
            <div className="flex gap-4">
              <div
                className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border ${
                  pickedCat?.coverAspectRatio === '1:1' ? 'h-24 w-24' : 'h-32 w-22'
                }`}
                style={{
                  backgroundColor: 'var(--surface-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <CoverImage
                  src={resolveItemCoverSrc(pickedItem)}
                  alt={pickedItem.title}
                  className="h-full w-full object-cover"
                  fallback={
                    <CategoryIcon
                      slug={pickedCat?.slug}
                      icon={pickedCat?.icon}
                      weight="duotone"
                      className="h-7 w-7 opacity-45"
                    />
                  }
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <DiceFive weight="duotone" className="h-3 w-3" />
                    今日签选
                  </span>
                  {pickedCat && (
                    <span
                      className="rounded-md px-1.5 py-0.5"
                      style={{
                        backgroundColor: 'var(--surface-card)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {pickedCat.name}
                    </span>
                  )}
                  {pickedItem.releaseYear && (
                    <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {pickedItem.releaseYear}
                    </span>
                  )}
                </div>

                <h3 className="font-editorial mt-2 text-base font-semibold leading-snug">
                  {pickedItem.title}
                </h3>
                {pickedItem.originalTitle && (
                  <p className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {pickedItem.originalTitle}
                  </p>
                )}
                {pickedItem.creators.length > 0 && (
                  <p className="mt-1 truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {pickedItem.creators.map((c) => c.name).join(' / ')}
                  </p>
                )}
                {pickedItem.synopsis && (
                  <p
                    className="mt-2 line-clamp-3 text-xs leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {pickedItem.synopsis}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
