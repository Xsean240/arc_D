import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Tag as TagIcon,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { getRepository } from '@/services/repository';
import { CoverImage } from '@/components/CoverImage';
import { ModalShell } from '@/components/ModalShell';
import { StatusSelectPill } from '@/components/StatusSelectPill';
import { safeExternalHref } from '@/utils/url';
import type {
  Category,
  DedupCandidate,
  ItemStatus,
  NormalizedMetadata,
  PageImageCandidate,
} from '@/types/domain';

function guessDefaultCategoryId(
  categories: Category[],
  hint: string | null,
  fallbackSlug?: string,
): string {
  const archiveCats = categories.filter((c) => c.recordMode === 'archive');
  const resolvedFallback = fallbackSlug === 'screen' ? 'movie' : fallbackSlug;
  const slugToFind = hint || (resolvedFallback && resolvedFallback !== 'all' ? resolvedFallback : null);
  if (slugToFind) {
    const matched = archiveCats.find((c) => c.slug === slugToFind);
    if (matched) return matched.id;
  }
  return archiveCats[0]?.id ?? categories[0]?.id ?? 'cat-movie';
}

interface ImportMetadataModalProps {
  meta: NormalizedMetadata;
  categories: Category[];
  fallbackScopeSlug?: string;
  onClose: () => void;
  onImported: (itemId: string, openDetail: boolean, categoryName: string) => void;
  onJumpExisting: (itemId: string) => void;
}

