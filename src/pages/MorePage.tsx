import {
  Broom,
  CaretRight,
  CloudArrowDown,
  CloudArrowUp,
  Copy,
  DownloadSimple,
  FolderOpen,
  Folders,
  Image as ImageIcon,
  MoonStars,
  Palette,
  PlugsConnected,
  Sparkle,
  Star,
  Sun,
} from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ChangeEvent } from 'react';
import { AestheticPreferencesModal } from '@/components/AestheticPreferencesModal';
import { CategoryManagerModal } from '@/components/CategoryManagerModal';
import { PluginManagerModal } from '@/components/PluginManagerModal';
import { ART_THEMES, CLASSIC_THEMES, isArtTheme } from '@/constants/themes';
import { getRepository, isTauriRuntime } from '@/services/repository';
import { useAppStore, type ColorMode } from '@/stores/useAppStore';
import type { RatingMetric } from '@/types/domain';
import {
  readFileAsDataUrl,
  shareOrDownloadBase64,
  triggerTextDownload,
} from '@/utils/file';
import { safeCssBgImage } from '@/utils/url';

const COLOR_MODES: { id: ColorMode; label: string }[] = [
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' },
  { id: 'amoled', label: '纯黑' },
];

const RATING_METRICS: { id: RatingMetric; label: string }[] = [
  { id: 'latest', label: '最近评分' },
  { id: 'max', label: '最高评分' },
  { id: 'avg', label: '历史均分' },
];

interface BrowserDirectoryHandle {
  name: string;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{
    createWritable(): Promise<{
      write(data: string): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
}

export function MorePage() {
  const repo = getRepository();
  const queryClient = useQueryClient();
  const isTauri = isTauriRuntime();

  const themePreset = useAppStore((s) => s.themePreset);
  const colorMode = useAppStore((s) => s.colorMode);
  const ratingMetric = useAppStore((s) => s.ratingMetric);
  const backgroundImageUrl = useAppStore((s) => s.backgroundImageUrl);
  const backgroundBlurPx = useAppStore((s) => s.backgroundBlurPx);
  const backgroundScrimOpacity = useAppStore((s) => s.backgroundScrimOpacity);
  const customBackupDir = useAppStore((s) => s.customBackupDir);
  const lastBackupPath = useAppStore((s) => s.lastBackupPath);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const serifReading = useAppStore((s) => s.serifReading);
  const enableKeepsakeCard = useAppStore((s) => s.enableKeepsakeCard);
  const enableWishlistBlindBox = useAppStore((s) => s.enableWishlistBlindBox);
  const enablePosterHoverLift = useAppStore((s) => s.enablePosterHoverLift);

  const setThemePreset = useAppStore((s) => s.setThemePreset);
  const setColorMode = useAppStore((s) => s.setColorMode);
  const setRatingMetric = useAppStore((s) => s.setRatingMetric);
  const setBackgroundConfig = useAppStore((s) => s.setBackgroundConfig);
  const setCustomBackupDir = useAppStore((s) => s.setCustomBackupDir);
  const setLastBackupPath = useAppStore((s) => s.setLastBackupPath);

  const [showAestheticPrefs, setShowAestheticPrefs] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [showPlugins, setShowPlugins] = useState(false);
  const [defaultBackupDir, setDefaultBackupDir] = useState<string>('');
  const [pickedDirHandle, setPickedDirHandle] = useState<BrowserDirectoryHandle | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [showRestorePanel, setShowRestorePanel] = useState(false);
  const [restoreZipPath, setRestoreZipPath] = useState('');
  const [pendingJsonRestore, setPendingJsonRestore] = useState<{
    kind: 'json' | 'zip';
    filename: string;
    content: string;
    summary: string;
  } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    repo
      .getBackupDir()
      .then((dir) => {
        if (active) setDefaultBackupDir(dir);
      })
      .catch(() => {
        if (active) setDefaultBackupDir(isTauri ? './backups' : '浏览器默认下载目录');
      });
    return () => {
      active = false;
    };
  }, [isTauri, repo]);

  const supportsDirectoryPicker =
    !isTauri &&
    typeof window !== 'undefined' &&
    'showDirectoryPicker' in window;

