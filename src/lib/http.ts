import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function guard(request: Request) {
  const host = request.headers.get('host') ?? '';
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)) throw new AppError(403, '仅允许本机访问');
  const origin = request.headers.get('origin');
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) throw new AppError(403, '请求来源不允许');
  if (request.headers.get('sec-fetch-site') === 'cross-site') throw new AppError(403, '拒绝跨站请求');
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('x-film-request') !== '1') throw new AppError(403, '缺少本机请求标记');
}
export async function readBytes(request: Request, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) throw new AppError(413, '文件或请求过大');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new AppError(413, '文件或请求过大'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
export async function jsonBody(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AppError(415, '需要 JSON 请求');
  try { return JSON.parse((await readBytes(request, 2 * 1024 * 1024)).toString('utf8')) as unknown; }
  catch (e) { if (e instanceof AppError) throw e; throw new AppError(400, 'JSON 格式错误'); }
}
export function errorResponse(error: unknown) {
  if (error instanceof AppError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof ZodError) return Response.json({ error: error.issues[0]?.message ?? '数据格式无效' }, { status: 400 });
  const code = (error as { code?: string })?.code;
  if (code === 'P2002') return Response.json({ error: '名称或记录已存在，请刷新后检查' }, { status: 409 });
  if (code === 'P2003' || code === 'P2025') return Response.json({ error: '关联记录不存在，请刷新后重试' }, { status: 409 });
  // Do not log DB arguments, note contents, import packages or credentials.
  console.error('Local operation failed:', code ?? (error instanceof Error ? error.name : 'UnknownError'));
  return Response.json({ error: '本机操作失败，内容尚未确认保存。请检查数据目录空间与权限后重试。' }, { status: 500 });
}
