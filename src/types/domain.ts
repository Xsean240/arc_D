export type RecordMode = 'archive' | 'log';
export type ViewMode = 'grid' | 'list';
export type ItemStatus = 'wishlist' | 'in_progress' | 'completed' | 'on_hold' | 'dropped';
export type EntryType = 'full_round' | 'progress_note' | 'log_entry';
export type DatePrecision = 'day' | 'month' | 'year';
export type SortField = 'time' | 'alpha' | 'count' | 'rating';
export type RatingMetric = 'latest' | 'max' | 'avg';
export type SortDirection = 'asc' | 'desc';
export type SemanticHighlightToken = 'yellow' | 'green' | 'blue' | 'pink' | 'purple';
export type CompressionMode = 'lossless' | 'balanced';

export interface CreatorCredit {
  role: string;
  name: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string | null;
  icon: string;
  isBuiltin: boolean;
  recordMode: RecordMode;
  enableRating: boolean;
  enableCount: boolean;
  enableMetadata: boolean;
  defaultView: ViewMode;
  coverAspectRatio: string;
  sortOrder: number;
  isHidden: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCategoryInput {
  name: string;
  icon?: string;
  recordMode: RecordMode;
  enableRating: boolean;
  enableCount: boolean;
  enableMetadata: boolean;
  defaultView?: ViewMode;
  coverAspectRatio?: string;
}

export interface UpdateCategoryInput {
  id: string;
  name?: string;
  icon?: string;
  recordMode?: RecordMode;
  enableRating?: boolean;
  enableCount?: boolean;
  enableMetadata?: boolean;
  defaultView?: ViewMode;
  coverAspectRatio?: string;
  isHidden?: boolean;
}

export interface Item {
  id: string;
  categoryId: string;
  title: string;
  originalTitle: string | null;
  sortKey: string;
  status: ItemStatus;
  coverAssetId: string | null;
  coverUrl: string | null;
  synopsis: string | null;
  releaseDate: string | null;
  releaseYear: number | null;
  creators: CreatorCredit[];
  extraMetadata: Record<string, unknown>;
  providerId: string | null;
  providerName: string | null;
  externalId: string | null;
  sourceUrl: string | null;
  completedCount: number;
  latestRating: number | null;
  maxRating: number | null;
  avgRating: number | null;
  lastOccurredOn: string | null;
  tagIds?: string[];
  hasOngoingRound?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateItemInput {
  categoryId: string;
  title: string;
  originalTitle?: string;
  status?: ItemStatus;
  coverAssetId?: string;
  coverUrl?: string;
  synopsis?: string;
  releaseDate?: string;
  releaseYear?: number;
  creators?: CreatorCredit[];
  extraMetadata?: Record<string, unknown>;
  providerId?: string;
  providerName?: string;
  externalId?: string;
  sourceUrl?: string;
}

export interface UpdateItemInput {
  id: string;
  title: string;
  originalTitle?: string | null;
  status: ItemStatus;
  coverUrl?: string | null;
  synopsis?: string | null;
  releaseDate?: string | null;
  releaseYear?: number | null;
  creators?: CreatorCredit[];
  extraMetadata?: Record<string, unknown>;
  providerName?: string | null;
  sourceUrl?: string | null;
}

export interface CreateLogRecordInput {
  categoryId: string;
  title: string;
  contentMd: string;
  rating?: number | null;
  occurredOn: string;
  datePrecision?: DatePrecision;
}

export interface LogRecordResult {
  item: Item;
  entry: Entry;
}

export interface ItemQuery {
  categoryId: string;
  status?: ItemStatus;
  tagId?: string;
  sortBy?: SortField;
  ratingMetric?: RatingMetric;
  sortDir?: SortDirection;
  limit?: number;
  offset?: number;
}

export interface DedupCandidate {
  itemId: string;
  title: string;
  releaseYear: number | null;
  completedCount: number;
  matchReason: 'external_id' | 'title_year';
}

export interface Entry {
  id: string;
  itemId: string;
  parentEntryId: string | null;
  entryType: EntryType;
  roundNumber: number | null;
  title: string | null;
  contentMd: string;
  contentPlain: string;
  rating: number | null;
  progressLabel: string | null;
  occurredOn: string;
  endedOn: string | null;
  datePrecision: DatePrecision;
  createdAt: string;
  updatedAt: string;
}

export interface CreateEntryInput {
  itemId: string;
  parentEntryId?: string | null;
  entryType: EntryType;
  title?: string | null;
  contentMd: string;
  rating?: number | null;
  progressLabel?: string | null;
  occurredOn: string;
  endedOn?: string | null;
  datePrecision?: DatePrecision;
}

export interface UpdateEntryInput {
  id: string;
  parentEntryId?: string | null;
  entryType: EntryType;
  title?: string | null;
  contentMd: string;
  rating?: number | null;
  progressLabel?: string | null;
  occurredOn: string;
  endedOn?: string | null;
  datePrecision: DatePrecision;
}

export interface MediaAsset {
  id: string;
  sha256: string;
  mimeType: string;
  compressionMode: CompressionMode;
  filePath: string;
  thumbPath: string;
  previewUrl?: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  refCount: number;
  createdAt: string;
}

export interface OrphanCleanupResult {
  removedCount: number;
  freedBytes: number;
}

export interface Tag {
  id: string;
  name: string;
  colorToken: string;
  createdAt: string;
}

export interface SearchHit {
  entityType: 'item' | 'entry';
  entityId: string;
  itemId: string;
  itemTitle: string;
  categoryId: string;
  snippet: string;
}

export interface ItemLinkView {
  id: string;
  otherItemId: string;
  otherTitle: string;
  otherCategoryId: string;
  direction: 'outgoing' | 'incoming';
  linkSource: 'inline' | 'manual';
}

export interface ItemSummary {
  id: string;
  title: string;
  categoryId: string;
}

export interface PluginSummary {
  id: string;
  name: string;
  version: string;
  description: string | null;
  isBuiltin: boolean;
  enabled: boolean;
  supportedCategories: string[];
  allowedDomains: string[];
  hasTrending: boolean;
  hasRelated: boolean;
}

export interface NormalizedMetadata {
  providerId: string;
  providerName: string;
  externalId: string;
  title: string;
  originalTitle: string | null;
  creator: string | null;
  coverUrl: string | null;
  releaseDate: string | null;
  releaseYear: number | null;
  synopsis: string | null;
  sourceUrl: string | null;
  categoryHint: string | null;
  sourceRating?: number | null;
  sourceRatingCount?: number | null;
  popularity?: number | null;
}

export interface ProviderSearchBatch {
  providerId: string;
  providerName: string;
  items: NormalizedMetadata[];
  error: string | null;
}

export interface PageImageCandidate {
  url: string;
  rule: string;
  score: number;
}

export interface PageImageExtractionResult {
  coverUrl: string | null;
  matchedRule: string | null;
  candidates: PageImageCandidate[];
  pageTitle?: string | null;
  pageDescription?: string | null;
}

export interface CalendarRecord {
  entryId: string;
  itemId: string;
  itemTitle: string;
  categoryId: string;
  entryType: EntryType;
  rating: number | null;
  occurredOn: string;
  excerpt: string;
  coverUrl?: string | null;
}

export interface ActivityHeatmapPoint {
  occurredOn: string;
  categoryId: string;
  entryType: EntryType;
  count: number;
}

export interface CoverWallItem {
  itemId: string;
  title: string;
  categoryId: string;
  coverUrl: string;
  lastOccurredOn: string;
  latestRating: number | null;
  completedCount: number;
}

export interface MonthlyCategoryStat {
  categoryId: string;
  categoryName: string;
  recordCount: number;
  uniqueItemCount: number;
}

export interface MonthlyReport {
  yearMonth: string;
  totalRecords: number;
  uniqueItems: number;
  activeDays: number;
  averageRating: number | null;
  byCategory: MonthlyCategoryStat[];
}

export interface BackupManifest {
  schemaVersion: number;
  appVersion: string;
  createdAt: string;
  dbSha256: string;
  assetCount: number;
}

export interface BackupResult {
  filePath: string;
  manifest: BackupManifest;
}

export interface ExportedZipPayload {
  filename: string;
  dataBase64: string;
  manifest: BackupManifest;
}

export interface ImportBackupSummary {
  categoriesCount: number;
  itemsCount: number;
  entriesCount: number;
}
