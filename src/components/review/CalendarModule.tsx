import { CalendarBlank, Hash, ImageSquare, Star, X } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import type { CalendarRecord, Category, EntryType } from '@/types/domain';
import { safeCssBgImage } from '@/utils/url';

export type ReviewEntryTypeFilter = 'all' | EntryType;

const ENTRY_TYPE_FILTERS: { id: ReviewEntryTypeFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'full_round', label: '完整轮次' },
  { id: 'progress_note', label: '过程随记' },
  { id: 'log_entry', label: '日志' },
];

const ENTRY_TYPE_BADGE: Record<EntryType, string> = {
  full_round: '完整轮次',
  progress_note: '过程随记',
  log_entry: '日志',
};

function buildMonthGrid(ym: string): (string | null)[] {
  const [y, m] = ym.split('-').map(Number);
  const firstDay = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7;
  const cells: (string | null)[] = Array(startOffset).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(`${ym}-${String(day).padStart(2, '0')}`);
  }
  return cells;
}

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function heatBgForCount(count: number): string {
  if (count <= 0) return 'transparent';
  if (count === 1) return 'var(--heat-1)';
  if (count === 2) return 'var(--heat-2)';
  return 'var(--heat-3)';
}

interface CalendarModuleProps {
  yearMonth: string;
  selectedDay: string | null;
  onSelectDay: (day: string | null) => void;
  entryTypeFilter: ReviewEntryTypeFilter;
  onChangeEntryType: (type: ReviewEntryTypeFilter) => void;
  categoryFilter: string;
  onChangeCategory: (catId: string) => void;
  isFiltered: boolean;
  onResetFilters: () => void;
  activeCategoriesInMonth: Category[];
  categoryById: Map<string, Category>;
  filteredRecords: CalendarRecord[];
  recordsByDay: Map<string, CalendarRecord[]>;
  onOpenItem: (itemId: string) => void;
}

