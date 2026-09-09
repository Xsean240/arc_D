import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { JSONContent } from '@tiptap/core';
import { db, dataDir } from './storage';
import { AppError } from './http';
import { workInput, categoryInput, viewingInput, reviewInput, preferencesInput, idSchema, imageIds, plainText, validateDocument } from './model';
import { attachmentPath, hash, detectImage } from './attachments';

const timestamp = z.iso.datetime();
const storedWork = workInput.omit({ status: true, rating: true, categoryIds: true }).extend({ id: idSchema, createdAt: timestamp, updatedAt: timestamp, deletedAt: timestamp.nullable() }).strict();
const storedReview = reviewInput.omit({ body: true }).extend({ body: z.string().max(1500000), plainText: z.string().max(1000000), schemaVersion: z.literal(1), revision: z.number().int().min(1), createdAt: timestamp, updatedAt: timestamp, deletedAt: timestamp.nullable() }).strict();
const snapshotSchema = z.object({
  works: z.array(storedWork).max(10000),
  entries: z.array(z.object({ workId: idSchema, status: workInput.shape.status, rating: workInput.shape.rating }).strict()).max(10000),
  categories: z.array(categoryInput.extend({ id: idSchema }).strict()).max(1000),
  links: z.array(z.object({ workId: idSchema, categoryId: idSchema }).strict()).max(100000),
  viewings: z.array(viewingInput.extend({ id: idSchema, createdAt: timestamp }).strict()).max(50000),
  reviews: z.array(storedReview).max(10000),
  attachments: z.array(z.object({ id: idSchema, mime: z.enum(['image/png', 'image/jpeg', 'image/webp']), size: z.number().int().min(1).max(10 * 1024 * 1024), hash: z.string().regex(/^[a-f0-9]{64}$/), createdAt: timestamp }).strict()).max(10000),
  preferences: preferencesInput,
}).strict();
type Snapshot = z.infer<typeof snapshotSchema>;
const manifestSchema = z.object({ format: z.literal('film-journal'), version: z.literal(1), appVersion: z.string(), exportedAt: timestamp, files: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)) }).strict();

async function snapshot(): Promise<Snapshot> {
  return db().$transaction(async tx => ({
    works: await tx.work.findMany(), entries: await tx.libraryEntry.findMany(), categories: await tx.category.findMany(),
    links: await tx.workCategory.findMany(), viewings: await tx.viewing.findMany(), reviews: await tx.review.findMany(),
    attachments: await tx.attachment.findMany(),
    preferences: await tx.preferences.findUnique({ where: { id: 'local' } }).then(p => p ? { theme: p.theme, fontFamily: p.fontFamily, view: p.view } : { theme: 'dark', fontFamily: 'sans-serif', view: 'grid' }),
  })).then(value => snapshotSchema.parse(value));
}

export async function exportBackup() {
  const data = await snapshot();
  const files: Record<string, Uint8Array> = {
    'data.json': strToU8(JSON.stringify(data)),
    'sources.json': strToU8(JSON.stringify({ version: 1, sources: data.works.filter(w => w.sourceUrl).map(w => ({ workId: w.id, url: w.sourceUrl })), note: '本版本只包含用户录入内容和用户上传图片，不采集外部资料缓存。' })),
  };
  let total = files['data.json'].byteLength + files['sources.json'].byteLength;
  for (const item of data.attachments) {
    const bytes = await readFile(attachmentPath(item.id));
    if (hash(bytes) !== item.hash) throw new AppError(409, '附件校验失败，备份未完成');
    total += bytes.length;
    if (total > 120 * 1024 * 1024) throw new AppError(413, '当前备份超过 120 MB 解压上限，请勿删除原数据；需升级备份能力后再导出。');
    files[`attachments/${item.id}`] = bytes;
  }
  files['manifest.json'] = strToU8(JSON.stringify({ format: 'film-journal', version: 1, appVersion: '0.1.0', exportedAt: new Date().toISOString(), files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, hash(bytes)])) }));
  const zipped = zipSync(files, { level: 6 });
  if (zipped.byteLength > 50 * 1024 * 1024) throw new AppError(413, '当前备份超过 50 MB 文件上限，导出未完成；原数据保持不变。');
  return zipped;
}

