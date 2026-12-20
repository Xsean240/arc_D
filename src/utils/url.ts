/**
 * 仅放行安全的 http/https 外链，防止 javascript: / data: 等协议注入。
 */
export function safeExternalHref(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 构造安全的 CSS background-image url("...")，防止引号/换行破坏样式或注入属性。
 */
export function safeCssBgImage(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return undefined;
  const allowedPrefix =
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('asset://') ||
    trimmed.startsWith('tauri://') ||
    trimmed.startsWith('/api/image-proxy?');
  if (!allowedPrefix) return undefined;
  const escaped = trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `url("${escaped}")`;
}

/**
 * 清洗下载文件名，移除路径分隔符与非法控制字符。
 */
export function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
    .replace(/\.\.+/g, '.')
    .trim();
  return cleaned || 'arecord-export';
}
