import { convertFileSrc } from '@tauri-apps/api/core';
import { isTauriRuntime } from '@/services/repository';
import type { MediaAsset } from '@/types/domain';
import { sanitizeFilename } from '@/utils/url';

export const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024;

export function readFileAsDataUrl(file: File, maxBytes = MAX_IMAGE_UPLOAD_BYTES): Promise<string> {
  if (file.size > maxBytes) {
    return Promise.reject(
      new Error(`图片体积超出上限（最大 ${Math.round(maxBytes / (1024 * 1024))}MB）`),
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

export function resolveAssetUrl(asset: MediaAsset | null | undefined, useThumb = true): string | null {
  if (!asset) return null;
  if (asset.previewUrl) return asset.previewUrl;
  if (isTauriRuntime()) {
    const targetPath = useThumb ? asset.thumbPath : asset.filePath;
    if (!targetPath) return null;
    return convertFileSrc(targetPath);
  }
  return null;
}

export function resolveItemCoverSrc(item: {
  coverAssetId?: string | null;
  coverUrl?: string | null;
}): string | null {
  if (item.coverAssetId) return `arecord-asset://${item.coverAssetId}`;
  return item.coverUrl ?? null;
}

function isMobileViewportOrUA(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export async function shareOrDownloadBlob(filename: string, blob: Blob): Promise<'shared' | 'downloaded'> {
  const safeName = sanitizeFilename(filename);
  if (isMobileViewportOrUA() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], safeName, { type: blob.type || 'application/octet-stream' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: safeName });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}

export async function shareOrDownloadBase64(
  filename: string,
  dataBase64: string,
  mime = 'application/zip',
): Promise<'shared' | 'downloaded'> {
  const clean = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
  const binStr = atob(clean);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  return shareOrDownloadBlob(filename, new Blob([bytes], { type: mime }));
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  void shareOrDownloadBlob(filename, new Blob([content], { type: mime }));
}

export function triggerDataUrlDownload(filename: string, dataUrl: string) {
  const mimeMatch = dataUrl.match(/^data:([^;,]+)/);
  const mime = mimeMatch?.[1] || 'image/png';
  void shareOrDownloadBase64(filename, dataUrl, mime);
}