export function ImportMetadataModal({
  meta,
  categories,
  fallbackScopeSlug,
  onClose,
  onImported,
  onJumpExisting,
}: ImportMetadataModalProps) {
  const repo = getRepository();
  const queryClient = useQueryClient();

  const [categoryId, setCategoryId] = useState(() =>
    guessDefaultCategoryId(categories, meta.categoryHint, fallbackScopeSlug),
  );
  const [status, setStatus] = useState<ItemStatus>('wishlist');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [managingTags, setManagingTags] = useState(false);
  const [tagBusy, setTagBusy] = useState(false);
  const [duplicates, setDuplicates] = useState<DedupCandidate[]>([]);
  const [selectedCoverUrl, setSelectedCoverUrl] = useState<string | null>(meta.coverUrl);
  const [pageImages, setPageImages] = useState<PageImageCandidate[]>([]);
  const [extractingCover, setExtractingCover] = useState(false);
  const [extractNote, setExtractNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExtractFromPage = async () => {
    if (!meta.sourceUrl) return;
    setExtractingCover(true);
    setExtractNote(null);
    try {
      const res = await repo.extractCoverFromPage(meta.sourceUrl);
      setPageImages(res.candidates);
      if (res.coverUrl) {
        setSelectedCoverUrl((prev) => prev ?? res.coverUrl);
        setExtractNote(`已按规则（${res.matchedRule ?? '页面图片'}）提取 ${res.candidates.length} 张候选图`);
      } else {
        setExtractNote('原页未检测到可用封面图');
      }
    } catch {
      setExtractNote('原页暂不可抓取图片');
    } finally {
      setExtractingCover(false);
    }
  };

  // 若信息源搜索结果无封面但存在溯源链接，自动按规则抓取原页封面
  useEffect(() => {
    if (!meta.coverUrl && meta.sourceUrl) {
      void handleExtractFromPage();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.coverUrl, meta.sourceUrl]);

  const { data: tags = [] } = useQuery({
    queryKey: ['tags'],
    queryFn: () => repo.listTags(),
  });

  // 切换目标分类时自动检测该分类下是否已有同名/同 ID 作品
  useEffect(() => {
    void repo
      .checkDuplicateItems({
        categoryId,
        title: meta.title,
        releaseYear: meta.releaseYear ?? undefined,
        providerId: meta.providerId,
        externalId: meta.externalId,
      })
      .then(setDuplicates)
      .catch(() => setDuplicates([]));
  }, [categoryId, meta, repo]);

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const handleAddInlineTag = async () => {
    const clean = newTagInput.trim().replace(/^#+/, '').trim();
    if (!clean || tagBusy) return;
    setTagBusy(true);
    setError(null);
    try {
      const existing = tags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
      if (existing) {
        if (!selectedTagIds.includes(existing.id)) {
          setSelectedTagIds((prev) => [...prev, existing.id]);
        }
      } else {
        const created = await repo.createTag(clean);
        await queryClient.invalidateQueries({ queryKey: ['tags'] });
        setSelectedTagIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      }
      setNewTagInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建标签失败');
    } finally {
      setTagBusy(false);
    }
  };

  const handleDeleteTag = async (tagId: string) => {
    if (tagBusy) return;
    setTagBusy(true);
    setError(null);
    try {
      await repo.deleteTag(tagId);
      setSelectedTagIds((prev) => prev.filter((id) => id !== tagId));
      await queryClient.invalidateQueries({ queryKey: ['tags'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除标签失败');
    } finally {
      setTagBusy(false);
    }
  };

  const doImport = async (openDetail: boolean) => {
    setSubmitting(true);
    setError(null);
    try {
      const created = await repo.createItem({
        categoryId,
        title: meta.title,
        originalTitle: meta.originalTitle ?? undefined,
        status,
        coverUrl: selectedCoverUrl ?? undefined,
        synopsis: meta.synopsis ?? undefined,
        releaseDate: meta.releaseDate ?? undefined,
        releaseYear: meta.releaseYear ?? undefined,
        creators: meta.creator ? [{ role: '创作者', name: meta.creator }] : [],
        providerId: meta.providerId,
        providerName: meta.providerName,
        externalId: meta.externalId,
        sourceUrl: meta.sourceUrl ?? undefined,
      });

      if (selectedTagIds.length > 0) {
        await repo.setItemTags(created.id, selectedTagIds);
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['items'] }),
        queryClient.invalidateQueries({ queryKey: ['itemSummaries'] }),
      ]);

      const catName = categories.find((c) => c.id === categoryId)?.name ?? '藏品库';
      onImported(created.id, openDetail, catName);
    } catch (err) {
      setError(err instanceof Error ? err.message : '入库失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void doImport(false);
  };

  const safeSourceHref = safeExternalHref(meta.sourceUrl);

  return (
    <ModalShell
      title="自定义入库"
      ariaLabel="自定义入库"
      hakimiTag="ACQUISITION // CATALOGUE ENTRY"
      onClose={onClose}
      maxWidthClass="max-w-lg"
    >
      {/* 作品预览头 */}
      <div
        className="flex gap-3 rounded-2xl border p-3"
        style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
      >
          <div
            className="flex h-24 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg"
            style={{ backgroundColor: 'var(--surface-subtle)' }}
          >
            <CoverImage
              src={selectedCoverUrl}
              alt={meta.title}
              className="h-full w-full object-cover"
              fallback={<ImageIcon className="h-5 w-5 opacity-40" />}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">
              {meta.title}
              {meta.releaseYear ? ` (${meta.releaseYear})` : ''}
            </div>
            {(meta.originalTitle || meta.creator) && (
              <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                {[meta.originalTitle, meta.creator].filter(Boolean).join(' · ')}
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5"
                style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
              >
                <Globe className="h-3 w-3" />
                {meta.providerName}
              </span>
              {safeSourceHref && (
                <>
                  <a
                    href={safeSourceHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    原页
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    disabled={extractingCover}
                    onClick={() => void handleExtractFromPage()}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Sparkles className="h-3 w-3" />
                    {extractingCover ? '取图中...' : '原页取图'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 原页规则提取出的候选封面选择条 */}
        {(extractNote || pageImages.length > 0) && (
          <div
            className="mt-2.5 rounded-2xl border p-2.5 text-[11px]"
            style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
          >
            {extractNote && (
              <div style={{ color: 'var(--text-secondary)' }}>{extractNote}</div>
            )}
            {pageImages.length > 0 && (
              <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-0.5">
                {pageImages.map((cand) => {
                  const active = selectedCoverUrl === cand.url;
                  return (
                    <button
                      key={cand.url}
                      type="button"
                      onClick={() => setSelectedCoverUrl(cand.url)}
                      className="relative h-16 w-12 shrink-0 overflow-hidden rounded-lg border-2"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'transparent',
                        backgroundColor: 'var(--surface-subtle)',
                      }}
                      title={`点击选用（规则：${cand.rule}）`}
                    >
                      <CoverImage
                        src={cand.url}
                        alt="候选封面"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 同分类查重提示 */}
        {duplicates.length > 0 && (
          <div
            className="mt-3 rounded-2xl border p-3 text-xs"
            style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)' }}
          >
            <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--accent)' }}>
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>该分类下已存在同名条目：</span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5" style={{ backgroundColor: 'var(--surface-card)' }}>
              <span>
                {duplicates[0].title}（已品鉴 {duplicates[0].completedCount} 次）
              </span>
              <button
                type="button"
                onClick={() => onJumpExisting(duplicates[0].itemId)}
                className="rounded-lg px-2.5 py-1 font-medium text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                打开已有条目
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
          {/* 存入分类（区分内置作品分类与自定义分类） */}
          <div>
            <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>
              存入分类（已按条目类型自动预选，可自由调整至任意分类）
            </label>
            <div className="flex flex-wrap gap-1.5">
              {categories
                .filter((c) => c.isBuiltin)
                .map((c) => {
                  const active = c.id === categoryId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategoryId(c.id)}
                      className="rounded-xl px-3 py-1.5 text-xs font-medium"
                      style={{
                        backgroundColor: active ? 'var(--accent)' : 'var(--surface-subtle)',
                        color: active ? '#ffffff' : 'var(--text-secondary)',
                      }}
                    >
                      {c.name}
                    </button>
                  );
                })}
            </div>
            {categories.some((c) => !c.isBuiltin) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  自定义：
                </span>
                {categories
                  .filter((c) => !c.isBuiltin)
                  .map((c) => {
                    const active = c.id === categoryId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategoryId(c.id)}
                        className="rounded-xl border px-3 py-1 text-xs font-medium"
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'transparent',
                          borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        {c.name}
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {/* 初始状态 */}
          <div>
            <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>
              初始状态
            </label>
            <StatusSelectPill value={status} onChange={setStatus} fullWidth />
          </div>

          {/* 快捷标签（支持入库时直接新建、选定与移除 #标签） */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                <TagIcon className="h-3.5 w-3.5" />
                <span>附加标签（可点选或新建 #标签）</span>
              </label>
              {tags.length > 0 && (
                <button
                  type="button"
                  onClick={() => setManagingTags((v) => !v)}
                  className="text-[11px] font-medium"
                  style={{ color: 'var(--accent)' }}
                >
                  {managingTags ? '完成调整' : '管理标签'}
                </button>
              )}
            </div>

            {/* 新建 / 快速添加 #标签 */}
            <div className="mb-2 flex gap-1.5">
              <input
                type="text"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddInlineTag();
                  }
                }}
                placeholder="输入新 #标签（如：必看、年度最佳），回车添加"
                className="min-w-0 flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--surface-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              <button
                type="button"
                disabled={tagBusy || !newTagInput.trim()}
                onClick={() => void handleAddInlineTag()}
                className="pressable inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>添加</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {tags.length === 0 ? (
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  暂无已有标签，可在上方直接输入创建
                </span>
              ) : (
                tags.map((t) => {
                  const selected = selectedTagIds.includes(t.id);
                  return (
                    <span
                      key={t.id}
                      className="inline-flex items-center overflow-hidden rounded-full border text-xs"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                        borderColor: selected ? 'var(--accent)' : 'transparent',
                        color: selected ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleTag(t.id)}
                        className="px-2.5 py-1 font-medium"
                      >
                        #{t.name}
                      </button>
                      {managingTags && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteTag(t.id)}
                          className="pr-2 text-red-500 hover:opacity-80"
                          title={`删除标签 #${t.name}`}
                          aria-label={`删除标签 ${t.name}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {error && <p className="text-xs text-red-500">{error}</p>}

          <div className="mt-1 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl px-3.5 py-2 text-xs font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {submitting ? '入库中...' : '确认入库'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void doImport(true)}
              className="rounded-xl px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              入库并立即写感受
            </button>
          </div>
        </form>
    </ModalShell>
  );
}
