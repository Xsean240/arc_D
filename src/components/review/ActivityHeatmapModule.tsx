import { SquaresFour } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import type { ActivityHeatmapPoint } from '@/types/domain';
import type { ReviewEntryTypeFilter } from './CalendarModule';

const WEEKS = 52;

function formatYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function heatBg(count: number): string {
  if (count <= 0) return 'var(--heat-0)';
  if (count === 1) return 'var(--heat-1)';
  if (count === 2) return 'var(--heat-2)';
  if (count === 3) return 'var(--heat-3)';
  return 'var(--heat-4)';
}

export function computeHeatmapRange(yearMonth: string, weeks = WEEKS): {
  startDate: string;
  endDate: string;
} {
  const [y, m] = yearMonth.split('-').map(Number);
  const end = new Date(y, m, 0); // 该月最后一天
  const dayOfWeekMon0 = (end.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const endSunday = new Date(end);
  endSunday.setDate(end.getDate() + (6 - dayOfWeekMon0));

  const startMonday = new Date(endSunday);
  startMonday.setDate(endSunday.getDate() - (weeks * 7 - 1));

  return {
    startDate: formatYmd(startMonday),
    endDate: formatYmd(end),
  };
}

interface ActivityHeatmapModuleProps {
  yearMonth: string;
  selectedDay: string | null;
  points: ActivityHeatmapPoint[];
  categoryFilter: string;
  entryTypeFilter: ReviewEntryTypeFilter;
  isFiltered: boolean;
  onJumpToDay: (ymd: string) => void;
}

export function ActivityHeatmapModule({
  yearMonth,
  selectedDay,
  points,
  categoryFilter,
  entryTypeFilter,
  isFiltered,
  onJumpToDay,
}: ActivityHeatmapModuleProps) {
  const [hoveredCell, setHoveredCell] = useState<{ dateStr: string; count: number } | null>(null);
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';

  const { weeksGrid, monthHeaderByCol, totalCount, activeDays } = useMemo(() => {
    const [y, m] = yearMonth.split('-').map(Number);
    const monthEnd = new Date(y, m, 0);
    const monthEndStr = formatYmd(monthEnd);
    const dayOfWeekMon0 = (monthEnd.getDay() + 6) % 7;
    const endSunday = new Date(monthEnd);
    endSunday.setDate(monthEnd.getDate() + (6 - dayOfWeekMon0));
    const startMonday = new Date(endSunday);
    startMonday.setDate(endSunday.getDate() - (WEEKS * 7 - 1));

    const countByDate = new Map<string, number>();
    let total = 0;
    for (const pt of points) {
      if (categoryFilter !== 'all' && pt.categoryId !== categoryFilter) continue;
      if (entryTypeFilter !== 'all' && pt.entryType !== entryTypeFilter) continue;
      const next = (countByDate.get(pt.occurredOn) ?? 0) + pt.count;
      countByDate.set(pt.occurredOn, next);
      total += pt.count;
    }

    const cols: { dateStr: string; count: number; future: boolean }[][] = [];
    const headerMap = new Map<number, string>();
    let lastMonth = -1;
    let lastHeaderCol = -4;

    for (let w = 0; w < WEEKS; w++) {
      const col: { dateStr: string; count: number; future: boolean }[] = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(startMonday);
        cur.setDate(startMonday.getDate() + w * 7 + d);
        const dateStr = formatYmd(cur);
        const curMonth = cur.getMonth() + 1;
        if (d === 0 && curMonth !== lastMonth) {
          if (w - lastHeaderCol >= 3) {
            headerMap.set(w, `${curMonth}月`);
            lastHeaderCol = w;
          }
          lastMonth = curMonth;
        }
        col.push({
          dateStr,
          count: countByDate.get(dateStr) ?? 0,
          future: dateStr > monthEndStr,
        });
      }
      cols.push(col);
    }

    return {
      weeksGrid: cols,
      monthHeaderByCol: headerMap,
      totalCount: total,
      activeDays: countByDate.size,
    };
  }, [categoryFilter, entryTypeFilter, points, yearMonth]);

  return (
    <section
      className={
        isHakimi
          ? 'hakimi-blueprint-strip relative overflow-hidden p-5 pt-6'
          : isGlitch
            ? 'elevated-card relative overflow-hidden p-5 pt-6'
            : 'elevated-card rounded-3xl p-5'
      }
    >
      {isHakimi && (
        <span
          aria-hidden="true"
          className="hakimi-ruler-ticks pointer-events-none absolute inset-x-0 top-0 h-2.5 opacity-45"
        />
      )}
      {isGlitch && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-2 opacity-55"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, var(--glitch-cyan) 0 1px, transparent 1px 6px, var(--glitch-magenta) 6px 7px, transparent 7px 24px)',
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <SquaresFour weight="duotone" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          <span>活跃热力图</span>
          <span className="text-xs font-normal tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            近一年 · {totalCount} 条记录 · {activeDays} 天活跃
          </span>
          {isFiltered && (
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              已联动筛选
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          {hoveredCell ? (
            <span className="font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {hoveredCell.dateStr} ·{' '}
              {hoveredCell.count > 0 ? `${hoveredCell.count} 条记录` : '无记录'}
            </span>
          ) : (
            <span className="hidden sm:inline">点击任意日期方格可跳转</span>
          )}
        </div>
      </div>

      {/* GitHub Contributions 紧排 7×52 方阵（固定 11px 方格 + 3px 均等间距） */}
      <div className="custom-scrollbar mt-4 overflow-x-auto pb-1.5">
        <div className="inline-flex items-start gap-2">
          {/* 左侧星期轴（对齐第 1、3、5 行：一 / 三 / 五） */}
          <div
            className="flex shrink-0 flex-col gap-[3px] pt-[17px] text-[10px] leading-[11px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="h-[11px]">一</span>
            <span className="h-[11px] opacity-0">二</span>
            <span className="h-[11px]">三</span>
            <span className="h-[11px] opacity-0">四</span>
            <span className="h-[11px]">五</span>
            <span className="h-[11px] opacity-0">六</span>
            <span className="h-[11px] opacity-0">日</span>
          </div>

          {/* 52 周紧排列 */}
          <div className="flex gap-[3px]">
            {weeksGrid.map((col, colIdx) => (
              <div key={colIdx} className="flex flex-col gap-[3px]">
                <div
                  className="h-[14px] w-[11px] overflow-visible whitespace-nowrap text-[10px] leading-[14px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {monthHeaderByCol.get(colIdx) ?? ''}
                </div>
                {col.map((cell) => {
                  if (cell.future) {
                    return <div key={cell.dateStr} className="h-[11px] w-[11px]" />;
                  }
                  const isSelected = selectedDay === cell.dateStr;
                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => onJumpToDay(cell.dateStr)}
                      onMouseEnter={() =>
                        setHoveredCell({ dateStr: cell.dateStr, count: cell.count })
                      }
                      onMouseLeave={() => setHoveredCell(null)}
                      title={`${cell.dateStr} · ${cell.count > 0 ? `${cell.count} 条记录` : '无记录'}`}
                      aria-label={`${cell.dateStr} ${cell.count} 条记录`}
                      className={`h-[11px] w-[11px] transition-opacity hover:opacity-80 ${
                        isGlitch ? 'rounded-none' : 'rounded-[2px]'
                      }`}
                      style={{
                        backgroundColor: heatBg(cell.count),
                        boxShadow:
                          cell.count === 0
                            ? 'inset 0 0 0 1px rgba(128, 128, 128, 0.14)'
                            : isGlitch && cell.count >= 4
                              ? '0 0 6px var(--glitch-magenta)'
                              : undefined,
                        outline: isSelected ? '1.5px solid var(--text-primary)' : undefined,
                        outlineOffset: isSelected ? '1px' : undefined,
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* GitHub 风格底部图例行 */}
      <div
        className="mt-2 flex items-center justify-between text-[10px]"
        style={{ color: 'var(--text-secondary)' }}
      >
        <span>按周列排布（横轴为过去 52 周，纵轴周一至周日）</span>
        <div className="flex items-center gap-1">
          <span>少</span>
          {['var(--heat-0)', 'var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)'].map(
            (bg, i) => (
              <span
                key={i}
                className="h-[11px] w-[11px] rounded-[2px]"
                style={{
                  backgroundColor: bg,
                  boxShadow: i === 0 ? 'inset 0 0 0 1px rgba(128, 128, 128, 0.14)' : undefined,
                }}
              />
            ),
          )}
          <span>多</span>
        </div>
      </div>
    </section>
  );
}
