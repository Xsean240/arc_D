import { useState, type FormEvent } from 'react';
import { MarkdownEditor, type LinkCandidate } from '@/components/MarkdownEditor';
import { ModalShell } from '@/components/ModalShell';
import type { Category, DatePrecision, Entry, EntryType } from '@/types/domain';

const SINGLE_DAY_DEFAULT_SLUGS = new Set(['movie', 'performance', 'music']);

function localToday(precision: DatePrecision): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (precision === 'year') return `${y}`;
  if (precision === 'month') return `${y}-${m}`;
  return `${y}-${m}-${day}`;
}

function adaptDateValue(value: string, precision: DatePrecision): string {
  const fallback = localToday(precision);
  if (!value) return fallback;
  if (precision === 'year') return value.slice(0, 4) || fallback;
  if (precision === 'month') return value.length >= 7 ? value.slice(0, 7) : fallback;
  return value.length >= 10 ? value.slice(0, 10) : fallback;
}

export interface EntryFormPayload {
  parentEntryId: string | null;
  entryType: EntryType;
  title: string | null;
  contentMd: string;
  rating: number | null;
  progressLabel: string | null;
  occurredOn: string;
  endedOn: string | null;
  datePrecision: DatePrecision;
}

interface EntryFormModalProps {
  category: Category;
  itemTitle?: string;
  initialEntry?: Entry | null;
  defaultEntryType?: EntryType;
  defaultParentEntryId?: string | null;
  availableRounds?: Entry[];
  ongoingRound?: Entry | null;
  linkCandidates?: LinkCandidate[];
  submitting: boolean;
  onClose: () => void;
  onSwitchToFinishOngoing?: (round: Entry) => void;
  onSubmit: (payload: EntryFormPayload) => Promise<void>;
}