export function CalendarModule({
  yearMonth,
  selectedDay,
  onSelectDay,
  entryTypeFilter,
  onChangeEntryType,
  categoryFilter,
  onChangeCategory,
  isFiltered,
  onResetFilters,
  activeCategoriesInMonth,
  categoryById,
  filteredRecords,
  recordsByDay,
  onOpenItem,
}: CalendarModuleProps) {
  const [cellMode, setCellMode] = useState<'number' | 'cover'>('number');
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const monthCells = useMemo(() => buildMonthGrid(yearMonth), [yearMonth]);
  const todayStr = useMemo(() => getTodayStr(), []);
  const monthNumText = yearMonth.slice(5, 7);

  const visibleRecords = selectedDay
    ? (recordsByDay.get(selectedDay) ?? [])
    : filteredRecords;

  return (
    <section
      className={
        isHakimi
          ? 'hakimi-wall-calendar relative overflow-hidden p-5 pt-7'
          : isGlitch
            ? 'glitch-channel-cal relative overflow-hidden p-5'
            : 'elevated-card relative overflow-hidden rounded-3xl p-5 pt-7'
      }
    >
      {/* 挂历纸顶部活页装订孔环（错帧信号下切换为电子频道索引表，不展示纸本冲孔） */}
      {!isGlitch && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 flex justify-between"
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <span key={i} className="flex flex-col items-center">
              <span
                className="h-2.5 w-[1.5px]"
                style={{
                  backgroundColor: isHakimi ? 'var(--hakimi-ink)' : 'var(--border-strong)',
                }}
              />
              <span
                className="h-2.5 w-2.5 rounded-full border"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: isHakimi ? 'var(--hakimi-ink)' : 'var(--border-strong)',
                }}
              />
            </span>
          ))}
        </div>
      )}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-4 top-14 leading-none font-black ${
          isGlitch ? 'font-mono text-[96px]' : 'font-editorial text-[112px]'
        }`}
        style={{
          opacity: isHakimi ? 0.055 : isGlitch ? 0.06 : 0.04,
          color: isGlitch ? 'var(--glitch-cyan)' : undefined,
        }}
      >
        {isGlitch ? `CH${monthNumText}` : monthNumText}
      </span>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <CalendarBlank weight="duotone" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          <span>日历</span>
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
            style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
          >
            {filteredRecords.length} 条
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* 纯数字 / 封面印记轻量切换 */}
          <div
            className="inline-flex items-center rounded-xl p-0.5 text-[11px]"
            style={{ backgroundColor: 'var(--surface-subtle)' }}
            role="group"
            aria-label="日历格显示样式"
          >
            <button
              type="button"
              onClick={() => setCellMode('number')}
              title="纯数字密度模式"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: cellMode === 'number' ? 'var(--surface-card)' : 'transparent',
                color: cellMode === 'number' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Hash className="h-3 w-3" />
              <span>数字</span>
            </button>
            <button
              type="button"
              onClick={() => setCellMode('cover')}
              title="封面印记模式"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-medium transition-colors"
              style={{
                backgroundColor: cellMode === 'cover' ? 'var(--surface-card)' : 'transparent',
                color: cellMode === 'cover' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <ImageSquare className="h-3 w-3" />
              <span>印记</span>
            </button>
          </div>

          {isFiltered && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-0.5 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-3 w-3" />
              重置
            </button>
          )}
          {selectedDay && (
            <button
              type="button"
              onClick={() => onSelectDay(null)}
              className="text-xs font-medium"
              style={{ color: 'var(--accent)' }}
            >
              显示全月
            </button>
          )}
        </div>
      </div>

      {/* 单行联动筛选条 */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div
          className="inline-flex flex-wrap items-center rounded-xl p-0.5"
          style={{ backgroundColor: 'var(--surface-subtle)' }}
        >
          {ENTRY_TYPE_FILTERS.map((opt) => {
            const active = entryTypeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChangeEntryType(opt.id);
                  onSelectDay(null);
                }}
                className="rounded-lg px-2.5 py-1 font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--surface-card)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <select
          aria-label="按分类筛选日历与统计"
          value={categoryFilter}
          onChange={(e) => {
            onChangeCategory(e.target.value);
            onSelectDay(null);
          }}
          className="rounded-xl border px-2.5 py-1 text-[11px] outline-none"
          style={{
            backgroundColor:
              categoryFilter !== 'all' ? 'var(--accent-soft)' : 'var(--surface-subtle)',
            borderColor: categoryFilter !== 'all' ? 'var(--accent)' : 'transparent',
            color: categoryFilter !== 'all' ? 'var(--accent)' : 'var(--text-secondary)',
          }}
        >
          <option value="all">全部分类</option>
          {activeCategoriesInMonth.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* 7 列月历网格（GitHub 密度色阶 + 双形态点阵 + 可选封面印记 + 今日细框） */}
      <div
        className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px]"
        style={{ color: 'var(--text-secondary)' }}
      >
        {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
          <div key={w} className="py-1 font-medium opacity-75">
            {w}
          </div>
        ))}
        {monthCells.map((dayStr, idx) => {
          if (!dayStr) return <div key={`empty-${idx}`} />;
          const dayRecords = recordsByDay.get(dayStr) ?? [];
          const count = dayRecords.length;
          const selected = selectedDay === dayStr;
          const isToday = dayStr === todayStr;
          const dayNum = Number(dayStr.slice(-2));
          const coverCandidate =
            cellMode === 'cover' ? dayRecords.find((r) => Boolean(r.coverUrl))?.coverUrl : null;
          const safeCoverBg = safeCssBgImage(coverCandidate);
          const highContrast = selected || count >= 3;

          return (
            <button
              key={dayStr}
              type="button"
              data-count={count}
              data-selected={selected ? 'true' : 'false'}
              data-has-cover={safeCoverBg ? 'true' : 'false'}
              onClick={() => onSelectDay(selected ? null : dayStr)}
              title={count > 0 ? `${dayStr} · ${count} 条记录` : dayStr}
              className="hakimi-cal-day glitch-cal-day pressable relative flex min-h-[44px] flex-col items-center justify-center overflow-hidden rounded-xl py-1.5 text-xs"
              style={{
                backgroundColor: selected ? 'var(--heat-4)' : heatBgForCount(count),
                color:
                  safeCoverBg && !selected
                    ? '#ffffff'
                    : highContrast
                      ? '#ffffff'
                      : count > 0
                        ? 'var(--text-primary)'
                        : 'var(--text-primary)',
                boxShadow:
                  isToday && !selected
                    ? 'inset 0 0 0 1.5px var(--border-strong)'
                    : undefined,
              }}
            >
              {safeCoverBg && (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-cover bg-center"
                    style={{ backgroundImage: safeCoverBg, opacity: selected ? 0.25 : 0.72 }}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: selected ? 'var(--accent)' : 'rgba(18, 20, 26, 0.44)',
                      opacity: selected ? 0.72 : 1,
                    }}
                  />
                </>
              )}

              <span className="relative z-10 font-semibold tabular-nums">{dayNum}</span>

              {/* 双形态点阵：实心点=完整轮次/日志，空心环=过程随记 */}
              <span className="relative z-10 mt-1 flex h-1.5 items-center gap-0.5">
                {dayRecords.slice(0, 3).map((rec) =>
                  rec.entryType === 'progress_note' ? (
                    <span
                      key={rec.entryId}
                      className="h-1.5 w-1.5 rounded-full border"
                      style={{ borderColor: 'currentColor' }}
                    />
                  ) : (
                    <span
                      key={rec.entryId}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: 'currentColor' }}
                    />
                  ),
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* 密度色阶与标记图例 */}
      <div
        className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px]"
        style={{ color: 'var(--text-secondary)' }}
      >
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            轮次 / 日志
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full border" style={{ borderColor: 'var(--accent)' }} />
            过程随记
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span>少</span>
          {['var(--heat-0)', 'var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)'].map(
            (bg, i) => (
              <span
                key={i}
                className="h-2.5 w-2.5 rounded-[3px] border"
                style={{ backgroundColor: bg, borderColor: 'var(--border-subtle)' }}
              />
            ),
          )}
          <span>多</span>
        </div>
      </div>

      {/* 发丝分割线记录流（去重灰底套娃） */}
      <div
        className="mt-4 divide-y border-t pt-1"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {visibleRecords.length === 0 ? (
          <p className="py-7 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
            {selectedDay
              ? `${selectedDay} 暂无符合条件的记录`
              : isFiltered
                ? '本月暂无符合筛选条件的记录'
                : '本月暂无记录'}
          </p>
        ) : (
          visibleRecords.map((rec) => {
            const catName = categoryById.get(rec.categoryId)?.name;
            return (
              <button
                key={rec.entryId}
                type="button"
                onClick={() => onOpenItem(rec.itemId)}
                className="pressable flex w-full items-start justify-between gap-3 py-3 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                      {rec.occurredOn}
                    </span>
                    {catName && (
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {catName}
                      </span>
                    )}
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px]"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      {ENTRY_TYPE_BADGE[rec.entryType]}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-semibold">{rec.itemTitle}</div>
                  {rec.excerpt && (
                    <p
                      className="mt-0.5 line-clamp-1 text-xs"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {rec.excerpt}
                    </p>
                  )}
                </div>
                {rec.rating !== null && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold tabular-nums">
                    <Star weight="fill" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    {rec.rating.toFixed(1)}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
