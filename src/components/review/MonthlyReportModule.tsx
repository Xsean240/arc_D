import { ChartBar, DownloadSimple, FilmStrip, Star } from '@phosphor-icons/react';
import { CoverImage } from '@/components/CoverImage';
import { useAppStore } from '@/stores/useAppStore';
import type { CalendarRecord, MonthlyReport } from '@/types/domain';
import { renderMonthlyReportCard } from '@/utils/export';
import { triggerDataUrlDownload } from '@/utils/file';

const MONTH_ABBR = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

const JOURNAL_SEGMENT_TONES = [
  'var(--accent)',
  'color-mix(in srgb, var(--accent) 68%, #2d7a59)',
  'color-mix(in srgb, var(--accent) 55%, #bf533b)',
  'color-mix(in srgb, var(--accent) 45%, #c5912c)',
  'color-mix(in srgb, var(--accent) 32%, var(--text-secondary))',
];

const FILM_SEGMENT_TONES = ['#e6b35c', '#7fa6e8', '#7ac79c', '#df8576', '#a492dc'];

interface MonthlyReportModuleProps {
  yearMonth: string;
  report: MonthlyReport | undefined;
  isFiltered: boolean;
  categoryFilter: string;
  highlightRecord: CalendarRecord | null;
  onToggleCategory: (categoryId: string) => void;
  onOpenItem: (itemId: string) => void;
}

