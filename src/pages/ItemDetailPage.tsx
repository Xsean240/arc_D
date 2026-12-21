import {
  ArrowLeft,
  ArrowSquareOut,
  BookmarkSimple,
  CaretDown,
  CaretRight,
  DownloadSimple,
  GlobeHemisphereWest,
  Image as ImageIcon,
  LinkSimple,
  NotePencil,
  PencilSimple,
  Plus,
  ShareNetwork,
  Star,
  Tag,
  Trash,
  X,
} from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ChangeEvent } from 'react';
import { CategoryIcon } from '@/components/CategoryIcon';
import {
  CompletionCelebration,
  type CompletionCelebrationPayload,
} from '@/components/CompletionCelebration';
import { EntryDetailModal } from '@/components/EntryDetailModal';
import { EntryFormModal, type EntryFormPayload } from '@/components/EntryFormModal';
import { ItemFormModal } from '@/components/ItemFormModal';
import { ItemKeepsakeCard } from '@/components/ItemKeepsakeCard';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { ShareCardModal } from '@/components/ShareCardModal';
import { StatusSelectPill } from '@/components/StatusSelectPill';
import { CoverImage } from '@/components/CoverImage';
import { getRepository } from '@/services/repository';
import { useAppStore } from '@/stores/useAppStore';
import type {
  CompressionMode,
  Entry,
  EntryType,
  ItemStatus,
  PageImageCandidate,
} from '@/types/domain';
import { readFileAsDataUrl, resolveAssetUrl, triggerTextDownload } from '@/utils/file';
import { exportEntryAsHtml, exportEntryAsPdf, type ShareCardTemplateId } from '@/utils/export';
import { degradeMarkdownForExport, extractInlineImageAssetIds } from '@/utils/markdown';
import { safeCssBgImage, safeExternalHref } from '@/utils/url';

