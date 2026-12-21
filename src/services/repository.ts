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
  ExportedZipPayload,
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
import { MockRepository } from './mockRepository';
import { TauriRepository } from './tauriRepository';

export interface ARecordRepository {
  listCategories(includeHidden?: boolean): Promise<Category[]>;
  createCategory(input: CreateCategoryInput): Promise<Category>;
  updateCategory(input: UpdateCategoryInput): Promise<Category>;
  deleteCategory(id: string): Promise<void>;

  getItem(id: string): Promise<Item>;
  checkDuplicateItems(params: {
    categoryId: string;
    title: string;
    releaseYear?: number;
    providerId?: string;
    externalId?: string;
  }): Promise<DedupCandidate[]>;
  listItems(query: ItemQuery): Promise<Item[]>;
  createItem(input: CreateItemInput): Promise<Item>;
  updateItem(input: UpdateItemInput): Promise<Item>;
  updateItemStatus(id: string, status: ItemStatus): Promise<Item>;
  deleteItem(id: string): Promise<void>;

  listEntries(itemId: string): Promise<Entry[]>;
  createEntry(input: CreateEntryInput): Promise<Entry>;
  updateEntry(input: UpdateEntryInput): Promise<Entry>;
  deleteEntry(id: string): Promise<void>;
  createLogRecord(input: CreateLogRecordInput): Promise<LogRecordResult>;

  importImageBase64(dataBase64: string, compressionMode: CompressionMode): Promise<MediaAsset>;
  setItemCover(itemId: string, assetId: string | null): Promise<void>;
  syncEntryMedia(entryId: string, assetIds: string[]): Promise<void>;
  listEntryMedia(entryId: string): Promise<MediaAsset[]>;
  getMediaAsset(assetId: string): Promise<MediaAsset>;
  cleanupOrphanMedia(): Promise<OrphanCleanupResult>;

  listTags(): Promise<Tag[]>;
  createTag(name: string, colorToken?: string): Promise<Tag>;
  deleteTag(id: string): Promise<void>;
  listItemTags(itemId: string): Promise<Tag[]>;
  setItemTags(itemId: string, tagIds: string[]): Promise<void>;
  globalSearch(query: string, limit?: number): Promise<SearchHit[]>;

  listItemLinks(itemId: string): Promise<ItemLinkView[]>;
  addManualLink(sourceItemId: string, targetItemId: string): Promise<void>;
  removeManualLink(sourceItemId: string, targetItemId: string): Promise<void>;
  listAllItemSummaries(): Promise<ItemSummary[]>;

  listPlugins(): Promise<PluginSummary[]>;
  togglePlugin(id: string, enabled: boolean): Promise<void>;
  importPluginManifest(manifestJson: string): Promise<PluginSummary>;
  searchMetadataPlugins(query: string, categorySlug?: string): Promise<ProviderSearchBatch[]>;
  extractCoverFromPage(
    sourceUrl: string,
    preferPatterns?: string[],
    excludePatterns?: string[],
  ): Promise<PageImageExtractionResult>;

  getCalendarRecords(yearMonth: string): Promise<CalendarRecord[]>;
  getRandomRediscovery(excludeRecentDays?: number): Promise<CalendarRecord | null>;
  getMonthlyReport(yearMonth: string): Promise<MonthlyReport>;
  getActivityHeatmap(startDate: string, endDate: string): Promise<ActivityHeatmapPoint[]>;
  getRecentCoverWall(months?: number): Promise<CoverWallItem[]>;

  getBackupDir(): Promise<string>;
  createLocalBackup(customDir?: string): Promise<BackupResult>;
  restoreLocalBackup(zipPath: string): Promise<BackupManifest>;
  exportBackupZipBase64(): Promise<ExportedZipPayload>;
  restoreBackupZipBase64(dataBase64: string): Promise<BackupManifest>;
  importFullJson(jsonContent: string): Promise<ImportBackupSummary>;
  exportFullJson(): Promise<string>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

let cachedRepo: ARecordRepository | null = null;

export function getRepository(): ARecordRepository {
  if (!cachedRepo) {
    cachedRepo = isTauriRuntime() ? new TauriRepository() : new MockRepository();
  }
  return cachedRepo;
}
