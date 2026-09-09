import { z } from 'zod';
import { guard, jsonBody, readBytes, errorResponse, AppError } from '@/lib/http';
import { readLibrary, saveWork, saveCategory, saveViewing, savePreferences } from '@/lib/library';
import { saveReview } from '@/lib/journal';
import { db, exclusive } from '@/lib/storage';
import { idSchema } from '@/lib/model';
import { uploadImage, readImage } from '@/lib/attachments';
import { exportBackup, previewBackup, importBackup } from '@/lib/backup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ path: string[] }> };

export async function GET(request: Request, context: Context) {
  try {
    guard(request);
    const parts = (await context.params).path;
    if (parts.join('/') === 'library') return Response.json(await readLibrary(), { headers: { 'Cache-Control': 'no-store' } });
    if (parts[0] === 'attachments' && parts.length === 2) return await readImage(parts[1]);
    if (parts.join('/') === 'backup') return new Response(Buffer.from(await exclusive(exportBackup)), { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="film-journal-${new Date().toISOString().slice(0, 10)}.filmzip"`, 'Cache-Control': 'no-store' } });
    throw new AppError(404, '接口不存在');
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    guard(request);
    const route = (await context.params).path.join('/');
    if (route === 'attachments') return Response.json(await exclusive(async () => uploadImage(await readBytes(request, 10 * 1024 * 1024))));
    if (route === 'backup/preview' || route === 'backup/import') {
      const bytes = await readBytes(request, 50 * 1024 * 1024);
      if (route === 'backup/preview') return Response.json(await exclusive(() => previewBackup(bytes)));
      return Response.json(await exclusive(() => importBackup(bytes, z.enum(['keep', 'copy']).parse(new URL(request.url).searchParams.get('mode')))));
    }
    const body = await jsonBody(request);
    const result = await exclusive(async () => {
      if (route === 'works') return saveWork(body);
      if (route === 'categories') return saveCategory(body);
      if (route === 'viewings') return saveViewing(body);
      if (route === 'reviews') return saveReview(body);
      if (route === 'preferences') return savePreferences(body);
      if (route === 'categories/delete') {
        const { id } = z.object({ id: idSchema }).parse(body);
        await db().category.delete({ where: { id } }); return { ok: true };
      }
      if (route === 'trash') {
        const { id, type, restore } = z.object({ id: idSchema, type: z.enum(['work', 'review']), restore: z.boolean() }).parse(body);
        const deletedAt = restore ? null : new Date().toISOString();
        if (type === 'work') await db().work.update({ where: { id }, data: { deletedAt } });
        else await db().review.update({ where: { id }, data: { deletedAt, revision: { increment: 1 } } });
        return { ok: true };
      }
      throw new AppError(404, '接口不存在');
    });
    return Response.json(result);
  } catch (error) { return errorResponse(error); }
}
