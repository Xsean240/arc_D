import { ArrowDown, ArrowUp, Eye, EyeSlash, ArrowCounterClockwise } from '@phosphor-icons/react';
import { ModalShell } from '@/components/ModalShell';
import type { ReviewModuleConfig, ReviewModuleId, ReviewModuleSlot } from '@/stores/useAppStore';

const MODULE_META: Record<ReviewModuleId, { title: string; desc: string }> = {
  rediscovery: { title: '随机重温', desc: '从过往评语中随机拾取一则旧记忆' },
  monthly_report: { title: '月度手账', desc: '纸本/胶片双风格月报、分类占比条与长图导出' },
  calendar: { title: '日历与记录流', desc: '密度色阶月历、封面印记切换与联动筛选' },
  heatmap: { title: '活跃热力图', desc: 'GitHub 风格近一年 52 周紧排记录热力矩阵' },
  cover_wall: { title: '近一年封面墙', desc: '斜排海报拼接墙，汇聚最近一年品鉴过的作品封面' },
};

const SLOT_OPTIONS: { id: ReviewModuleSlot; label: string }[] = [
  { id: 'left', label: '左栏' },
  { id: 'right', label: '右栏' },
  { id: 'full', label: '通栏' },
];

interface ReviewLayoutModalProps {
  modules: ReviewModuleConfig[];
  onChange: (next: ReviewModuleConfig[]) => void;
  onReset: () => void;
  onClose: () => void;
}

export function ReviewLayoutModal({
  modules,
  onChange,
  onReset,
  onClose,
}: ReviewLayoutModalProps) {
  const move = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= modules.length) return;
    const next = [...modules];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const toggleVisible = (id: ReviewModuleId) => {
    onChange(modules.map((m) => (m.id === id ? { ...m, visible: !m.visible } : m)));
  };

  const setSlot = (id: ReviewModuleId, slot: ReviewModuleSlot) => {
    onChange(modules.map((m) => (m.id === id ? { ...m, slot } : m)));
  };

  return (
    <ModalShell
      title="自定义回顾模块"
      ariaLabel="自定义回顾模块"
      hakimiTag="LAYOUT // MODULE MATRIX"
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onReset}
            className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
            style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
          >
            <ArrowCounterClockwise className="h-3.5 w-3.5" />
            恢复默认排版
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
      <p className="mb-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
        按习惯开启或隐藏模块、调整顺序与宽屏栏位（移动端自动单列流式排布）。
      </p>
      <div className="flex flex-col gap-2">
        {modules.map((mod, idx) => {
          const meta = MODULE_META[mod.id];
          return (
            <div
              key={mod.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: mod.visible ? 'var(--surface-card)' : 'var(--surface-subtle)',
                opacity: mod.visible ? 1 : 0.65,
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold">{meta.title}</div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {meta.desc}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {/* 栏位切换 */}
                <div
                  className="inline-flex rounded-lg p-0.5 text-[10px]"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  {SLOT_OPTIONS.map((opt) => {
                    const active = mod.slot === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSlot(mod.id, opt.id)}
                        className="rounded-md px-2 py-0.5 font-medium transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--surface-card)' : 'transparent',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* 上移 / 下移 */}
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  className="pressable rounded-lg p-1.5 disabled:opacity-30"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                  title="上移"
                  aria-label={`上移${meta.title}`}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === modules.length - 1}
                  onClick={() => move(idx, 1)}
                  className="pressable rounded-lg p-1.5 disabled:opacity-30"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                  title="下移"
                  aria-label={`下移${meta.title}`}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>

                {/* 显示/隐藏 */}
                <button
                  type="button"
                  onClick={() => toggleVisible(mod.id)}
                  className="pressable rounded-lg p-1.5"
                  style={{
                    backgroundColor: mod.visible ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    color: mod.visible ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                  title={mod.visible ? '点击隐藏' : '点击显示'}
                  aria-label={mod.visible ? `隐藏${meta.title}` : `显示${meta.title}`}
                >
                  {mod.visible ? (
                    <Eye weight="duotone" className="h-3.5 w-3.5" />
                  ) : (
                    <EyeSlash className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
}
