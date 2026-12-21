import type {
  ActivityHeatmapPoint,
  BackupManifest,
  BackupResult,
  CalendarRecord,
  Category,
  CompressionMode,
  CoverWallItem,
  CreateCategoryInput,
  CreateEntryInput,
  CreateItemInput,
  CreateLogRecordInput,
  DedupCandidate,
  Entry,
  ImportBackupSummary,
  Item,
  ItemLinkView,
  ItemQuery,
  ItemStatus,
  ItemSummary,
  LogRecordResult,
  MediaAsset,
  MonthlyReport,
  OrphanCleanupResult,
  PageImageExtractionResult,
  PluginSummary,
  ProviderSearchBatch,
  SearchHit,
  Tag,
  UpdateCategoryInput,
  UpdateEntryInput,
  UpdateItemInput,
} from '@/types/domain';
import type { ARecordRepository } from './repository';
import {
  BUILTIN_DECLARATIVE_PLUGINS,
  manifestToSummary,
  runBrowserPageCoverExtract,
  runBrowserPluginSearch,
  type DeclarativePluginManifest,
} from './pluginEngine';

const nowIso = () => new Date().toISOString();

const normalizeTitle = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');

const stripMd = (md: string) =>
  md
    .replace(/\[\[arecord:[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/==\[(?:yellow|green|blue|pink|purple)\]/g, '')
    .replace(/==/g, '')
    .replace(/[#*_`>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const extractInlineLinks = (md: string): string[] => {
  const ids = new Set<string>();
  const re = /\[\[arecord:([^|\]]+)\|[^\]]+\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    const id = m[1].trim();
    if (id) ids.add(id);
  }
  return Array.from(ids);
};

const roundRating = (r: number | null | undefined): number | null => {
  if (r === null || r === undefined) return null;
  if (!Number.isFinite(r) || r < 0 || r > 10) {
    throw new Error('评分必须在 0.0 到 10.0 之间');
  }
  return Math.round(r * 10) / 10;
};

const SEED_CATEGORIES: Category[] = [
  {
    id: 'cat-movie',
    name: '电影',
    slug: 'movie',
    icon: 'film',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '2:3',
    sortOrder: 1,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-tv',
    name: '剧集',
    slug: 'tv',
    icon: 'clapperboard',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '2:3',
    sortOrder: 2,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-anime',
    name: '动画',
    slug: 'anime',
    icon: 'tv',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '2:3',
    sortOrder: 3,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-comic',
    name: '漫画',
    slug: 'comic',
    icon: 'book-open',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '2:3',
    sortOrder: 4,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-book',
    name: '书籍',
    slug: 'book',
    icon: 'book',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '2:3',
    sortOrder: 5,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-music',
    name: '音乐',
    slug: 'music',
    icon: 'disc-3',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '1:1',
    sortOrder: 6,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-game',
    name: '游戏',
    slug: 'game',
    icon: 'gamepad-2',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '3:4',
    sortOrder: 7,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-performance',
    name: '演出',
    slug: 'performance',
    icon: 'theater',
    isBuiltin: true,
    recordMode: 'archive',
    enableRating: true,
    enableCount: true,
    enableMetadata: true,
    defaultView: 'grid',
    coverAspectRatio: '2:3',
    sortOrder: 8,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-daily',
    name: '日常',
    slug: 'daily',
    icon: 'notebook-pen',
    isBuiltin: false,
    recordMode: 'log',
    enableRating: false,
    enableCount: false,
    enableMetadata: false,
    defaultView: 'list',
    coverAspectRatio: '1:1',
    sortOrder: 9,
    isHidden: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const SEED_ITEMS: Item[] = [
  {
    id: 'item-demo-1',
    categoryId: 'cat-movie',
    title: '千与千寻',
    originalTitle: '千と千尋の神隠し',
    sortKey: 'qian yu qian xun',
    status: 'completed',
    coverAssetId: null,
    coverUrl:
      'https://neodb.social/m/movie/2021/09/144ed58222-783e-4bf5-9563-399c6f0c2b3d.jpg',
    synopsis: '少女千寻意外闯入神明世界，在汤屋中成长并找回自我的旅程。',
    releaseDate: '2001-07-20',
    releaseYear: 2001,
    creators: [{ role: '导演', name: '宫崎骏' }],
    extraMetadata: {},
    providerId: 'builtin.neodb',
    providerName: 'NeoDB 开放书影音库',
    externalId: '1tinbILMzwlY1GWoo89qfL',
    sourceUrl: 'https://neodb.social/movie/1tinbILMzwlY1GWoo89qfL',
    completedCount: 2,
    latestRating: 9.6,
    maxRating: 9.6,
    avgRating: 9.2,
    lastOccurredOn: '2026-12-08',
    createdAt: '2021-05-01T10:00:00Z',
    updatedAt: '2026-12-08T21:30:00Z',
  },
  {
    id: 'item-demo-2',
    categoryId: 'cat-movie',
    title: '星际穿越',
    originalTitle: 'Interstellar',
    sortKey: 'xing ji chuan yue',
    status: 'wishlist',
    coverAssetId: null,
    coverUrl:
      'https://neodb.social/m/item/movie/2026/10/17/6dbc13d0-2074-4c3a-a495-d7a66e8d1b2e.jpeg',
    synopsis: '跨越虫洞与时间维度的探索与羁绊。',
    releaseDate: '2014-11-07',
    releaseYear: 2014,
    creators: [{ role: '导演', name: '克里斯托弗·诺兰' }],
    extraMetadata: {},
    providerId: 'builtin.neodb',
    providerName: 'NeoDB 开放书影音库',
    externalId: '2vE4NFmmigU2ofsivNOdcG',
    sourceUrl: 'https://neodb.social/movie/2vE4NFmmigU2ofsivNOdcG',
    completedCount: 0,
    latestRating: null,
    maxRating: null,
    avgRating: null,
    lastOccurredOn: null,
    createdAt: '2026-12-02T09:00:00Z',
    updatedAt: '2026-12-02T09:00:00Z',
  },
  {
    id: 'item-demo-3',
    categoryId: 'cat-daily',
    title: '冬日傍晚河岸骑行 24km',
    originalTitle: null,
    sortKey: 'dong ri bang wan',
    status: 'completed',
    coverAssetId: null,
    coverUrl: null,
    synopsis: '逆风有点冷，但夕阳落到水面上的颜色非常通透，回程喝了杯热美式。',
    releaseDate: null,
    releaseYear: null,
    creators: [],
    extraMetadata: { distanceKm: 24 },
    providerId: null,
    providerName: null,
    externalId: null,
    sourceUrl: null,
    completedCount: 0,
    latestRating: null,
    maxRating: null,
    avgRating: null,
    lastOccurredOn: '2026-12-10',
    createdAt: '2026-12-10T18:00:00Z',
    updatedAt: '2026-12-10T18:00:00Z',
  },
];

const SEED_ENTRIES: Entry[] = [
  {
    id: 'entry-demo-1',
    itemId: 'item-demo-1',
    parentEntryId: null,
    entryType: 'full_round',
    roundNumber: 1,
    title: '第一次在银幕重映看',
    contentMd: '小时候只觉得奇幻，长大后再看 ==[yellow]水上列车那一段== 居然看湿了眼眶。',
    contentPlain: '小时候只觉得奇幻，长大后再看 水上列车那一段 居然看湿了眼眶。',
    rating: 8.8,
    progressLabel: null,
    occurredOn: '2021-05-01',
    endedOn: '2021-05-01',
    datePrecision: 'day',
    createdAt: '2021-05-01T10:00:00Z',
    updatedAt: '2021-05-01T10:00:00Z',
  },
  {
    id: 'entry-demo-2',
    itemId: 'item-demo-1',
    parentEntryId: null,
    entryType: 'full_round',
    roundNumber: 2,
    title: '工作后的二刷',
    contentMd:
      '现在对 ==[green]「不要忘记自己的名字」== 有了完全不同的体会，顺便把 [[arecord:item-demo-2|星际穿越]] 也加入想看列表。',
    contentPlain: '现在对 「不要忘记自己的名字」 有了完全不同的体会，顺便把 星际穿越 也加入想看列表。',
    rating: 9.6,
    progressLabel: null,
    occurredOn: '2026-12-08',
    endedOn: '2026-12-08',
    datePrecision: 'day',
    createdAt: '2026-12-08T21:30:00Z',
    updatedAt: '2026-12-08T21:30:00Z',
  },
  {
    id: 'entry-demo-2-note-1',
    itemId: 'item-demo-1',
    parentEntryId: 'entry-demo-2',
    entryType: 'progress_note',
    roundNumber: null,
    title: '海上列车片段',
    contentMd: '配乐《第六车站》响起时，窗外无声掠过的剪影依然是影史最温柔的几分钟。',
    contentPlain: '配乐《第六车站》响起时，窗外无声掠过的剪影依然是影史最温柔的几分钟。',
    rating: null,
    progressLabel: '01:28:00',
    occurredOn: '2026-12-08',
    endedOn: null,
    datePrecision: 'day',
    createdAt: '2026-12-08T20:45:00Z',
    updatedAt: '2026-12-08T20:45:00Z',
  },
  {
    id: 'entry-demo-3',
    itemId: 'item-demo-3',
    parentEntryId: null,
    entryType: 'log_entry',
    roundNumber: null,
    title: '冬日傍晚河岸骑行 24km',
    contentMd: '逆风有点冷，但 ==[blue]夕阳落到水面上的颜色非常通透== ，回程喝了杯热美式。',
    contentPlain: '逆风有点冷，但 夕阳落到水面上的颜色非常通透 ，回程喝了杯热美式。',
    rating: null,
    progressLabel: null,
    occurredOn: '2026-12-10',
    endedOn: null,
    datePrecision: 'day',
    createdAt: '2026-12-10T18:00:00Z',
    updatedAt: '2026-12-10T18:00:00Z',
  },
];

const SEED_TAGS: Tag[] = [
  { id: 'tag-1', name: '治愈', colorToken: 'green', createdAt: '2026-01-01T00:00:00Z' },
  { id: 'tag-2', name: '科幻', colorToken: 'blue', createdAt: '2026-01-01T00:00:00Z' },
  { id: 'tag-3', name: '骑行', colorToken: 'yellow', createdAt: '2026-01-01T00:00:00Z' },
  { id: 'tag-4', name: '经典', colorToken: 'purple', createdAt: '2026-01-01T00:00:00Z' },
];

const SEED_PLUGIN_RECORDS: {
  manifest: DeclarativePluginManifest;
  isBuiltin: boolean;
  enabled: boolean;
}[] = BUILTIN_DECLARATIVE_PLUGINS.map(({ manifest, defaultEnabled }) => ({
  manifest,
  isBuiltin: manifest.id.startsWith('builtin.'),
  enabled: defaultEnabled,
}));

interface LinkRow {
  id: string;
  sourceItemId: string;
  sourceEntryId: string | null;
  targetItemId: string;
  linkSource: 'inline' | 'manual';
}

export class MockRepository implements ARecordRepository {
  private categories: Category[] = structuredClone(SEED_CATEGORIES);
  private items: Item[] = structuredClone(SEED_ITEMS);
  private entries: Entry[] = structuredClone(SEED_ENTRIES);
  private tags: Tag[] = structuredClone(SEED_TAGS);
  private itemTagMap = new Map<string, string[]>([
    ['item-demo-1', ['tag-1', 'tag-4']],
    ['item-demo-2', ['tag-2', 'tag-4']],
    ['item-demo-3', ['tag-3']],
  ]);
  private links: LinkRow[] = [
    {
      id: 'link-demo-1',
      sourceItemId: 'item-demo-1',
      sourceEntryId: 'entry-demo-2',
      targetItemId: 'item-demo-2',
      linkSource: 'inline',
    },
  ];
  private assets = new Map<string, MediaAsset>();
  private entryMediaMap = new Map<string, string[]>();
  private pluginRecords = structuredClone(SEED_PLUGIN_RECORDS);

  private recomputeAggregates(itemId: string) {
    const item = this.items.find((i) => i.id === itemId);
    if (!item) return;

    const itemEntries = this.entries.filter((e) => e.itemId === itemId);
    const fullRoundsAsc = itemEntries
      .filter((e) => e.entryType === 'full_round')
      .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt));

    for (const e of itemEntries) {
      if (e.entryType !== 'full_round') e.roundNumber = null;
    }
    fullRoundsAsc.forEach((r, idx) => {
      r.roundNumber = idx + 1;
    });

    const rateableDesc = itemEntries
      .filter((e) => (e.entryType === 'full_round' || e.entryType === 'log_entry') && e.rating !== null)
      .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));

    item.completedCount = fullRoundsAsc.filter((r) => Boolean(r.endedOn)).length;
    item.latestRating = rateableDesc[0]?.rating ?? null;
    item.maxRating = rateableDesc.length ? Math.max(...rateableDesc.map((r) => r.rating!)) : null;
    item.avgRating = rateableDesc.length
      ? Math.round((rateableDesc.reduce((s, r) => s + r.rating!, 0) / rateableDesc.length) * 10) / 10
      : null;
    item.lastOccurredOn =
      [...itemEntries]
        .sort(
          (a, b) =>
            (b.endedOn ?? b.occurredOn).localeCompare(a.endedOn ?? a.occurredOn) ||
            b.createdAt.localeCompare(a.createdAt),
        )[0]
        ?.endedOn ??
      [...itemEntries]
        .sort(
          (a, b) =>
            (b.endedOn ?? b.occurredOn).localeCompare(a.endedOn ?? a.occurredOn) ||
            b.createdAt.localeCompare(a.createdAt),
        )[0]
        ?.occurredOn ??
      null;
    item.updatedAt = nowIso();
  }

  private validateFullRoundIntervals(
    itemId: string,
    excludeEntryId: string | null,
    start: string,
    end: string | null,
  ) {
    if (end && end < start) {
      throw new Error('结束日期不能早于开始日期');
    }
    const others = this.entries
      .filter((e) => e.itemId === itemId && e.entryType === 'full_round' && e.id !== excludeEntryId)
      .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt));

    for (let idx = 0; idx < others.length; idx += 1) {
      const ex = others[idx];
      const rn = ex.roundNumber ?? idx + 1;
      if (!ex.endedOn) {
        throw new Error(`第 ${rn} 次品鉴尚未结束，请先为其设置结束日期后再开启新一轮`);
      }
      if (!end) {
        if (ex.occurredOn > start) {
          throw new Error('进行中的轮次不能早于已记录的后续轮次，请先补填结束日期');
        }
        if (ex.endedOn > start) {
          throw new Error(`新轮次开始日期不能早于第 ${rn} 次品鉴的结束日期（${ex.endedOn}）`);
        }
      } else if (start < ex.endedOn && ex.occurredOn < end) {
        throw new Error(
          `日期区间与第 ${rn} 次品鉴（${ex.occurredOn} ~ ${ex.endedOn}）重叠，请在前一轮结束后再开启新一轮`,
        );
      }
    }
  }

  private syncInlineLinks(sourceItemId: string, sourceEntryId: string, contentMd: string) {
    this.links = this.links.filter(
      (l) => !(l.linkSource === 'inline' && l.sourceEntryId === sourceEntryId),
    );
    for (const targetId of extractInlineLinks(contentMd)) {
      if (targetId === sourceItemId) continue;
      if (!this.items.some((i) => i.id === targetId)) continue;
      this.links.push({
        id: `link-${crypto.randomUUID().slice(0, 8)}`,
        sourceItemId,
        sourceEntryId,
        targetItemId: targetId,
        linkSource: 'inline',
      });
    }
  }

  async listCategories(includeHidden = false): Promise<Category[]> {
    return this.categories
      .filter((c) => includeHidden || !c.isHidden)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({ ...c }));
  }

  async createCategory(input: CreateCategoryInput): Promise<Category> {
    const name = input.name.trim();
    if (!name) throw new Error('分类名称不能为空');
    const now = nowIso();
    const cat: Category = {
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      name,
      slug: null,
      icon: input.icon ?? 'folder',
      isBuiltin: false,
      recordMode: input.recordMode,
      enableRating: input.enableRating,
      enableCount: input.enableCount,
      enableMetadata: input.enableMetadata,
      defaultView: input.defaultView ?? (input.recordMode === 'log' ? 'list' : 'grid'),
      coverAspectRatio: input.coverAspectRatio ?? (input.recordMode === 'log' ? '1:1' : '2:3'),
      sortOrder: this.categories.length + 1,
      isHidden: false,
      createdAt: now,
      updatedAt: now,
    };
    this.categories.push(cat);
    return { ...cat };
  }

  async updateCategory(input: UpdateCategoryInput): Promise<Category> {
    const idx = this.categories.findIndex((c) => c.id === input.id);
    if (idx === -1) throw new Error('分类不存在');
    const existing = this.categories[idx];
    if (input.recordMode && input.recordMode !== existing.recordMode) {
      const hasItems = this.items.some((i) => i.categoryId === existing.id);
      const isUpgrade = existing.recordMode === 'log' && input.recordMode === 'archive';
      if (hasItems && !isUpgrade) {
        throw new Error('该分类下已有记录，不支持从档案模式降级为日志模式');
      }
    }
    const updated: Category = { ...existing, ...input, updatedAt: nowIso() };
    this.categories[idx] = updated;
    return { ...updated };
  }

  async deleteCategory(id: string): Promise<void> {
    const cat = this.categories.find((c) => c.id === id);
    if (!cat) throw new Error('分类不存在');
    if (cat.isBuiltin) throw new Error('内置分类不可删除，可在设置中隐藏');
    if (this.items.some((i) => i.categoryId === id)) {
      throw new Error('该分类下仍有记录，请先清理后再删除');
    }
    this.categories = this.categories.filter((c) => c.id !== id);
  }

  private hydrateItem(item: Item): Item {
    const cloned = structuredClone(item);
    cloned.tagIds = [...(this.itemTagMap.get(item.id) ?? [])];
    cloned.hasOngoingRound = this.entries.some(
      (e) => e.itemId === item.id && e.entryType === 'full_round' && !e.endedOn,
    );
    return cloned;
  }

  async getItem(id: string): Promise<Item> {
    const found = this.items.find((i) => i.id === id);
    if (!found) throw new Error('条目不存在');
    return this.hydrateItem(found);
  }

  async checkDuplicateItems(params: {
    categoryId: string;
    title: string;
    releaseYear?: number;
    providerId?: string;
    externalId?: string;
  }): Promise<DedupCandidate[]> {
    const norm = normalizeTitle(params.title);
    const out: DedupCandidate[] = [];

    if (params.providerId && params.externalId) {
      for (const i of this.items) {
        if (
          i.categoryId === params.categoryId &&
          i.providerId === params.providerId &&
          i.externalId === params.externalId
        ) {
          out.push({
            itemId: i.id,
            title: i.title,
            releaseYear: i.releaseYear,
            completedCount: i.completedCount,
            matchReason: 'external_id',
          });
        }
      }
    }

    if (out.length === 0 && norm) {
      for (const i of this.items) {
        if (i.categoryId !== params.categoryId) continue;
        if (normalizeTitle(i.title) !== norm) continue;
        if (params.releaseYear && i.releaseYear && params.releaseYear !== i.releaseYear) continue;
        out.push({
          itemId: i.id,
          title: i.title,
          releaseYear: i.releaseYear,
          completedCount: i.completedCount,
          matchReason: 'title_year',
        });
      }
    }

    return out.slice(0, 5);
  }

  async listItems(query: ItemQuery): Promise<Item[]> {
    const cat = this.categories.find((c) => c.id === query.categoryId);
    const filtered = this.items.filter((i) => {
      if (i.categoryId !== query.categoryId) return false;
      if (query.status && i.status !== query.status) return false;
      if (query.tagId && !(this.itemTagMap.get(i.id) ?? []).includes(query.tagId)) return false;
      return true;
    });
    const dir = query.sortDir === 'asc' ? 1 : -1;

    return [...filtered]
      .sort((a, b) => {
        if (query.sortBy === 'alpha') return a.sortKey.localeCompare(b.sortKey) * dir;
        if (query.sortBy === 'count') return (a.completedCount - b.completedCount) * dir;
        if (query.sortBy === 'rating' && cat?.enableRating) {
          const pick = (item: Item) =>
            query.ratingMetric === 'max'
              ? item.maxRating
              : query.ratingMetric === 'avg'
                ? item.avgRating
                : item.latestRating;
          const ra = pick(a);
          const rb = pick(b);
          if (ra === null && rb === null) return 0;
          if (ra === null) return 1;
          if (rb === null) return -1;
          return (ra - rb) * dir;
        }
        const ta = a.lastOccurredOn ?? a.createdAt;
        const tb = b.lastOccurredOn ?? b.createdAt;
        return ta.localeCompare(tb) * dir;
      })
      .map((i) => this.hydrateItem(i));
  }

  async createItem(input: CreateItemInput): Promise<Item> {
    const title = input.title.trim();
    if (!title) throw new Error('标题不能为空');
    const now = nowIso();
    const item: Item = {
      id: `item-${crypto.randomUUID().slice(0, 8)}`,
      categoryId: input.categoryId,
      title,
      originalTitle: input.originalTitle?.trim() || null,
      sortKey: title.toLowerCase(),
      status: input.status ?? 'wishlist',
      coverAssetId: input.coverAssetId ?? null,
      coverUrl: input.coverUrl?.trim() || null,
      synopsis: input.synopsis?.trim() || null,
      releaseDate: input.releaseDate?.trim() || null,
      releaseYear: input.releaseYear ?? null,
      creators: input.creators ?? [],
      extraMetadata: input.extraMetadata ?? {},
      providerId: input.providerId ?? null,
      providerName: input.providerName?.trim() || null,
      externalId: input.externalId ?? null,
      sourceUrl: input.sourceUrl?.trim() || null,
      completedCount: 0,
      latestRating: null,
      maxRating: null,
      avgRating: null,
      lastOccurredOn: null,
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(item);
    return this.hydrateItem(item);
  }

  async updateItem(input: UpdateItemInput): Promise<Item> {
    const item = this.items.find((i) => i.id === input.id);
    if (!item) throw new Error('条目不存在');
    const title = input.title.trim();
    if (!title) throw new Error('标题不能为空');
    item.title = title;
    item.originalTitle = input.originalTitle?.trim() || null;
    item.sortKey = title.toLowerCase();
    item.status = input.status;
    if (input.coverUrl !== undefined) item.coverUrl = input.coverUrl?.trim() || null;
    item.synopsis = input.synopsis?.trim() || null;
    item.releaseDate = input.releaseDate?.trim() || null;
    item.releaseYear = input.releaseYear ?? null;
    if (input.creators) item.creators = input.creators;
    if (input.extraMetadata) item.extraMetadata = input.extraMetadata;
    if (input.providerName !== undefined) item.providerName = input.providerName?.trim() || null;
    if (input.sourceUrl !== undefined) item.sourceUrl = input.sourceUrl?.trim() || null;
    item.updatedAt = nowIso();
    return this.hydrateItem(item);
  }

  async updateItemStatus(id: string, status: ItemStatus): Promise<Item> {
    const item = this.items.find((i) => i.id === id);
    if (!item) throw new Error('条目不存在');
    item.status = status;
    item.updatedAt = nowIso();
    return this.hydrateItem(item);
  }

  async deleteItem(id: string): Promise<void> {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('条目不存在');
    this.items.splice(idx, 1);
    this.entries = this.entries.filter((e) => e.itemId !== id);
    this.itemTagMap.delete(id);
    this.links = this.links.filter((l) => l.sourceItemId !== id && l.targetItemId !== id);
  }

  async listEntries(itemId: string): Promise<Entry[]> {
    return this.entries
      .filter((e) => e.itemId === itemId)
      .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt))
      .map((e) => ({ ...e }));
  }

  async createEntry(input: CreateEntryInput): Promise<Entry> {
    const start = input.occurredOn.trim();
    if (!start) throw new Error('发生日期不能为空');
    const endedOn =
      input.entryType === 'full_round' ? input.endedOn?.trim() || null : null;
    if (input.entryType === 'full_round') {
      this.validateFullRoundIntervals(input.itemId, null, start, endedOn);
    }
    const parentEntryId =
      input.entryType === 'progress_note' ? input.parentEntryId?.trim() || null : null;
    if (parentEntryId) {
      const parent = this.entries.find((e) => e.id === parentEntryId);
      if (!parent || parent.itemId !== input.itemId || parent.entryType !== 'full_round') {
        throw new Error('过程随记只能归属同一条目下的完整轮次');
      }
    }
    const now = nowIso();
    const entry: Entry = {
      id: `entry-${crypto.randomUUID().slice(0, 8)}`,
      itemId: input.itemId,
      parentEntryId,
      entryType: input.entryType,
      roundNumber: null,
      title: input.title?.trim() || null,
      contentMd: input.contentMd,
      contentPlain: stripMd(input.contentMd),
      rating: roundRating(input.rating),
      progressLabel: input.progressLabel?.trim() || null,
      occurredOn: start,
      endedOn,
      datePrecision: input.datePrecision ?? 'day',
      createdAt: now,
      updatedAt: now,
    };
    this.entries.push(entry);
    this.syncInlineLinks(input.itemId, entry.id, entry.contentMd);
    this.recomputeAggregates(input.itemId);
    return { ...entry };
  }

  async updateEntry(input: UpdateEntryInput): Promise<Entry> {
    const entry = this.entries.find((e) => e.id === input.id);
    if (!entry) throw new Error('记录不存在');
    const start = input.occurredOn.trim();
    if (!start) throw new Error('发生日期不能为空');
    const endedOn =
      input.entryType === 'full_round' ? input.endedOn?.trim() || null : null;
    if (input.entryType === 'full_round') {
      this.validateFullRoundIntervals(entry.itemId, entry.id, start, endedOn);
    }
    const parentEntryId =
      input.entryType === 'progress_note' ? input.parentEntryId?.trim() || null : null;
    if (parentEntryId) {
      if (parentEntryId === entry.id) throw new Error('记录不能归属自身');
      const parent = this.entries.find((e) => e.id === parentEntryId);
      if (!parent || parent.itemId !== entry.itemId || parent.entryType !== 'full_round') {
        throw new Error('过程随记只能归属同一条目下的完整轮次');
      }
    }
    entry.parentEntryId = parentEntryId;
    entry.entryType = input.entryType;
    entry.title = input.title?.trim() || null;
    entry.contentMd = input.contentMd;
    entry.contentPlain = stripMd(input.contentMd);
    entry.rating = roundRating(input.rating);
    entry.progressLabel = input.progressLabel?.trim() || null;
    entry.occurredOn = start;
    entry.endedOn = endedOn;
    entry.datePrecision = input.datePrecision;
    entry.updatedAt = nowIso();

    if (entry.entryType === 'log_entry' && entry.title) {
      const item = this.items.find((i) => i.id === entry.itemId);
      if (item) {
        item.title = entry.title;
        item.sortKey = entry.title.toLowerCase();
        item.synopsis = entry.contentPlain;
      }
    }

    this.syncInlineLinks(entry.itemId, entry.id, entry.contentMd);
    this.recomputeAggregates(entry.itemId);
    return { ...entry };
  }

  async deleteEntry(id: string): Promise<void> {
    const idx = this.entries.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('记录不存在');
    const itemId = this.entries[idx].itemId;
    for (const e of this.entries) {
      if (e.parentEntryId === id) {
        e.parentEntryId = null;
      }
    }
    this.entries.splice(idx, 1);
    this.links = this.links.filter((l) => l.sourceEntryId !== id);
    this.recomputeAggregates(itemId);
  }

  async createLogRecord(input: CreateLogRecordInput): Promise<LogRecordResult> {
    const title = input.title.trim();
    if (!title) throw new Error('日志标题不能为空');
    const item = await this.createItem({
      categoryId: input.categoryId,
      title,
      status: 'completed',
      synopsis: stripMd(input.contentMd),
    });
    const entry = await this.createEntry({
      itemId: item.id,
      entryType: 'log_entry',
      title,
      contentMd: input.contentMd,
      rating: input.rating,
      occurredOn: input.occurredOn,
      datePrecision: input.datePrecision ?? 'day',
    });
    const refreshed = await this.getItem(item.id);
    return { item: refreshed, entry };
  }

  async importImageBase64(dataBase64: string, compressionMode: CompressionMode): Promise<MediaAsset> {
    const hashKey = `${compressionMode}:${dataBase64.slice(0, 64)}:${dataBase64.length}`;
    for (const a of this.assets.values()) {
      if (a.sha256 === hashKey) return { ...a };
    }
    const id = `asset-${crypto.randomUUID().slice(0, 8)}`;
    const asset: MediaAsset = {
      id,
      sha256: hashKey,
      mimeType: 'image/png',
      compressionMode,
      filePath: `originals/${id}.png`,
      thumbPath: `thumbs/${id}.png`,
      previewUrl: dataBase64,
      width: null,
      height: null,
      sizeBytes: Math.round((dataBase64.length * 3) / 4),
      refCount: 0,
      createdAt: nowIso(),
    };
    this.assets.set(id, asset);
    return { ...asset };
  }

  async setItemCover(itemId: string, assetId: string | null): Promise<void> {
    const item = this.items.find((i) => i.id === itemId);
    if (!item) throw new Error('条目不存在');
    if (item.coverAssetId) {
      const old = this.assets.get(item.coverAssetId);
      if (old) old.refCount = Math.max(0, old.refCount - 1);
    }
    if (assetId) {
      const next = this.assets.get(assetId);
      if (next) next.refCount += 1;
    }
    item.coverAssetId = assetId;
  }

  async syncEntryMedia(entryId: string, assetIds: string[]): Promise<void> {
    const prev = this.entryMediaMap.get(entryId) ?? [];
    for (const oldId of prev) {
      const a = this.assets.get(oldId);
      if (a) a.refCount = Math.max(0, a.refCount - 1);
    }
    this.entryMediaMap.set(entryId, [...assetIds]);
    for (const aid of assetIds) {
      const a = this.assets.get(aid);
      if (a) a.refCount += 1;
    }
  }

  async listEntryMedia(entryId: string): Promise<MediaAsset[]> {
    const ids = this.entryMediaMap.get(entryId) ?? [];
    return ids.map((id) => this.assets.get(id)).filter((a): a is MediaAsset => Boolean(a));
  }

  async getMediaAsset(assetId: string): Promise<MediaAsset> {
    const found = this.assets.get(assetId);
    if (!found) throw new Error('媒体资源不存在');
    return { ...found };
  }

  async cleanupOrphanMedia(): Promise<OrphanCleanupResult> {
    let removedCount = 0;
    let freedBytes = 0;
    for (const [id, asset] of this.assets.entries()) {
      if (asset.refCount === 0) {
        removedCount += 1;
        freedBytes += asset.sizeBytes;
        this.assets.delete(id);
      }
    }
    return { removedCount, freedBytes };
  }

  async listTags(): Promise<Tag[]> {
    return this.tags.map((t) => ({ ...t }));
  }

  async createTag(name: string, colorToken = 'neutral'): Promise<Tag> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('标签名不能为空');
    const existing = this.tags.find((t) => t.name === trimmed);
    if (existing) return { ...existing };
    const tag: Tag = {
      id: `tag-${crypto.randomUUID().slice(0, 8)}`,
      name: trimmed,
      colorToken,
      createdAt: nowIso(),
    };
    this.tags.push(tag);
    return { ...tag };
  }

  async deleteTag(id: string): Promise<void> {
    this.tags = this.tags.filter((t) => t.id !== id);
    for (const [itemId, ids] of this.itemTagMap.entries()) {
      this.itemTagMap.set(
        itemId,
        ids.filter((tid) => tid !== id),
      );
    }
  }

  async listItemTags(itemId: string): Promise<Tag[]> {
    const ids = new Set(this.itemTagMap.get(itemId) ?? []);
    return this.tags.filter((t) => ids.has(t.id)).map((t) => ({ ...t }));
  }

  async setItemTags(itemId: string, tagIds: string[]): Promise<void> {
    this.itemTagMap.set(itemId, [...new Set(tagIds)]);
  }

  async globalSearch(query: string, limit = 40): Promise<SearchHit[]> {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return [];
    const scored: { score: number; hit: SearchHit }[] = [];

    for (const i of this.items) {
      const titleL = i.title.toLowerCase();
      const origL = (i.originalTitle ?? '').toLowerCase();
      const pyCompact = i.sortKey.replace(/\s+/g, '');
      const creatorsJoined = i.creators.map((c) => c.name).join(' / ');
      const creatorsL = creatorsJoined.toLowerCase();
      const itemTagIds = new Set(this.itemTagMap.get(i.id) ?? []);
      const tagsL = this.tags
        .filter((t) => itemTagIds.has(t.id))
        .map((t) => t.name.toLowerCase())
        .join(' ');
      // 仅匹配标题、原名、拼音、创作者/导演/制作方与标签，不匹配宽泛简介
      const allMatch = tokens.every(
        (t) =>
          titleL.includes(t) ||
          origL.includes(t) ||
          i.sortKey.includes(t) ||
          pyCompact.includes(t) ||
          creatorsL.includes(t) ||
          tagsL.includes(t),
      );
      if (allMatch) {
        let score = 10;
        if (tokens.length === 1 && titleL === tokens[0]) score += 100;
        else if (tokens.every((t) => titleL.includes(t) || origL.includes(t))) score += 55;
        else if (tokens.every((t) => creatorsL.includes(t))) score += 45;
        else if (tokens.every((t) => pyCompact.includes(t))) score += 35;
        scored.push({
          score,
          hit: {
            entityType: 'item',
            entityId: i.id,
            itemId: i.id,
            itemTitle: i.title,
            categoryId: i.categoryId,
            snippet: creatorsJoined
              ? `创作者：${creatorsJoined}`
              : i.originalTitle || i.title,
          },
        });
      }
    }

    for (const e of this.entries) {
      const item = this.items.find((i) => i.id === e.itemId);
      if (!item) continue;
      const combined = `${item.title.toLowerCase()} ${item.sortKey.replace(/\s+/g, '')} ${(e.title ?? '').toLowerCase()} ${e.contentPlain.toLowerCase()}`;
      if (
        tokens.every((t) => combined.includes(t)) &&
        tokens.some(
          (t) =>
            e.contentPlain.toLowerCase().includes(t) || (e.title ?? '').toLowerCase().includes(t),
        )
      ) {
        scored.push({
          score: 30,
          hit: {
            entityType: 'entry',
            entityId: e.id,
            itemId: item.id,
            itemTitle: item.title,
            categoryId: item.categoryId,
            snippet: (e.contentPlain || e.title || item.title).slice(0, 140),
          },
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.hit);
  }

  async listItemLinks(itemId: string): Promise<ItemLinkView[]> {
    const out: ItemLinkView[] = [];
    for (const l of this.links) {
      if (l.sourceItemId === itemId) {
        const other = this.items.find((i) => i.id === l.targetItemId);
        if (other) {
          out.push({
            id: l.id,
            otherItemId: other.id,
            otherTitle: other.title,
            otherCategoryId: other.categoryId,
            direction: 'outgoing',
            linkSource: l.linkSource,
          });
        }
      } else if (l.targetItemId === itemId) {
        const other = this.items.find((i) => i.id === l.sourceItemId);
        if (other) {
          out.push({
            id: l.id,
            otherItemId: other.id,
            otherTitle: other.title,
            otherCategoryId: other.categoryId,
            direction: 'incoming',
            linkSource: l.linkSource,
          });
        }
      }
    }
    return out;
  }

  async addManualLink(sourceItemId: string, targetItemId: string): Promise<void> {
    if (sourceItemId === targetItemId) throw new Error('不能关联自身');
    const exists = this.links.some(
      (l) =>
        l.linkSource === 'manual' &&
        ((l.sourceItemId === sourceItemId && l.targetItemId === targetItemId) ||
          (l.sourceItemId === targetItemId && l.targetItemId === sourceItemId)),
    );
    if (!exists) {
      this.links.push({
        id: `link-${crypto.randomUUID().slice(0, 8)}`,
        sourceItemId,
        sourceEntryId: null,
        targetItemId,
        linkSource: 'manual',
      });
    }
  }

  async removeManualLink(sourceItemId: string, targetItemId: string): Promise<void> {
    this.links = this.links.filter(
      (l) =>
        !(
          l.linkSource === 'manual' &&
          ((l.sourceItemId === sourceItemId && l.targetItemId === targetItemId) ||
            (l.sourceItemId === targetItemId && l.targetItemId === sourceItemId))
        ),
    );
  }

  async listAllItemSummaries(): Promise<ItemSummary[]> {
    return this.items.map((i) => ({ id: i.id, title: i.title, categoryId: i.categoryId }));
  }

  async listPlugins(): Promise<PluginSummary[]> {
    return this.pluginRecords.map((r) => manifestToSummary(r.manifest, r.isBuiltin, r.enabled));
  }

  async togglePlugin(id: string, enabled: boolean): Promise<void> {
    const p = this.pluginRecords.find((x) => x.manifest.id === id);
    if (p) p.enabled = enabled;
  }

  async importPluginManifest(manifestJson: string): Promise<PluginSummary> {
    const parsed = JSON.parse(manifestJson) as DeclarativePluginManifest;
    if (!parsed.id || !parsed.name || !parsed.allowedDomains?.length || !parsed.endpoints?.search?.url) {
      throw new Error('插件 JSON 缺少 id、name、allowedDomains 或 endpoints.search.url');
    }
    this.pluginRecords = [
      ...this.pluginRecords.filter((p) => p.manifest.id !== parsed.id),
      { manifest: parsed, isBuiltin: false, enabled: true },
    ];
    return manifestToSummary(parsed, false, true);
  }

  async searchMetadataPlugins(query: string, categorySlug?: string): Promise<ProviderSearchBatch[]> {
    const q = query.trim();
    if (!q) return [];
    const scope = categorySlug && categorySlug !== 'all' ? categorySlug : undefined;
    const activeManifests = this.pluginRecords
      .filter((r) => r.enabled)
      .map((r) => r.manifest)
      .filter(
        (m) =>
          !scope ||
          m.supportedCategories.length === 0 ||
          m.supportedCategories.includes(scope),
      );
    return runBrowserPluginSearch(activeManifests, q, scope);
  }

  async extractCoverFromPage(
    sourceUrl: string,
    preferPatterns?: string[],
    excludePatterns?: string[],
  ): Promise<PageImageExtractionResult> {
    return runBrowserPageCoverExtract(sourceUrl, preferPatterns, excludePatterns);
  }

  async getCalendarRecords(yearMonth: string): Promise<CalendarRecord[]> {
    return this.entries
      .filter((e) => e.datePrecision === 'day' && e.occurredOn.startsWith(`${yearMonth}-`))
      .map((e) => {
        const item = this.items.find((i) => i.id === e.itemId);
        return {
          entryId: e.id,
          itemId: e.itemId,
          itemTitle: item?.title ?? '未知条目',
          categoryId: item?.categoryId ?? '',
          entryType: e.entryType,
          rating: e.rating,
          occurredOn: e.occurredOn,
          excerpt: e.contentPlain.slice(0, 140),
          coverUrl: item?.coverUrl ?? null,
        };
      })
      .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  }

  async getRandomRediscovery(): Promise<CalendarRecord | null> {
    const candidates = this.entries.filter(
      (e) => e.contentPlain.trim().length > 0 || e.rating !== null,
    );
    if (!candidates.length) return null;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    const item = this.items.find((i) => i.id === picked.itemId);
    return {
      entryId: picked.id,
      itemId: picked.itemId,
      itemTitle: item?.title ?? '未知条目',
      categoryId: item?.categoryId ?? '',
      entryType: picked.entryType,
      rating: picked.rating,
      occurredOn: picked.occurredOn,
      excerpt: picked.contentPlain.slice(0, 180),
      coverUrl: item?.coverUrl ?? null,
    };
  }

  async getActivityHeatmap(startDate: string, endDate: string): Promise<ActivityHeatmapPoint[]> {
    const map = new Map<string, ActivityHeatmapPoint>();
    for (const e of this.entries) {
      if (e.datePrecision !== 'day') continue;
      if (e.occurredOn < startDate || e.occurredOn > endDate) continue;
      const item = this.items.find((i) => i.id === e.itemId);
      const categoryId = item?.categoryId ?? '';
      const key = `${e.occurredOn}|${categoryId}|${e.entryType}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          occurredOn: e.occurredOn,
          categoryId,
          entryType: e.entryType,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  }

  async getRecentCoverWall(months = 12): Promise<CoverWallItem[]> {
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - months);
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(
      2,
      '0',
    )}-${String(cutoff.getDate()).padStart(2, '0')}`;

    const latestByItem = new Map<string, string>();
    for (const e of this.entries) {
      if (e.occurredOn < cutoffStr) continue;
      const prev = latestByItem.get(e.itemId);
      if (!prev || e.occurredOn > prev) {
        latestByItem.set(e.itemId, e.occurredOn);
      }
    }

    const out: CoverWallItem[] = [];
    for (const [itemId, lastOccurredOn] of latestByItem.entries()) {
      const item = this.items.find((i) => i.id === itemId);
      if (!item || !item.coverUrl?.trim()) continue;
      out.push({
        itemId: item.id,
        title: item.title,
        categoryId: item.categoryId,
        coverUrl: item.coverUrl,
        lastOccurredOn,
        latestRating: item.latestRating,
        completedCount: item.completedCount,
      });
    }
    return out.sort((a, b) => b.lastOccurredOn.localeCompare(a.lastOccurredOn));
  }

  async getMonthlyReport(yearMonth: string): Promise<MonthlyReport> {
    const matched = this.entries.filter(
      (e) =>
        (e.entryType === 'full_round' || e.entryType === 'log_entry') &&
        (e.datePrecision === 'day' || e.datePrecision === 'month') &&
        e.occurredOn.startsWith(yearMonth),
    );
    const uniqueItems = new Set(matched.map((e) => e.itemId));
    const activeDays = new Set(
      matched.filter((e) => e.datePrecision === 'day').map((e) => e.occurredOn),
    );
    const rated = matched.filter((e) => {
      const item = this.items.find((i) => i.id === e.itemId);
      const cat = this.categories.find((c) => c.id === item?.categoryId);
      return cat?.enableRating && e.rating !== null;
    });
    const avg = rated.length
      ? Math.round((rated.reduce((s, e) => s + e.rating!, 0) / rated.length) * 10) / 10
      : null;

    const map = new Map<string, { name: string; records: number; items: Set<string> }>();
    for (const e of matched) {
      const item = this.items.find((i) => i.id === e.itemId);
      const cat = this.categories.find((c) => c.id === item?.categoryId);
      if (!cat) continue;
      const bucket = map.get(cat.id) ?? { name: cat.name, records: 0, items: new Set() };
      bucket.records += 1;
      bucket.items.add(e.itemId);
      map.set(cat.id, bucket);
    }

    return {
      yearMonth,
      totalRecords: matched.length,
      uniqueItems: uniqueItems.size,
      activeDays: activeDays.size,
      averageRating: avg,
      byCategory: Array.from(map.entries()).map(([categoryId, v]) => ({
        categoryId,
        categoryName: v.name,
        recordCount: v.records,
        uniqueItemCount: v.items.size,
      })),
    };
  }

  async getBackupDir(): Promise<string> {
    return '浏览器默认下载目录';
  }

  async createLocalBackup(customDir?: string): Promise<BackupResult> {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('T', '-')
      .slice(0, 15);
    const filename = `arecord-${stamp}.arecord.json`;
    const dirLabel = customDir?.trim() || '浏览器默认下载目录';
    return {
      filePath: `${dirLabel}/${filename}`,
      manifest: {
        schemaVersion: 2,
        appVersion: '0.1.0',
        createdAt: nowIso(),
        dbSha256: 'local-json-snapshot',
        assetCount: this.assets.size,
      },
    };
  }

  async restoreLocalBackup(_zipPath: string): Promise<BackupManifest> {
    throw new Error('浏览器预览模式请直接选择 .arecord.json / .json 备份文件恢复');
  }

  async exportBackupZipBase64(): Promise<{
    filename: string;
    dataBase64: string;
    manifest: BackupManifest;
  }> {
    throw new Error('浏览器预览模式不支持 SQLite ZIP 打包，请使用 JSON 备份导出');
  }

  async restoreBackupZipBase64(_dataBase64: string): Promise<BackupManifest> {
    throw new Error('浏览器预览模式请直接选择 .arecord.json / .json 备份文件恢复');
  }

  async importFullJson(jsonContent: string): Promise<ImportBackupSummary> {
    let parsed: {
      categories?: Category[];
      items?: Item[];
      entries?: Entry[];
      tags?: Tag[];
      itemTagMap?: Record<string, string[]>;
      itemTags?: { itemId: string; tagId: string }[];
      links?: LinkRow[];
      assets?: MediaAsset[];
    };
    try {
      parsed = JSON.parse(jsonContent) as typeof parsed;
    } catch {
      throw new Error('备份文件不是有效的 JSON 格式');
    }
    if (
      !Array.isArray(parsed.categories) ||
      !Array.isArray(parsed.items) ||
      !Array.isArray(parsed.entries)
    ) {
      throw new Error('备份文件缺少必需的 categories / items / entries 结构');
    }
    this.categories = structuredClone(parsed.categories);
    this.items = structuredClone(parsed.items);
    this.entries = structuredClone(parsed.entries).map((e) => ({
      ...e,
      parentEntryId: e.parentEntryId ?? null,
      endedOn: e.endedOn ?? null,
    }));
    if (Array.isArray(parsed.tags)) {
      this.tags = structuredClone(parsed.tags);
    }
    if (parsed.itemTagMap && typeof parsed.itemTagMap === 'object') {
      this.itemTagMap = new Map(Object.entries(parsed.itemTagMap));
    } else if (Array.isArray(parsed.itemTags)) {
      const nextMap = new Map<string, string[]>();
      for (const pair of parsed.itemTags) {
        if (!pair?.itemId || !pair?.tagId) continue;
        const arr = nextMap.get(pair.itemId) ?? [];
        if (!arr.includes(pair.tagId)) arr.push(pair.tagId);
        nextMap.set(pair.itemId, arr);
      }
      this.itemTagMap = nextMap;
    }
    if (Array.isArray(parsed.links)) {
      this.links = structuredClone(parsed.links);
    }
    if (Array.isArray(parsed.assets)) {
      this.assets = new Map(parsed.assets.map((a) => [a.id, structuredClone(a)]));
    }
    return {
      categoriesCount: this.categories.length,
      itemsCount: this.items.length,
      entriesCount: this.entries.length,
    };
  }

  async exportFullJson(): Promise<string> {
    return JSON.stringify(
      {
        schemaVersion: 4,
        exportedAt: nowIso(),
        categories: this.categories,
        items: this.items,
        entries: this.entries,
        tags: this.tags,
        itemTagMap: Object.fromEntries(this.itemTagMap.entries()),
        links: this.links,
        assets: Array.from(this.assets.values()),
      },
      null,
      2,
    );
  }
}