function parseBackup(bytes: Uint8Array) {
  if (bytes.length > 50 * 1024 * 1024) throw new AppError(413, '备份文件超过 50 MB');
  let total = 0, count = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: entry => {
      total += entry.originalSize;
      if (++count > 10003 || total > 120 * 1024 * 1024 || !/^(manifest\.json|data\.json|sources\.json|attachments\/[\da-f-]{36})$/.test(entry.name)) throw new Error('Unsafe archive');
      return true;
    } });
  } catch { throw new AppError(400, '压缩包损坏、路径不安全或超过解压限制'); }
  try {
    const manifest = manifestSchema.parse(JSON.parse(strFromU8(files['manifest.json'])));
    if (Object.keys(files).length !== Object.keys(manifest.files).length + 1) throw new Error('Unlisted files');
    for (const [name, checksum] of Object.entries(manifest.files)) if (!files[name] || hash(files[name]) !== checksum) throw new Error('Checksum mismatch');
    if (!manifest.files['data.json'] || !manifest.files['sources.json']) throw new Error('Missing data');
    const data = snapshotSchema.parse(JSON.parse(strFromU8(files['data.json'])));
    function unique(rows: { id: string }[]) { const ids = new Set(rows.map(r => r.id)); if (ids.size !== rows.length) throw new Error('Duplicate ID'); return ids; }
    const works = unique(data.works), categories = unique(data.categories), viewings = unique(data.viewings), attachments = unique(data.attachments);
    unique(data.reviews);
    if (new Set(data.categories.map(c => c.name)).size !== data.categories.length) throw new Error('Duplicate category');
    if (new Set(data.entries.map(e => e.workId)).size !== data.entries.length || new Set(data.links.map(e => `${e.workId}/${e.categoryId}`)).size !== data.links.length) throw new Error('Duplicate relation');
    for (const item of [...data.entries, ...data.viewings, ...data.reviews, ...data.links]) if (!works.has(item.workId)) throw new Error('Missing work');
    if (data.entries.length !== data.works.length) throw new Error('Missing entry');
    for (const link of data.links) if (!categories.has(link.categoryId)) throw new Error('Missing category');
    for (const work of data.works) if (work.coverId && !attachments.has(work.coverId)) throw new Error('Missing cover');
    for (const review of data.reviews) {
      const doc = JSON.parse(review.body);
      if (!validateDocument(doc) || imageIds(doc).some(id => !attachments.has(id))) throw new Error('Invalid document');
      if (review.viewingId && (!viewings.has(review.viewingId) || data.viewings.find(v => v.id === review.viewingId)?.workId !== review.workId)) throw new Error('Invalid viewing');
      review.plainText = plainText(doc);
    }
    for (const item of data.attachments) {
      const content = files[`attachments/${item.id}`];
      if (!content || content.length !== item.size || hash(content) !== item.hash || detectImage(Buffer.from(content)) !== item.mime) throw new Error('Invalid attachment');
    }
    if (Object.keys(files).some(name => name.startsWith('attachments/') && !attachments.has(name.split('/')[1]))) throw new Error('Unreferenced file');
    return { data, files, exportedAt: manifest.exportedAt };
  } catch { throw new AppError(400, '备份校验失败：格式版本不支持、内容损坏或记录关系无效'); }
}

const same = (a: object, b: object) => Object.keys(a).every(key => JSON.stringify(a[key as keyof typeof a]) === JSON.stringify(b[key as keyof typeof b]));
export async function previewBackup(bytes: Uint8Array) {
  const { data, exportedAt } = parseBackup(bytes);
  const local = await snapshot();
  let duplicates = 0, conflicts = 0;
  for (const table of ['works', 'categories', 'viewings', 'reviews', 'attachments'] as const) {
    for (const row of data[table]) {
      const previous = local[table].find(p => p.id === row.id);
      if (previous) { if (same(row, previous)) duplicates++; else conflicts++; }
    }
  }
  for (const entry of data.entries) { const previous = local.entries.find(e => e.workId === entry.workId); if (previous && !same(entry, previous)) conflicts++; }
  return { exportedAt, works: data.works.length, reviews: data.reviews.length, viewings: data.viewings.length, attachments: data.attachments.length, duplicates, conflicts, checksum: hash(bytes) };
}

