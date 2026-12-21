import {
  BookmarkSimple,
  Books,
  CalendarBlank,
  Compass,
  SlidersHorizontal,
} from '@phosphor-icons/react';
import { useAppStore, type NavTab } from '@/stores/useAppStore';

const TABS: {
  id: NavTab;
  num: string;
  en: string;
  label: string;
  icon: typeof Books;
}[] = [
  { id: 'library', num: '01', en: 'ARCHIVE', label: '藏品库', icon: Books },
  { id: 'review', num: '02', en: 'CHRONICLE', label: '回顾', icon: CalendarBlank },
  { id: 'explore', num: '03', en: 'RADAR', label: '发现', icon: Compass },
  { id: 'more', num: '04', en: 'ATELIER', label: '设置', icon: SlidersHorizontal },
];

export function BottomNav() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';

  if (isGlitch) {
    return (
      <nav
        aria-label="主导航"
        className="glitch-nav fixed inset-x-0 bottom-0 z-30 flex items-center justify-around px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 md:static md:h-full md:w-[132px] md:flex-col md:items-stretch md:justify-start md:gap-2 md:px-2 md:py-6"
      >
        {/* 桌面端磁带磁头双色错位徽标 */}
        <div className="mb-5 hidden flex-col items-start pl-2 md:flex">
          <div className="relative h-11 w-14">
            <span
              aria-hidden="true"
              className="absolute inset-0 translate-x-1 translate-y-1"
              style={{ backgroundColor: 'var(--glitch-magenta)' }}
            />
            <div
              className="relative flex h-full w-full items-center justify-center border font-mono text-sm font-black tracking-tighter"
              style={{
                backgroundColor: 'var(--surface-elevated)',
                borderColor: 'var(--glitch-cyan)',
                color: 'var(--glitch-cyan)',
              }}
              title="A Record · 错帧信号"
            >
              TAPE·A
            </div>
          </div>
          <div
            className="mt-2 font-mono text-[9px] font-bold tracking-[0.2em] uppercase"
            style={{ color: 'var(--text-secondary)' }}
          >
            SYNC // 60Hz
          </div>
        </div>

        {TABS.map(({ id, num, en, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setActiveTab(id)}
              className={`glitch-nav-ch group relative flex min-w-[66px] flex-col items-center gap-0.5 px-2.5 py-1.5 text-left md:w-full md:flex-row md:items-baseline md:gap-2 md:px-3 md:py-2.5 ${
                active ? 'is-active' : ''
              }`}
            >
              <span className="glitch-nav-num hidden font-mono text-[10px] font-black md:inline">
                CH{num}
              </span>
              <Icon weight={active ? 'fill' : 'duotone'} className="h-5 w-5 md:hidden" />
              <span className="flex flex-col leading-tight">
                <span className="text-xs font-bold tracking-wide md:text-[13px]">{label}</span>
                <span className="hidden font-mono text-[8px] tracking-[0.16em] opacity-70 md:inline">
                  {en}
                </span>
              </span>
            </button>
          );
        })}

        <div aria-hidden="true" className="mt-auto hidden flex-col items-start gap-1.5 pl-2.5 pt-6 md:flex">
          <div className="flex items-center gap-1">
            <span className="h-1.5 w-3" style={{ backgroundColor: 'var(--glitch-cyan)' }} />
            <span className="h-1.5 w-2" style={{ backgroundColor: 'var(--glitch-magenta)' }} />
            <span className="h-1.5 w-1.5" style={{ backgroundColor: 'var(--glitch-acid-bg)' }} />
          </div>
          <span
            className="font-mono text-[8px] font-bold tracking-[0.2em] uppercase opacity-65"
            style={{ color: 'var(--text-secondary)' }}
          >
            VHS · GLITCH
          </span>
        </div>
      </nav>
    );
  }

  if (isHakimi) {
    return (
      <nav
        aria-label="主导航"
        className="hakimi-nav fixed inset-x-0 bottom-0 z-30 flex items-center justify-around px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 md:static md:h-full md:w-[136px] md:flex-col md:items-stretch md:justify-start md:gap-2.5 md:px-0 md:py-6"
      >
        {/* 桌面端解构主义双层错位旋转印章刊头 */}
        <div className="mb-5 hidden flex-col items-start pl-4 md:flex">
          <div className="relative h-12 w-12">
            <span
              aria-hidden="true"
              className="absolute inset-0 rotate-6"
              style={{ backgroundColor: 'var(--hakimi-cobalt)' }}
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 h-3 w-3"
              style={{ backgroundColor: 'var(--hakimi-ochre)' }}
            />
            <div
              className="relative flex h-full w-full -rotate-6 items-center justify-center"
              style={{
                backgroundColor: 'var(--accent)',
                color: '#fffdf7',
              }}
              title="A Record · 哈基米之力"
            >
              <span className="font-editorial text-2xl font-black leading-none">録</span>
            </div>
          </div>
          <div
            className="mt-2.5 font-mono text-[9px] font-bold tracking-[0.22em] uppercase"
            style={{ color: 'var(--text-secondary)' }}
          >
            ISSUE // 09
          </div>
        </div>

        {/* 斜切刀锋书签导航条（无封闭边栏墙，激活项向右破框刺出） */}
        {TABS.map(({ id, num, en, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setActiveTab(id)}
              className={`hakimi-nav-blade group relative flex min-w-[68px] flex-col items-center gap-0.5 px-3 py-1.5 text-left transition-transform duration-150 md:w-[122px] md:flex-row md:items-baseline md:gap-2 md:pl-4 md:pr-4 md:py-2.5 ${
                active ? 'is-active md:translate-x-2.5' : 'md:hover:translate-x-1'
              }`}
            >
              <span className="hakimi-nav-num hidden font-mono text-[11px] font-black italic md:inline">
                {num}
              </span>
              <Icon
                weight={active ? 'fill' : 'duotone'}
                className="h-5 w-5 md:hidden"
              />
              <span className="flex flex-col leading-tight">
                <span className="font-editorial text-xs font-bold tracking-wide md:text-[13px]">
                  {label}
                </span>
                <span className="hidden font-mono text-[8px] tracking-[0.18em] opacity-70 md:inline">
                  {en}
                </span>
              </span>
            </button>
          );
        })}

        {/* 包豪斯三原色几何图腾印记 */}
        <div
          aria-hidden="true"
          className="mt-auto hidden flex-col items-start gap-2 pl-5 pt-6 md:flex"
        >
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            <span
              className="h-2.5 w-2.5"
              style={{
                backgroundColor: 'var(--hakimi-ochre)',
                clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
              }}
            />
            <span
              className="h-2.5 w-2.5"
              style={{ backgroundColor: 'var(--hakimi-cobalt)' }}
            />
          </div>
          <span
            className="font-mono text-[8px] font-bold tracking-[0.24em] uppercase opacity-60"
            style={{ color: 'var(--text-secondary)' }}
          >
            HAKIMI · ZINE
          </span>
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label="主导航"
      className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl md:static md:h-full md:w-[88px] md:flex-col md:justify-start md:gap-2 md:border-r md:border-t-0 md:px-2.5 md:py-5"
      style={{
        backgroundColor: 'var(--surface-elevated)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* 桌面端品牌徽标 */}
      <div
        className="mb-4 hidden h-11 w-11 items-center justify-center rounded-2xl shadow-sm md:flex"
        style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
        title="A Record · 一份记录"
      >
        <BookmarkSimple weight="duotone" className="h-6 w-6" />
      </div>

      {TABS.map(({ id, label, icon: Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => setActiveTab(id)}
            className="pressable group flex min-w-[60px] flex-col items-center gap-1 rounded-2xl px-3 py-1.5 text-[11px] font-medium md:w-full md:py-2.5"
            style={{
              backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
              color: active ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <Icon
              weight={active ? 'duotone' : 'regular'}
              className="h-[22px] w-[22px] transition-colors duration-150"
            />
            <span className={active ? 'font-semibold' : ''}>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
