export class RequestError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Film-Request': '1' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new RequestError(result.error ?? '请求失败', response.status);
  return result as T;
}
export async function upload(file: File) {
  const response = await fetch('/api/attachments', { method: 'POST', headers: { 'X-Film-Request': '1' }, body: file });
  const result = await response.json();
  if (!response.ok) throw new RequestError(result.error ?? '上传失败', response.status);
  return result as { id: string; src: string };
}
export function download(bytes: Blob, name: string) {
  const href = URL.createObjectURL(bytes);
  const a = document.createElement('a'); a.href = href; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