export function ItemDetailPage({ itemId }: { itemId: string }) {
  const repo = getRepository();
  const queryClient = useQueryClient();
  const closeItemDetail = useAppStore((s) => s.closeItemDetail);
  const openItemDetail = useAppStore((s) => s.openItemDetail);
  const enableKeepsakeCard = useAppStore((s) => s.enableKeepsakeCard);
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';

  const [showEditItem, setShowEditItem] = useState(false);
  const [entryModalState, setEntryModalState] = useState<{
    open: boolean;
    entry: Entry | null;
    defaultType: EntryType;
    defaultParentEntryId?: string | null;
  }>({ open: false, entry: null, defaultType: 'full_round', defaultParentEntryId: null });
  const [viewingEntryId, setViewingEntryId] = useState<string | null>(null);
  const [collapsedRoundIds, setCollapsedRoundIds] = useState<Record<string, boolean>>({});
  const [standaloneCollapsed, setStandaloneCollapsed] = useState(false);
  const [timelineTypeFilter, setTimelineTypeFilter] = useState<
    'all' | 'full_round' | 'progress_note' | 'ongoing'
  >('all');
  const [timelineYearFilter, setTimelineYearFilter] = useState<string>('all');
  const [shareModalState, setShareModalState] = useState<{
    entry: Entry | null;
    defaultTemplate?: ShareCardTemplateId;
    customPayload?: {
      dateText: string;
      rating: number | null;
      roundLabel: string;
      bodyText: string;
    };
  } | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(false);
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);
  const [finishingEntryId, setFinishingEntryId] = useState<string | null>(null);
  const [finishDateValue, setFinishDateValue] = useState<string>('');
  const [finishError, setFinishError] = useState<string | null>(null);
  const [compressionMode, setCompressionMode] = useState<CompressionMode>('balanced');
  const [newTagName, setNewTagName] = useState('');
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [pageCoverCandidates, setPageCoverCandidates] = useState<PageImageCandidate[]>([]);
  const [extractingCover, setExtractingCover] = useState(false);
  const [celebration, setCelebration] = useState<CompletionCelebrationPayload | null>(null);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['items'] }),
      queryClient.invalidateQueries({ queryKey: ['item', itemId] }),
      queryClient.invalidateQueries({ queryKey: ['entries', itemId] }),
      queryClient.invalidateQueries({ queryKey: ['links', itemId] }),
      queryClient.invalidateQueries({ queryKey: ['itemTags', itemId] }),
      queryClient.invalidateQueries({ queryKey: ['tags'] }),
      queryClient.invalidateQueries({ queryKey: ['itemSummaries'] }),
      queryClient.invalidateQueries({ queryKey: ['review'] }),
    ]);
  };

  const { data: categories = [] } = useQuery({
    queryKey: ['categories', 'all'],
    queryFn: () => repo.listCategories(true),
  });

  const { data: item, isLoading } = useQuery({
    queryKey: ['item', itemId],
    queryFn: () => repo.getItem(itemId),
  });

  const { data: coverAsset } = useQuery({
    queryKey: ['media', item?.coverAssetId],
    queryFn: () => repo.getMediaAsset(item!.coverAssetId!),
    enabled: Boolean(item?.coverAssetId),
  });

  const { data: entries = [] } = useQuery({
    queryKey: ['entries', itemId],
    queryFn: () => repo.listEntries(itemId),
  });

  const { data: allTags = [] } = useQuery({
    queryKey: ['tags'],
    queryFn: () => repo.listTags(),
  });

  const { data: itemTags = [] } = useQuery({
    queryKey: ['itemTags', itemId],
    queryFn: () => repo.listItemTags(itemId),
  });

  const { data: links = [] } = useQuery({
    queryKey: ['links', itemId],
    queryFn: () => repo.listItemLinks(itemId),
  });

  const { data: itemSummaries = [] } = useQuery({
    queryKey: ['itemSummaries'],
    queryFn: () => repo.listAllItemSummaries(),
  });

  const existingItemsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of itemSummaries) map.set(s.id, s.title);
    return map;
  }, [itemSummaries]);

  const linkCandidates = useMemo(
    () => itemSummaries.filter((s) => s.id !== itemId),
    [itemId, itemSummaries],
  );

  const category = categories.find((c) => c.id === item?.categoryId);

  const statusMutation = useMutation({
    mutationFn: (status: ItemStatus) => repo.updateItemStatus(itemId, status),
    onSuccess: invalidateAll,
  });

  const deleteItemMutation = useMutation({
    mutationFn: () => repo.deleteItem(itemId),
    onSuccess: async () => {
      await invalidateAll();
      closeItemDetail();
    },
  });

  const saveEntryMutation = useMutation({
    mutationFn: async (payload: EntryFormPayload) => {
      const shouldCelebrateFirst =
        (item?.completedCount ?? 0) === 0 &&
        payload.entryType === 'full_round' &&
        Boolean(payload.endedOn);
      const saved = entryModalState.entry
        ? await repo.updateEntry({ id: entryModalState.entry.id, ...payload })
        : await repo.createEntry({ itemId, ...payload });
      const inlineAssetIds = extractInlineImageAssetIds(payload.contentMd);
      await repo.syncEntryMedia(saved.id, inlineAssetIds);
      return { saved, shouldCelebrateFirst };
    },
    onSuccess: async ({ saved, shouldCelebrateFirst }) => {
      if (shouldCelebrateFirst && item && category) {
        setCelebration({
          key: Date.now(),
          itemTitle: item.title,
          categoryName: category.name,
          rating: saved.rating,
        });
      }
      await invalidateAll();
      setEntryModalState({
        open: false,
        entry: null,
        defaultType: 'full_round',
        defaultParentEntryId: null,
      });
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (entryId: string) => repo.deleteEntry(entryId),
    onSuccess: invalidateAll,
  });

  const handleExtractCoverFromSource = async () => {
    if (!item?.sourceUrl) return;
    setExtractingCover(true);
    try {
      const res = await repo.extractCoverFromPage(item.sourceUrl);
      setPageCoverCandidates(res.candidates);
      if (!item.coverUrl && !item.coverAssetId && res.coverUrl) {
        await repo.updateItem({
          id: item.id,
          title: item.title,
          originalTitle: item.originalTitle,
          status: item.status,
          coverUrl: res.coverUrl,
          synopsis: item.synopsis,
          releaseDate: item.releaseDate,
          releaseYear: item.releaseYear,
          creators: item.creators,
          providerName: item.providerName,
          sourceUrl: item.sourceUrl,
        });
        await invalidateAll();
      }
    } finally {
      setExtractingCover(false);
    }
  };

  const applyExtractedCover = async (url: string) => {
    if (!item) return;
    await repo.setItemCover(item.id, null);
    await repo.updateItem({
      id: item.id,
      title: item.title,
      originalTitle: item.originalTitle,
      status: item.status,
      coverUrl: url,
      synopsis: item.synopsis,
      releaseDate: item.releaseDate,
      releaseYear: item.releaseYear,
      creators: item.creators,
      providerName: item.providerName,
      sourceUrl: item.sourceUrl,
    });
    setPageCoverCandidates([]);
    await invalidateAll();
  };

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const asset = await repo.importImageBase64(dataUrl, compressionMode);
    await repo.setItemCover(itemId, asset.id);
    await invalidateAll();
    await queryClient.invalidateQueries({ queryKey: ['media'] });
  };

  const toggleTag = async (tagId: string) => {
    const current = new Set(itemTags.map((t) => t.id));
    if (current.has(tagId)) current.delete(tagId);
    else current.add(tagId);
    await repo.setItemTags(itemId, Array.from(current));
    await invalidateAll();
  };

  const handleCreateAndAttachTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    const tag = await repo.createTag(trimmed);
    const nextIds = Array.from(new Set([...itemTags.map((t) => t.id), tag.id]));
    await repo.setItemTags(itemId, nextIds);
    setNewTagName('');
    await invalidateAll();
  };

  const handleExportEntryMarkdown = (entry: Entry) => {
    if (!item) return;
    const degraded = degradeMarkdownForExport(entry.contentMd, {
      highlightMode: 'standard',
      liveTitleById: existingItemsById,
    });
    const scoreLine = entry.rating !== null ? `评分：${entry.rating.toFixed(1)} / 10` : '评分：未评分';
    const doc = [
      `# ${item.title}${entry.title ? ` — ${entry.title}` : ''}`,
      '',
      `- 日期：${entry.occurredOn}`,
      `- ${scoreLine}`,
      '',
      degraded,
      '',
    ].join('\n');
    triggerTextDownload(`${item.title}-${entry.occurredOn}.md`, doc, 'text/markdown;charset=utf-8');
  };

  const buildEntryExportParams = (entry: Entry) => {
    const roundLabel =
      entry.entryType === 'full_round'
        ? `第 ${entry.roundNumber ?? '?'} 次品鉴`
        : entry.entryType === 'progress_note'
          ? `过程随记${entry.progressLabel ? ` · ${entry.progressLabel}` : ''}`
          : '日志';
    return {
      itemTitle: item?.title ?? '未命名记录',
      entryTitle: entry.title,
      categoryName: category?.name ?? '藏品库',
      roundLabel,
      dateText:
        entry.entryType === 'full_round' && entry.endedOn && entry.endedOn !== entry.occurredOn
          ? `${entry.occurredOn} ~ ${entry.endedOn}`
          : entry.entryType === 'full_round' && !entry.endedOn
            ? `${entry.occurredOn} ~ 进行中`
            : entry.occurredOn,
      rating: entry.rating,
      coverUrl: resolveAssetUrl(coverAsset, false) ?? item?.coverUrl ?? null,
      contentMd: entry.contentMd,
      liveTitleById: existingItemsById,
    };
  };

  const handleExportEntryPdf = async (entry: Entry) => {
    await exportEntryAsPdf(buildEntryExportParams(entry));
  };

  const handleExportEntryHtml = async (entry: Entry) => {
    await exportEntryAsHtml(buildEntryExportParams(entry));
  };

  const { fullRounds, notesByRoundId, standaloneNotes, parentRoundByNoteId } = useMemo(() => {
    const rounds = entries
      .filter((e) => e.entryType === 'full_round')
      .sort(
        (a, b) =>
          (b.roundNumber ?? 0) - (a.roundNumber ?? 0) ||
          b.occurredOn.localeCompare(a.occurredOn) ||
          b.createdAt.localeCompare(a.createdAt),
      );
    const roundById = new Map(rounds.map((r) => [r.id, r]));
    const byRound = new Map<string, Entry[]>();
    const parentByNote = new Map<string, Entry>();
    const standalone: Entry[] = [];

    for (const r of rounds) {
      byRound.set(r.id, []);
    }

    const notes = entries
      .filter((e) => e.entryType === 'progress_note')
      .sort(
        (a, b) =>
          a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt),
      );

    for (const note of notes) {
      let owner: Entry | undefined;
      if (note.parentEntryId && roundById.has(note.parentEntryId)) {
        owner = roundById.get(note.parentEntryId);
      } else {
        owner = rounds.find(
          (r) =>
            note.occurredOn >= r.occurredOn &&
            note.occurredOn <= (r.endedOn ?? '9999-12-31'),
        );
      }
      if (owner) {
        byRound.get(owner.id)!.push(note);
        parentByNote.set(note.id, owner);
      } else {
        standalone.push(note);
      }
    }

    return {
      fullRounds: rounds,
      notesByRoundId: byRound,
      standaloneNotes: standalone,
      parentRoundByNoteId: parentByNote,
    };
  }, [entries]);

  const viewingEntry = useMemo(
    () => (viewingEntryId ? entries.find((e) => e.id === viewingEntryId) ?? null : null),
    [entries, viewingEntryId],
  );

  const availableEntryYears = useMemo(() => {
    const years = new Set<string>();
    for (const e of entries) {
      if (e.occurredOn.length >= 4 && /^\d{4}/.test(e.occurredOn)) {
        years.add(e.occurredOn.slice(0, 4));
      }
      if (e.endedOn && e.endedOn.length >= 4 && /^\d{4}/.test(e.endedOn)) {
        years.add(e.endedOn.slice(0, 4));
      }
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const entryMatchesYear = (e: Entry) => {
    if (timelineYearFilter === 'all') return true;
    return (
      e.occurredOn.startsWith(timelineYearFilter) ||
      Boolean(e.endedOn?.startsWith(timelineYearFilter))
    );
  };

  const filteredFullRounds = useMemo(() => {
    if (timelineTypeFilter === 'progress_note') return [];
    return fullRounds.filter((r) => {
      if (timelineTypeFilter === 'ongoing' && r.endedOn) return false;
      if (timelineYearFilter === 'all') return true;
      if (entryMatchesYear(r)) return true;
      if (timelineTypeFilter === 'all') {
        const children = notesByRoundId.get(r.id) ?? [];
        return children.some(entryMatchesYear);
      }
      return false;
    });
  }, [fullRounds, notesByRoundId, timelineTypeFilter, timelineYearFilter]);

  const filteredProgressNotesFlat = useMemo(() => {
    if (timelineTypeFilter !== 'progress_note') return [];
    return entries
      .filter((e) => e.entryType === 'progress_note' && entryMatchesYear(e))
      .sort(
        (a, b) =>
          b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt),
      );
  }, [entries, timelineTypeFilter, timelineYearFilter]);

  const filteredStandaloneNotes = useMemo(() => {
    if (timelineTypeFilter !== 'all') return [];
    return standaloneNotes.filter(entryMatchesYear);
  }, [standaloneNotes, timelineTypeFilter, timelineYearFilter]);

  const hasTimelineFilter = timelineTypeFilter !== 'all' || timelineYearFilter !== 'all';

  const roundsWithNotes = useMemo(
    () =>
      filteredFullRounds.filter((r) => {
        const children = (notesByRoundId.get(r.id) ?? []).filter(entryMatchesYear);
        return children.length > 0;
      }),
    [filteredFullRounds, notesByRoundId, timelineYearFilter],
  );

  const allNestedCollapsed =
    roundsWithNotes.length > 0 && roundsWithNotes.every((r) => Boolean(collapsedRoundIds[r.id]));

  const toggleAllNestedNotes = () => {
    const nextVal = !allNestedCollapsed;
    const next: Record<string, boolean> = {};
    for (const r of roundsWithNotes) {
      next[r.id] = nextVal;
    }
    setCollapsedRoundIds(next);
  };

  if (isLoading || !item || !category) {
    return (
      <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--text-secondary)' }}>
        加载中...
      </div>
    );
  }

  const isLogMode = category.recordMode === 'log';
  const coverUrl = resolveAssetUrl(coverAsset, false) ?? item.coverUrl;
  const safeCoverBg = safeCssBgImage(coverUrl);
  const safeSourceHref = safeExternalHref(item.sourceUrl);
  const ongoingRound = entries.find((e) => e.entryType === 'full_round' && !e.endedOn) ?? null;

  const formatTodayForPrecision = (precision: Entry['datePrecision']) => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    if (precision === 'year') return `${y}`;
    if (precision === 'month') return `${y}-${m}`;
    return `${y}-${m}-${day}`;
  };

  const formatEntryDateRange = (entry: Entry) => {
    if (entry.entryType !== 'full_round') return entry.occurredOn;
    if (!entry.endedOn) return `${entry.occurredOn} ~ 进行中`;
    if (entry.endedOn === entry.occurredOn) return entry.occurredOn;
    return `${entry.occurredOn} ~ ${entry.endedOn}`;
  };

  const handleConfirmFinishRound = async (entry: Entry) => {
    const val = finishDateValue.trim();
    if (!val) {
      setFinishError('请填写结束日期');
      return;
    }
    if (val < entry.occurredOn) {
      setFinishError('结束日期不能早于开始日期');
      return;
    }
    setFinishError(null);
    const shouldCelebrateFirst = (item?.completedCount ?? 0) === 0;
    try {
      await repo.updateEntry({
        id: entry.id,
        entryType: entry.entryType,
        title: entry.title,
        contentMd: entry.contentMd,
        rating: entry.rating,
        progressLabel: entry.progressLabel,
        occurredOn: entry.occurredOn,
        endedOn: val,
        datePrecision: entry.datePrecision,
      });
      setFinishingEntryId(null);
      if (shouldCelebrateFirst && item && category) {
        setCelebration({
          key: Date.now(),
          itemTitle: item.title,
          categoryName: category.name,
          rating: entry.rating,
        });
      }
      await invalidateAll();
    } catch (err) {
      setFinishError(err instanceof Error ? err.message : '设置结束日期失败');
    }
  };

  return (
    <div className="animate-page-enter relative flex h-full flex-col">
      {/* 顶部返回与操作栏 */}
      <header
        className="safe-header-pt sticky top-0 z-20 flex items-center justify-between gap-2 border-b px-4 pb-3 backdrop-blur-xl md:px-6"
        style={{ backgroundColor: 'var(--surface-elevated)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={closeItemDetail}
            className="pressable rounded-xl p-2"
            style={{ backgroundColor: 'var(--surface-subtle)' }}
            aria-label="返回列表"
          >
            <ArrowLeft weight="bold" className="h-4 w-4" />
          </button>
          <span
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <CategoryIcon slug={category.slug} icon={category.icon} weight="duotone" className="h-3.5 w-3.5" />
            {category.name}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!isLogMode && (
            <button
              type="button"
              onClick={() => setShowEditItem(true)}
              className="pressable inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
            >
              <PencilSimple weight="duotone" className="h-3.5 w-3.5" />
              编辑
            </button>
          )}
          {confirmDeleteItem ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => deleteItemMutation.mutate()}
                className="pressable rounded-xl bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                确认删除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(false)}
                className="pressable rounded-xl px-2.5 py-1.5 text-xs"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteItem(true)}
              className="pressable rounded-xl p-2 text-red-500"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
              aria-label="删除条目"
            >
              <Trash weight="duotone" className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      <div className="safe-detail-pb flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
        <div className={`mx-auto ${isHakimi || isGlitch ? 'max-w-5xl' : 'max-w-4xl'}`}>
          {/* 电影海报氛围主卡片（哈基米之力下为开放刊头；错帧信号下为双色断点磁带扇区头） */}
          <section
            className={
              isHakimi
                ? 'hakimi-monograph-hero relative overflow-visible py-4'
                : isGlitch
                  ? 'glitch-detail-hero elevated-card relative overflow-visible p-5'
                  : 'elevated-card relative overflow-hidden rounded-3xl p-5'
            }
          >
            {isGlitch && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-[2px] left-0 flex items-center gap-2"
              >
                <span className="h-[2px] w-24" style={{ backgroundColor: 'var(--glitch-cyan)' }} />
                <span className="h-[2px] w-10" style={{ backgroundColor: 'var(--glitch-magenta)' }} />
                <span className="h-[2px] w-4" style={{ backgroundColor: 'var(--glitch-acid-bg)' }} />
              </div>
            )}
            {(isHakimi || isGlitch) && item.releaseYear && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute right-2 top-0 font-mono text-7xl font-black sm:text-8xl ${
                  isGlitch ? 'opacity-[0.06]' : 'italic opacity-[0.08]'
                }`}
              >
                {item.releaseYear}
              </span>
            )}
            {!isHakimi && !isGlitch && safeCoverBg && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-cover bg-center opacity-[0.14] blur-2xl"
                style={{ backgroundImage: safeCoverBg }}
              />
            )}

            <div className="relative flex flex-row items-start gap-3.5 sm:gap-5">
              {/* 封面（手机端紧凑左置与标题并排，充分利用首屏宽度） */}
              <div className={`flex ${isHakimi || isGlitch ? 'w-28 sm:w-40' : 'w-24 sm:w-28'} shrink-0 flex-col gap-1.5 sm:gap-2`}>
                <div
                  className={`hakimi-hero-poster glitch-hero-poster flex ${
                    category.coverAspectRatio === '1:1' ? 'aspect-square' : 'aspect-[2/3]'
                  } w-full items-center justify-center overflow-hidden rounded-2xl border shadow-md`}
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <CoverImage
                    src={coverUrl}
                    alt={item.title}
                    className="h-full w-full object-cover"
                    fallback={<ImageIcon weight="duotone" className="h-7 w-7 opacity-40" />}
                  />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <label
                    className="pressable flex-1 cursor-pointer rounded-lg px-2 py-1 text-center text-[11px] font-medium"
                    style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {coverUrl ? '换封面' : '传封面'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleCoverUpload(e)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setCompressionMode((m) => (m === 'balanced' ? 'lossless' : 'balanced'))
                    }
                    className="rounded-lg px-1.5 py-1 text-[10px]"
                    style={{ color: 'var(--text-secondary)' }}
                    title="切换图片压缩模式"
                  >
                    {compressionMode === 'balanced' ? '压缩' : '原图'}
                  </button>
                </div>
                {item.sourceUrl && (
                  <button
                    type="button"
                    disabled={extractingCover}
                    onClick={() => void handleExtractCoverFromSource()}
                    className="pressable rounded-lg px-2 py-1 text-[11px] font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {extractingCover ? '取图中...' : '原页取图'}
                  </button>
                )}
              </div>

              {/* 基本信息 */}
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-bold leading-snug tracking-tight sm:text-2xl">{item.title}</h1>
                {(item.originalTitle || item.releaseYear || item.creators.length > 0) && (
                  <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {[
                      item.originalTitle,
                      item.releaseYear ? `${item.releaseYear}` : null,
                      item.creators.map((c) => c.name).join(' / ') || null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}

                {!isLogMode && item.synopsis && (
                  <p
                    className="mt-3 text-sm leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {item.synopsis}
                  </p>
                )}

                {/* 信息源与可追溯链接 */}
                {!isLogMode && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
                      style={{
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <GlobeHemisphereWest weight="duotone" className="h-3.5 w-3.5" />
                      {item.providerName || (item.sourceUrl ? '外部来源' : '手动录入')}
                    </span>
                    {safeSourceHref && (
                      <a
                        href={safeSourceHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium hover:underline"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <span>查看原始页面</span>
                        <ArrowSquareOut weight="bold" className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                )}

                {/* 防误触条列式单状态展示与切换 */}
                {!isLogMode && (
                  <div className="mt-4">
                    <StatusSelectPill
                      value={item.status}
                      disabled={statusMutation.isPending}
                      onChange={(next) => statusMutation.mutate(next)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* 聚合数据条 */}
            {pageCoverCandidates.length > 0 && (
              <div
                className="mt-4 rounded-2xl border p-3"
                style={{ backgroundColor: 'var(--surface-subtle)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium">从原页提取的候选图（点击选用为封面）</span>
                  <button
                    type="button"
                    onClick={() => setPageCoverCandidates([])}
                    className="text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    收起
                  </button>
                </div>
                <div className="no-scrollbar flex gap-2 overflow-x-auto">
                  {pageCoverCandidates.map((cand) => (
                    <button
                      key={cand.url}
                      type="button"
                      onClick={() => void applyExtractedCover(cand.url)}
                      className="pressable h-20 w-14 shrink-0 overflow-hidden rounded-xl border"
                      style={{ borderColor: 'var(--border-strong)' }}
                      title={`选用（${cand.rule}）`}
                    >
                      <CoverImage
                        src={cand.url}
                        alt="候选封面"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(category.enableCount || category.enableRating) && (
              <div
                className="mt-5 grid grid-cols-2 border-y py-3 sm:grid-cols-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {category.enableCount && (
                  <div className="px-2.5 py-1">
                    <div className="text-lg font-semibold tabular-nums">{item.completedCount}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      品鉴次数
                    </div>
                  </div>
                )}
                {category.enableRating && (
                  <>
                    <div
                      className="border-l px-2.5 py-1"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="text-lg font-semibold tabular-nums">
                        {item.latestRating !== null ? item.latestRating.toFixed(1) : '--'}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        最近评分
                      </div>
                    </div>
                    <div
                      className="border-t px-2.5 py-1 sm:border-l sm:border-t-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="text-lg font-semibold tabular-nums">
                        {item.avgRating !== null ? item.avgRating.toFixed(1) : '--'}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        历史均分
                      </div>
                    </div>
                    <div
                      className="border-l border-t px-2.5 py-1 sm:border-t-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="text-lg font-semibold tabular-nums">
                        {item.maxRating !== null ? item.maxRating.toFixed(1) : '--'}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        最高评分
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 标签条 */}
            <div className="mt-4 border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Tag weight="duotone" className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
                {allTags.map((t) => {
                  const selected = itemTags.some((x) => x.id === t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void toggleTag(t.id)}
                      className="pressable rounded-full px-2.5 py-0.5"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                        color: selected ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      #{t.name}
                    </button>
                  );
                })}
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreateAndAttachTag();
                    }
                  }}
                  placeholder="+ 标签"
                  className="w-20 rounded-full border px-2.5 py-0.5 text-xs outline-none"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
            </div>
          </section>

          {/* 作品实体票根 / 馆藏借阅卡（可在设置 → 美学与趣味功能中开关） */}
          {!isLogMode && enableKeepsakeCard && (
            <ItemKeepsakeCard
              item={item}
              category={category}
              fullRounds={fullRounds}
              onShareKeepsake={(template) => {
                const latest = fullRounds[0] ?? null;
                setShareModalState({
                  entry: latest,
                  defaultTemplate: template,
                  customPayload: latest
                    ? undefined
                    : {
                        dateText: item.lastOccurredOn ?? item.createdAt.slice(0, 10),
                        rating: item.latestRating,
                        roundLabel: item.completedCount > 0 ? `第 ${item.completedCount} 次品鉴` : '待启封',
                        bodyText: item.synopsis ?? '已收入藏品库，等待启封品鉴。',
                      },
                });
              }}
            />
          )}

          {/* 快捷记录按钮（移动端等宽双拇指大按键，桌面端自适应紧凑胶囊） */}
          <div className="mt-5 flex flex-wrap gap-2">
            {isLogMode ? (
              <button
                type="button"
                onClick={() =>
                  setEntryModalState({
                    open: true,
                    entry: entries[0] ?? null,
                    defaultType: 'log_entry',
                  })
                }
                className="pressable inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-medium text-white shadow-sm sm:flex-initial"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <PencilSimple weight="duotone" className="h-4 w-4" />
                {entries[0] ? '编辑日志' : '写日志'}
              </button>
            ) : (
              <>
                {ongoingRound ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFinishingEntryId(ongoingRound.id);
                      const today = formatTodayForPrecision(ongoingRound.datePrecision);
                      setFinishDateValue(
                        today >= ongoingRound.occurredOn ? today : ongoingRound.occurredOn,
                      );
                      setFinishError(null);
                    }}
                    className="pressable inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-medium text-white shadow-sm sm:flex-initial"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <BookmarkSimple weight="duotone" className="h-4 w-4" />
                    结束第 {ongoingRound.roundNumber ?? 1} 轮
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setEntryModalState({ open: true, entry: null, defaultType: 'full_round' })
                    }
                    className="pressable inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-medium text-white shadow-sm sm:flex-initial"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <BookmarkSimple weight="duotone" className="h-4 w-4" />
                    记一次完整品鉴
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setEntryModalState({
                      open: true,
                      entry: null,
                      defaultType: 'progress_note',
                      defaultParentEntryId: ongoingRound?.id ?? fullRounds[0]?.id ?? null,
                    })
                  }
                  className="pressable inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-medium sm:flex-initial"
                  style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
                >
                  <NotePencil weight="duotone" className="h-4 w-4" />
                  过程随记
                </button>
              </>
            )}
          </div>

          {/* 纵向时间轴 */}
          <section className="mt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {isLogMode
                  ? '正文'
                  : `记录时间轴 · ${fullRounds.length} 轮次${
                      entries.length - fullRounds.length > 0
                        ? ` · ${entries.length - fullRounds.length} 随记`
                        : ''
                    }`}
              </h2>
              {!isLogMode && entries.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <div
                    className="inline-flex items-center rounded-xl p-0.5"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                  >
                    {(
                      [
                        { id: 'all', label: '全部' },
                        { id: 'full_round', label: '完整轮次' },
                        { id: 'progress_note', label: '过程随记' },
                        { id: 'ongoing', label: '进行中' },
                      ] as const
                    ).map((opt) => {
                      const active = timelineTypeFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTimelineTypeFilter(opt.id)}
                          className="rounded-lg px-2 py-1 font-medium transition-colors"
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

                  {availableEntryYears.length > 0 && (
                    <select
                      aria-label="按记录年份筛选时间轴"
                      value={timelineYearFilter}
                      onChange={(e) => setTimelineYearFilter(e.target.value)}
                      className="rounded-xl border px-2 py-1 text-[11px] outline-none"
                      style={{
                        backgroundColor:
                          timelineYearFilter !== 'all'
                            ? 'var(--accent-soft)'
                            : 'var(--surface-subtle)',
                        borderColor:
                          timelineYearFilter !== 'all' ? 'var(--accent)' : 'transparent',
                        color:
                          timelineYearFilter !== 'all'
                            ? 'var(--accent)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      <option value="all">全部年份</option>
                      {availableEntryYears.map((y) => (
                        <option key={y} value={y}>
                          {y} 年
                        </option>
                      ))}
                    </select>
                  )}

                  {timelineTypeFilter !== 'progress_note' &&
                    timelineTypeFilter !== 'full_round' &&
                    roundsWithNotes.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleAllNestedNotes}
                        className="pressable inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-medium"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {allNestedCollapsed ? (
                          <CaretRight weight="bold" className="h-3 w-3" />
                        ) : (
                          <CaretDown weight="bold" className="h-3 w-3" />
                        )}
                        <span>{allNestedCollapsed ? '展开随记' : '折叠随记'}</span>
                      </button>
                    )}
                </div>
              )}
            </div>

            {entries.length === 0 ? (
              <div
                className="elevated-card rounded-3xl p-10 text-center text-xs"
                style={{ color: 'var(--text-secondary)' }}
              >
                还没有记录感受，点击上方按钮写下第一条。
              </div>
            ) : isLogMode ? (
              <div className="flex flex-col gap-3">
                {entries.map((entry) => (
                  <article
                    key={entry.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setViewingEntryId(entry.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setViewingEntryId(entry.id);
                      }
                    }}
                    className="elevated-card elevated-card-interactive cursor-pointer rounded-2xl p-4 text-left"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className="rounded-lg px-2.5 py-0.5 font-medium"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          日志
                        </span>
                        <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {entry.occurredOn}
                        </span>
                        {category.enableRating && (
                          <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                            <Star weight="fill" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                            {entry.rating !== null ? entry.rating.toFixed(1) : '未评分'}
                          </span>
                        )}
                      </div>
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setShareModalState({ entry })}
                          className="pressable rounded-lg p-1.5"
                          style={{ color: 'var(--text-secondary)' }}
                          title="分享长图"
                        >
                          <ShareNetwork weight="duotone" className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportEntryMarkdown(entry)}
                          className="pressable rounded-lg p-1.5"
                          style={{ color: 'var(--text-secondary)' }}
                          title="导出 Markdown"
                        >
                          <DownloadSimple weight="duotone" className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEntryModalState({
                              open: true,
                              entry,
                              defaultType: entry.entryType,
                            })
                          }
                          className="pressable rounded-lg p-1.5"
                          style={{ color: 'var(--text-secondary)' }}
                          title="编辑"
                        >
                          <PencilSimple weight="duotone" className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    {entry.title && <h3 className="mt-2.5 text-sm font-semibold">{entry.title}</h3>}
                    <div className="reading-body mt-2">
                      <MarkdownRenderer
                        content={entry.contentMd}
                        existingItemsById={existingItemsById}
                        onOpenLink={openItemDetail}
                      />
                    </div>
                  </article>
                ))}
              </div>
            ) : timelineTypeFilter === 'progress_note' ? (
              filteredProgressNotesFlat.length === 0 ? (
                <div
                  className="elevated-card rounded-3xl p-8 text-center text-xs"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <p>当前筛选下暂无过程随记</p>
                  <button
                    type="button"
                    onClick={() => {
                      setTimelineTypeFilter('all');
                      setTimelineYearFilter('all');
                    }}
                    className="pressable mt-2.5 rounded-xl px-3 py-1 font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    显示全部记录
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {filteredProgressNotesFlat.map((note) => {
                    const parentRound = parentRoundByNoteId.get(note.id);
                    return (
                      <article
                        key={note.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setViewingEntryId(note.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setViewingEntryId(note.id);
                          }
                        }}
                        className="elevated-card elevated-card-interactive cursor-pointer rounded-2xl p-4 text-left"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="rounded-lg px-2 py-0.5 text-[11px] font-medium"
                              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                            >
                              {parentRound
                                ? `第 ${parentRound.roundNumber ?? '?'} 轮 · 随记`
                                : '独立过程随记'}
                            </span>
                            {note.progressLabel && (
                              <span
                                className="rounded-md px-2 py-0.5 text-[11px]"
                                style={{
                                  backgroundColor: 'var(--surface-subtle)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {note.progressLabel}
                              </span>
                            )}
                            <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                              {note.occurredOn}
                            </span>
                          </div>
                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setEntryModalState({
                                  open: true,
                                  entry: note,
                                  defaultType: 'progress_note',
                                  defaultParentEntryId: note.parentEntryId ?? parentRound?.id ?? null,
                                })
                              }
                              className="pressable rounded-lg p-1.5"
                              style={{ color: 'var(--text-secondary)' }}
                              title="编辑随记"
                            >
                              <PencilSimple weight="duotone" className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {note.title && <h3 className="mt-2 text-sm font-semibold">{note.title}</h3>}
                        <p
                          className="mt-1.5 line-clamp-3 text-xs leading-relaxed"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {note.contentPlain || '（无正文）'}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )
            ) : filteredFullRounds.length === 0 && filteredStandaloneNotes.length === 0 ? (
              <div
                className="elevated-card rounded-3xl p-8 text-center text-xs"
                style={{ color: 'var(--text-secondary)' }}
              >
                <p>当前筛选条件下暂无记录</p>
                {hasTimelineFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setTimelineTypeFilter('all');
                      setTimelineYearFilter('all');
                    }}
                    className="pressable mt-2.5 rounded-xl px-3 py-1 font-medium"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    显示全部记录
                  </button>
                )}
              </div>
            ) : (
              <div className="relative flex flex-col gap-4 pl-5 before:absolute before:bottom-3 before:left-2 before:top-3 before:w-0.5 before:rounded-full before:bg-current before:opacity-12">
                {filteredFullRounds.map((entry) => {
                  const childNotes = (notesByRoundId.get(entry.id) ?? []).filter(entryMatchesYear);
                  const isCollapsed = Boolean(collapsedRoundIds[entry.id]);

                  return (
                    <article
                      key={entry.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setViewingEntryId(entry.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setViewingEntryId(entry.id);
                        }
                      }}
                      data-parity={(entry.roundNumber ?? 1) % 2 === 0 ? 'even' : 'odd'}
                      className={
                        isHakimi
                          ? 'hakimi-chronicle-round relative cursor-pointer p-4 pl-5 text-left'
                          : isGlitch
                            ? 'glitch-tape-round relative cursor-pointer p-4 pl-5 text-left'
                            : 'elevated-card elevated-card-interactive relative cursor-pointer rounded-2xl p-4 text-left'
                      }
                    >
                      {(isHakimi || isGlitch) && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute right-4 top-2 font-mono font-black ${
                            isGlitch ? 'text-xs tracking-widest opacity-30' : 'text-4xl italic opacity-10'
                          }`}
                          style={isGlitch ? { color: 'var(--glitch-cyan)' } : undefined}
                        >
                          {isGlitch ? `TRK·0${entry.roundNumber ?? 1}` : `R·0${entry.roundNumber ?? 1}`}
                        </span>
                      )}
                      <span
                        className="absolute -left-[17px] top-5 h-3 w-3 rounded-full ring-4"
                        style={{
                          backgroundColor: 'var(--accent)',
                          boxShadow: '0 0 0 4px var(--surface)',
                        }}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className="rounded-lg px-2.5 py-0.5 font-medium"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                            }}
                          >
                            第 {entry.roundNumber ?? '?'} 次品鉴
                          </span>
                          <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {formatEntryDateRange(entry)}
                          </span>
                          {!entry.endedOn && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFinishingEntryId(entry.id);
                                const today = formatTodayForPrecision(entry.datePrecision);
                                setFinishDateValue(
                                  today >= entry.occurredOn ? today : entry.occurredOn,
                                );
                                setFinishError(null);
                              }}
                              className="pressable rounded-lg px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--hl-yellow)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              设置结束日期
                            </button>
                          )}
                          {category.enableRating && (
                            <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                              <Star weight="fill" className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                              {entry.rating !== null ? entry.rating.toFixed(1) : '未评分'}
                            </span>
                          )}
                        </div>

                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setShareModalState({ entry })}
                            className="pressable rounded-lg p-1.5"
                            style={{ color: 'var(--text-secondary)' }}
                            title="分享长图"
                          >
                            <ShareNetwork weight="duotone" className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportEntryMarkdown(entry)}
                            className="pressable rounded-lg p-1.5"
                            style={{ color: 'var(--text-secondary)' }}
                            title="导出 Markdown"
                          >
                            <DownloadSimple weight="duotone" className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEntryModalState({
                                open: true,
                                entry,
                                defaultType: entry.entryType,
                              })
                            }
                            className="pressable rounded-lg p-1.5"
                            style={{ color: 'var(--text-secondary)' }}
                            title="编辑"
                          >
                            <PencilSimple weight="duotone" className="h-4 w-4" />
                          </button>
                          {confirmDeleteEntryId === entry.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteEntryId(null);
                                  deleteEntryMutation.mutate(entry.id);
                                }}
                                className="pressable rounded-lg bg-red-600 px-2 py-1 text-[11px] font-medium text-white"
                              >
                                确认删
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEntryId(null)}
                                className="pressable rounded-lg px-2 py-1 text-[11px]"
                                style={{ backgroundColor: 'var(--surface-subtle)' }}
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEntryId(entry.id)}
                              className="pressable rounded-lg p-1.5 text-red-500"
                              title="删除"
                            >
                              <Trash weight="duotone" className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {finishingEntryId === entry.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border p-2.5 text-xs"
                          style={{
                            backgroundColor: 'var(--surface-subtle)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                            补填结束日期：
                          </span>
                          <input
                            type={
                              entry.datePrecision === 'day'
                                ? 'date'
                                : entry.datePrecision === 'month'
                                  ? 'month'
                                  : 'number'
                            }
                            min={entry.datePrecision === 'year' ? 1900 : entry.occurredOn}
                            value={finishDateValue}
                            onChange={(e) => setFinishDateValue(e.target.value)}
                            className="rounded-lg border px-2.5 py-1 text-xs outline-none"
                            style={{
                              backgroundColor: 'var(--surface-card)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => void handleConfirmFinishRound(entry)}
                            className="pressable rounded-lg px-3 py-1 text-xs font-semibold text-white"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            确认结束
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFinishingEntryId(null);
                              setFinishError(null);
                            }}
                            className="pressable rounded-lg px-2.5 py-1 text-xs"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            取消
                          </button>
                          {finishError && (
                            <span className="w-full text-[11px] text-red-500">{finishError}</span>
                          )}
                        </div>
                      )}

                      {entry.title && <h3 className="mt-2.5 text-sm font-semibold">{entry.title}</h3>}
                      <div className="reading-body mt-2">
                        <MarkdownRenderer
                          content={entry.contentMd}
                          existingItemsById={existingItemsById}
                          onOpenLink={openItemDetail}
                        />
                      </div>

                      {/* 轮次内嵌「过程随记」子容器（仅看完整轮次时隐藏以保持聚焦） */}
                      {timelineTypeFilter !== 'full_round' && (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          if (childNotes.length > 0 && isCollapsed) {
                            setCollapsedRoundIds((prev) => ({
                              ...prev,
                              [entry.id]: false,
                            }));
                          }
                        }}
                        className={`mt-3.5 rounded-2xl border p-3 transition-colors ${
                          childNotes.length > 0 && isCollapsed
                            ? 'cursor-pointer hover:border-[var(--border-strong)]'
                            : ''
                        }`}
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div
                          role={childNotes.length > 0 ? 'button' : undefined}
                          tabIndex={childNotes.length > 0 ? 0 : undefined}
                          onClick={(e) => {
                            if (childNotes.length === 0) return;
                            e.stopPropagation();
                            setCollapsedRoundIds((prev) => ({
                              ...prev,
                              [entry.id]: !prev[entry.id],
                            }));
                          }}
                          onKeyDown={(e) => {
                            if (childNotes.length === 0) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              setCollapsedRoundIds((prev) => ({
                                ...prev,
                                [entry.id]: !prev[entry.id],
                              }));
                            }
                          }}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-1 py-0.5 ${
                            childNotes.length > 0 ? 'cursor-pointer select-none' : ''
                          }`}
                        >
                          <div
                            className="inline-flex items-center gap-1.5 text-xs font-medium"
                            style={{
                              color:
                                childNotes.length > 0
                                  ? 'var(--text-primary)'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            {childNotes.length > 0 ? (
                              isCollapsed ? (
                                <CaretRight weight="bold" className="h-3.5 w-3.5 opacity-70" />
                              ) : (
                                <CaretDown weight="bold" className="h-3.5 w-3.5 opacity-70" />
                              )
                            ) : (
                              <NotePencil weight="duotone" className="h-3.5 w-3.5 opacity-60" />
                            )}
                            <span>
                              过程随记
                              {childNotes.length > 0 ? `（${childNotes.length} 条）` : '（暂无）'}
                            </span>
                            {childNotes.length > 0 && (
                              <span
                                className="text-[11px] font-normal"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {isCollapsed ? '点击任意处展开' : '点击顶栏折叠'}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEntryModalState({
                                open: true,
                                entry: null,
                                defaultType: 'progress_note',
                                defaultParentEntryId: entry.id,
                              });
                            }}
                            className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Plus weight="bold" className="h-3 w-3" />
                            <span>写本轮随记</span>
                          </button>
                        </div>

                        {childNotes.length > 0 && !isCollapsed && (
                          <div
                            className="mt-2.5 flex flex-col gap-2 border-l-2 pl-3"
                            style={{ borderColor: 'var(--border-strong)' }}
                          >
                            {childNotes.map((note) => (
                              <div
                                key={note.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => setViewingEntryId(note.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setViewingEntryId(note.id);
                                  }
                                }}
                                className="pressable cursor-pointer rounded-xl border p-3 text-left"
                                style={{
                                  backgroundColor: 'var(--surface-card)',
                                  borderColor: 'var(--border-subtle)',
                                }}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    <span
                                      className="rounded-md px-2 py-0.5 font-medium"
                                      style={{
                                        backgroundColor: 'var(--surface-subtle)',
                                        color: 'var(--text-secondary)',
                                      }}
                                    >
                                      {note.progressLabel ? `随记 · ${note.progressLabel}` : '过程随记'}
                                    </span>
                                    <span
                                      className="tabular-nums"
                                      style={{ color: 'var(--text-secondary)' }}
                                    >
                                      {note.occurredOn}
                                    </span>
                                  </div>
                                  <div
                                    className="flex items-center gap-1"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEntryModalState({
                                          open: true,
                                          entry: note,
                                          defaultType: 'progress_note',
                                          defaultParentEntryId: note.parentEntryId ?? entry.id,
                                        })
                                      }
                                      className="pressable rounded-lg p-1"
                                      style={{ color: 'var(--text-secondary)' }}
                                      title="编辑随记"
                                    >
                                      <PencilSimple weight="duotone" className="h-3.5 w-3.5" />
                                    </button>
                                    {confirmDeleteEntryId === note.id ? (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setConfirmDeleteEntryId(null);
                                            deleteEntryMutation.mutate(note.id);
                                          }}
                                          className="pressable rounded-lg bg-red-600 px-2 py-0.5 text-[10px] font-medium text-white"
                                        >
                                          确认删
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteEntryId(null)}
                                          className="pressable rounded-lg px-1.5 py-0.5 text-[10px]"
                                          style={{ backgroundColor: 'var(--surface-subtle)' }}
                                        >
                                          取消
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteEntryId(note.id)}
                                        className="pressable rounded-lg p-1 text-red-500"
                                        title="删除随记"
                                      >
                                        <Trash weight="duotone" className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                {note.title && (
                                  <div className="mt-1.5 text-xs font-semibold">{note.title}</div>
                                )}
                                <p
                                  className="mt-1 line-clamp-2 text-xs leading-relaxed"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  {note.contentPlain || '（无正文）'}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      )}
                    </article>
                  );
                })}

                {/* 未归属任何轮次的独立过程随记（整框点击可展开/折叠） */}
                {filteredStandaloneNotes.length > 0 && (
                  <div
                    onClick={() => {
                      if (standaloneCollapsed) setStandaloneCollapsed(false);
                    }}
                    className={`elevated-card relative rounded-2xl p-4 ${
                      standaloneCollapsed ? 'cursor-pointer' : ''
                    }`}
                  >
                    <span
                      className="absolute -left-[17px] top-5 h-3 w-3 rounded-full ring-4"
                      style={{
                        backgroundColor: 'var(--text-secondary)',
                        boxShadow: '0 0 0 4px var(--surface)',
                      }}
                    />
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setStandaloneCollapsed((v) => !v);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setStandaloneCollapsed((v) => !v);
                        }
                      }}
                      className="flex w-full cursor-pointer select-none items-center justify-between text-xs font-semibold"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {standaloneCollapsed ? (
                          <CaretRight weight="bold" className="h-3.5 w-3.5 opacity-65" />
                        ) : (
                          <CaretDown weight="bold" className="h-3.5 w-3.5 opacity-65" />
                        )}
                        <span>独立过程随记（{filteredStandaloneNotes.length} 条）</span>
                      </span>
                      <span className="text-[11px] font-normal" style={{ color: 'var(--text-secondary)' }}>
                        {standaloneCollapsed ? '点击任意处展开' : '点击顶栏折叠'}
                      </span>
                    </div>

                    {!standaloneCollapsed && (
                      <div
                        className="mt-3 flex flex-col gap-2 border-l-2 pl-3"
                        style={{ borderColor: 'var(--border-strong)' }}
                      >
                        {filteredStandaloneNotes.map((note) => (
                          <div
                            key={note.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => setViewingEntryId(note.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setViewingEntryId(note.id);
                              }
                            }}
                            className="pressable cursor-pointer rounded-xl border p-3 text-left"
                            style={{
                              backgroundColor: 'var(--surface-card)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span
                                className="rounded-md px-2 py-0.5 font-medium"
                                style={{
                                  backgroundColor: 'var(--surface-subtle)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {note.progressLabel ? `随记 · ${note.progressLabel}` : '过程随记'}
                              </span>
                              <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                {note.occurredOn}
                              </span>
                            </div>
                            {note.title && (
                              <div className="mt-1.5 text-xs font-semibold">{note.title}</div>
                            )}
                            <p
                              className="mt-1 line-clamp-2 text-xs leading-relaxed"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {note.contentPlain || '（无正文）'}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 双向关联 */}
          <section className="elevated-card mt-6 rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <LinkSimple weight="duotone" className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                <span>相关联条目</span>
              </div>
              <button
                type="button"
                onClick={() => setShowLinkPicker((v) => !v)}
                className="pressable inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-medium"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
              >
                <Plus weight="bold" className="h-3.5 w-3.5" />
                关联
              </button>
            </div>

            {showLinkPicker && (
              <div
                className="mt-3 flex flex-wrap gap-1.5 rounded-2xl p-3"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
              >
                {linkCandidates.length === 0 ? (
                  <span className="text-xs opacity-70">暂无其他条目</span>
                ) : (
                  linkCandidates.slice(0, 12).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={async () => {
                        await repo.addManualLink(itemId, c.id);
                        setShowLinkPicker(false);
                        await invalidateAll();
                      }}
                      className="pressable rounded-xl px-2.5 py-1 text-xs font-medium"
                      style={{ backgroundColor: 'var(--surface-card)', color: 'var(--accent)' }}
                    >
                      + {c.title}
                    </button>
                  ))
                )}
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {links.length === 0 ? (
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  暂无关联，正文内输入 [[ 可快捷引用
                </span>
              ) : (
                links.map((lk) => (
                  <div
                    key={`${lk.id}-${lk.direction}`}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                  >
                    <button
                      type="button"
                      onClick={() => openItemDetail(lk.otherItemId)}
                      className="font-medium"
                      style={{ color: 'var(--accent)' }}
                    >
                      {lk.otherTitle}
                    </button>
                    <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      {lk.linkSource === 'inline' ? '引用' : '手动'}
                    </span>
                    {lk.linkSource === 'manual' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await repo.removeManualLink(itemId, lk.otherItemId);
                          await invalidateAll();
                        }}
                        title="移除"
                      >
                        <X className="h-3 w-3 opacity-60" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {showEditItem && (
        <ItemFormModal
          category={category}
          initialItem={item}
          onClose={() => setShowEditItem(false)}
          onSaved={async () => {
            await invalidateAll();
            setShowEditItem(false);
          }}
          onJumpExisting={(existingId) => {
            setShowEditItem(false);
            openItemDetail(existingId);
          }}
        />
      )}

      {viewingEntry && (
        <EntryDetailModal
          entry={viewingEntry}
          itemTitle={item.title}
          category={category}
          parentRound={
            viewingEntry.entryType === 'progress_note'
              ? parentRoundByNoteId.get(viewingEntry.id) ?? null
              : null
          }
          childNotes={
            viewingEntry.entryType === 'full_round'
              ? notesByRoundId.get(viewingEntry.id) ?? []
              : []
          }
          existingItemsById={existingItemsById}
          onClose={() => setViewingEntryId(null)}
          onEdit={(target) => {
            setViewingEntryId(null);
            setEntryModalState({
              open: true,
              entry: target,
              defaultType: target.entryType,
              defaultParentEntryId:
                target.parentEntryId ?? parentRoundByNoteId.get(target.id)?.id ?? null,
            });
          }}
          onDelete={
            isLogMode
              ? undefined
              : (entryId) => {
                  setViewingEntryId(null);
                  deleteEntryMutation.mutate(entryId);
                }
          }
          onShare={(target) => setShareModalState({ entry: target })}
          onExportMd={(target) => handleExportEntryMarkdown(target)}
          onExportPdf={(target) => handleExportEntryPdf(target)}
          onExportHtml={(target) => handleExportEntryHtml(target)}
          onOpenEntry={(target) => setViewingEntryId(target.id)}
          onAddChildNote={
            isLogMode
              ? undefined
              : (round) => {
                  setViewingEntryId(null);
                  setEntryModalState({
                    open: true,
                    entry: null,
                    defaultType: 'progress_note',
                    defaultParentEntryId: round.id,
                  });
                }
          }
          onOpenLinkedItem={openItemDetail}
        />
      )}

      {entryModalState.open && (
        <EntryFormModal
          key={
            entryModalState.entry?.id ??
            `new-${entryModalState.defaultType}-${entryModalState.defaultParentEntryId ?? 'none'}`
          }
          category={category}
          itemTitle={item.title}
          initialEntry={entryModalState.entry}
          defaultEntryType={entryModalState.defaultType}
          defaultParentEntryId={entryModalState.defaultParentEntryId ?? null}
          availableRounds={fullRounds}
          ongoingRound={ongoingRound}
          linkCandidates={linkCandidates}
          submitting={saveEntryMutation.isPending}
          onClose={() =>
            setEntryModalState({
              open: false,
              entry: null,
              defaultType: 'full_round',
              defaultParentEntryId: null,
            })
          }
          onSwitchToFinishOngoing={(round) =>
            setEntryModalState({
              open: true,
              entry: round,
              defaultType: 'full_round',
              defaultParentEntryId: null,
            })
          }
          onSubmit={async (payload) => {
            await saveEntryMutation.mutateAsync(payload);
          }}
        />
      )}

      {shareModalState && (
        <ShareCardModal
          itemTitle={item.title}
          categoryName={category.name}
          defaultTemplate={shareModalState.defaultTemplate}
          creatorText={
            item.creators[0]
              ? `${item.creators[0].role ? `${item.creators[0].role} · ` : ''}${item.creators[0].name}`
              : null
          }
          releaseYear={item.releaseYear}
          serialCode={`${item.releaseYear ?? item.createdAt.slice(0, 4)}-${item.id
            .replace(/[^a-zA-Z0-9]/g, '')
            .slice(-4)
            .toUpperCase()}`}
          roundRows={fullRounds.slice(0, 3).map((r) => ({
            roundLabel: `第 ${r.roundNumber ?? '?'} 次`,
            dateRange:
              r.endedOn && r.endedOn !== r.occurredOn
                ? `${r.occurredOn} ~ ${r.endedOn}`
                : r.endedOn
                  ? r.occurredOn
                  : `${r.occurredOn} ~ 进行中`,
            ratingText: r.rating !== null ? r.rating.toFixed(1) : '--',
            statusText: r.endedOn ? '已归还' : '借阅中',
          }))}
          dateText={
            shareModalState.entry?.occurredOn ??
            shareModalState.customPayload?.dateText ??
            item.createdAt.slice(0, 10)
          }
          rating={
            shareModalState.entry
              ? shareModalState.entry.rating
              : (shareModalState.customPayload?.rating ?? null)
          }
          roundLabel={
            shareModalState.entry
              ? shareModalState.entry.entryType === 'full_round'
                ? `第 ${shareModalState.entry.roundNumber ?? '?'} 次品鉴`
                : shareModalState.entry.entryType === 'progress_note'
                  ? '过程随记'
                  : '日志'
              : (shareModalState.customPayload?.roundLabel ?? '藏品存根')
          }
          bodyText={
            shareModalState.entry?.contentPlain ??
            shareModalState.customPayload?.bodyText ??
            ''
          }
          onClose={() => setShareModalState(null)}
        />
      )}

      <CompletionCelebration payload={celebration} onDone={() => setCelebration(null)} />
    </div>
  );
}
