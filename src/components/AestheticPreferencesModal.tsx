import { ArrowCounterClockwise } from '@phosphor-icons/react';
import { ModalShell } from '@/components/ModalShell';
import { useAppStore } from '@/stores/useAppStore';

interface AestheticPreferencesModalProps {
  onClose: () => void;
}

interface SwitchItem {
  id: string;
  bit: string;
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}

export function AestheticPreferencesModal({ onClose }: AestheticPreferencesModalProps) {
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const enableKeepsakeCard = useAppStore((s) => s.enableKeepsakeCard);
  const enableWishlistBlindBox = useAppStore((s) => s.enableWishlistBlindBox);
  const serifReading = useAppStore((s) => s.serifReading);
  const enablePosterHoverLift = useAppStore((s) => s.enablePosterHoverLift);
  const reducedMotion = useAppStore((s) => s.reducedMotion);

  const setEnableKeepsakeCard = useAppStore((s) => s.setEnableKeepsakeCard);
  const setEnableWishlistBlindBox = useAppStore((s) => s.setEnableWishlistBlindBox);
  const setSerifReading = useAppStore((s) => s.setSerifReading);
  const setEnablePosterHoverLift = useAppStore((s) => s.setEnablePosterHoverLift);
  const setReducedMotion = useAppStore((s) => s.setReducedMotion);

  const handleResetDefaults = () => {
    setEnableKeepsakeCard(true);
    setEnableWishlistBlindBox(true);
    setSerifReading(false);
    setEnablePosterHoverLift(true);
    setReducedMotion(false);
  };

  const groups: { heading: string; items: SwitchItem[] }[] = [
    {
      heading: '趣味与存根体验',
      items: [
        {
          id: 'keepsake',
          bit: '01',
          title: '作品页实体票根 / 馆藏借阅卡',
          desc: '在档案作品详情页展示实体存根卡片（关闭后仍可在分享时导出票根）',
          checked: enableKeepsakeCard,
          onToggle: () => setEnableKeepsakeCard(!enableKeepsakeCard),
        },
        {
          id: 'blindbox',
          bit: '02',
          title: '藏品库「想看盲盒」',
          desc: '在档案分类顶栏显示随机抽取想看清单的轻巧入口',
          checked: enableWishlistBlindBox,
          onToggle: () => setEnableWishlistBlindBox(!enableWishlistBlindBox),
        },
      ],
    },
    {
      heading: '阅读质感与动效微调',
      items: [
        {
          id: 'serif',
          bit: '03',
          title: '书刊衬线正文阅读',
          desc: '详情页感受与日志正文使用衬线书刊字体排布',
          checked: serifReading,
          onToggle: () => setSerifReading(!serifReading),
        },
        {
          id: 'poster-lift',
          bit: '04',
          title: '藏品海报悬停微浮',
          desc: '海报网格卡片保留克制的轻微浮起与缩放手感',
          checked: enablePosterHoverLift,
          onToggle: () => setEnablePosterHoverLift(!enablePosterHoverLift),
        },
        {
          id: 'reduced-motion',
          bit: '05',
          title: '精简全部界面动效',
          desc: '一键关闭页面淡入与过渡动效，保持完全静态响应',
          checked: reducedMotion,
          onToggle: () => setReducedMotion(!reducedMotion),
        },
      ],
    },
  ];

  return (
    <ModalShell
      title="美观与趣味功能"
      ariaLabel="美观与趣味功能"
      hakimiTag="CONSOLE // SWITCHBOARD"
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
            style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
          >
            <ArrowCounterClockwise className="h-3.5 w-3.5" />
            恢复默认
          </button>
          <button
            type="button"
            onClick={onClose}
            className="pressable-tactile rounded-xl px-4 py-1.5 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            完成
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <div key={group.heading}>
            <div
              className="mb-1.5 px-1 text-[11px] font-semibold tracking-wide"
              style={{ color: 'var(--text-secondary)' }}
            >
              {group.heading}
            </div>
            <div
              className="divide-y rounded-2xl border px-3.5"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--surface-card)',
              }}
            >
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 py-3"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      {(isHakimi || isGlitch) && (
                        <span
                          className="font-mono text-[10px] font-bold"
                          style={{ color: isGlitch ? 'var(--glitch-cyan)' : 'var(--hakimi-cobalt)' }}
                        >
                          {isGlitch ? `BIT·${item.bit}` : `SW·${item.bit}`}
                        </span>
                      )}
                      <span>{item.title}</span>
                    </div>
                    <div
                      className="mt-0.5 text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item.desc}
                    </div>
                  </div>
                  {isGlitch ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.checked}
                      aria-label={item.title}
                      onClick={item.onToggle}
                      className="pressable inline-flex shrink-0 items-center border font-mono text-[10px] font-black"
                      style={{
                        borderColor: item.checked ? 'var(--glitch-cyan)' : 'var(--border-strong)',
                        clipPath: 'polygon(5px 0, 100% 0, calc(100% - 5px) 100%, 0 100%)',
                      }}
                    >
                      <span
                        className="px-2 py-0.5"
                        style={{
                          backgroundColor: item.checked ? 'var(--accent-fill)' : 'transparent',
                          color: item.checked ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        [SYNC]
                      </span>
                      <span
                        className="px-2 py-0.5"
                        style={{
                          backgroundColor: !item.checked ? 'var(--glitch-magenta)' : 'transparent',
                          color: !item.checked ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        [OFF]
                      </span>
                    </button>
                  ) : isHakimi ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.checked}
                      aria-label={item.title}
                      onClick={item.onToggle}
                      className="pressable inline-flex shrink-0 items-center border-2 font-mono text-[10px] font-black"
                      style={{ borderColor: 'var(--hakimi-ink)' }}
                    >
                      <span
                        className="px-2 py-0.5"
                        style={{
                          backgroundColor: item.checked ? 'var(--accent)' : 'transparent',
                          color: item.checked ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        ON
                      </span>
                      <span
                        className="px-2 py-0.5"
                        style={{
                          backgroundColor: !item.checked ? 'var(--hakimi-ink)' : 'transparent',
                          color: !item.checked ? 'var(--surface)' : 'var(--text-secondary)',
                        }}
                      >
                        OFF
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.checked}
                      aria-label={item.title}
                      onClick={item.onToggle}
                      className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
                      style={{
                        backgroundColor: item.checked ? 'var(--accent)' : 'var(--surface-subtle)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span
                        className="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
                        style={{
                          transform: item.checked ? 'translateX(22px)' : 'translateX(3px)',
                        }}
                      />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}

        <p
          className="rounded-xl px-3 py-2 text-[11px] leading-relaxed"
          style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
        >
          提示：回顾板块下的模块（月度手账、活跃热力图、近一年封面墙等）请在「回顾 → 模块布局」中独立开关与排布。
        </p>
      </div>
    </ModalShell>
  );
}
