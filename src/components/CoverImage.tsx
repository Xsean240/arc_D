import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { getRepository, isTauriRuntime } from '@/services/repository';
import { resolveAssetUrl } from '@/utils/file';

const BROWSER_PROXY_HOSTS = new Set(['uploads.mangadex.org']);

function shouldPreProxyInBrowser(url: string): boolean {
  if (isTauriRuntime()) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && BROWSER_PROXY_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function toDevImageProxyUrl(url: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}

interface CoverImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fallback?: ReactNode;
}

/**
 * 封面图片组件：
 * 1. 默认携带 no-referrer，减少第三方图床防盗链拦截
 * 2. 对明确限制浏览器直连的图床（如 uploads.mangadex.org）或在直连失败时，
 *    在浏览器预览模式下自动回退至同源受限图片代理 /api/image-proxy
 * 3. 若最终仍不可加载，平滑回退为自定义占位，不展示破图图标
 */
export function CoverImage({
  src,
  alt,
  className,
  loading = 'lazy',
  fallback = null,
}: CoverImageProps) {
  const rawSrc = src?.trim() || '';
  const isLocalAsset = rawSrc.startsWith('arecord-asset://');
  const assetId = isLocalAsset ? rawSrc.slice('arecord-asset://'.length) : '';

  const { data: localAsset } = useQuery({
    queryKey: ['media', assetId],
    queryFn: () => getRepository().getMediaAsset(assetId),
    enabled: isLocalAsset && Boolean(assetId),
  });

  const cleanSrc = isLocalAsset ? (resolveAssetUrl(localAsset, true) ?? '') : rawSrc;
  const initialUseProxy = cleanSrc.startsWith('https://') && shouldPreProxyInBrowser(cleanSrc);

  const [useProxy, setUseProxy] = useState(initialUseProxy);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setUseProxy(cleanSrc.startsWith('https://') && shouldPreProxyInBrowser(cleanSrc));
    setFailed(false);
  }, [cleanSrc]);

  if (!cleanSrc || failed) {
    return <>{fallback}</>;
  }

  const resolvedSrc =
    useProxy && !isTauriRuntime() && cleanSrc.startsWith('https://')
      ? toDevImageProxyUrl(cleanSrc)
      : cleanSrc;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (!useProxy && !isTauriRuntime() && cleanSrc.startsWith('https://')) {
          setUseProxy(true);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}
