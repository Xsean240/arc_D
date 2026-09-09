import { randomUUID, createHash } from 'node:crypto';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { db, dataDir } from './storage';
import { AppError } from './http';
import { idSchema } from './model';

export function attachmentPath(id: string) { return path.join(dataDir, 'attachments', idSchema.parse(id)); }
export function detectImage(bytes: Buffer) {
  if (bytes.length < 12) throw new AppError(400, '图片内容无效');
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  throw new AppError(400, '仅支持 PNG、JPEG、WebP 图片');
}
export function hash(bytes: Uint8Array) { return createHash('sha256').update(bytes).digest('hex'); }
export async function uploadImage(bytes: Buffer) {
  const mime = detectImage(bytes);
  const id = randomUUID();
  db();
  await writeFile(attachmentPath(id), bytes, { flag: 'wx' });
  try { await db().attachment.create({ data: { id, mime, size: bytes.length, hash: hash(bytes), createdAt: new Date().toISOString() } }); }
  catch (e) { await unlink(attachmentPath(id)); throw e; }
  return { id, src: `/api/attachments/${id}` };
}
export async function readImage(id: string) {
  const item = await db().attachment.findUnique({ where: { id: idSchema.parse(id) } });
  if (!item) throw new AppError(404, '图片不存在');
  return new Response(await readFile(attachmentPath(id)), { headers: { 'Content-Type': item.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
}
