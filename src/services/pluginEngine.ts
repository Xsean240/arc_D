import bangumiManifest from '../../plugins/bangumi.json';
import deezerManifest from '../../plugins/deezer.json';
import gogManifest from '../../plugins/gog.json';
import imdbManifest from '../../plugins/imdb.json';
import itunesBooksManifest from '../../plugins/itunes-books.json';
import itunesMoviesManifest from '../../plugins/itunes-movies.json';
import itunesMusicManifest from '../../plugins/itunes-music.json';
import kitsuAnimeManifest from '../../plugins/kitsu-anime.json';
import kitsuMangaManifest from '../../plugins/kitsu-manga.json';
import mangadexManifest from '../../plugins/mangadex.json';
import neodbManifest from '../../plugins/neodb.json';
import openlibraryManifest from '../../plugins/openlibrary.json';
import steamManifest from '../../plugins/steam.json';
import tvmazeManifest from '../../plugins/tvmaze.json';
import zhwikiManifest from '../../plugins/zhwiki.json';
import type {
  NormalizedMetadata,
  PageImageCandidate,
  PageImageExtractionResult,
  PluginSummary,
  ProviderSearchBatch,
} from '@/types/domain';

export interface CoverFallbackRule {
  path: string;
  template?: string;
}

export interface DeclarativePluginManifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  supportedCategories: string[];
  allowedDomains: string[];
  timeoutMs?: number;
  headers?: Record<string, string>;
  endpoints: {
    search: {
      method: string;
      url: string;
      categoryUrls?: Record<string, string>;
      listPath?: string;
      mapping?: {
        externalId: string;
        title: string;
        originalTitle?: string;
        creator?: string;
        coverUrl?: string;
        coverUrlTemplate?: string;
        coverFallbacks?: CoverFallbackRule[];
        releaseDate?: string;
        synopsis?: string;
        rating?: string;
        ratingScale?: number;
        ratingCount?: string;
        popularity?: string;
        sourceUrl?: string;
        sourceUrlTemplate?: string;
        categoryHint?: string;
        defaultCategoryHint?: string;
      };
    };
    getTrending?: unknown;
    getRelated?: unknown;
  };
}

export const BUILTIN_DECLARATIVE_PLUGINS: {
  manifest: DeclarativePluginManifest;
  defaultEnabled: boolean;
}[] = [
  { manifest: neodbManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: imdbManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: kitsuAnimeManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: kitsuMangaManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: mangadexManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: steamManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: gogManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: itunesMoviesManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: itunesBooksManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: itunesMusicManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: deezerManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: tvmazeManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: openlibraryManifest as DeclarativePluginManifest, defaultEnabled: true },
  { manifest: zhwikiManifest as DeclarativePluginManifest, defaultEnabled: false },
  { manifest: bangumiManifest as DeclarativePluginManifest, defaultEnabled: false },
];

export function manifestToSummary(
  m: DeclarativePluginManifest,
  isBuiltin: boolean,
  enabled: boolean,
): PluginSummary {
  return {
    id: m.id,
    name: m.name,
    version: m.version,
    description: m.description ?? null,
    isBuiltin,
    enabled,
    supportedCategories: m.supportedCategories,
    allowedDomains: m.allowedDomains,
    hasTrending: Boolean(m.endpoints.getTrending),
    hasRelated: Boolean(m.endpoints.getRelated),
  };
}

export function normalizeCategoryHint(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase();
  if (!val) return null;
  if (['movie', 'film', 'feature', 'tvmovie', 'short', 'video'].includes(val)) return 'movie';
  if (['tv', 'tvseries', 'tvminiseries', 'series'].includes(val)) return 'tv';
  if (['anime', 'animation'].includes(val)) return 'anime';
  if (['comic', 'manga', 'manhwa', 'manhua'].includes(val)) return 'comic';
  if (['book', 'ebook', 'novel', 'literature'].includes(val)) return 'book';
  if (['music', 'album', 'song', 'ost'].includes(val)) return 'music';
  if (['game', 'videogame', 'software'].includes(val)) return 'game';
  if (['performance', 'drama', 'theatre', 'theater', 'musical', 'concert'].includes(val)) {
    return 'performance';
  }
  return null;
}

