import { reviewInput, imageIds, plainText } from './model';
import { activeWork } from './library';
import { db } from './storage';
import { AppError } from './http';

export async function saveReview(value: unknown) {
  const input = reviewInput.parse(value);
  await activeWork(input.workId);
  if (input.viewingId) {
    const viewing = await db().viewing.findUnique({ where: { id: input.viewingId } });
    if (viewing?.workId !== input.workId) throw new AppError(400, '观看记录与作品不匹配');
  }
  const images = [...new Set(imageIds(input.body))];
  if (await db().attachment.count({ where: { id: { in: images } } }) !== images.length) throw new AppError(400, '正文引用的图片不存在');
  const now = new Date().toISOString();
  const { revision, body, ...fields } = input;
  const data = { ...fields, body: JSON.stringify(body), plainText: plainText(body), updatedAt: now };
  if (revision === 0) {
    if (await db().review.findUnique({ where: { id: input.id } })) throw new AppError(409, '文章已有其他版本。你的草稿已保留，请刷新后比较或另存。');
    return db().review.create({ data: { ...data, createdAt: now, revision: 1 } });
  }
  const result = await db().review.updateMany({ where: { id: input.id, workId: input.workId, revision, deletedAt: null }, data: { ...data, revision: { increment: 1 } } });
  if (result.count !== 1) throw new AppError(409, '文章已有其他版本或已被移除。你的草稿已保留，请刷新后比较或另存。');
  return db().review.findUniqueOrThrow({ where: { id: input.id } });
}
