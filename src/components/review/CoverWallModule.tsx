import { Images, Star } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { CoverImage } from '@/components/CoverImage';
import { useAppStore } from '@/stores/useAppStore';
import type { Category, CoverWallItem } from '@/types/domain';

interface CoverWallModuleProps {
  items: CoverWallItem[];
  categoryFilter: string;
  categoryById: Map<string, Category>;
  onOpenItem: (itemId: string) => void;
}

interface WallTile {
  key: string;
  item: CoverWallItem;
  isPrimary: boolean;
}

const TARGET_TILE_COUNT = 27; // 3 行 × 9 列紧凑斜排矩阵

export function CoverWallModule({
  items,
  categoryFilter,
  categoryById,
  onOpenItem,
}: CoverWallModuleProps) {
  const [hoveredItem, setHoveredItem] = useState<CoverWallItem | null>(null);
  const isGlitch = useAppStore((s) => s.themePreset === 'glitch');

  const filteredItems = useMemo(() => {
    if (categoryFilter === 'all') return items;
    return items.filter((i) => i.categoryId === categoryFilter);
  }, [categoryFilter, items]);

  const tiles = useMemo<WallTile[]>(() => {
    if (filteredItems.length === 0) return [];
    const out: WallTile[] = [];
    const n = filteredItems.length;

    // 优先将真实去重作品放在中景视觉重心，数量不足 27 时以外围低透明氛围图平铺（类 Steam 登录页斜墙）
    if (n >= TARGET_TILE_COUNT) {
      return filteredItems.slice(0, TARGET_TILE_COUNT).map((item, idx) => ({
        key: `${item.itemId}-${idx}`,
        item,
        isPrimary: true,
      }));
    }

    // 计算中间焦点位索引集合，使主作品落在中心行
    const centerStart = Math.max(0, Math.floor((TARGET_TILE_COUNT - n) / 2));
    for (let slot = 0; slot < TARGET_TILE_COUNT; slot++) {
      const isPrimary = slot >= centerStart && slot < centerStart + n;
      const itemIdx = isPrimary
        ? slot - centerStart
        : (slot + Math.floor(slot / 9) * 2) % n;
      out.push({
        key: `${filteredItems[itemIdx].itemId}-${slot}`,
        item: filteredItems[itemIdx],
        isPrimary,
      });
    }
    return out;
  }, [filteredItems]);

  const activeCaption = hoveredItem ?? filteredItems[0] ?? null;

  return (
    <section
      className="elevated-card relative overflow-hidden rounded-3xl"
      style={{
        backgroundColor: '#10141f',
        borderColor: 'rgba(255, 255, 255, 0.08)',
      }}
    >
      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center text-white/75">
          <Images weight="duotone" className="mb-2.5 h-8 w-8 opacity-55" />
          <p className="text-sm font-semibold text-white/90">近一年封面照片墙暂无作品</p>
          <p className="mt-1 text-xs text-white/55">
            {categoryFilter !== 'all'
              ? '该分类近一年内暂无带封面的品鉴记录'
              : '最近 12 个月内记录过的带封面作品将自动汇聚于此'}
          </p>
        </div>
      ) : (
        <div className="relative h-[268px] w-full overflow-hidden sm:h-[296px]">
          {/* Steam 登录页风格：斜倾 7° 的多行海报拼接墙 */}
          <div
            className="absolute -inset-x-10 -inset-y-12 grid origin-center -rotate-6 grid-cols-5 gap-2.5 sm:grid-cols-7 md:grid-cols-9"
          >
            {tiles.map((tile, idx) => {
              const rowOffset = Math.floor(idx / 9) % 2 === 1 ? 'translate-y-4' : '';
              return (
                <button
                  key={tile.key}
                  type="button"
                  onClick={() => onOpenItem(tile.item.itemId)}
                  onMouseEnter={() => setHoveredItem(tile.item)}
                  onMouseLeave={() => setHoveredItem(null)}
                  aria-label={`打开《${tile.item.title}》`}
                  className={`group relative aspect-[2/3] overflow-hidden border transition-all duration-200 focus:outline-none ${
                    isGlitch ? 'rounded-none' : 'rounded-xl'
                  } ${rowOffset}`}
                  style={{
                    borderColor: tile.isPrimary
                      ? 'rgba(255, 255, 255, 0.22)'
                      : 'rgba(255, 255, 255, 0.08)',
                    opacity: tile.isPrimary ? 0.92 : 0.34,
                    filter: tile.isPrimary ? undefined : 'saturate(0.75)',
                  }}
                >
                  <CoverImage
                    src={tile.item.coverUrl}
                    alt={tile.item.title}
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-white/0 transition-colors duration-200 group-hover:bg-white/10"
                  />
                </button>
              );
            })}
          </div>

          {/* Steam 风格四周暗角与蓝灰影院雾层（保证前景信息通透、边缘自然消融） */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 50% 45%, rgba(16,20,31,0.12) 0%, rgba(16,20,31,0.72) 72%, rgba(12,15,24,0.94) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#0e121c]/85 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0e121c]/90 via-[#0e121c]/45 to-transparent"
          />

          {/* 错帧信号专属：监视器四角取景 L 角标（不改变封面 100% 原彩） */}
          {isGlitch && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-3 z-10"
              style={{
                background:
                  'linear-gradient(var(--glitch-cyan), var(--glitch-cyan)) left top / 16px 2px no-repeat, linear-gradient(var(--glitch-cyan), var(--glitch-cyan)) left top / 2px 16px no-repeat, linear-gradient(var(--glitch-cyan), var(--glitch-cyan)) right top / 16px 2px no-repeat, linear-gradient(var(--glitch-cyan), var(--glitch-cyan)) right top / 2px 16px no-repeat, linear-gradient(var(--glitch-magenta), var(--glitch-magenta)) left bottom / 16px 2px no-repeat, linear-gradient(var(--glitch-magenta), var(--glitch-magenta)) left bottom / 2px 16px no-repeat, linear-gradient(var(--glitch-magenta), var(--glitch-magenta)) right bottom / 16px 2px no-repeat, linear-gradient(var(--glitch-magenta), var(--glitch-magenta)) right bottom / 2px 16px no-repeat',
              }}
            />
          )}

          {/* 顶部浮标 */}
          <div className="pointer-events-none absolute inset-x-5 top-4 flex items-center justify-between gap-2">
            <div
              className={`inline-flex items-center gap-1.5 border border-white/15 bg-black/50 px-3 py-1 text-xs font-semibold text-white/95 backdrop-blur-md ${
                isGlitch ? 'rounded-none font-mono' : 'rounded-full'
              }`}
            >
              <Images weight="duotone" className="h-3.5 w-3.5" style={{ color: isGlitch ? 'var(--glitch-cyan)' : '#8fa8ff' }} />
              <span>{isGlitch ? 'FRAME_WALL // 365D' : '近一年封面墙'}</span>
              <span className="ml-0.5 text-[11px] font-normal text-white/65 tabular-nums">
                · {filteredItems.length} 部作品
              </span>
            </div>
            {categoryFilter !== 'all' && (
              <span className="rounded-full border border-white/15 bg-black/40 px-2.5 py-1 text-[10px] font-medium text-white/80 backdrop-blur-md">
                {categoryById.get(categoryFilter)?.name ?? '已筛选'}
              </span>
            )}
          </div>

          {/* 底部当前焦点作品浮条（悬停海报实时切换，点击可直达详情） */}
          {activeCaption && (
            <div className="absolute inset-x-5 bottom-4 flex flex-wrap items-end justify-between gap-2">
              <button
                type="button"
                onClick={() => onOpenItem(activeCaption.itemId)}
                className="pressable inline-flex max-w-full items-center gap-2.5 rounded-2xl border border-white/15 bg-black/50 px-3.5 py-2 text-left text-white backdrop-blur-md"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-editorial truncate text-sm font-semibold">
                      《{activeCaption.title}》
                    </span>
                    {activeCaption.latestRating !== null && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#f0be67] tabular-nums">
                        <Star weight="fill" className="h-3 w-3" />
                        {activeCaption.latestRating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-white/65 tabular-nums">
                    {categoryById.get(activeCaption.categoryId)?.name && (
                      <span>{categoryById.get(activeCaption.categoryId)?.name}</span>
                    )}
                    <span>最近品鉴 {activeCaption.lastOccurredOn}</span>
                    {activeCaption.completedCount > 0 && (
                      <span>· {activeCaption.completedCount} 刷</span>
                    )}
                  </div>
                </div>
              </button>

              <span className="pointer-events-none hidden text-[11px] text-white/55 sm:inline">
                点击任意封面直达作品页
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
