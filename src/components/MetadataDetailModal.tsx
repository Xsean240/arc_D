import {
  ArrowSquareOut,
  BookmarkSimple,
  CalendarBlank,
  CheckCircle,
  Fire,
  GlobeHemisphereWest,
  Image as ImageIcon,
  Sparkle,
  Star,
  Tag,
  User,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { CoverImage } from '@/components/CoverImage';
import { ModalShell } from '@/components/ModalShell';
import { getRepository } from '@/services/repository';
import type { Category, NormalizedMetadata, PageImageCandidate } from '@/types/domain';
import { safeCssBgImage, safeExternalHref } from '@/utils/url';

const CATEGORY_HINT_LABEL: Record<string, string> = {
  movie: '电影',
  tv: '剧集',
  anime: '动画',
  comic: '漫画',
  book: '书籍',
  music: '音乐',
  game: '游戏',
  performance: '演出',
};

interface MetadataDetailModalProps {
  meta: NormalizedMetadata;
  categories: Category[];
  fallbackScopeSlug?: string;
  existingItemId?: string | null;
  existingCompletedCount?: number;
  onClose: () => void;
  onImport: (enrichedMeta: NormalizedMetadata) => void;
  onJumpExisting: (itemId: string) => void;
}

export function MetadataDetailModal({
  meta,
  categories,
  fallbackScopeSlug,
  existingItemId,
  existingCompletedCount,
  onClose,
  onImport,
  onJumpExisting,
}: MetadataDetailModalProps) {
  const repo = getRepository();
  const isSquare = meta.categoryHint === 'music';

  const [selectedCoverUrl, setSelectedCoverUrl] = useState<string | null>(meta.coverUrl ?? null);
  const [pageImages, setPageImages] = useState<PageImageCandidate[]>([]);
  const [pageDescription, setPageDescription] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractNote, setExtractNote] = useState<string | null>(null);

  const matchedCategory = useMemo(() => {
    const mediaCats = categories.filter((c) => c.recordMode === 'archive');
    return (
      mediaCats.find((c) => c.slug === meta.categoryHint) ??
      (fallbackScopeSlug && fallbackScopeSlug !== 'all'
        ? mediaCats.find((c) => c.slug === fallbackScopeSlug)
        : undefined) ??
      mediaCats[0]
    );
  }, [categories, fallbackScopeSlug, meta.categoryHint]);

  const { data: duplicates = [] } = useQuery({
    queryKey: ['meta-detail-dedup', matchedCategory?.id, meta.title, meta.providerId, meta.externalId],
    queryFn: () =>
      repo.checkDuplicateItems({
        categoryId: matchedCategory!.id,
        title: meta.title,
        releaseYear: meta.releaseYear ?? undefined,
        providerId: meta.providerId,
        externalId: meta.externalId,
      }),
    enabled: Boolean(matchedCategory?.id),
  });

  const handleExtractFromPage = async (silent = false) => {
    if (!meta.sourceUrl) return;
    setExtracting(true);
    if (!silent) setExtractNote(null);
    try {
      const res = await repo.extractCoverFromPage(meta.sourceUrl);
      setPageImages(res.candidates);
      if (res.pageDescription) {
        setPageDescription(res.pageDescription);
      }
      if (res.coverUrl && !selectedCoverUrl) {
        setSelectedCoverUrl(res.coverUrl);
      }
      if (!silent) {
        if (res.candidates.length > 0) {
          setExtractNote(
            `已按规则（${res.matchedRule ?? '页面主图'}）提取 ${res.candidates.length} 张候选图`,
          );
        } else if (res.pageDescription) {
          setExtractNote('已从来源页补全作品简介');
        } else {
          setExtractNote('来源页未检测到可提取的主图或补充简介');
        }
      }
    } catch (err) {
      if (!silent) {
        setExtractNote(err instanceof Error ? err.message : '原页信息读取失败');
      }
    } finally {
      setExtracting(false);
    }
  };

  // 若封面缺失或简介过短，自动尝试从来源页静默补全
  useEffect(() => {
    const needsCover = !meta.coverUrl;
    const needsSynopsis = !meta.synopsis || meta.synopsis.trim().length < 40;
    if (meta.sourceUrl && (needsCover || needsSynopsis)) {
      void handleExtractFromPage(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.providerId, meta.externalId, meta.sourceUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const effectiveSynopsis = useMemo(() => {
    const apiText = meta.synopsis?.trim() || '';
    const pageText = pageDescription?.trim() || '';
    if (!apiText) return pageText || null;
    if (pageText.length > apiText.length + 30) return pageText;
    return apiText;
  }, [meta.synopsis, pageDescription]);

  const synopsisEnriched =
    Boolean(pageDescription) && effectiveSynopsis === pageDescription?.trim() && pageDescription?.trim() !== meta.synopsis?.trim();

  const handleProceedImport = () => {
    onImport({
      ...meta,
      coverUrl: selectedCoverUrl ?? meta.coverUrl ?? null,
      synopsis: effectiveSynopsis ?? meta.synopsis ?? null,
    });
  };

  const matchedDupId = existingItemId ?? duplicates[0]?.itemId ?? null;
  const matchedDupCount = existingCompletedCount ?? duplicates[0]?.completedCount ?? 0;
  const safeSourceHref = safeExternalHref(meta.sourceUrl);
  const safeBackdropBg = safeCssBgImage(selectedCoverUrl);

  return (
    <ModalShell
      ariaLabel={`${meta.title} 详情`}
      hakimiTag="SPECIMEN // DOSSIER"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      bodyClassName="p-0"
      headerLeft={
        <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          <GlobeHemisphereWest weight="duotone" className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="truncate">{meta.providerName}</span>
          {meta.categoryHint && (
            <span
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {CATEGORY_HINT_LABEL[meta.categoryHint] ?? meta.categoryHint}
            </span>
          )}
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          {safeSourceHref ? (
            <a
              href={safeSourceHref}
              target="_blank"
              rel="noopener noreferrer"
              className="pressable inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
            >
              <span>查看原始页面</span>
              <ArrowSquareOut weight="bold" className="h-3.5 w-3.5" />
            </a>
          ) : (
            <span />
          )}

          {matchedDupId ? (
            <button
              type="button"
              onClick={() => onJumpExisting(matchedDupId)}
              className="pressable-tactile inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <CheckCircle weight="duotone" className="h-4 w-4" />
              <span>已在库中 · 查看我的记录</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleProceedImport}
              className="pressable-tactile inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <BookmarkSimple weight="duotone" className="h-4 w-4" />
              <span>加入藏品库</span>
            </button>
          )}
        </div>
      }
    >
      {/* 氛围头图区 */}
      <div className="relative overflow-hidden p-5 sm:p-6">
        {safeBackdropBg && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center opacity-15 blur-2xl"
            style={{ backgroundImage: safeBackdropBg }}
          />
        )}

            <div className="relative flex flex-col gap-5 sm:flex-row">
              {/* 封面与取图 */}
              <div className="flex w-28 shrink-0 flex-col gap-2">
                <div
                  className={`flex ${
                    isSquare ? 'aspect-square' : 'aspect-[2/3]'
                  } w-full items-center justify-center overflow-hidden rounded-2xl border shadow-md`}
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <CoverImage
                    src={selectedCoverUrl}
                    alt={meta.title}
                    className="h-full w-full object-cover"
                    fallback={<ImageIcon weight="duotone" className="h-7 w-7 opacity-40" />}
                  />
                </div>
                {meta.sourceUrl && (
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={() => void handleExtractFromPage(false)}
                    className="pressable inline-flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Sparkle weight="duotone" className="h-3.5 w-3.5" />
                    <span>{extracting ? '取图中...' : '原页取图'}</span>
                  </button>
                )}
              </div>

              {/* 核心标题与元信息 */}
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{meta.title}</h2>
                {meta.originalTitle && meta.originalTitle !== meta.title && (
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {meta.originalTitle}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {meta.sourceRating !== null && meta.sourceRating !== undefined && (
                    <span
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold tabular-nums"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      title={`${meta.providerName} 原始评分（已折算为 10 分制）`}
                    >
                      <Star weight="fill" className="h-3.5 w-3.5" />
                      <span>{meta.sourceRating.toFixed(1)} / 10</span>
                      {meta.sourceRatingCount ? (
                        <span className="font-normal opacity-80">
                          · {meta.sourceRatingCount >= 10000
                            ? `${(meta.sourceRatingCount / 10000).toFixed(1)}万人`
                            : `${meta.sourceRatingCount.toLocaleString()}人`}
                        </span>
                      ) : null}
                    </span>
                  )}
                  {meta.popularity !== null &&
                    meta.popularity !== undefined &&
                    meta.popularity > 0 &&
                    meta.popularity !== meta.sourceRatingCount && (
                      <span
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 tabular-nums"
                        style={{ backgroundColor: 'var(--surface-subtle)' }}
                      >
                        <Fire weight="duotone" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                        <span>
                          热度{' '}
                          {meta.popularity >= 10000
                            ? `${(meta.popularity / 10000).toFixed(1)}万`
                            : Math.round(meta.popularity).toLocaleString()}
                        </span>
                      </span>
                    )}
                  {(meta.releaseDate || meta.releaseYear) && (
                    <span
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
                      style={{ backgroundColor: 'var(--surface-subtle)' }}
                    >
                      <CalendarBlank weight="duotone" className="h-3.5 w-3.5" />
                      {meta.releaseDate || meta.releaseYear}
                    </span>
                  )}
                  {meta.creator && (
                    <span
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
                      style={{ backgroundColor: 'var(--surface-subtle)' }}
                    >
                      <User weight="duotone" className="h-3.5 w-3.5" />
                      {meta.creator}
                    </span>
                  )}
                  <span
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                  >
                    <Tag weight="duotone" className="h-3.5 w-3.5" />
                    ID: {meta.externalId}
                  </span>
                </div>

                {/* 库内查重提示 */}
                {matchedDupId && (
                  <div
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--border-strong)',
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--accent)' }}>
                      <CheckCircle weight="duotone" className="h-4 w-4 shrink-0" />
                      <span>
                        已在藏品库中（已品鉴 {matchedDupCount} 次）
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpExisting(matchedDupId)}
                      className="pressable rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      查看我的记录
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 候选封面切换条 */}
            {(extractNote || pageImages.length > 0) && (
              <div
                className="relative mt-4 rounded-2xl border p-3 text-xs"
                style={{
                  backgroundColor: 'var(--surface-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {extractNote && (
                  <div className="mb-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {extractNote}
                  </div>
                )}
                {pageImages.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      从来源页提取的候选图（点选可作为入库封面）
                    </div>
                    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
                      {pageImages.map((cand) => {
                        const active = selectedCoverUrl === cand.url;
                        return (
                          <button
                            key={cand.url}
                            type="button"
                            onClick={() => setSelectedCoverUrl(cand.url)}
                            className="pressable h-16 w-12 shrink-0 overflow-hidden rounded-xl border-2"
                            style={{
                              borderColor: active ? 'var(--accent)' : 'transparent',
                              backgroundColor: 'var(--surface-subtle)',
                            }}
                            title={`选用（${cand.rule}）`}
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
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 完整简介与来源信息 */}
          <div className="flex flex-col gap-4 px-5 pb-6 sm:px-6">
            <section
              className="rounded-2xl border p-4"
              style={{
                backgroundColor: 'var(--surface-card)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wide" style={{ color: 'var(--text-secondary)' }}>
                  作品简介
                </h3>
                {synopsisEnriched && (
                  <span
                    className="rounded-md px-1.5 py-0.5 text-[10px]"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    已从来源页补全
                  </span>
                )}
              </div>
              {effectiveSynopsis ? (
                <p className="whitespace-pre-line text-sm leading-relaxed">{effectiveSynopsis}</p>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {extracting ? '正在尝试从来源页提取简介...' : '当前数据源未提供详细简介，可点击下方查看原始页面。'}
                </p>
              )}
            </section>

            {/* 结构化元信息表 */}
            <section
              className="grid grid-cols-2 gap-3 rounded-2xl border p-4 text-xs sm:grid-cols-3"
              style={{
                backgroundColor: 'var(--surface-card)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  数据来源
                </div>
                <div className="mt-0.5 font-medium">{meta.providerName}</div>
              </div>
              <div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  识别分类
                </div>
                <div className="mt-0.5 font-medium">
                  {meta.categoryHint ? CATEGORY_HINT_LABEL[meta.categoryHint] ?? meta.categoryHint : '待入库指定'}
                </div>
              </div>
              <div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  年份 / 日期
                </div>
                <div className="mt-0.5 font-medium">
                  {meta.releaseDate || meta.releaseYear || '未知'}
                </div>
              </div>
              {meta.sourceRating !== null && meta.sourceRating !== undefined && (
                <div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    信息源评分
                  </div>
                  <div className="mt-0.5 font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                    {meta.sourceRating.toFixed(1)} / 10
                    {meta.sourceRatingCount
                      ? `（${meta.sourceRatingCount.toLocaleString()} 人评）`
                      : ''}
                  </div>
                </div>
              )}
              {meta.popularity !== null && meta.popularity !== undefined && meta.popularity > 0 && (
                <div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    热度参考
                  </div>
                  <div className="mt-0.5 font-medium tabular-nums">
                    {meta.popularity >= 10000
                      ? `${(meta.popularity / 10000).toFixed(1)} 万`
                      : Math.round(meta.popularity).toLocaleString()}
                  </div>
                </div>
              )}
              {meta.creator && (
                <div className="col-span-2 sm:col-span-3">
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    创作者 / 演职信息
                  </div>
                  <div className="mt-0.5 font-medium">{meta.creator}</div>
                </div>
              )}
              {safeSourceHref && (
                <div className="col-span-2 sm:col-span-3">
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    可追溯链接
                  </div>
                  <a
                    href={safeSourceHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-medium hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    <span className="truncate">{safeSourceHref}</span>
                    <ArrowSquareOut weight="bold" className="h-3.5 w-3.5 shrink-0" />
                  </a>
                </div>
              )}
            </section>
          </div>
    </ModalShell>
  );
}
