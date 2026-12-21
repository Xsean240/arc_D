import { BookOpenText, ShareNetwork, Star, Ticket } from '@phosphor-icons/react';
import { useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import type { Category, Entry, Item } from '@/types/domain';
import type { ShareCardTemplateId } from '@/utils/export';

type KeepsakeMode = 'ticket' | 'library_card';

function defaultModeForCategory(category: Category): KeepsakeMode {
  if (category.slug === 'book' || category.slug === 'comic') return 'library_card';
  return 'ticket';
}

interface ItemKeepsakeCardProps {
  item: Item;
  category: Category;
  fullRounds: Entry[];
  onShareKeepsake: (template: ShareCardTemplateId) => void;
}

export function ItemKeepsakeCard({
  item,
  category,
  fullRounds,
  onShareKeepsake,
}: ItemKeepsakeCardProps) {
  const [mode, setMode] = useState<KeepsakeMode>(() => defaultModeForCategory(category));
  const isGlitch = useAppStore((s) => s.themePreset === 'glitch');

  const latestRound = fullRounds[0] ?? null;
  const serialCode = `${item.releaseYear ?? item.createdAt.slice(0, 4)}-${item.id
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-4)
    .toUpperCase()}`;
  const stampLabel =
    item.completedCount > 0
      ? `第 ${item.completedCount} 刷`
      : fullRounds.some((r) => !r.endedOn)
        ? '品鉴中'
        : '待启封';
  const primaryCreator = item.creators[0]
    ? `${item.creators[0].role ? `${item.creators[0].role} · ` : ''}${item.creators[0].name}`
    : null;

  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center justify-between px-1">
        <div
          className="inline-flex items-center gap-1.5 text-xs font-medium"
          style={{ color: 'var(--text-secondary)' }}
        >
          {mode === 'ticket' ? (
            <Ticket weight="duotone" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
          ) : (
            <BookOpenText
              weight="duotone"
              className="h-3.5 w-3.5"
              style={{ color: 'var(--accent)' }}
            />
          )}
          <span>{isGlitch ? (mode === 'ticket' ? 'VHS 磁带脊贴' : '磁性存取卡') : mode === 'ticket' ? '藏品票根' : '馆藏借阅卡'}</span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <div
            className="inline-flex rounded-xl p-0.5"
            style={{ backgroundColor: 'var(--surface-subtle)' }}
            role="group"
            aria-label="切换存根样式"
          >
            <button
              type="button"
              onClick={() => setMode('ticket')}
              className="rounded-lg px-2 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: mode === 'ticket' ? 'var(--surface-card)' : 'transparent',
                color: mode === 'ticket' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              票根
            </button>
            <button
              type="button"
              onClick={() => setMode('library_card')}
              className="rounded-lg px-2 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: mode === 'library_card' ? 'var(--surface-card)' : 'transparent',
                color: mode === 'library_card' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              借阅卡
            </button>
          </div>
          <button
            type="button"
            onClick={() => onShareKeepsake(mode)}
            className="pressable inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <ShareNetwork weight="duotone" className="h-3 w-3" />
            <span>导出存根</span>
          </button>
        </div>
      </div>

      {isGlitch ? (
        /* 错帧信号专属：VHS 磁带脊背贴纸 / 磁性存取卡 */
        <div
          className="relative overflow-hidden border p-4"
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--border-strong)',
            borderLeft: '5px solid var(--glitch-cyan)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] font-bold tracking-widest uppercase">
                <span
                  className="px-1.5 py-0.5"
                  style={{ backgroundColor: 'var(--glitch-magenta)', color: '#ffffff' }}
                >
                  {mode === 'ticket' ? 'VHS-SPINE // E-180' : 'MAG-CARD // ACCESS'}
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {category.name} · ID:{serialCode}
                </span>
              </div>
              <div className="mt-1.5 truncate font-mono text-base font-bold tracking-tight">
                {item.title}
              </div>
              <div
                className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-dashed pt-1.5 font-mono text-[11px]"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
              >
                {item.releaseYear && <span>YR:{item.releaseYear}</span>}
                {primaryCreator && <span>AUTH:{primaryCreator}</span>}
                <span>TC:{latestRound?.occurredOn ?? item.lastOccurredOn ?? '0000-00-00'}</span>
              </div>
            </div>

            <div
              className="flex shrink-0 items-center justify-between gap-3 border-t border-dashed pt-2.5 sm:flex-col sm:items-end sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <div className="flex items-center gap-1.5 font-mono text-xs font-black" style={{ color: 'var(--glitch-cyan)' }}>
                <span>[{stampLabel}]</span>
                {category.enableRating && item.latestRating !== null && (
                  <span style={{ color: 'var(--glitch-magenta)' }}>★{item.latestRating.toFixed(1)}</span>
                )}
              </div>
              {/* 条形码纹理 */}
              <div
                aria-hidden="true"
                className="h-5 w-24 opacity-70"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(90deg, var(--glitch-ink) 0 2px, transparent 2px 4px, var(--glitch-ink) 4px 5px, transparent 5px 8px)',
                }}
              />
            </div>
          </div>
        </div>
      ) : mode === 'ticket' ? (
        /* 实体票根卡片（含左右撕口、虚线齿孔与斜角圆形印章） */
        <div
          className="elevated-card relative overflow-hidden rounded-2xl"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          {/* 顶部极细主题装饰线 */}
          <div
            aria-hidden="true"
            className="h-1 w-full opacity-75"
            style={{ backgroundColor: 'var(--accent)' }}
          />

          <div className="relative flex flex-col sm:flex-row">
            {/* 左侧主票面 */}
            <div className="min-w-0 flex-1 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] tracking-[0.16em] uppercase" style={{ color: 'var(--text-secondary)' }}>
                <span>ADMIT ONE · {category.name}</span>
                <span className="tabular-nums">NO. {serialCode}</span>
              </div>
              <div className="font-editorial mt-1.5 truncate text-lg font-semibold tracking-tight">
                {item.title}
              </div>
              <div
                className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {item.releaseYear && <span className="tabular-nums">{item.releaseYear}</span>}
                {primaryCreator && <span>{primaryCreator}</span>}
                {latestRound && (
                  <span className="tabular-nums">
                    最近：{latestRound.occurredOn}
                    {latestRound.endedOn && latestRound.endedOn !== latestRound.occurredOn
                      ? ` ~ ${latestRound.endedOn}`
                      : ''}
                  </span>
                )}
              </div>
              {(latestRound?.contentPlain || item.synopsis) && (
                <p
                  className="font-editorial mt-2.5 line-clamp-1 border-t pt-2 text-xs italic"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  “{(latestRound?.contentPlain || item.synopsis || '').slice(0, 72)}”
                </p>
              )}
            </div>

            {/* 虚线撕裂线 + 副券（桌面端垂直、移动端水平） */}
            <div
              className="relative flex items-center justify-between border-t border-dashed px-5 py-3.5 sm:w-44 sm:flex-col sm:justify-center sm:border-l sm:border-t-0 sm:px-4"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              {/* 半圆撕口（桌面端上下、移动端左右） */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-2 -top-2 hidden h-4 w-4 rounded-full border sm:block"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-2 -left-2 hidden h-4 w-4 rounded-full border sm:block"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
              />

              {/* 圆形印章 */}
              <div
                className="flex h-14 w-14 shrink-0 -rotate-6 flex-col items-center justify-center rounded-full border-2 text-center"
                style={{
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)',
                  backgroundColor: 'var(--accent-soft)',
                }}
              >
                <span className="font-editorial text-[11px] font-bold leading-tight">
                  {stampLabel}
                </span>
                {category.enableRating && item.latestRating !== null ? (
                  <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold tabular-nums">
                    <Star weight="fill" className="h-2.5 w-2.5" />
                    {item.latestRating.toFixed(1)}
                  </span>
                ) : (
                  <span className="mt-0.5 text-[9px] tracking-wider uppercase opacity-80">
                    STAMP
                  </span>
                )}
              </div>

              <div className="text-right sm:mt-2 sm:text-center">
                <div
                  className="text-[10px] tracking-widest uppercase"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.lastOccurredOn ?? 'WISHLIST'}
                </div>
                <div
                  className="mt-0.5 text-[10px] tracking-[0.18em] opacity-65 tabular-nums"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  A·RECORD
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* 馆藏借阅卡样式（顶部双细线 + 登记编号 + 历次借阅格线表） */
        <div
          className="elevated-card relative overflow-hidden rounded-2xl px-5 py-4"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          {/* 顶部经典双细线 */}
          <div
            className="mb-3 border-y py-0.5"
            style={{ borderColor: 'var(--accent)' }}
          >
            <div className="flex items-center justify-between text-[10px] tracking-[0.14em] uppercase" style={{ color: 'var(--accent)' }}>
              <span>LIBRARY ARCHIVE CARD · {category.name}</span>
              <span className="tabular-nums">CAT. {serialCode}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <span className="font-editorial text-base font-semibold">{item.title}</span>
              {primaryCreator && (
                <span className="ml-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  / {primaryCreator}
                </span>
              )}
            </div>
            <span
              className="rounded-md border px-2 py-0.5 text-[10px] font-medium"
              style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
            >
              {stampLabel}
            </span>
          </div>

          {/* 经典横格借阅登记栏 */}
          <div
            className="mt-3 divide-y border-t text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="grid grid-cols-12 py-1.5 text-[10px] font-medium uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="col-span-3">轮次</span>
              <span className="col-span-5">品鉴日期</span>
              <span className="col-span-2">评分</span>
              <span className="col-span-2 text-right">签注</span>
            </div>
            {fullRounds.length === 0 ? (
              <div
                className="py-2.5 text-center text-[11px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                尚未签出，记录首次完整品鉴后自动盖章登记
              </div>
            ) : (
              fullRounds.slice(0, 3).map((r) => (
                <div
                  key={r.id}
                  className="grid grid-cols-12 items-center py-1.5 text-[11px]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span className="col-span-3 font-medium">第 {r.roundNumber ?? '?'} 次</span>
                  <span
                    className="col-span-5 truncate tabular-nums"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {r.occurredOn}
                    {r.endedOn && r.endedOn !== r.occurredOn ? ` ~ ${r.endedOn}` : r.endedOn ? '' : ' ~ 进行中'}
                  </span>
                  <span className="col-span-2 font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                    {r.rating !== null ? r.rating.toFixed(1) : '--'}
                  </span>
                  <span
                    className="col-span-2 truncate text-right text-[10px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {r.endedOn ? '已归还' : '借阅中'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
