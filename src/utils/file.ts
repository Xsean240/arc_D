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
    const rel = useThumb ? asset.thumbPath : asset.filePath;
    return convertFileSrc(rel);
  }
  return null;
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function triggerDataUrlDownload(filename: string, dataUrl: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = sanitizeFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
}
