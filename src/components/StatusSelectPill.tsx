import {
  BookmarkSimple,
  CaretUpDown,
  Check,
  CheckCircle,
  PauseCircle,
  PlayCircle,
  Prohibit,
} from '@phosphor-icons/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore } from '@/stores/useAppStore';
import type { ItemStatus } from '@/types/domain';

interface StatusMeta {
  id: ItemStatus;
  label: string;
  desc: string;
  color: string;
  softBg: string;
  Icon: typeof BookmarkSimple;
}

const STATUS_ITEMS: StatusMeta[] = [
  { id: 'wishlist', label: '想看', desc: '已收入待看清单，等待启封', color: '#3b82f6', softBg: 'rgba(59, 130, 246, 0.13)', Icon: BookmarkSimple },
  { id: 'in_progress', label: '进行中', desc: '正在品鉴与持续记录中', color: '#10b981', softBg: 'rgba(16, 185, 129, 0.14)', Icon: PlayCircle },
  { id: 'completed', label: '已完成', desc: '已完成品鉴并归入档案', color: 'var(--accent)', softBg: 'var(--accent-soft)', Icon: CheckCircle },
  { id: 'on_hold', label: '搁置', desc: '暂时停下进度，日后继续', color: '#d97706', softBg: 'rgba(217, 119, 6, 0.14)', Icon: PauseCircle },
  { id: 'dropped', label: '抛弃', desc: '决定中止，不再继续品鉴', color: '#e11d48', softBg: 'rgba(225, 29, 72, 0.13)', Icon: Prohibit },
];

interface StatusSelectPillProps {
  value: ItemStatus;
  onChange: (next: ItemStatus) => void;
  disabled?: boolean;
  fullWidth?: boolean;
}

export function StatusSelectPill({ value, onChange, disabled = false, fullWidth = false }: StatusSelectPillProps) {
  const [open, setOpen] = useState(false);
  const [justChanged, setJustChanged] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 260,
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const isSharp = isHakimi || isGlitch;
  const current = STATUS_ITEMS.find((item) => item.id === value) ?? STATUS_ITEMS[0];
  const CurrentIcon = current.Icon;

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const updatePosition = () => {
      const rect = btnRef.current?.getBoundingClientRect();
      if (!rect) return;
      const estHeight = 258;
      const width = Math.max(256, Math.min(rect.width, window.innerWidth - 24));
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const placeAbove = rect.bottom + estHeight + 12 > window.innerHeight && rect.top > estHeight;
      const top = placeAbove ? rect.top - estHeight - 6 : rect.bottom + 6;
      setMenuPos({ top, left, width });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointer);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [open]);

  const handleSelect = (next: ItemStatus) => {
    setOpen(false);
    if (next === value) return;
    onChange(next);
    setJustChanged(true);
    window.setTimeout(() => setJustChanged(false), 420);
  };

  return (
    <div className={`relative ${fullWidth ? 'w-full' : 'block w-full max-w-full sm:inline-block sm:w-auto'}`}>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`pressable flex max-w-full items-center justify-between gap-2 border px-2.5 py-2 text-left disabled:opacity-50 sm:gap-3 sm:px-3 ${
          fullWidth ? 'w-full' : 'w-full sm:w-auto sm:min-w-[235px]'
        } ${isSharp ? 'rounded-none' : 'rounded-2xl'} ${justChanged ? 'animate-status-pop' : ''}`}
        style={{
          backgroundColor: current.softBg,
          borderColor: open ? current.color : isGlitch ? 'var(--border-strong)' : 'var(--border-subtle)',
          clipPath: isGlitch
            ? 'polygon(0 0, 100% 0, 100% calc(100% - 9px), calc(100% - 9px) 100%, 0 100%)'
            : undefined,
        }}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center ${isSharp ? 'rounded-none' : 'rounded-xl'}`}
            style={{ backgroundColor: 'var(--surface-elevated)', color: current.color }}
          >
            <CurrentIcon weight="duotone" className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <span>{current.label}</span>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: current.color }} />
            </span>
            <span className="block truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {current.desc}
            </span>
          </span>
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 text-[11px] font-medium ${
            isSharp ? 'rounded-none' : 'rounded-lg'
          } ${isGlitch ? 'font-mono' : ''}`}
          style={{ backgroundColor: 'var(--surface-elevated)', color: isGlitch ? 'var(--glitch-cyan)' : 'var(--text-secondary)' }}
        >
          <span>{isGlitch ? 'MODE' : '更改'}</span>
          <CaretUpDown weight="bold" className="h-3 w-3" />
        </span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label="选择作品状态"
            className={`animate-popover-enter fixed z-[65] flex flex-col gap-0.5 border p-1.5 ${
              isSharp ? 'rounded-none border-2' : 'rounded-2xl'
            }`}
            style={{
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              backgroundColor: 'var(--surface-elevated)',
              borderColor: isGlitch ? 'var(--glitch-cyan)' : isHakimi ? 'var(--border-strong)' : 'var(--border-subtle)',
              boxShadow: 'var(--shadow-float)',
            }}
          >
            {STATUS_ITEMS.map((opt) => {
              const active = opt.id === value;
              const OptIcon = opt.Icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => handleSelect(opt.id)}
                  className={`flex w-full items-center justify-between gap-2.5 px-2.5 py-2 text-left transition-colors ${
                    isSharp ? 'rounded-none' : 'rounded-xl'
                  }`}
                  style={{
                    backgroundColor: active ? opt.softBg : 'transparent',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <OptIcon
                      weight={active ? 'fill' : 'duotone'}
                      className="h-4 w-4 shrink-0"
                      style={{ color: opt.color }}
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{opt.label}</span>
                      <span
                        className="block truncate text-[10px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {opt.desc}
                      </span>
                    </span>
                  </span>
                  {active && (
                    <Check weight="bold" className="h-3.5 w-3.5 shrink-0" style={{ color: opt.color }} />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