  const handleBackgroundUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setBackgroundConfig({ backgroundImageUrl: dataUrl });
      setStatusMessage(`已应用背景图：${file.name}`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : '读取背景图片失败，请换一张图片重试',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handlePickBrowserFolder = async () => {
    try {
      const picker = (window as unknown as {
        showDirectoryPicker: () => Promise<BrowserDirectoryHandle>;
      }).showDirectoryPicker;
      const handle = await picker();
      setPickedDirHandle(handle);
      setCustomBackupDir(handle.name);
      setStatusMessage(`已选择备份文件夹：${handle.name}`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setStatusMessage('当前环境无法打开文件夹选择器，将自动下载至浏览器下载目录');
    }
  };

  const handleBackup = async () => {
    setBackingUp(true);
    try {
      if (isTauri) {
        const res = await repo.createLocalBackup(customBackupDir || undefined);
        setLastBackupPath(res.filePath);
        setStatusMessage(`已生成本地备份：${res.filePath}`);
      } else {
        const json = await repo.exportFullJson();
        const res = await repo.createLocalBackup(
          pickedDirHandle?.name || customBackupDir || undefined,
        );
        const filename = res.filePath.split('/').pop() || 'arecord-backup.arecord.json';
        if (pickedDirHandle) {
          const fileHandle = await pickedDirHandle.getFileHandle(filename, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(json);
          await writable.close();
          const savedPath = `${pickedDirHandle.name}/${filename}`;
          setLastBackupPath(savedPath);
          setStatusMessage(`已直接保存备份到文件夹：${savedPath}`);
        } else {
          triggerTextDownload(filename, json, 'application/json;charset=utf-8');
          setLastBackupPath(res.filePath);
          setStatusMessage(`已生成并下载本地备份：${res.filePath}`);
        }
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? `备份失败：${err.message}` : '本地备份失败');
    } finally {
      setBackingUp(false);
    }
  };

  const handleCopyPath = async (pathText: string) => {
    try {
      await navigator.clipboard.writeText(pathText);
      setStatusMessage('已复制备份路径');
    } catch {
      setStatusMessage(`备份路径：${pathText}`);
    }
  };

  const handleExportJson = async () => {
    const json = await repo.exportFullJson();
    triggerTextDownload('arecord-export.json', json, 'application/json;charset=utf-8');
    setStatusMessage('已导出完整 JSON 数据');
  };

  const handleShareZipBackup = async () => {
    setBackingUp(true);
    try {
      const exported = await repo.exportBackupZipBase64();
      await shareOrDownloadBase64(exported.filename, exported.dataBase64, 'application/zip');
      setStatusMessage(
        `已导出含图备份包 ${exported.filename}（含 ${exported.manifest.assetCount} 个本地媒体）`,
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? `导出失败：${err.message}` : '导出 ZIP 备份失败');
    } finally {
      setBackingUp(false);
    }
  };

  const handleSelectRestoreJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (isTauri && file.name.toLowerCase().endsWith('.zip')) {
        const dataUrl = await readFileAsDataUrl(file, 256 * 1024 * 1024);
        const mb = (file.size / (1024 * 1024)).toFixed(2);
        setPendingJsonRestore({
          kind: 'zip',
          filename: file.name,
          content: dataUrl,
          summary: `含图 SQLite 完整包（${mb} MB，恢复时自动执行 SHA-256 校验）`,
        });
        return;
      }
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        categories?: unknown[];
        items?: unknown[];
        entries?: unknown[];
      };
      if (
        !Array.isArray(parsed.categories) ||
        !Array.isArray(parsed.items) ||
        !Array.isArray(parsed.entries)
      ) {
        setStatusMessage('所选文件不是有效的 A Record JSON 备份（缺少 categories/items/entries）');
        return;
      }
      setPendingJsonRestore({
        kind: 'json',
        filename: file.name,
        content: text,
        summary: `${parsed.categories.length} 个分类 · ${parsed.items.length} 个条目 · ${parsed.entries.length} 条记录`,
      });
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? err.message
          : '读取备份文件失败，请确认文件为有效的 .arecord.zip 或 .json',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmJsonRestore = async () => {
    if (!pendingJsonRestore) return;
    setRestoring(true);
    try {
      if (pendingJsonRestore.kind === 'zip') {
        const manifest = await repo.restoreBackupZipBase64(pendingJsonRestore.content);
        await queryClient.invalidateQueries();
        setPendingJsonRestore(null);
        setShowRestorePanel(false);
        setStatusMessage(
          `已通过 SHA-256 校验并原子恢复备份（Schema v${manifest.schemaVersion}，含 ${manifest.assetCount} 个本地媒体）`,
        );
      } else {
        const res = await repo.importFullJson(pendingJsonRestore.content);
        await queryClient.invalidateQueries();
        setPendingJsonRestore(null);
        setShowRestorePanel(false);
        setStatusMessage(
          `已恢复备份：${res.categoriesCount} 个分类 · ${res.itemsCount} 个条目 · ${res.entriesCount} 条记录`,
        );
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? `恢复失败：${err.message}` : '恢复失败');
    } finally {
      setRestoring(false);
    }
  };

  const handleZipRestore = async () => {
    const target = restoreZipPath.trim();
    if (!target) {
      setStatusMessage('请输入 .arecord.zip 备份文件路径');
      return;
    }
    setRestoring(true);
    try {
      const manifest = await repo.restoreLocalBackup(target);
      await queryClient.invalidateQueries();
      setShowRestorePanel(false);
      setStatusMessage(
        `已通过 SHA-256 校验并原子恢复备份（Schema v${manifest.schemaVersion}，含 ${manifest.assetCount} 个本地媒体）`,
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? `恢复失败：${err.message}` : '恢复失败');
    } finally {
      setRestoring(false);
    }
  };

  const handleCleanupOrphans = async () => {
    const res = await repo.cleanupOrphanMedia();
    setStatusMessage(`已清理 ${res.removedCount} 张未引用图片`);
  };

  const handleExportThemeConfig = () => {
    const cfg = JSON.stringify(
      { themePreset, colorMode, backgroundBlurPx, backgroundScrimOpacity },
      null,
      2,
    );
    triggerTextDownload('arecord-theme-config.json', cfg, 'application/json;charset=utf-8');
    setStatusMessage('已导出主题配置');
  };

  const effectiveBackupPath =
    pickedDirHandle?.name || customBackupDir.trim() || defaultBackupDir || '浏览器默认下载目录';

  return (
    <div className="safe-page-pt safe-page-pb animate-page-enter flex h-full flex-col overflow-y-auto px-4 md:px-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <h1 className="text-xl font-semibold tracking-tight">设置</h1>

        {statusMessage && (
          <div
            className="animate-page-enter rounded-2xl px-4 py-2.5 text-xs font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {statusMessage}
          </div>
        )}

        {/* 外观与主题 */}
        <section className="elevated-card rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Palette weight="duotone" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <span>外观与背景</span>
            </div>

            {/* 外观模式独立切换（浅色 / 深色 / 纯黑） */}
            <div
              className="inline-flex rounded-xl p-1 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
              role="group"
              aria-label="外观模式"
            >
              {COLOR_MODES.map((m) => {
                const active = colorMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setColorMode(m.id)}
                    className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
                    style={{
                      backgroundColor: active ? 'var(--surface-elevated)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {m.id === 'light' ? (
                      <Sun weight="duotone" className="h-3.5 w-3.5" />
                    ) : (
                      <MoonStars weight="duotone" className="h-3.5 w-3.5" />
                    )}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 主题色与特色主题独立选择（绝不影响当前深浅色模式） */}
          <div className="mt-4">
            <div className="mb-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              经典主题色
            </div>
            <div className="flex flex-wrap gap-2">
              {CLASSIC_THEMES.map((p) => {
                const active = themePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setThemePreset(p.id)}
                    className="pressable inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                      color: active ? 'var(--accent)' : 'var(--text-primary)',
                      outline: active ? '1.5px solid var(--accent)' : 'none',
                    }}
                  >
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.dot }} />
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* 独立艺术风格主题矩阵（由主题注册表统一驱动） */}
            <div className="mt-3.5">
              <div className="mb-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                特色艺术主题
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {ART_THEMES.map((art) => {
                  const active = themePreset === art.id;
                  const isGlitchCard = art.id === 'glitch';
                  return (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => setThemePreset(art.id)}
                      className="pressable flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      style={{
                        backgroundColor: active ? 'var(--surface-card)' : 'var(--surface-subtle)',
                        color: 'var(--text-primary)',
                        clipPath: isGlitchCard
                          ? 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)'
                          : 'polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px))',
                        borderLeft: `4px solid ${art.accentColor}`,
                        outline: active ? `1px solid ${art.accentColor}` : 'none',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                          <span
                            aria-hidden="true"
                            className={`absolute inset-0 ${isGlitchCard ? 'translate-x-0.5 translate-y-0.5' : 'rotate-6'}`}
                            style={{ backgroundColor: art.secondaryColor }}
                          />
                          <span
                            className={`relative flex h-full w-full items-center justify-center font-black text-[#fffdf7] ${
                              isGlitchCard
                                ? '-translate-x-0.5 -translate-y-0.5 font-mono text-xs tracking-tighter'
                                : '-rotate-6 font-editorial text-base'
                            }`}
                            style={{ backgroundColor: art.accentColor }}
                          >
                            {art.emblemText}
                          </span>
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-bold">
                            <span>{art.name}</span>
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: art.accentColor }} />
                              <span className="h-2 w-2" style={{ backgroundColor: art.tertiaryColor, clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)' }} />
                              <span className="h-2 w-2" style={{ backgroundColor: art.secondaryColor }} />
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {art.subtitle} · {art.description}
                          </div>
                        </div>
                      </div>
                      <span
                        className="shrink-0 px-2 py-0.5 font-mono text-[10px] font-bold"
                        style={{
                          backgroundColor: active ? art.accentColor : 'var(--surface-card)',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                          clipPath: 'polygon(4px 0, 100% 0, calc(100% - 4px) 100%, 0 100%)',
                        }}
                      >
                        {active ? art.badgeLabel : '切换'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 自定义背景图（独立艺术主题下锁定专属背景舞台，禁止自定义背景图） */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            {isArtTheme(themePreset) ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <ImageIcon weight="duotone" className="h-4 w-4 shrink-0" />
                <span>特色艺术主题使用专属背景舞台，切换至经典主题色后可自定义背景图</span>
              </span>
            ) : (
              <>
                <label
                  className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  <ImageIcon weight="duotone" className="h-4 w-4" />
                  {backgroundImageUrl ? '更换背景图' : '自定义背景图'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleBackgroundUpload(e)}
                  />
                </label>
                {backgroundImageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setBackgroundConfig({ backgroundImageUrl: null });
                      setStatusMessage('已清除背景图');
                    }}
                    className="pressable rounded-xl px-3 py-1.5 text-red-500"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                  >
                    清除背景
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={handleExportThemeConfig}
              className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
            >
              <DownloadSimple weight="duotone" className="h-3.5 w-3.5" />
              导出主题
            </button>
          </div>

          {!isArtTheme(themePreset) && backgroundImageUrl && (
            <div
              className="mt-4 flex flex-col gap-3 overflow-hidden rounded-2xl border p-3 sm:flex-row sm:items-center"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="h-14 w-24 shrink-0 overflow-hidden rounded-xl border bg-cover bg-center"
                style={{
                  backgroundImage: safeCssBgImage(backgroundImageUrl),
                  borderColor: 'var(--border-strong)',
                }}
                aria-label="当前背景图预览"
              />
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1.5">
                  <span className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                    <span>背景模糊</span>
                    <span className="tabular-nums">{backgroundBlurPx}px</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={backgroundBlurPx}
                    onChange={(e) =>
                      setBackgroundConfig({ backgroundBlurPx: Number(e.target.value) })
                    }
                    className="custom-range"
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1.5">
                  <span className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                    <span>遮罩浓度</span>
                    <span className="tabular-nums">{Math.round(backgroundScrimOpacity * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0.15}
                    max={0.9}
                    step={0.05}
                    value={backgroundScrimOpacity}
                    onChange={(e) =>
                      setBackgroundConfig({ backgroundScrimOpacity: Number(e.target.value) })
                    }
                    className="custom-range"
                  />
                </label>
              </div>
            </div>
          )}
        </section>

        {/* 评分展示偏好 */}
        <section className="elevated-card rounded-3xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Star weight="duotone" className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <span>默认评分基准</span>
            </div>
            <div className="flex gap-1.5">
              {RATING_METRICS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRatingMetric(m.id)}
                  className="pressable rounded-xl px-3 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor:
                      ratingMetric === m.id ? 'var(--accent)' : 'var(--surface-subtle)',
                    color: ratingMetric === m.id ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 内容与数据源 */}
        <section
          className="elevated-card flex flex-col divide-y overflow-hidden rounded-3xl"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => setShowAestheticPrefs(true)}
            className="pressable flex items-center justify-between gap-3 p-4 text-left"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Sparkle weight="duotone" className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-semibold">美观与趣味功能</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  票根借阅卡、想看盲盒、衬线阅读与动效偏好（已启用{' '}
                  {[
                    enableKeepsakeCard,
                    enableWishlistBlindBox,
                    serifReading,
                    enablePosterHoverLift,
                    reducedMotion,
                  ].filter(Boolean).length}
                  /5）
                </div>
              </div>
            </div>
            <CaretRight className="h-4 w-4 opacity-45" />
          </button>

          <button
            type="button"
            onClick={() => setShowCategories(true)}
            className="pressable flex items-center justify-between gap-3 p-4 text-left"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Folders weight="duotone" className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-semibold">分类管理</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  自定义分类与功能开关
                </div>
              </div>
            </div>
            <CaretRight className="h-4 w-4 opacity-45" />
          </button>

          <button
            type="button"
            onClick={() => setShowPlugins(true)}
            className="pressable flex items-center justify-between gap-3 p-4 text-left"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <PlugsConnected weight="duotone" className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-semibold">数据源插件</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  管理在线信息来源与导入规则
                </div>
              </div>
            </div>
            <CaretRight className="h-4 w-4 opacity-45" />
          </button>

          {/* 备份与导出 */}
          <div className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <CloudArrowDown weight="duotone" className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold">备份与数据</div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    本地打包备份与导出
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={backingUp}
                  onClick={() => void handleBackup()}
                  className="pressable rounded-xl px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {backingUp ? '备份中...' : '立即备份'}
                </button>
                {isTauri && (
                  <button
                    type="button"
                    disabled={backingUp}
                    onClick={() => void handleShareZipBackup()}
                    className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <DownloadSimple weight="duotone" className="h-3.5 w-3.5" />
                    导出含图 ZIP
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowRestorePanel((v) => !v);
                    if (!restoreZipPath && lastBackupPath?.endsWith('.arecord.zip')) {
                      setRestoreZipPath(lastBackupPath);
                    }
                  }}
                  className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: showRestorePanel
                      ? 'var(--accent-soft)'
                      : 'var(--surface-subtle)',
                    color: showRestorePanel ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <CloudArrowUp weight="duotone" className="h-3.5 w-3.5" />
                  恢复备份
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportJson()}
                  className="pressable rounded-xl px-3 py-1.5 text-xs font-medium"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  导出 JSON
                </button>
                <button
                  type="button"
                  onClick={() => void handleCleanupOrphans()}
                  className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  <Broom weight="duotone" className="h-3.5 w-3.5" />
                  清理缓存
                </button>
              </div>
            </div>

            {/* 本地备份路径配置与回显 */}
            <div
              className="flex flex-col gap-2 rounded-2xl border p-3 text-xs"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  备份保存路径
                </span>
                <div className="flex items-center gap-1.5">
                  {supportsDirectoryPicker && (
                    <button
                      type="button"
                      onClick={() => void handlePickBrowserFolder()}
                      className="pressable inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <FolderOpen weight="duotone" className="h-3.5 w-3.5" />
                      选择文件夹
                    </button>
                  )}
                  {(customBackupDir || pickedDirHandle) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPickedDirHandle(null);
                        setCustomBackupDir('');
                      }}
                      className="pressable rounded-lg px-2 py-1 text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      恢复默认
                    </button>
                  )}
                </div>
              </div>

              {isTauri ? (
                <input
                  type="text"
                  value={customBackupDir}
                  onChange={(e) => setCustomBackupDir(e.target.value)}
                  placeholder={defaultBackupDir || '输入本地目录路径（留空则使用默认备份目录）'}
                  className="w-full rounded-xl border px-3 py-1.5 font-mono text-[11px] outline-none"
                  style={{
                    backgroundColor: 'var(--surface-card)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              ) : (
                <div
                  className="flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 font-mono text-[11px]"
                  style={{
                    backgroundColor: 'var(--surface-card)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <span className="truncate">{effectiveBackupPath}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPath(effectiveBackupPath)}
                    className="pressable inline-flex shrink-0 items-center gap-1 text-[11px]"
                    style={{ color: 'var(--accent)' }}
                    title="复制路径"
                  >
                    <Copy weight="duotone" className="h-3.5 w-3.5" />
                    复制
                  </button>
                </div>
              )}

              {lastBackupPath && (
                <div
                  className="flex items-center justify-between gap-2 text-[11px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span className="truncate">最近生成：{lastBackupPath}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPath(lastBackupPath)}
                    className="pressable shrink-0 font-medium"
                    style={{ color: 'var(--accent)' }}
                  >
                    复制路径
                  </button>
                </div>
              )}
            </div>

            {/* 恢复已有备份面板（支持 JSON 导入与 Tauri .arecord.zip 原子恢复） */}
            {showRestorePanel && (
              <div
                className="animate-page-enter flex flex-col gap-3 rounded-2xl border p-3.5 text-xs"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">导入 / 恢复已有备份</div>
                    <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      支持导入导出的 .arecord.json / .json 数据包；桌面/移动端还支持 .arecord.zip 含图原子恢复
                    </div>
                  </div>
                  <label
                    className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <CloudArrowUp weight="duotone" className="h-3.5 w-3.5" />
                    <span>{isTauri ? '选择 ZIP / JSON 备份文件' : '选择 JSON 备份文件'}</span>
                    <input
                      type="file"
                      accept={
                        isTauri
                          ? '.zip,.json,.arecord.zip,.arecord.json,application/zip,application/json'
                          : '.json,.arecord.json,application/json'
                      }
                      className="hidden"
                      onChange={(e) => void handleSelectRestoreJson(e)}
                    />
                  </label>
                </div>

                {pendingJsonRestore && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5"
                    style={{
                      backgroundColor: 'var(--surface-card)',
                      borderColor: 'var(--accent)',
                    }}
                  >
                    <div>
                      <div className="font-medium">已校验：{pendingJsonRestore.filename}</div>
                      <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        包含 {pendingJsonRestore.summary}（恢复将覆盖当前记录）
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => void handleConfirmJsonRestore()}
                        className="pressable rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        {restoring ? '恢复中...' : '确认恢复'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingJsonRestore(null)}
                        className="pressable rounded-lg px-2.5 py-1.5 text-xs"
                        style={{ backgroundColor: 'var(--surface-subtle)' }}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}

                {isTauri && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      从 .arecord.zip 备份包原子恢复（SHA-256 校验 + 失败自动回滚）
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={restoreZipPath}
                        onChange={(e) => setRestoreZipPath(e.target.value)}
                        placeholder="输入 .arecord.zip 完整路径"
                        className="min-w-0 flex-1 rounded-xl border px-3 py-1.5 font-mono text-[11px] outline-none"
                        style={{
                          backgroundColor: 'var(--surface-card)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      />
                      <button
                        type="button"
                        disabled={restoring || !restoreZipPath.trim()}
                        onClick={() => void handleZipRestore()}
                        className="pressable shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        校验并恢复
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {showAestheticPrefs && (
        <AestheticPreferencesModal onClose={() => setShowAestheticPrefs(false)} />
      )}
      {showCategories && <CategoryManagerModal onClose={() => setShowCategories(false)} />}
      {showPlugins && <PluginManagerModal onClose={() => setShowPlugins(false)} />}
    </div>
  );
}