export function MonthlyReportModule({
  yearMonth,
  report,
  isFiltered,
  categoryFilter,
  highlightRecord,
  onToggleCategory,
  onOpenItem,
}: MonthlyReportModuleProps) {
  const posterStyle = useAppStore((s) => s.monthlyReportStyle);
  const setPosterStyle = useAppStore((s) => s.setMonthlyReportStyle);
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const isFilm = posterStyle === 'film';
  const isCobaltPoster = isHakimi && !isFilm;
  const isGlitchMonitor = isGlitch && !isFilm;

  const [yearPart, monthPart] = yearMonth.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(monthPart) - 1));
  const monthAbbr = MONTH_ABBR[monthIdx] ?? 'LOG';

  const totalCatRecords = Math.max(
    1,
    (report?.byCategory ?? []).reduce((sum, c) => sum + c.recordCount, 0),
  );
  const segmentTones = isFilm ? FILM_SEGMENT_TONES : JOURNAL_SEGMENT_TONES;

  const handleExport = () => {
    if (!report) return;
    const dataUrl = renderMonthlyReportCard(report, {
      style: posterStyle,
      highlight: highlightRecord
        ? {
            itemTitle: highlightRecord.itemTitle,
            rating: highlightRecord.rating,
            excerpt: highlightRecord.excerpt,
          }
        : undefined,
    });
    triggerDataUrlDownload(`arecord-monthly-${report.yearMonth}-${posterStyle}.png`, dataUrl);
  };

  const borderLine =
    isFilm || isCobaltPoster ? 'rgba(255, 255, 255, 0.16)' : 'var(--border-subtle)';
  const mutedText =
    isFilm ? '#9ca5ba' : isCobaltPoster ? 'rgba(255, 252, 244, 0.72)' : 'var(--text-secondary)';
  const accentColor =
    isFilm ? '#e6b35c' : isCobaltPoster ? '#f2b705' : 'var(--accent)';
  const primaryText =
    isFilm || isCobaltPoster ? '#fffdf7' : 'var(--text-primary)';

  return (
    <section
      className={
        isCobaltPoster
          ? 'hakimi-cobalt-poster relative overflow-hidden transition-colors duration-200'
          : isGlitchMonitor
            ? 'glitch-spectrum-report relative overflow-hidden transition-colors duration-200'
            : 'elevated-card relative overflow-hidden rounded-3xl transition-colors duration-200'
      }
      style={
        isFilm
          ? {
              backgroundColor: '#151822',
              borderColor: 'rgba(230, 179, 92, 0.24)',
              color: primaryText,
            }
          : isCobaltPoster
            ? {
                backgroundColor: '#1434cb',
                color: primaryText,
              }
            : undefined
      }
    >
      {isCobaltPoster && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full opacity-90"
          style={{ backgroundColor: '#ff2e1a' }}
        />
      )}
      {/* 错帧信号专属：右上角微型 VU 信号电平点阵刻度（替代顶边多色彩条） */}
      {isGlitchMonitor && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-2.5 flex items-center gap-1 font-mono text-[9px] font-bold tracking-widest opacity-70"
        >
          <span style={{ color: 'var(--text-secondary)' }}>VU</span>
          {[0, 1, 2, 3, 4, 5].map((bar) => (
            <span
              key={bar}
              className="h-2 w-1"
              style={{
                backgroundColor:
                  bar < 4 ? 'var(--glitch-cyan)' : bar === 4 ? 'var(--glitch-acid-bg)' : 'var(--glitch-magenta)',
              }}
            />
          ))}
        </div>
      )}
      {/* 胶片模式专属：左右 35mm 胶片齿孔边饰 */}
      {isFilm && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-3 left-1.5 flex flex-col justify-between py-1"
          >
            {Array.from({ length: 10 }).map((_, idx) => (
              <span
                key={`fl-${idx}`}
                className="block h-3 w-2 rounded-[2px]"
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.1)' }}
              />
            ))}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-3 right-1.5 flex flex-col justify-between py-1"
          >
            {Array.from({ length: 10 }).map((_, idx) => (
              <span
                key={`fr-${idx}`}
                className="block h-3 w-2 rounded-[2px]"
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.1)' }}
              />
            ))}
          </div>
        </>
      )}

      <div className={isFilm ? 'px-6 py-5' : 'p-5'}>
        {/* 刊头（纸本年鉴 vs 35mm 胶片画幅） */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div
              className="flex items-center gap-1.5 text-[11px] tracking-widest uppercase"
              style={{ color: mutedText }}
            >
              {isFilm ? (
                <FilmStrip weight="duotone" className="h-3.5 w-3.5" style={{ color: accentColor }} />
              ) : (
                <ChartBar weight="duotone" className="h-3.5 w-3.5" style={{ color: accentColor }} />
              )}
              <span>
                {isFilm
                  ? `FRAME ${monthAbbr} · 35MM FILM`
                  : isGlitchMonitor
                    ? `SPECTRUM // ${monthAbbr}_REPORT`
                    : `${monthAbbr} · 月度手账`}
              </span>
              {isFiltered && (
                <span
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-medium tracking-normal normal-case"
                  style={{
                    backgroundColor: isFilm ? 'rgba(230, 179, 92, 0.16)' : 'var(--accent-soft)',
                    color: accentColor,
                  }}
                >
                  已筛选
                </span>
              )}
            </div>
            <div
              className={`${
                isFilm || isGlitchMonitor ? 'font-mono tracking-wider' : 'font-editorial tracking-tight'
              } mt-0.5 text-2xl font-semibold tabular-nums`}
              style={{ color: primaryText }}
            >
              {yearPart}
              <span className="mx-0.5 opacity-45">{isFilm ? '—' : '.'}</span>
              {monthPart}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div
              className="inline-flex rounded-xl p-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: isFilm ? 'rgba(255, 255, 255, 0.08)' : 'var(--surface-subtle)',
              }}
              role="group"
              aria-label="月度手账风格"
            >
              {(
                [
                  { id: 'journal', label: '纸本' },
                  { id: 'film', label: '胶片' },
                ] as const
              ).map((opt) => {
                const active = posterStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPosterStyle(opt.id)}
                    className="rounded-lg px-2 py-1 transition-colors"
                    style={{
                      backgroundColor: active
                        ? isFilm
                          ? '#262b3b'
                          : isCobaltPoster
                            ? 'rgba(10, 20, 72, 0.65)'
                            : 'var(--surface-card)'
                        : 'transparent',
                      color: active ? accentColor : mutedText,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleExport}
              className="pressable relative z-10 inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: isFilm
                  ? 'rgba(230, 179, 92, 0.16)'
                  : isCobaltPoster
                    ? '#f2b705'
                    : 'var(--accent-soft)',
                color: isCobaltPoster ? '#141210' : accentColor,
              }}
              title="导出当前风格月报长图"
            >
              <DownloadSimple weight="bold" className="h-3.5 w-3.5" />
              <span>月报图</span>
            </button>
          </div>
        </div>

        {/* 核心数据区：纸本=发丝分隔数字带；胶片=暗房格帧 */}
        <div
          className={`mt-4 grid grid-cols-2 ${
            isFilm
              ? 'gap-2 sm:grid-cols-4 lg:grid-cols-2'
              : 'border-y py-3 sm:grid-cols-4 lg:grid-cols-2'
          }`}
          style={!isFilm ? { borderColor: borderLine } : undefined}
        >
          {[
            { label: '记录次数', code: 'REC', value: String(report?.totalRecords ?? 0) },
            { label: '涉及作品', code: 'TITLES', value: String(report?.uniqueItems ?? 0) },
            { label: '活跃天数', code: 'DAYS', value: String(report?.activeDays ?? 0) },
            {
              label: '本月均分',
              code: 'AVG',
              value:
                report?.averageRating !== null && report?.averageRating !== undefined
                  ? report.averageRating.toFixed(1)
                  : '--',
            },
          ].map((stat, idx) =>
            isFilm ? (
              <div
                key={stat.label}
                className="rounded-xl border px-3 py-2.5"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  borderColor: 'rgba(255, 255, 255, 0.08)',
                }}
              >
                <div className="flex items-center justify-between text-[9px] font-mono tracking-widest opacity-55">
                  <span>{stat.code}</span>
                  <span>0{idx + 1}</span>
                </div>
                <div
                  className="mt-1 font-mono text-xl font-semibold tabular-nums"
                  style={{ color: idx === 3 ? accentColor : primaryText }}
                >
                  {stat.value}
                </div>
                <div className="text-[11px]" style={{ color: mutedText }}>
                  {stat.label}
                </div>
              </div>
            ) : (
              <div
                key={stat.label}
                className={`px-2 py-1.5 ${
                  idx % 2 === 1 ? 'border-l' : ''
                } ${idx >= 2 ? 'border-t sm:border-t-0 lg:border-t' : ''} ${
                  idx === 2 ? 'sm:border-l lg:border-l-0' : ''
                }`}
                style={{ borderColor: borderLine }}
              >
                <div className="text-xl font-semibold tracking-tight tabular-nums">
                  {stat.value}
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: mutedText }}>
                  {stat.label}
                </div>
              </div>
            ),
          )}
        </div>

        {/* 多段分类构成占比条 + 可点联动图例 */}
        {report && report.byCategory.length > 0 && (
          <div className="mt-4">
            <div
              className="mb-2 flex items-center justify-between text-[11px]"
              style={{ color: mutedText }}
            >
              <span>分类构成（点击可联动筛选）</span>
              <span className="tabular-nums">{report.byCategory.length} 类</span>
            </div>
            <div
              className="flex h-2.5 w-full overflow-hidden rounded-full"
              style={{
                backgroundColor: isFilm ? 'rgba(255, 255, 255, 0.08)' : 'var(--surface-subtle)',
              }}
            >
              {report.byCategory.map((c, idx) => {
                const pct = (c.recordCount / totalCatRecords) * 100;
                const active = categoryFilter === c.categoryId;
                return (
                  <button
                    key={c.categoryId}
                    type="button"
                    onClick={() => onToggleCategory(c.categoryId)}
                    title={`${c.categoryName}：${c.recordCount} 次 / ${c.uniqueItemCount} 项`}
                    style={{
                      width: `${Math.max(6, pct)}%`,
                      backgroundColor: segmentTones[idx % segmentTones.length],
                      opacity: categoryFilter === 'all' || active ? 1 : 0.28,
                    }}
                    className="h-full transition-opacity duration-200 first:rounded-l-full last:rounded-r-full"
                  />
                );
              })}
            </div>

            <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
              {report.byCategory.map((c, idx) => {
                const active = categoryFilter === c.categoryId;
                return (
                  <button
                    key={c.categoryId}
                    type="button"
                    onClick={() => onToggleCategory(c.categoryId)}
                    className="pressable inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-left"
                    style={{
                      backgroundColor: active
                        ? isFilm
                          ? 'rgba(230, 179, 92, 0.16)'
                          : 'var(--accent-soft)'
                        : 'transparent',
                      color: active ? accentColor : primaryText,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: segmentTones[idx % segmentTones.length] }}
                    />
                    <span className="font-medium">{c.categoryName}</span>
                    <span className="text-[11px] tabular-nums" style={{ color: mutedText }}>
                      {c.recordCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 本月一隅：最高分印记 */}
        {highlightRecord && (
          <button
            type="button"
            onClick={() => onOpenItem(highlightRecord.itemId)}
            className="pressable mt-4 flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left"
            style={{
              borderColor: borderLine,
              backgroundColor:
                isFilm || isCobaltPoster ? 'rgba(255, 255, 255, 0.08)' : 'var(--surface-subtle)',
            }}
          >
            {highlightRecord.coverUrl && (
              <div className="h-12 w-9 shrink-0 overflow-hidden rounded-lg">
                <CoverImage
                  src={highlightRecord.coverUrl}
                  alt={highlightRecord.itemTitle}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div
                className="flex items-center justify-between gap-2 text-[10px]"
                style={{ color: mutedText }}
              >
                <span>{isFilm ? 'HIGHLIGHT REEL · 最佳画幅' : '本月一隅 · 最高分印记'}</span>
                {highlightRecord.rating !== null && (
                  <span
                    className="inline-flex items-center gap-0.5 font-semibold tabular-nums"
                    style={{ color: accentColor }}
                  >
                    <Star weight="fill" className="h-3 w-3" />
                    {highlightRecord.rating.toFixed(1)}
                  </span>
                )}
              </div>
              <div
                className="mt-0.5 truncate text-xs font-semibold"
                style={{ color: primaryText }}
              >
                {highlightRecord.itemTitle}
              </div>
              {highlightRecord.excerpt && (
                <p className="mt-0.5 truncate text-[11px]" style={{ color: mutedText }}>
                  {highlightRecord.excerpt}
                </p>
              )}
            </div>
          </button>
        )}
      </div>
    </section>
  );
}
