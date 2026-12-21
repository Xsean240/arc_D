import { CaretLeft, CaretRight, SlidersHorizontal } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  ActivityHeatmapModule,
  computeHeatmapRange,
} from '@/components/review/ActivityHeatmapModule';
import { CalendarModule, type ReviewEntryTypeFilter } from '@/components/review/CalendarModule';
import { CoverWallModule } from '@/components/review/CoverWallModule';
import { MonthlyReportModule } from '@/components/review/MonthlyReportModule';
import { RediscoveryModule } from '@/components/review/RediscoveryModule';
import { ReviewLayoutModal } from '@/components/review/ReviewLayoutModal';
import { getRepository } from '@/services/repository';
import { useAppStore, type ReviewModuleId } from '@/stores/useAppStore';
import type { MonthlyReport } from '@/types/domain';

function currentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftYearMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ReviewPage() {
  const repo = getRepository();
  const openItemDetail = useAppStore((s) => s.openItemDetail);
  const reviewModules = useAppStore((s) => s.reviewModules);
  const setReviewModules = useAppStore((s) => s.setReviewModules);
  const resetReviewModules = useAppStore((s) => s.resetReviewModules);

  const [yearMonth, setYearMonth] = useState(currentYearMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [excludeRecentDays, setExcludeRecentDays] = useState<number>(7);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [entryTypeFilter, setEntryTypeFilter] = useState<ReviewEntryTypeFilter>('all');
  const [showLayoutModal, setShowLayoutModal] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ['categories', 'all'],
    queryFn: () => repo.listCategories(true),
  });

  const { data: randomCard, refetch: refetchRandom } = useQuery({
    queryKey: ['review', 'random', excludeRecentDays],
    queryFn: () => repo.getRandomRediscovery(excludeRecentDays),
  });

  const { data: calendarRecords = [] } = useQuery({
    queryKey: ['review', 'calendar', yearMonth],
    queryFn: () => repo.getCalendarRecords(yearMonth),
  });

  const { data: report } = useQuery({
    queryKey: ['review', 'monthly', yearMonth],
    queryFn: () => repo.getMonthlyReport(yearMonth),
  });

  const heatmapRange = useMemo(() => computeHeatmapRange(yearMonth, 52), [yearMonth]);
  const heatmapVisible = reviewModules.some((m) => m.id === 'heatmap' && m.visible);
  const coverWallVisible = reviewModules.some((m) => m.id === 'cover_wall' && m.visible);

  const { data: heatmapPoints = [] } = useQuery({
    queryKey: ['review', 'heatmap', heatmapRange.startDate, heatmapRange.endDate],
    queryFn: () => repo.getActivityHeatmap(heatmapRange.startDate, heatmapRange.endDate),
    enabled: heatmapVisible,
  });

  const { data: coverWallItems = [] } = useQuery({
    queryKey: ['review', 'coverWall', 12],
    queryFn: () => repo.getRecentCoverWall(12),
    enabled: coverWallVisible,
  });

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const activeCategoriesInMonth = useMemo(() => {
    const ids = new Set(calendarRecords.map((r) => r.categoryId).filter(Boolean));
    return categories.filter((c) => !c.isHidden || ids.has(c.id));
  }, [calendarRecords, categories]);

  const isReviewFiltered = categoryFilter !== 'all' || entryTypeFilter !== 'all';

  const filteredCalendarRecords = useMemo(() => {
    return calendarRecords.filter((r) => {
      if (categoryFilter !== 'all' && r.categoryId !== categoryFilter) return false;
      if (entryTypeFilter !== 'all' && r.entryType !== entryTypeFilter) return false;
      return true;
    });
  }, [calendarRecords, categoryFilter, entryTypeFilter]);

  const recordsByDay = useMemo(() => {
    const map = new Map<string, typeof filteredCalendarRecords>();
    for (const r of filteredCalendarRecords) {
      const list = map.get(r.occurredOn) ?? [];
      list.push(r);
      map.set(r.occurredOn, list);
    }
    return map;
  }, [filteredCalendarRecords]);

  const displayReport = useMemo<MonthlyReport | undefined>(() => {
    if (!isReviewFiltered) return report;
    const uniqueItems = new Set(filteredCalendarRecords.map((r) => r.itemId));
    const activeDays = new Set(filteredCalendarRecords.map((r) => r.occurredOn));
    const rated = filteredCalendarRecords.filter((r) => {
      const cat = categoryById.get(r.categoryId);
      return r.rating !== null && (cat ? cat.enableRating : true);
    });
    const avg = rated.length
      ? Math.round((rated.reduce((s, r) => s + r.rating!, 0) / rated.length) * 10) / 10
      : null;

    const bucketMap = new Map<string, { name: string; count: number; items: Set<string> }>();
    for (const r of filteredCalendarRecords) {
      const cat = categoryById.get(r.categoryId);
      const name = cat?.name ?? '未分类';
      const cur = bucketMap.get(r.categoryId) ?? { name, count: 0, items: new Set() };
      cur.count += 1;
      cur.items.add(r.itemId);
      bucketMap.set(r.categoryId, cur);
    }

    return {
      yearMonth,
      totalRecords: filteredCalendarRecords.length,
      uniqueItems: uniqueItems.size,
      activeDays: activeDays.size,
      averageRating: avg,
      byCategory: Array.from(bucketMap.entries()).map(([categoryId, v]) => ({
        categoryId,
        categoryName: v.name,
        recordCount: v.count,
        uniqueItemCount: v.items.size,
      })),
    };
  }, [categoryById, filteredCalendarRecords, isReviewFiltered, report, yearMonth]);

  const highlightRecord = useMemo(() => {
    const rated = filteredCalendarRecords.filter((r) => r.rating !== null);
    if (rated.length === 0) return null;
    return [...rated].sort(
      (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || b.occurredOn.localeCompare(a.occurredOn),
    )[0];
  }, [filteredCalendarRecords]);

  const handleToggleCategory = (catId: string) => {
    setCategoryFilter((prev) => (prev === catId ? 'all' : catId));
    setSelectedDay(null);
  };

  const handleResetFilters = () => {
    setCategoryFilter('all');
    setEntryTypeFilter('all');
    setSelectedDay(null);
  };

  const handleJumpToDay = (ymd: string) => {
    const targetYm = ymd.slice(0, 7);
    if (targetYm !== yearMonth) {
      setYearMonth(targetYm);
    }
    setSelectedDay((prev) => (prev === ymd ? null : ymd));
  };

  const renderModule = (id: ReviewModuleId) => {
    switch (id) {
      case 'rediscovery':
        return (
          <RediscoveryModule
            key={id}
            randomCard={randomCard}
            excludeRecentDays={excludeRecentDays}
            onChangeExcludeDays={setExcludeRecentDays}
            onRefresh={() => void refetchRandom()}
            onOpenItem={openItemDetail}
          />
        );
      case 'monthly_report':
        return (
          <MonthlyReportModule
            key={id}
            yearMonth={yearMonth}
            report={displayReport}
            isFiltered={isReviewFiltered}
            categoryFilter={categoryFilter}
            highlightRecord={highlightRecord}
            onToggleCategory={handleToggleCategory}
            onOpenItem={openItemDetail}
          />
        );
      case 'calendar':
        return (
          <CalendarModule
            key={id}
            yearMonth={yearMonth}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            entryTypeFilter={entryTypeFilter}
            onChangeEntryType={setEntryTypeFilter}
            categoryFilter={categoryFilter}
            onChangeCategory={setCategoryFilter}
            isFiltered={isReviewFiltered}
            onResetFilters={handleResetFilters}
            activeCategoriesInMonth={activeCategoriesInMonth}
            categoryById={categoryById}
            filteredRecords={filteredCalendarRecords}
            recordsByDay={recordsByDay}
            onOpenItem={openItemDetail}
          />
        );
      case 'heatmap':
        return (
          <ActivityHeatmapModule
            key={id}
            yearMonth={yearMonth}
            selectedDay={selectedDay}
            points={heatmapPoints}
            categoryFilter={categoryFilter}
            entryTypeFilter={entryTypeFilter}
            isFiltered={isReviewFiltered}
            onJumpToDay={handleJumpToDay}
          />
        );
      case 'cover_wall':
        return (
          <CoverWallModule
            key={id}
            items={coverWallItems}
            categoryFilter={categoryFilter}
            categoryById={categoryById}
            onOpenItem={openItemDetail}
          />
        );
    }
  };

  const visibleModules = reviewModules.filter((m) => m.visible);
  const leftModules = visibleModules.filter((m) => m.slot === 'left');
  const rightModules = visibleModules.filter((m) => m.slot === 'right');
  const fullModules = visibleModules.filter((m) => m.slot === 'full');
  const hasTwoColumns = leftModules.length > 0 && rightModules.length > 0;

  return (
    <div className="safe-page-pt safe-page-pb animate-page-enter flex h-full flex-col overflow-y-auto px-4 md:px-6">
      <div className="mx-auto w-full max-w-5xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold tracking-tight">回顾</h1>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLayoutModal(true)}
              className="pressable inline-flex items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
            >
              <SlidersHorizontal weight="duotone" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>模块布局</span>
            </button>

            <div
              className="inline-flex items-center gap-1 rounded-2xl p-1"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setYearMonth((ym) => shiftYearMonth(ym, -1));
                  setSelectedDay(null);
                }}
                className="pressable rounded-xl p-1.5"
                aria-label="上一月"
              >
                <CaretLeft weight="bold" className="h-4 w-4" />
              </button>
              <span className="px-2.5 text-xs font-semibold tabular-nums">{yearMonth}</span>
              <button
                type="button"
                onClick={() => {
                  setYearMonth((ym) => shiftYearMonth(ym, 1));
                  setSelectedDay(null);
                }}
                className="pressable rounded-xl p-1.5"
                aria-label="下一月"
              >
                <CaretRight weight="bold" className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {visibleModules.length === 0 ? (
          <div className="elevated-card flex flex-col items-center justify-center rounded-3xl py-16 text-center">
            <p className="text-sm font-semibold">当前已隐藏全部回顾模块</p>
            <button
              type="button"
              onClick={() => setShowLayoutModal(true)}
              className="pressable mt-3 rounded-xl px-3.5 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              打开模块布局
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* 主双栏区域（任意一侧全空时自动铺满，避免空列） */}
            {(leftModules.length > 0 || rightModules.length > 0) && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {leftModules.length > 0 && (
                  <div
                    className={`flex flex-col gap-4 ${
                      hasTwoColumns ? 'lg:col-span-5' : 'lg:col-span-12'
                    }`}
                  >
                    {leftModules.map((m) => renderModule(m.id))}
                  </div>
                )}
                {rightModules.length > 0 && (
                  <div
                    className={`flex flex-col gap-4 ${
                      hasTwoColumns ? 'lg:col-span-7' : 'lg:col-span-12'
                    }`}
                  >
                    {rightModules.map((m) => renderModule(m.id))}
                  </div>
                )}
              </div>
            )}

            {/* 通栏模块区（如周格活跃热力图） */}
            {fullModules.length > 0 && (
              <div className="flex flex-col gap-4">
                {fullModules.map((m) => renderModule(m.id))}
              </div>
            )}
          </div>
        )}
      </div>

      {showLayoutModal && (
        <ReviewLayoutModal
          modules={reviewModules}
          onChange={setReviewModules}
          onReset={resetReviewModules}
          onClose={() => setShowLayoutModal(false)}
        />
      )}
    </div>
  );
}
