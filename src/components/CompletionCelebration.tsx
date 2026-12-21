import { SealCheck, Star } from '@phosphor-icons/react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { useAppStore } from '@/stores/useAppStore';

export interface CompletionCelebrationPayload {
  key: number;
  itemTitle: string;
  categoryName: string;
  rating: number | null;
}

const SPARK_ANGLES = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

export function CompletionCelebration({
  payload,
  onDone,
}: {
  payload: CompletionCelebrationPayload | null;
  onDone: () => void;
}) {
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const isSharp = isHakimi || isGlitch;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!payload) return;
    const timer = window.setTimeout(() => onDoneRef.current(), 2850);
    return () => window.clearTimeout(timer);
  }, [payload?.key]);

  if (!payload) return null;

  return (
    <div
      key={payload.key}
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center p-4"
    >
      <div
        className={`animate-celebration-card relative flex max-w-md items-center gap-4 border px-5 py-4 backdrop-blur-xl ${
          isSharp ? 'rounded-none border-2' : 'rounded-3xl'
        }`}
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: isGlitch ? 'var(--glitch-cyan)' : 'var(--accent)',
          boxShadow: 'var(--shadow-float)',
          clipPath: isGlitch
            ? 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)'
            : undefined,
        }}
      >
        {/* 朱印落章 / 电子扇区封存脉冲 + 波纹扩散 + 放射火花 */}
        <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
          <span
            aria-hidden="true"
            className={`animate-seal-ripple absolute inset-0 border-2 ${isGlitch ? 'rounded-none' : 'rounded-full'}`}
            style={{ borderColor: isGlitch ? 'var(--glitch-cyan)' : 'var(--accent)' }}
          />
          {SPARK_ANGLES.map((deg, i) => (
            <span
              key={deg}
              aria-hidden="true"
              className="animate-spark-burst absolute h-2 w-1 rounded-full"
              style={
                {
                  '--deg': `${deg}deg`,
                  backgroundColor: isGlitch
                    ? i % 2 === 0
                      ? 'var(--glitch-cyan)'
                      : 'var(--glitch-magenta)'
                    : i % 2 === 0
                      ? 'var(--accent)'
                      : '#f59e0b',
                } as CSSProperties
              }
            />
          ))}
          <div
            className={`animate-seal-stamp relative flex h-14 w-14 flex-col items-center justify-center border-2 text-center ${
              isSharp ? 'rounded-none' : 'rounded-full'
            }`}
            style={{
              borderColor: isGlitch ? 'var(--glitch-magenta)' : 'var(--accent)',
              backgroundColor: 'var(--accent-soft)',
              color: isGlitch ? 'var(--glitch-cyan)' : 'var(--accent)',
            }}
          >
            <SealCheck weight="fill" className="h-4 w-4" />
            <span
              className={`text-[10px] font-black leading-tight ${
                isGlitch ? 'font-mono tracking-wider' : 'font-editorial tracking-widest'
              }`}
            >
              {isGlitch ? (
                <>
                  SYNC
                  <br />
                  0x01
                </>
              ) : (
                <>
                  初回
                  <br />
                  封存
                </>
              )}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 pr-1">
          <div
            className="font-mono text-[10px] font-bold tracking-[0.16em] uppercase"
            style={{ color: isGlitch ? 'var(--glitch-cyan)' : 'var(--accent)' }}
          >
            {isGlitch ? '[SYNC_SEALED // PASS_01]' : 'FIRST COMPLETION · 首次完结归档'}
          </div>
          <div className="font-editorial mt-0.5 truncate text-base font-bold">
            《{payload.itemTitle}》
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span>{payload.categoryName} · 首轮完整品鉴达成</span>
            {payload.rating !== null && (
              <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                <Star weight="fill" className="h-3 w-3" />
                {payload.rating.toFixed(1)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