export function categoryMatchesScope(hint: string | null, scopeSlug: string): boolean {
  if (!hint) return true;
  if (scopeSlug === 'screen') {
    return hint === 'movie' || hint === 'tv' || hint === 'anime';
  }
  return hint === scopeSlug;
}

function sanitizeText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function extractJsonField(root: unknown, expr: string): string | null {
  for (const branch of expr.split('||')) {
    const path = branch.trim().replace(/^\$\.?/, '');
    let cur: unknown = root;
    let ok = true;
    for (const seg of path.split('.').filter(Boolean)) {
      if (cur && typeof cur === 'object') {
        const condMatch = seg.match(/^([^\[]*)\[([^=\]]+)=([^\]]+)\]$/);
        let next: unknown;
        if (condMatch) {
          const [, arrKey, fk, fv] = condMatch;
          const arrVal = arrKey ? (cur as Record<string, unknown>)[arrKey] : cur;
          if (Array.isArray(arrVal)) {
            next = arrVal.find(
              (el) =>
                el &&
                typeof el === 'object' &&
                String((el as Record<string, unknown>)[fk.trim()] ?? '') === fv.trim(),
            );
          }
        } else {
          const record = cur as Record<string, unknown>;
          next = Array.isArray(cur) && /^\d+$/.test(seg) ? cur[Number(seg)] : record[seg];
        }
        if (next === undefined || next === null) {
          ok = false;
          break;
        }
        cur = next;
      } else {
        ok = false;
        break;
      }
    }
    if (ok && (typeof cur === 'string' || typeof cur === 'number' || typeof cur === 'boolean')) {
      const cleaned = sanitizeText(String(cur));
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function parseYear(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const m = dateStr.match(/^(\d{4})/);
  if (!m) return null;
  const y = Number(m[1]);
  return y >= 1800 && y <= 2150 ? y : null;
}

function isAllowedHttpsUrl(rawUrl: string, allowedDomains: string[]): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return allowedDomains.some((d) => {
      const clean = d.trim().toLowerCase();
      return clean && (host === clean || host.endsWith(`.${clean}`));
    });
  } catch {
    return false;
  }
}

export type OnlineMatchField = 'all' | 'title' | 'creator';

const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

