import { ArrowsClockwise, Quotes, Sparkle } from '@phosphor-icons/react';
import { useAppStore } from '@/stores/useAppStore';
import type { CalendarRecord } from '@/types/domain';

interface RediscoveryModuleProps {
  randomCard: CalendarRecord | null | undefined;
  excludeRecentDays: number;
  onChangeExcludeDays: (days: number) => void;
  onRefresh: () => void;
  onOpenItem: (itemId: string) => void;
}

export function RediscoveryModule({
  randomCard,
  excludeRecentDays,
  onChangeExcludeDays,
  onRefresh,
  onOpenItem,
}: RediscoveryModuleProps) {
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';

  if (isGlitch) {
    return (
      <section className="glitch-recovered-pkt relative overflow-hidden p-5 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-[10px] font-bold tracking-[0.16em]" style={{ color: 'var(--glitch-cyan)' }}>
              [RECOVERED_PKT // CRC_OK]
            </span>
            <div className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkle weight="duotone" className="h-4 w-4" style={{ color: 'var(--glitch-magenta)' }} />
              <span>随机重温</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="随机重温排除近期天数"
              value={excludeRecentDays}
              onChange={(e) => onChangeExcludeDays(Number(e.target.value))}
              className="rounded-lg border px-2 py-1 font-mono text-[11px] outline-none"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <option value={0}>ALL_RANGE</option>
              <option value={7}>-07_DAYS</option>
              <option value={30}>-30_DAYS</option>
            </select>
            <button
              type="button"
              onClick={onRefresh}
              className="pressable rounded-lg border p-1.5"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--glitch-cyan)',
              }}
              title="换一条"
              aria-label="换一条随机重温"
            >
              <ArrowsClockwise weight="bold" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {randomCard ? (
          <button
            type="button"
            onClick={() => onOpenItem(randomCard.itemId)}
            className="pressable mt-4 block w-full text-left"
          >
            <blockquote
              className="font-editorial relative pl-4 text-[15px] leading-relaxed"
              style={{ color: 'var(--text-primary)' }}
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[3px]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(180deg, var(--glitch-cyan) 0 6px, transparent 6px 9px, var(--glitch-magenta) 9px 15px, transparent 15px 18px)',
                }}
              />
              “{randomCard.excerpt || '暂无正文摘录'}”
            </blockquote>
            <div
              className="mt-3.5 flex items-center justify-between border-t border-dashed pt-2.5 font-mono text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--glitch-cyan)' }}>
                《{randomCard.itemTitle}》
              </span>
              <span className="tabular-nums">
                {randomCard.occurredOn}
                {randomCard.rating !== null ? ` · ★${randomCard.rating.toFixed(1)}` : ''}
              </span>
            </div>
          </button>
        ) : (
          <p className="mt-4 font-mono text-xs" style={{ color: 'var(--text-secondary)' }}>
            [EMPTY_BUFFER] 写下感受或评分后，这里会打捞过往记忆片段。
          </p>
        )}
      </section>
    );
  }

  return (
    <div className="relative pt-1.5">
      {/* 顶部图钉（通用主题精致圆钉 / 特色主题包豪斯朱赤钉） */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-0.5 left-1/2 z-10 h-3.5 w-3.5 -translate-x-1/2 rounded-full ${
          isHakimi
            ? 'border-2 border-black/45 shadow-[1px_3px_0_rgba(0,0,0,0.35)]'
            : 'border border-white/60 shadow-[0_3px_6px_rgba(0,0,0,0.22)]'
        }`}
        style={{ backgroundColor: 'var(--accent)' }}
      />
      <section
        className={
          isHakimi
            ? 'hakimi-torn-note relative overflow-hidden p-5 pb-7 pt-5'
            : 'sticky-note-card sticky-note-torn relative overflow-hidden p-5 pb-7 pt-5'
        }
      >
        <Quotes
          weight="duotone"
          className="pointer-events-none absolute -right-2 -top-1 h-20 w-20 opacity-[0.07]"
          style={{ color: 'var(--accent)' }}
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkle weight="duotone" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <span>随机重温</span>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="随机重温排除近期天数"
              value={excludeRecentDays}
              onChange={(e) => onChangeExcludeDays(Number(e.target.value))}
              className="rounded-lg px-2 py-1 text-[11px] outline-none"
              style={{
                backgroundColor: 'var(--note-pill)',
                color: 'var(--note-muted)',
              }}
            >
              <option value={0}>不限近期</option>
              <option value={7}>7 天前</option>
              <option value={30}>30 天前</option>
            </select>
            <button
              type="button"
              onClick={onRefresh}
              className="pressable rounded-lg p-1.5"
              style={{
                backgroundColor: 'var(--note-pill)',
                color: 'var(--note-muted)',
              }}
              title="换一条"
              aria-label="换一条随机重温"
            >
              <ArrowsClockwise weight="bold" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {randomCard ? (
          <button
            type="button"
            onClick={() => onOpenItem(randomCard.itemId)}
            className="pressable mt-4 block w-full text-left"
          >
            <blockquote
              className="font-editorial border-l-2 pl-3.5 text-[15px] leading-relaxed"
              style={{ borderColor: 'var(--accent)', color: 'var(--note-ink)' }}
            >
              “{randomCard.excerpt || '暂无正文摘录'}”
            </blockquote>
            <div
              className="mt-3.5 flex items-center justify-between border-t pt-2.5 text-xs"
              style={{ borderColor: 'var(--note-border)', color: 'var(--note-muted)' }}
            >
              <span className="font-medium" style={{ color: 'var(--accent)' }}>
                《{randomCard.itemTitle}》
              </span>
              <span className="tabular-nums">
                {randomCard.occurredOn}
                {randomCard.rating !== null ? ` · ★ ${randomCard.rating.toFixed(1)}` : ''}
              </span>
            </div>
          </button>
        ) : (
          <p className="mt-4 text-xs" style={{ color: 'var(--note-muted)' }}>
            写下感受或评分后，这里会随机呈现过往记忆。
          </p>
        )}
      </section>
    </div>
  );
}
