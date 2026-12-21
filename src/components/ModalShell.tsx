import { X } from '@phosphor-icons/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore } from '@/stores/useAppStore';
import { pushBackHandler } from '@/utils/backStack';

interface ModalShellProps {
  title?: ReactNode;
  headerLeft?: ReactNode;
  ariaLabel: string;
  onClose: () => void;
  maxWidthClass?: string;
  bodyClassName?: string;
  footer?: ReactNode;
  hakimiTag?: string;
  children: ReactNode;
}

export function ModalShell({
  title,
  headerLeft,
  ariaLabel,
  onClose,
  maxWidthClass = 'max-w-lg',
  bodyClassName = 'px-5 py-4',
  footer,
  children,
}: ModalShellProps) {
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => pushBackHandler(() => onCloseRef.current()), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (isGlitch) {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={onClose}
        className="animate-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-6"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`animate-modal-enter relative flex max-h-[90dvh] w-full sm:max-h-[88dvh] ${maxWidthClass} flex-col`}
        >
          {/* 外层青/品红双色错位终端影层 */}
          <span
            aria-hidden="true"
            className="glitch-modal-plate pointer-events-none absolute inset-0 hidden -translate-x-1 -translate-y-1 sm:block"
            style={{ backgroundColor: 'var(--glitch-cyan)', opacity: 0.7 }}
          />
          <span
            aria-hidden="true"
            className="glitch-modal-plate pointer-events-none absolute inset-0 hidden translate-x-1.5 translate-y-1.5 sm:block"
            style={{ backgroundColor: 'var(--glitch-magenta)', opacity: 0.7 }}
          />

          <div
            className="glitch-modal-plate relative flex max-h-[90dvh] w-full flex-col overflow-hidden sm:max-h-[88dvh]"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1.5px solid var(--border-strong)',
            }}
          >
            <div
              className="relative flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3.5"
              style={{
                backgroundColor: 'var(--surface-elevated)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div className="min-w-0 flex-1">
                {headerLeft ?? (
                  <h2 className="truncate font-mono text-base font-bold tracking-tight">
                    {title}
                  </h2>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                title="关闭 (Esc)"
                className="pressable inline-flex shrink-0 items-center gap-1 border px-2.5 py-1 font-mono text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  borderColor: 'var(--glitch-cyan)',
                  color: 'var(--glitch-cyan)',
                }}
              >
                <X weight="bold" className="h-3.5 w-3.5" />
                <span>ESC</span>
              </button>
            </div>

            <div className={`custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden ${bodyClassName}`}>
              {children}
            </div>

            {footer && (
              <div
                className="safe-modal-footer shrink-0 border-t px-5 pt-3.5"
                style={{
                  backgroundColor: 'var(--surface-elevated)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                {footer}
              </div>
            )}
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  if (isHakimi) {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={onClose}
        className="animate-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-6"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`animate-modal-enter relative flex max-h-[90dvh] w-full sm:max-h-[88dvh] ${maxWidthClass} flex-col`}
        >
          {/* 双层错位构成主义背板（克莱因蓝 + 芥黄几何衬片） */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1.5 hidden rotate-[1.4deg] sm:block"
            style={{ backgroundColor: 'var(--hakimi-cobalt)' }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2.5 -right-2.5 hidden h-16 w-28 -rotate-2 sm:block"
            style={{ backgroundColor: 'var(--hakimi-ochre)' }}
          />

          {/* 主画册裁切框（去除冗余顶边彩条与英文副标，保持利落呼吸感） */}
          <div
            className="hakimi-modal-plate relative flex max-h-[90dvh] w-full flex-col overflow-hidden sm:max-h-[88dvh]"
            style={{
              backgroundColor: 'var(--surface)',
              border: '2px solid var(--hakimi-ink)',
            }}
          >
            <div
              className="relative flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3.5"
              style={{
                backgroundColor: 'var(--surface-elevated)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div className="min-w-0 flex-1">
                {headerLeft ?? (
                  <h2 className="font-editorial truncate text-base font-black tracking-tight">
                    {title}
                  </h2>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                title="关闭 (Esc)"
                className="pressable inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold text-white"
                style={{
                  backgroundColor: 'var(--hakimi-ink)',
                  color: 'var(--surface)',
                  clipPath: 'polygon(6px 0, 100% 0, 100% 100%, 0 100%, 0 6px)',
                }}
              >
                <X weight="bold" className="h-3.5 w-3.5" />
                <span>ESC</span>
              </button>
            </div>

            <div
              className={`custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden ${bodyClassName}`}
            >
              {children}
            </div>

            {footer && (
              <div
                className="safe-modal-footer shrink-0 border-t-2 px-5 pt-3.5"
                style={{
                  backgroundColor: 'var(--surface-elevated)',
                  borderColor: 'var(--hakimi-ink)',
                }}
              >
                {footer}
              </div>
            )}
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={onClose}
      className="animate-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`animate-modal-enter relative flex max-h-[90dvh] w-full sm:max-h-[88dvh] ${maxWidthClass} flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl`}
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          aria-hidden="true"
          className="flex shrink-0 justify-center pt-2 sm:hidden"
          style={{ backgroundColor: 'var(--surface-elevated)' }}
        >
          <span
            className="h-1 w-9 rounded-full opacity-25"
            style={{ backgroundColor: 'var(--text-secondary)' }}
          />
        </div>
        {/* 固定顶栏：关闭按钮永不随内容滚出视野 */}
        <div
          className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3.5"
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="min-w-0 flex-1">
            {headerLeft ?? <h2 className="truncate text-base font-semibold">{title}</h2>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            title="关闭 (Esc)"
            className="pressable inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--surface-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X weight="bold" className="h-3.5 w-3.5" />
            <span>关闭</span>
          </button>
        </div>

        {/* 内部滚动区：严格约束在圆角边框以内 */}
        <div
          className={`custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden ${bodyClassName}`}
        >
          {children}
        </div>

        {/* 可选固定底栏 */}
        {footer && (
          <div
            className="safe-modal-footer shrink-0 border-t px-5 pt-3.5"
            style={{
              backgroundColor: 'var(--surface-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}