function parseNumericField(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function normalizeSourceRating(raw: string | null, scale = 10): number | null {
  const num = parseNumericField(raw);
  if (num === null || scale <= 0) return null;
  const normalized = (num / scale) * 10;
  if (normalized <= 0 || normalized > 10.5) return null;
  return Math.min(10, Math.round(normalized * 10) / 10);
}

/**
 * 精准匹配过滤器（严禁匹配简介 synopsis，避免宽泛噪音）：
 * - all：仅匹配作品标题、原名或创作者（作者/导演/制作方）；跨语种检索（如中文查英文库）保留上游别名命中
 * - title：仅匹配作品标题或原名
 * - creator：严格要求命中作者/导演/制作方字段
 */
export function matchesOnlineSearchField(
  meta: NormalizedMetadata,
  query: string,
  field: OnlineMatchField = 'all',
): boolean {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const title = meta.title.toLowerCase();
  const orig = (meta.originalTitle ?? '').toLowerCase();
  const creator = (meta.creator ?? '').toLowerCase();
  const titlePool = `${title} ${orig}`;

  if (field === 'creator') {
    if (!creator) return false;
    return tokens.some((t) => creator.includes(t));
  }

  const queryHasCjk = CJK_RE.test(query);
  const titleHasCjk = CJK_RE.test(titlePool);
  const creatorHasCjk = CJK_RE.test(creator);

  if (field === 'title') {
    if (tokens.some((t) => titlePool.includes(t))) return true;
    // 若用户搜中文但外文数据源通过上游别名索引返回了外文标题，仍予放行
    if (queryHasCjk && !titleHasCjk) return true;
    return false;
  }

  // default: 'all'（作品标题 + 原名 + 创作者，绝不匹配 synopsis）
  const combined = `${titlePool} ${creator}`;
  if (tokens.some((t) => combined.includes(t))) return true;
  if (queryHasCjk && !titleHasCjk && !creatorHasCjk) return true;
  return false;
}

export function scoreFuzzyRelevance(
  meta: NormalizedMetadata,
  query: string,
  field: OnlineMatchField = 'all',
): number {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return 0;

  const title = meta.title.toLowerCase();
  const orig = (meta.originalTitle ?? '').toLowerCase();
  const creator = (meta.creator ?? '').toLowerCase();
  const qFull = tokens.join(' ');

  let score = 0;
  if (field === 'creator') {
    if (creator === qFull) score += 140;
    else if (creator.includes(qFull)) score += 95;
    for (const t of tokens) {
      if (creator.includes(t)) score += 35;
    }
  } else {
    if (title === qFull || orig === qFull) score += 130;
    else if (title.startsWith(qFull) || orig.startsWith(qFull)) score += 85;
    else if (title.includes(qFull) || orig.includes(qFull)) score += 65;
    else if (field === 'all' && creator && creator.includes(qFull)) score += 55;

    let matchedTokens = 0;
    for (const t of tokens) {
      if (title.includes(t) || orig.includes(t)) {
        score += 28;
        matchedTokens += 1;
      } else if (field === 'all' && creator.includes(t)) {
        score += 22;
        matchedTokens += 1;
      }
    }
    if (matchedTokens === tokens.length) score += 25;
  }

  if (meta.coverUrl) score += 10;
  if (meta.sourceRating) score += 6;
  if (meta.popularity && meta.popularity > 0) {
    score += Math.min(12, Math.log10(meta.popularity + 1) * 2.5);
  }
  return score;
}

export function parseItemsWithManifest(
  manifest: DeclarativePluginManifest,
  body: unknown,
): NormalizedMetadata[] {
  const spec = manifest.endpoints.search;
  const mapping = spec.mapping;
  if (!mapping) return [];

  let listNode: unknown = body;
  if (spec.listPath && spec.listPath.trim() !== '$') {
    const path = spec.listPath.trim().replace(/^\$\.?/, '');
    for (const seg of path.split('.').filter(Boolean)) {
      if (listNode && typeof listNode === 'object') {
        listNode = (listNode as Record<string, unknown>)[seg];
      } else {
        return [];
      }
    }
  }

  if (!Array.isArray(listNode)) return [];

  const out: NormalizedMetadata[] = [];
  for (const row of listNode.slice(0, 15)) {
    const externalId = extractJsonField(row, mapping.externalId);
    const title = extractJsonField(row, mapping.title);
    if (!externalId || !title) continue;

    const originalTitle = mapping.originalTitle ? extractJsonField(row, mapping.originalTitle) : null;
    const creator = mapping.creator ? extractJsonField(row, mapping.creator) : null;

    const resolveCoverCandidate = (rawVal: string, template?: string): string | null => {
      let expanded = template
        ? template.replace('{{coverValue}}', rawVal).replace('{{externalId}}', externalId)
        : rawVal.startsWith('//')
          ? `https:${rawVal}`
          : rawVal.replace('100x100bb.jpg', '600x600bb.jpg');
      if (expanded.startsWith('http://')) {
        expanded = `https://${expanded.slice('http://'.length)}`;
      }
      return isAllowedHttpsUrl(expanded, manifest.allowedDomains) ? expanded : null;
    };

    let coverUrl: string | null = null;
    if (mapping.coverUrl) {
      const rawCover = extractJsonField(row, mapping.coverUrl);
      if (rawCover) {
        coverUrl = resolveCoverCandidate(rawCover, mapping.coverUrlTemplate);
      }
    }
    if (!coverUrl && mapping.coverFallbacks) {
      for (const fb of mapping.coverFallbacks) {
        const fbVal = extractJsonField(row, fb.path);
        if (fbVal) {
          const resolved = resolveCoverCandidate(fbVal, fb.template);
          if (resolved) {
            coverUrl = resolved;
            break;
          }
        }
      }
    }

    const releaseDate = mapping.releaseDate ? extractJsonField(row, mapping.releaseDate) : null;
    const releaseYear = parseYear(releaseDate);
    const synopsis = mapping.synopsis ? extractJsonField(row, mapping.synopsis) : null;
    const sourceRating = mapping.rating
      ? normalizeSourceRating(extractJsonField(row, mapping.rating), mapping.ratingScale ?? 10)
      : null;
    const sourceRatingCount = mapping.ratingCount
      ? parseNumericField(extractJsonField(row, mapping.ratingCount))
      : null;
    const popularity =
      (mapping.popularity ? parseNumericField(extractJsonField(row, mapping.popularity)) : null) ??
      sourceRatingCount;

    const rawSource =
      (mapping.sourceUrl ? extractJsonField(row, mapping.sourceUrl) : null) ??
      (mapping.sourceUrlTemplate
        ? mapping.sourceUrlTemplate.replace('{{externalId}}', externalId)
        : null);
    const sourceUrl =
      rawSource && (rawSource.startsWith('https://') || rawSource.startsWith('http://'))
        ? rawSource
        : null;

    const rawHint =
      (mapping.categoryHint ? extractJsonField(row, mapping.categoryHint) : null) ??
      mapping.defaultCategoryHint ??
      null;
    const categoryHint = normalizeCategoryHint(rawHint);

    out.push({
      providerId: manifest.id,
      providerName: manifest.name,
      externalId,
      title,
      originalTitle,
      creator,
      coverUrl,
      releaseDate,
      releaseYear,
      synopsis,
      sourceUrl,
      categoryHint,
      sourceRating,
      sourceRatingCount,
      popularity,
    });
  }
  return out;
}

export async function runBrowserPluginSearch(
  manifests: DeclarativePluginManifest[],
  query: string,
  categorySlug?: string,
): Promise<ProviderSearchBatch[]> {
  const encoded = encodeURIComponent(query.trim());
  const scopeSlug = categorySlug && categorySlug !== 'all' ? categorySlug : undefined;

  const tasks = manifests.map(async (manifest): Promise<ProviderSearchBatch> => {
    const urlTemplate =
      (scopeSlug ? manifest.endpoints.search.categoryUrls?.[scopeSlug] : undefined) ??
      manifest.endpoints.search.url;
    const targetUrl = urlTemplate.replace('{{query}}', encoded);
    if (!isAllowedHttpsUrl(targetUrl, manifest.allowedDomains)) {
      return {
        providerId: manifest.id,
        providerName: manifest.name,
        items: [],
        error: '目标 URL 未通过 HTTPS 与域名白名单校验',
      };
    }

    try {
      const lang = manifest.headers?.['Accept-Language'] ?? 'zh-CN,zh;q=0.9';
      const accept = manifest.headers?.['Accept'] ?? 'application/json';
      const proxyUrl = `/api/plugin-proxy?url=${encodeURIComponent(targetUrl)}&lang=${encodeURIComponent(lang)}&accept=${encodeURIComponent(accept)}`;
      const resp = await fetch(proxyUrl);
      if (!resp.ok) {
        return {
          providerId: manifest.id,
          providerName: manifest.name,
          items: [],
          error: `上游数据源返回 HTTP ${resp.status}`,
        };
      }
      const json: unknown = await resp.json();
      let items = parseItemsWithManifest(manifest, json);
      if (scopeSlug) {
        items = items.filter((it) => categoryMatchesScope(it.categoryHint, scopeSlug));
      }
      items.sort((a, b) => scoreFuzzyRelevance(b, query) - scoreFuzzyRelevance(a, query));
      return {
        providerId: manifest.id,
        providerName: manifest.name,
        items,
        error: null,
      };
    } catch (err) {
      return {
        providerId: manifest.id,
        providerName: manifest.name,
        items: [],
        error: err instanceof Error ? err.message : '请求超时或网络异常',
      };
    }
  });

  return Promise.all(tasks);
}

const DEFAULT_IMG_EXCLUDE = [
  'icon',
  'logo',
  'avatar',
  'sprite',
  'favicon',
  '.svg',
  '1x1',
  'pixel',
  'blank',
  'spinner',
  'badge',
  'emoji',
];
const DEFAULT_IMG_PREFER = [
  'cover',
  'poster',
  'capsule',
  'infobox',
  'artwork',
  'thumb',
  'large',
  'medium',
  'header',
];

function extractAttr(tag: string, attr: string): string | null {
  const re = new RegExp(`(?:^|\\s)${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '').trim() : null;
}

export function extractImagesFromHtml(
  baseUrl: string,
  html: string,
  preferPatterns: string[] = [],
  excludePatterns: string[] = [],
): PageImageExtractionResult {
  const candidates: PageImageCandidate[] = [];
  const seen = new Set<string>();
  let pageTitle: string | null = null;
  let pageDescription: string | null = null;

  const decodeEntities = (raw: string): string =>
    raw
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();

  const push = (rawUrl: string | null, rule: string, baseScore: number) => {
    if (!rawUrl) return;
    const cleaned = rawUrl.replace(/&amp;/g, '&').trim();
    if (!cleaned || cleaned.startsWith('data:')) return;
    let resolved: string;
    try {
      resolved = cleaned.startsWith('//') ? `https:${cleaned}` : new URL(cleaned, baseUrl).toString();
    } catch {
      return;
    }
    if (!resolved.startsWith('https://')) return;
    const lower = resolved.toLowerCase();
    const excluded =
      DEFAULT_IMG_EXCLUDE.some((p) => lower.includes(p)) ||
      excludePatterns.some((p) => p && lower.includes(p.toLowerCase()));
    if (excluded && baseScore < 90) return;
    if (seen.has(resolved)) return;
    seen.add(resolved);

    let score = baseScore;
    for (const p of DEFAULT_IMG_PREFER) {
      if (lower.includes(p)) score += 12;
    }
    for (const p of preferPatterns) {
      if (p && lower.includes(p.toLowerCase())) score += 20;
    }
    candidates.push({ url: resolved, rule, score });
  };

  const tagRe = /<(meta|link|img)\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null && candidates.length < 24) {
    const tag = match[0];
    const kind = match[1].toLowerCase();
    if (kind === 'meta') {
      const prop = (extractAttr(tag, 'property') ?? extractAttr(tag, 'name') ?? '').toLowerCase();
      const content = extractAttr(tag, 'content');
      if (prop === 'og:image' || prop === 'og:image:secure_url') push(content, 'meta:og:image', 120);
      else if (prop === 'twitter:image' || prop === 'twitter:image:src')
        push(content, 'meta:twitter:image', 105);
      else if ((prop === 'og:title' || prop === 'twitter:title') && content && !pageTitle)
        pageTitle = decodeEntities(content);
      else if (
        (prop === 'og:description' || prop === 'twitter:description' || prop === 'description') &&
        content
      ) {
        const decoded = decodeEntities(content);
        if (decoded && (!pageDescription || (prop === 'og:description' && decoded.length > pageDescription.length))) {
          pageDescription = decoded;
        }
      }
    } else if (kind === 'link') {
      if ((extractAttr(tag, 'rel') ?? '').toLowerCase() === 'image_src') {
        push(extractAttr(tag, 'href'), 'link:image_src', 95);
      }
    } else if (kind === 'img') {
      const src = extractAttr(tag, 'data-src') ?? extractAttr(tag, 'src');
      const w = Number(extractAttr(tag, 'width') ?? '');
      let bonus = 40;
      if (Number.isFinite(w) && w > 0) {
        if (w < 80) bonus = -100;
        else if (w >= 200) bonus += 20;
      }
      if (bonus > 0) push(src, 'img:page', bonus);
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, 8);
  return {
    coverUrl: top[0]?.url ?? null,
    matchedRule: top[0]?.rule ?? null,
    candidates: top,
    pageTitle,
    pageDescription,
  };
}

export async function runBrowserPageCoverExtract(
  sourceUrl: string,
  preferPatterns?: string[],
  excludePatterns?: string[],
): Promise<PageImageExtractionResult> {
  const resp = await fetch(`/api/page-extract?url=${encodeURIComponent(sourceUrl)}`);
  if (!resp.ok) {
    throw new Error(`原页读取失败（HTTP ${resp.status}）`);
  }
  const payload = (await resp.json()) as { finalUrl?: string; html?: string };
  return extractImagesFromHtml(
    payload.finalUrl ?? sourceUrl,
    payload.html ?? '',
    preferPatterns,
    excludePatterns,
  );
}