export function EntryFormModal({
  category,
  itemTitle,
  initialEntry,
  defaultEntryType = 'full_round',
  defaultParentEntryId = null,
  availableRounds = [],
  ongoingRound = null,
  linkCandidates = [],
  submitting,
  onClose,
  onSwitchToFinishOngoing,
  onSubmit,
}: EntryFormModalProps) {
  const isLogMode = category.recordMode === 'log';
  const defaultSingleDay = SINGLE_DAY_DEFAULT_SLUGS.has(category.slug ?? '');

  const [entryType, setEntryType] = useState<EntryType>(
    initialEntry?.entryType ?? (isLogMode ? 'log_entry' : defaultEntryType),
  );
  const [parentEntryId, setParentEntryId] = useState<string | null>(() => {
    if (initialEntry) return initialEntry.parentEntryId;
    if (defaultParentEntryId) return defaultParentEntryId;
    return ongoingRound?.id ?? availableRounds[0]?.id ?? null;
  });
  const [datePrecision, setDatePrecision] = useState<DatePrecision>(
    initialEntry?.datePrecision ?? 'day',
  );
  const [occurredOn, setOccurredOn] = useState<string>(
    initialEntry?.occurredOn ?? localToday('day'),
  );

  // 完整轮次日期模式：单日完成（endedOn === occurredOn） vs 日期区间（可暂未结束）
  const [dateMode, setDateMode] = useState<'single' | 'range'>(() => {
    if (initialEntry) {
      if (initialEntry.entryType !== 'full_round') return 'single';
      return initialEntry.endedOn === initialEntry.occurredOn ? 'single' : 'range';
    }
    return defaultSingleDay ? 'single' : 'range';
  });

  const [isOngoing, setIsOngoing] = useState<boolean>(() => {
    if (initialEntry && initialEntry.entryType === 'full_round') {
      return !initialEntry.endedOn;
    }
    return !defaultSingleDay;
  });

  const [endedOn, setEndedOn] = useState<string>(
    initialEntry?.endedOn ?? initialEntry?.occurredOn ?? localToday('day'),
  );

  const [title, setTitle] = useState<string>(initialEntry?.title ?? '');
  const [ratingText, setRatingText] = useState<string>(
    initialEntry && initialEntry.rating !== null ? initialEntry.rating.toFixed(1) : '',
  );
  const [progressLabel, setProgressLabel] = useState<string>(initialEntry?.progressLabel ?? '');
  const [contentMd, setContentMd] = useState<string>(initialEntry?.contentMd ?? '');
  const [error, setError] = useState<string | null>(null);

  const isFullRound = entryType === 'full_round';
  const showRating = category.enableRating && entryType !== 'progress_note';
  const blockedByOngoing =
    isFullRound && Boolean(ongoingRound) && ongoingRound?.id !== initialEntry?.id;

  const handlePrecisionChange = (next: DatePrecision) => {
    setDatePrecision(next);
    setOccurredOn((prev) => adaptDateValue(prev, next));
    setEndedOn((prev) => adaptDateValue(prev, next));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (blockedByOngoing && ongoingRound) {
      setError(
        `第 ${ongoingRound.roundNumber ?? 1} 次品鉴尚未结束，请先为其设置结束日期后再开启新一轮`,
      );
      return;
    }

    let parsedRating: number | null = null;
    if (showRating && ratingText.trim() !== '') {
      const num = Number(ratingText.trim());
      if (!Number.isFinite(num) || num < 0 || num > 10) {
        setError('评分需在 0.0 到 10.0 之间（可留空表示未评分）');
        return;
      }
      parsedRating = Math.round(num * 10) / 10;
    }

    const startVal = occurredOn.trim();
    if (!startVal) {
      setError('请填写开始 / 发生日期');
      return;
    }

    let finalEndedOn: string | null = null;
    if (isFullRound) {
      if (dateMode === 'single') {
        finalEndedOn = startVal;
      } else if (!isOngoing) {
        const endVal = endedOn.trim();
        if (!endVal) {
          setError('请填写结束日期，或勾选「暂未结束」');
          return;
        }
        if (endVal < startVal) {
          setError('结束日期不能早于开始日期');
          return;
        }
        finalEndedOn = endVal;
      }
    }

    try {
      await onSubmit({
        parentEntryId: entryType === 'progress_note' ? parentEntryId : null,
        entryType,
        title: title.trim() || null,
        contentMd,
        rating: parsedRating,
        progressLabel: entryType === 'progress_note' ? progressLabel.trim() || null : null,
        occurredOn: startVal,
        endedOn: finalEndedOn,
        datePrecision,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    }
  };

  const modalTitle = initialEntry
    ? '编辑记录'
    : entryType === 'progress_note'
      ? '新增过程随记'
      : isLogMode
        ? '写日志'
        : '记一次完整品鉴';

  const renderDateInput = (
    val: string,
    onChangeVal: (next: string) => void,
    disabled = false,
    minVal?: string,
  ) =>
    datePrecision === 'day' ? (
      <input
        type="date"
        value={val}
        min={minVal}
        disabled={disabled}
        onChange={(e) => onChangeVal(e.target.value)}
        className="w-full rounded-xl border px-3 py-2 text-sm outline-none disabled:opacity-45"
        style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
      />
    ) : datePrecision === 'month' ? (
      <input
        type="month"
        value={val}
        min={minVal}
        disabled={disabled}
        onChange={(e) => onChangeVal(e.target.value)}
        className="w-full rounded-xl border px-3 py-2 text-sm outline-none disabled:opacity-45"
        style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
      />
    ) : (
      <input
        type="number"
        min={1900}
        max={2100}
        value={val}
        disabled={disabled}
        onChange={(e) => onChangeVal(e.target.value)}
        placeholder="例如：2026"
        className="w-full rounded-xl border px-3 py-2 text-sm outline-none disabled:opacity-45"
        style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
      />
    );

  return (
    <ModalShell
      title={modalTitle}
      ariaLabel={modalTitle}
      hakimiTag="TYPESETTING // DRAFT DESK"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
        {!isLogMode && (
          <div className="flex gap-2">
            {(
              [
                { id: 'full_round', label: '完整轮次（计入次数/评分）' },
                { id: 'progress_note', label: '过程随记（不计入次数）' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEntryType(opt.id)}
                className="pressable flex-1 rounded-xl px-3 py-2 text-xs font-medium"
                style={{
                  backgroundColor: entryType === opt.id ? 'var(--accent)' : 'var(--surface-subtle)',
                  color: entryType === opt.id ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* 存在进行中轮次时的清晰引导 */}
        {blockedByOngoing && ongoingRound && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <span className="font-medium" style={{ color: 'var(--accent)' }}>
              第 {ongoingRound.roundNumber ?? 1} 次品鉴（始于 {ongoingRound.occurredOn}
              ）尚未结束，结束后方可开启新一轮。
            </span>
            <div className="flex items-center gap-1.5">
              {onSwitchToFinishOngoing && (
                <button
                  type="button"
                  onClick={() => onSwitchToFinishOngoing(ongoingRound)}
                  className="pressable rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  去设置结束日期
                </button>
              )}
              <button
                type="button"
                onClick={() => setEntryType('progress_note')}
                className="pressable rounded-lg px-2.5 py-1 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--surface-card)', color: 'var(--text-primary)' }}
              >
                改记过程随记
              </button>
            </div>
          </div>
        )}

        {/* 过程随记归属轮次选择器 */}
        {entryType === 'progress_note' && availableRounds.length > 0 && (
          <div
            className="rounded-2xl border p-3"
            style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="mb-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              归属轮次（展示在该轮次卡片内，支持折叠）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {availableRounds.map((r) => {
                const active = parentEntryId === r.id;
                const dateHint = !r.endedOn
                  ? `${r.occurredOn} ~ 进行中`
                  : r.endedOn === r.occurredOn
                    ? r.occurredOn
                    : `${r.occurredOn} ~ ${r.endedOn}`;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setParentEntryId(r.id)}
                    className="pressable rounded-xl px-2.5 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--surface-subtle)',
                      color: active ? '#ffffff' : 'var(--text-secondary)',
                    }}
                  >
                    第 {r.roundNumber ?? '?'} 次（{dateHint}）
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setParentEntryId(null)}
                className="pressable rounded-xl px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: parentEntryId === null ? 'var(--accent)' : 'var(--surface-subtle)',
                  color: parentEntryId === null ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                独立随记
              </button>
            </div>
          </div>
        )}

        {/* 日期与区间控制 */}
        <div
          className="rounded-2xl border p-3.5"
          style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                {isFullRound ? '品鉴时间' : '发生日期'}
              </span>
              {isFullRound && (
                <div
                  className="inline-flex rounded-lg p-0.5 text-[11px]"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setDateMode('single')}
                    className="rounded-md px-2 py-0.5 font-medium"
                    style={{
                      backgroundColor:
                        dateMode === 'single' ? 'var(--surface-elevated)' : 'transparent',
                      color:
                        dateMode === 'single' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    单日完成
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateMode('range')}
                    className="rounded-md px-2 py-0.5 font-medium"
                    style={{
                      backgroundColor:
                        dateMode === 'range' ? 'var(--surface-elevated)' : 'transparent',
                      color: dateMode === 'range' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    日期区间
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-1">
              {(
                [
                  { id: 'day', label: '日' },
                  { id: 'month', label: '月' },
                  { id: 'year', label: '年' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePrecisionChange(p.id)}
                  className="rounded-md px-2 py-0.5 text-[11px]"
                  style={{
                    backgroundColor:
                      datePrecision === p.id ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    color: datePrecision === p.id ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  精确到{p.label}
                </button>
              ))}
            </div>
          </div>

          {isFullRound && dateMode === 'range' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  开始日期
                </label>
                {renderDateInput(occurredOn, (next) => {
                  setOccurredOn(next);
                  if (!isOngoing && endedOn < next) {
                    setEndedOn(next);
                  }
                })}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span style={{ color: 'var(--text-secondary)' }}>结束日期</span>
                  <label className="inline-flex cursor-pointer items-center gap-1 font-medium" style={{ color: 'var(--accent)' }}>
                    <input
                      type="checkbox"
                      checked={isOngoing}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsOngoing(checked);
                        if (!checked && (!endedOn || endedOn < occurredOn)) {
                          setEndedOn(occurredOn);
                        }
                      }}
                    />
                    <span>暂未结束（之后补填）</span>
                  </label>
                </div>
                {isOngoing ? (
                  <div
                    className="flex h-[38px] items-center rounded-xl border border-dashed px-3 text-xs"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    进行中 · 结束前不会开启下一轮
                  </div>
                ) : (
                  renderDateInput(endedOn, setEndedOn, false, occurredOn)
                )}
              </div>
            </div>
          ) : (
            renderDateInput(occurredOn, setOccurredOn)
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {showRating && (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>评分（0.0 ~ 10.0）</span>
                {ratingText !== '' && (
                  <button
                    type="button"
                    onClick={() => setRatingText('')}
                    className="text-[11px]"
                    style={{ color: 'var(--accent)' }}
                  >
                    清空
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={ratingText}
                onChange={(e) => setRatingText(e.target.value)}
                placeholder="可留空表示未评分"
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          )}

          {entryType === 'progress_note' && (
            <div>
              <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                进度标记（可选）
              </label>
              <input
                type="text"
                value={progressLabel}
                onChange={(e) => setProgressLabel(e.target.value)}
                placeholder="例如：EP.08 / 第 3 章 / 35h"
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          )}

          <div className={showRating || entryType === 'progress_note' ? '' : 'sm:col-span-2'}>
            <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
              标题（可选）
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isLogMode ? '例如：傍晚河岸骑行 24km' : '例如：重映二刷感受'}
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
            感受正文（可点右上角「大框书写」进入宽屏专注编辑）
          </label>
          <MarkdownEditor
            value={contentMd}
            onChange={setContentMd}
            linkCandidates={linkCandidates}
            rows={7}
            editorTitle={itemTitle ? `${itemTitle} · ${modalTitle}` : modalTitle}
          />
        </div>

        {error && <p className="text-xs text-red-500">{error}</p>}

        <div className="mt-1 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="pressable rounded-xl px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting || blockedByOngoing}
            className="pressable rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {submitting ? '保存中...' : '保存记录'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
