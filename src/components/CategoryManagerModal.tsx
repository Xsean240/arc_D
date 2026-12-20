import { Eye, EyeSlash, Plus, Trash } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ModalShell } from '@/components/ModalShell';
import { getRepository } from '@/services/repository';
import { useAppStore } from '@/stores/useAppStore';
import type { RecordMode } from '@/types/domain';

interface CategoryManagerModalProps {
  onClose: () => void;
}

export function CategoryManagerModal({ onClose }: CategoryManagerModalProps) {
  const repo = getRepository();
  const queryClient = useQueryClient();
  const activeCategoryId = useAppStore((s) => s.activeCategoryId);
  const setActiveCategoryId = useAppStore((s) => s.setActiveCategoryId);

  const [name, setName] = useState('');
  const [recordMode, setRecordMode] = useState<RecordMode>('log');
  const [enableRating, setEnableRating] = useState(false);
  const [enableCount, setEnableCount] = useState(false);
  const [enableMetadata, setEnableMetadata] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ['categories', 'all'],
    queryFn: () => repo.listCategories(true),
  });

  const invalidateAndGuardActive = async () => {
    await queryClient.invalidateQueries({ queryKey: ['categories'] });
    const visible = await repo.listCategories(false);
    if (visible.length > 0 && !visible.some((c) => c.id === activeCategoryId)) {
      setActiveCategoryId(visible[0].id);
    }
  };

  const createMutation = useMutation({
    mutationFn: () =>
      repo.createCategory({
        name,
        recordMode,
        enableRating,
        enableCount,
        enableMetadata,
      }),
    onSuccess: async () => {
      setName('');
      setError(null);
      await invalidateAndGuardActive();
    },
    onError: (err) => setError(err instanceof Error ? err.message : '创建失败'),
  });

  const toggleModuleMutation = useMutation({
    mutationFn: (patch: {
      id: string;
      enableRating?: boolean;
      enableCount?: boolean;
      enableMetadata?: boolean;
      isHidden?: boolean;
    }) => repo.updateCategory(patch),
    onSuccess: invalidateAndGuardActive,
    onError: (err) => setError(err instanceof Error ? err.message : '更新失败'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => repo.deleteCategory(id),
    onSuccess: async () => {
      setConfirmDeleteId(null);
      setError(null);
      await invalidateAndGuardActive();
    },
    onError: (err) => {
      setConfirmDeleteId(null);
      setError(err instanceof Error ? err.message : '删除失败');
    },
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('请输入分类名称');
      return;
    }
    createMutation.mutate();
  };

  return (
    <ModalShell
      title="分类管理与功能开关"
      ariaLabel="分类管理与功能开关"
      hakimiTag="TAXONOMY // INDEX SHELF"
      onClose={onClose}
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="pressable rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            完成
          </button>
        </div>
      }
    >
      {/* 新建自定义分类 */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border p-3.5"
        style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          新建自定义分类（如：骑行日记、旅行档案、展览记录）
        </div>
        <div className="mt-2 flex gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="分类名称"
            className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm outline-none"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="pressable inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-medium text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus weight="bold" className="h-3.5 w-3.5" />
            添加
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setRecordMode('log')}
            className="pressable rounded-lg px-2.5 py-1"
            style={{
              backgroundColor: recordMode === 'log' ? 'var(--accent-soft)' : 'var(--surface-subtle)',
              color: recordMode === 'log' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            日志模式（单层直记，按月分组）
          </button>
          <button
            type="button"
            onClick={() => setRecordMode('archive')}
            className="pressable rounded-lg px-2.5 py-1"
            style={{
              backgroundColor:
                recordMode === 'archive' ? 'var(--accent-soft)' : 'var(--surface-subtle)',
              color: recordMode === 'archive' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            档案模式（二级归档，适合旅行/专题）
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={enableRating}
              onChange={(e) => setEnableRating(e.target.checked)}
            />
            启用评分
          </label>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={enableCount}
              onChange={(e) => setEnableCount(e.target.checked)}
            />
            启用品鉴次数
          </label>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={enableMetadata}
              onChange={(e) => setEnableMetadata(e.target.checked)}
            />
            启用元数据搜索
          </label>
        </div>
      </form>

      {error && <p className="mt-2.5 text-xs text-red-500">{error}</p>}

      {/* 已有分类列表 */}
      <div className="mt-3.5 flex flex-col gap-2">
        {categories.map((cat) => (
          <div
            key={cat.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3"
            style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                <span>{cat.name}</span>
                <span
                  className="rounded px-1.5 py-0.5 text-[10px]"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {cat.recordMode === 'archive' ? '档案模式' : '日志模式'}
                </span>
                {cat.isBuiltin && (
                  <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                    内置
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    toggleModuleMutation.mutate({ id: cat.id, enableRating: !cat.enableRating })
                  }
                  className="pressable rounded-md px-2 py-0.5"
                  style={{
                    backgroundColor: cat.enableRating ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    color: cat.enableRating ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  评分：{cat.enableRating ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    toggleModuleMutation.mutate({ id: cat.id, enableCount: !cat.enableCount })
                  }
                  className="pressable rounded-md px-2 py-0.5"
                  style={{
                    backgroundColor: cat.enableCount ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                    color: cat.enableCount ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  次数：{cat.enableCount ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    toggleModuleMutation.mutate({
                      id: cat.id,
                      enableMetadata: !cat.enableMetadata,
                    })
                  }
                  className="pressable rounded-md px-2 py-0.5"
                  style={{
                    backgroundColor: cat.enableMetadata
                      ? 'var(--accent-soft)'
                      : 'var(--surface-subtle)',
                    color: cat.enableMetadata ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  元数据：{cat.enableMetadata ? '开' : '关'}
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  toggleModuleMutation.mutate({ id: cat.id, isHidden: !cat.isHidden })
                }
                className="pressable rounded-lg p-1.5"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
                title={cat.isHidden ? '取消隐藏' : '隐藏分类'}
              >
                {cat.isHidden ? (
                  <EyeSlash weight="duotone" className="h-4 w-4" />
                ) : (
                  <Eye weight="duotone" className="h-4 w-4" />
                )}
              </button>
              {!cat.isBuiltin &&
                (confirmDeleteId === cat.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(cat.id)}
                      className="pressable rounded-lg bg-red-600 px-2 py-1 text-[11px] font-medium text-white"
                    >
                      确认删
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="pressable rounded-lg px-2 py-1 text-[11px]"
                      style={{ backgroundColor: 'var(--surface-subtle)' }}
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(cat.id)}
                    className="pressable rounded-lg p-1.5 text-red-500"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                    title="删除空分类"
                  >
                    <Trash weight="duotone" className="h-4 w-4" />
                  </button>
                ))}
            </div>
          </div>
        ))}
      </div>
    </ModalShell>
  );
}
