import { MagnifyingGlass, ShieldCheck, Upload } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { ModalShell } from '@/components/ModalShell';
import { getRepository } from '@/services/repository';

interface PluginManagerModalProps {
  onClose: () => void;
}

export function PluginManagerModal({ onClose }: PluginManagerModalProps) {
  const repo = getRepository();
  const queryClient = useQueryClient();
  const [filterText, setFilterText] = useState('');
  const [showImportForm, setShowImportForm] = useState(false);
  const [manifestText, setManifestText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: plugins = [] } = useQuery({
    queryKey: ['plugins'],
    queryFn: () => repo.listPlugins(),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      repo.togglePlugin(id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['plugins'] }),
  });

  const importMutation = useMutation({
    mutationFn: (json: string) => repo.importPluginManifest(json),
    onSuccess: async (plugin) => {
      setManifestText('');
      setShowImportForm(false);
      setFeedback(`已导入数据源插件：${plugin.name}（白名单：${plugin.allowedDomains.join(', ')}）`);
      await queryClient.invalidateQueries({ queryKey: ['plugins'] });
    },
    onError: (err) => setFeedback(err instanceof Error ? err.message : '导入失败'),
  });

  const handleImport = (e: FormEvent) => {
    e.preventDefault();
    if (!manifestText.trim()) return;
    importMutation.mutate(manifestText);
  };

  const enabledCount = useMemo(() => plugins.filter((p) => p.enabled).length, [plugins]);

  const filteredPlugins = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return plugins;
    return plugins.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        p.allowedDomains.some((d) => d.toLowerCase().includes(q)) ||
        p.supportedCategories.some((c) => c.toLowerCase().includes(q)),
    );
  }, [filterText, plugins]);

  return (
    <ModalShell
      ariaLabel="数据源插件管理"
      hakimiTag="TELEGRAPH // SOURCE RELAYS"
      onClose={onClose}
      maxWidthClass="max-w-xl"
      headerLeft={
        <div className="flex items-center gap-2">
          <h2 className="truncate text-base font-semibold">数据源插件管理</h2>
          <span
            className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            已启用 {enabledCount}/{plugins.length}
          </span>
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowImportForm((v) => !v)}
            className="pressable inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: showImportForm ? 'var(--accent-soft)' : 'var(--surface-subtle)',
              color: showImportForm ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Upload weight="duotone" className="h-3.5 w-3.5" />
            <span>{showImportForm ? '收起导入面板' : '导入自定义规则'}</span>
          </button>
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
      {/* 快捷筛选 */}
      <div
        className="flex items-center gap-2 rounded-2xl border px-3 py-2"
        style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
      >
        <MagnifyingGlass className="h-4 w-4 shrink-0 opacity-50" />
        <input
          type="search"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="筛选插件名称、域名或支持分类..."
          className="min-w-0 flex-1 bg-transparent text-xs outline-none"
        />
      </div>

      {feedback && (
        <div
          className="mt-3 rounded-xl px-3 py-2 text-xs font-medium"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          {feedback}
        </div>
      )}

      {/* 可折叠的自定义插件导入区 */}
      {showImportForm && (
        <form
          onSubmit={handleImport}
          className="mt-3 rounded-2xl border p-3.5"
          style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
        >
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            导入声明式 JSON 插件规则（强制校验 HTTPS 与白名单域名）
          </label>
          <textarea
            rows={4}
            value={manifestText}
            onChange={(e) => setManifestText(e.target.value)}
            placeholder='{"id":"custom.example","name":"示例源","version":"1.0.0","supportedCategories":["movie"],"allowedDomains":["api.example.com"],"endpoints":{"search":{"method":"GET","url":"https://api.example.com/search?q={{query}}"}}}'
            className="w-full rounded-xl border p-2.5 font-mono text-xs outline-none"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-subtle)' }}
          />
          <div className="mt-2 flex justify-end">
            <button
              type="submit"
              disabled={importMutation.isPending || !manifestText.trim()}
              className="pressable inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Upload weight="duotone" className="h-3.5 w-3.5" />
              校验并导入规则
            </button>
          </div>
        </form>
      )}

      {/* 插件列表 */}
      <div className="mt-3 flex flex-col gap-2">
        {filteredPlugins.length === 0 ? (
          <p className="py-8 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
            没有匹配的数据源插件
          </p>
        ) : (
          filteredPlugins.map((p) => (
            <div
              key={p.id}
              className="flex items-start justify-between gap-3 rounded-2xl border p-3.5"
              style={{
                backgroundColor: 'var(--surface-card)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                  <span className="truncate">{p.name}</span>
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px]"
                    style={{
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    v{p.version}
                  </span>
                  {p.isBuiltin && (
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px]"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      内置
                    </span>
                  )}
                </div>
                {p.description && (
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {p.description}
                  </p>
                )}
                <div
                  className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ShieldCheck weight="duotone" className="h-3.5 w-3.5 shrink-0" />
                  <span className="break-all">白名单：{p.allowedDomains.join('、')}</span>
                  {p.supportedCategories.length > 0 && (
                    <span>· 分类：{p.supportedCategories.join('/')}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleMutation.mutate({ id: p.id, enabled: !p.enabled })}
                className="pressable shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: p.enabled ? 'var(--accent)' : 'var(--surface-subtle)',
                  color: p.enabled ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                {p.enabled ? '已启用' : '已停用'}
              </button>
            </div>
          ))
        )}
      </div>
    </ModalShell>
  );
}
