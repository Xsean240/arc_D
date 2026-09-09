import { randomUUID } from 'node:crypto';
import { db, dataDir } from './storage';
import { workInput, categoryInput, viewingInput, preferencesInput } from './model';
import { AppError } from './http';

export async function readLibrary() {
  const [works, categories, preferences] = await Promise.all([
    db().work.findMany({ include: { entry: true, categories: true, viewings: { orderBy: { createdAt: 'desc' } }, reviews: { orderBy: { updatedAt: 'desc' } } }, orderBy: { updatedAt: 'desc' } }),
    db().category.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
    db().preferences.findUnique({ where: { id: 'local' } }),
  ]);
  return { works, categories, preferences: preferences ?? { theme: 'dark', fontFamily: 'sans-serif', view: 'grid' }, dataDir };
}
export async function activeWork(id: string) {
  const work = await db().work.findUnique({ where: { id } });
  if (!work || work.deletedAt) throw new AppError(404, '作品不存在或已移入回收站');
  return work;
}
export async function saveWork(value: unknown) {
  const { id, categoryIds, status, rating, ...fields } = workInput.parse(value);
  if (id) await activeWork(id);
  if (fields.coverId && !await db().attachment.findUnique({ where: { id: fields.coverId } })) throw new AppError(400, '封面附件不存在');
  const now = new Date().toISOString();
  return db().$transaction(async tx => {
    const workId = id ?? randomUUID();
    if (id) await tx.work.update({ where: { id }, data: { ...fields, updatedAt: now } });
    else await tx.work.create({ data: { ...fields, id: workId, createdAt: now, updatedAt: now } });
    await tx.libraryEntry.upsert({ where: { workId }, create: { workId, status, rating }, update: { status, rating } });
    await tx.workCategory.deleteMany({ where: { workId } });
    for (const categoryId of new Set(categoryIds)) await tx.workCategory.create({ data: { workId, categoryId } });
    return { id: workId };
  });
}
export async function saveCategory(value: unknown) {
  const { id, ...fields } = categoryInput.parse(value);
  return id ? db().category.update({ where: { id }, data: fields }) : db().category.create({ data: { ...fields, id: randomUUID() } });
}
export async function saveViewing(value: unknown) {
  const fields = viewingInput.parse(value);
  await activeWork(fields.workId);
  return db().viewing.create({ data: { ...fields, id: randomUUID(), createdAt: new Date().toISOString() } });
}
export async function savePreferences(value: unknown) {
  const fields = preferencesInput.parse(value);
  return db().preferences.upsert({ where: { id: 'local' }, create: { id: 'local', ...fields }, update: fields });
}