export async function importBackup(bytes: Uint8Array, mode: 'keep' | 'copy') {
  const { data, files } = parseBackup(bytes);
  const local = await snapshot();
  const safety = await exportBackup();
  await mkdir(path.join(dataDir, 'backups'), { recursive: true });
  const safetyName = `before-import-${Date.now()}-${randomUUID()}.filmzip`;
  await writeFile(path.join(dataDir, 'backups', safetyName), safety, { flag: 'wx' });
  const mapping = new Map<string, string>();
  const map = (id: string) => { if (!mapping.has(id)) mapping.set(id, mode === 'copy' ? randomUUID() : id); return mapping.get(id)!; };
  const categoryMap = new Map<string, string>();
  for (const category of data.categories) {
    const existing = local.categories.find(c => c.id === category.id || c.name === category.name);
    categoryMap.set(category.id, existing?.id ?? map(category.id));
  }
  const createdFiles: string[] = [];
  try {
    for (const attachment of data.attachments) {
      const id = map(attachment.id);
      const existing = local.attachments.find(a => a.id === id);
      if (existing) {
        if (existing.hash !== attachment.hash) throw new AppError(409, '图片 ID 冲突，请选择全部另存副本');
        continue;
      }
      await writeFile(attachmentPath(id), files[`attachments/${attachment.id}`], { flag: 'wx' });
      createdFiles.push(id);
    }
    await db().$transaction(async tx => {
      for (const attachment of data.attachments) {
        const id = map(attachment.id);
        if (!local.attachments.some(a => a.id === id)) await tx.attachment.create({ data: { ...attachment, id } });
      }
      for (const category of data.categories) {
        const id = categoryMap.get(category.id)!;
        if (!local.categories.some(c => c.id === id)) await tx.category.create({ data: { ...category, id } });
      }
      for (const work of data.works) {
        const id = map(work.id);
        if (local.works.some(w => w.id === id)) continue;
        await tx.work.create({ data: { ...work, id, coverId: work.coverId ? map(work.coverId) : null } });
        const entry = data.entries.find(e => e.workId === work.id)!;
        await tx.libraryEntry.create({ data: { ...entry, workId: id } });
      }
      for (const link of data.links) {
        const workId = map(link.workId), categoryId = categoryMap.get(link.categoryId)!;
        await tx.workCategory.upsert({ where: { workId_categoryId: { workId, categoryId } }, create: { workId, categoryId }, update: {} });
      }
      for (const viewing of data.viewings) {
        const id = map(viewing.id);
        if (!local.viewings.some(v => v.id === id)) await tx.viewing.create({ data: { ...viewing, id, workId: map(viewing.workId) } });
      }
      function rewriteImages(doc: JSONContent): JSONContent {
        return { ...doc, ...(doc.type === 'image' ? { attrs: { ...doc.attrs, src: `/api/attachments/${map(String(doc.attrs!.src).split('/').at(-1)!)}` } } : {}), ...(doc.content ? { content: doc.content.map(rewriteImages) } : {}) };
      }
      for (const review of data.reviews) {
        const id = map(review.id);
        if (local.reviews.some(r => r.id === id)) continue;
        if (review.viewingId) {
          const related = await tx.viewing.findUnique({ where: { id: map(review.viewingId) } });
          if (related?.workId !== map(review.workId)) throw new AppError(409, '本机观看记录与备份关系冲突，请选择全部另存副本');
        }
        await tx.review.create({ data: { ...review, id, workId: map(review.workId), viewingId: review.viewingId ? map(review.viewingId) : null, body: JSON.stringify(rewriteImages(JSON.parse(review.body))) } });
      }
      if (local.works.length === 0) await tx.preferences.upsert({ where: { id: 'local' }, create: { id: 'local', ...data.preferences }, update: data.preferences });
    }, { timeout: 30000 });
  } catch (error) {
    // Delete only new files from this import; never touch pre-existing attachments.
    for (const id of createdFiles) await unlink(attachmentPath(id)).catch(() => undefined);
    throw error;
  }
  return { message: '导入完成。已有内容按所选策略保留，导入前备份已保存。', safetyName };
}
