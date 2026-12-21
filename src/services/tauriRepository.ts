import { invoke } from '@tauri-apps/api/core';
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
import type { ARecordRepository } from './repository';

export class TauriRepository implements ARecordRepository {
  listCategories(includeHidden = false): Promise<Category[]> {
    return invoke<Category[]>('list_categories', { includeHidden });
  }

  createCategory(input: CreateCategoryInput): Promise<Category> {
    return invoke<Category>('create_category', { input });
  }

  updateCategory(input: UpdateCategoryInput): Promise<Category> {
    return invoke<Category>('update_category', { input });
  }

  deleteCategory(id: string): Promise<void> {
    return invoke<void>('delete_category', { id });
  }

  getItem(id: string): Promise<Item> {
    return invoke<Item>('get_item', { id });
  }

  checkDuplicateItems(params: {
    categoryId: string;
    title: string;
    releaseYear?: number;
    providerId?: string;
    externalId?: string;
  }): Promise<DedupCandidate[]> {
    return invoke<DedupCandidate[]>('check_duplicate_items', params);
  }

  listItems(query: ItemQuery): Promise<Item[]> {
    return invoke<Item[]>('list_items', { query });
  }

  createItem(input: CreateItemInput): Promise<Item> {
    return invoke<Item>('create_item', { input });
  }

  updateItem(input: UpdateItemInput): Promise<Item> {
    return invoke<Item>('update_item', { input });
  }

  updateItemStatus(id: string, status: ItemStatus): Promise<Item> {
    return invoke<Item>('update_item_status', { id, status });
  }

  deleteItem(id: string): Promise<void> {
    return invoke<void>('delete_item', { id });
  }

  listEntries(itemId: string): Promise<Entry[]> {
    return invoke<Entry[]>('list_entries', { itemId });
  }

  createEntry(input: CreateEntryInput): Promise<Entry> {
    return invoke<Entry>('create_entry', { input });
  }

  updateEntry(input: UpdateEntryInput): Promise<Entry> {
    return invoke<Entry>('update_entry', { input });
  }

  deleteEntry(id: string): Promise<void> {
    return invoke<void>('delete_entry', { id });
  }

  createLogRecord(input: CreateLogRecordInput): Promise<LogRecordResult> {
    return invoke<LogRecordResult>('create_log_record', { input });
  }

  importImageBase64(dataBase64: string, compressionMode: CompressionMode): Promise<MediaAsset> {
    return invoke<MediaAsset>('import_image_base64', { dataBase64, compressionMode });
  }

  setItemCover(itemId: string, assetId: string | null): Promise<void> {
    return invoke<void>('set_item_cover', { itemId, assetId });
  }

  syncEntryMedia(entryId: string, assetIds: string[]): Promise<void> {
    return invoke<void>('sync_entry_media', { entryId, assetIds });
  }

  listEntryMedia(entryId: string): Promise<MediaAsset[]> {
    return invoke<MediaAsset[]>('list_entry_media', { entryId });
  }

  getMediaAsset(assetId: string): Promise<MediaAsset> {
    return invoke<MediaAsset>('get_media_asset', { assetId });
  }

  cleanupOrphanMedia(): Promise<OrphanCleanupResult> {
    return invoke<OrphanCleanupResult>('cleanup_orphan_media');
  }

  listTags(): Promise<Tag[]> {
    return invoke<Tag[]>('list_tags');
  }

  createTag(name: string, colorToken?: string): Promise<Tag> {
    return invoke<Tag>('create_tag', { name, colorToken });
  }

  deleteTag(id: string): Promise<void> {
    return invoke<void>('delete_tag', { id });
  }

  listItemTags(itemId: string): Promise<Tag[]> {
    return invoke<Tag[]>('list_item_tags', { itemId });
  }

  setItemTags(itemId: string, tagIds: string[]): Promise<void> {
    return invoke<void>('set_item_tags', { itemId, tagIds });
  }

  globalSearch(query: string, limit = 40): Promise<SearchHit[]> {
    return invoke<SearchHit[]>('global_search', { query, limit });
  }

  listItemLinks(itemId: string): Promise<ItemLinkView[]> {
    return invoke<ItemLinkView[]>('list_item_links', { itemId });
  }

  addManualLink(sourceItemId: string, targetItemId: string): Promise<void> {
    return invoke<void>('add_manual_link', { sourceItemId, targetItemId });
  }

  removeManualLink(sourceItemId: string, targetItemId: string): Promise<void> {
    return invoke<void>('remove_manual_link', { sourceItemId, targetItemId });
  }

  listAllItemSummaries(): Promise<ItemSummary[]> {
    return invoke<ItemSummary[]>('list_all_item_summaries');
  }

  listPlugins(): Promise<PluginSummary[]> {
    return invoke<PluginSummary[]>('list_plugins');
  }

  togglePlugin(id: string, enabled: boolean): Promise<void> {
    return invoke<void>('toggle_plugin', { id, enabled });
  }

  importPluginManifest(manifestJson: string): Promise<PluginSummary> {
    return invoke<PluginSummary>('import_plugin_manifest', { manifestJson });
  }

  searchMetadataPlugins(query: string, categorySlug?: string): Promise<ProviderSearchBatch[]> {
    return invoke<ProviderSearchBatch[]>('search_metadata_plugins', { query, categorySlug });
  }

  extractCoverFromPage(
    sourceUrl: string,
    preferPatterns?: string[],
    excludePatterns?: string[],
  ): Promise<PageImageExtractionResult> {
    return invoke<PageImageExtractionResult>('extract_cover_from_page', {
      sourceUrl,
      preferPatterns,
      excludePatterns,
    });
  }

  getCalendarRecords(yearMonth: string): Promise<CalendarRecord[]> {
    return invoke<CalendarRecord[]>('get_calendar_records', { yearMonth });
  }

  getRandomRediscovery(excludeRecentDays = 7): Promise<CalendarRecord | null> {
    return invoke<CalendarRecord | null>('get_random_rediscovery', { excludeRecentDays });
  }

  getMonthlyReport(yearMonth: string): Promise<MonthlyReport> {
    return invoke<MonthlyReport>('get_monthly_report', { yearMonth });
  }

  getActivityHeatmap(startDate: string, endDate: string): Promise<ActivityHeatmapPoint[]> {
    return invoke<ActivityHeatmapPoint[]>('get_activity_heatmap', { startDate, endDate });
  }

  getRecentCoverWall(months = 12): Promise<CoverWallItem[]> {
    return invoke<CoverWallItem[]>('get_recent_cover_wall', { months });
  }

  getBackupDir(): Promise<string> {
    return invoke<string>('get_backup_dir');
  }

  createLocalBackup(customDir?: string): Promise<BackupResult> {
    return invoke<BackupResult>('create_local_backup', {
      customDir: customDir?.trim() || null,
    });
  }

  restoreLocalBackup(zipPath: string): Promise<BackupManifest> {
    return invoke<BackupManifest>('restore_local_backup', { zipPath });
  }

  exportBackupZipBase64(): Promise<ExportedZipPayload> {
    return invoke<ExportedZipPayload>('export_backup_zip_base64');
  }

  restoreBackupZipBase64(dataBase64: string): Promise<BackupManifest> {
    return invoke<BackupManifest>('restore_backup_zip_base64', { dataBase64 });
  }

  importFullJson(jsonContent: string): Promise<ImportBackupSummary> {
    return invoke<ImportBackupSummary>('import_full_json', { jsonContent });
  }

  exportFullJson(): Promise<string> {
    return invoke<string>('export_full_json');
  }
}
