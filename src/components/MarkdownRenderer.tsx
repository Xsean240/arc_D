import { useQuery } from '@tanstack/react-query';
import { Image as ImageIcon, Link2, Unlink } from 'lucide-react';
import { Fragment } from 'react';
import { CoverImage } from '@/components/CoverImage';
import { getRepository } from '@/services/repository';
import { resolveAssetUrl } from '@/utils/file';
import {
  parseInlineTokens,
  parseStandaloneImageLine,
  type InlineToken,
} from '@/utils/markdown';
import { safeExternalHref } from '@/utils/url';

interface MarkdownRendererProps {
  content: string;
  /** 已知存在的条目 ID -> 实时标题映射；若传入且不包含某目标 ID，则降级渲染为「已删除条目」 */
  existingItemsById?: Map<string, string>;
  onOpenLink?: (itemId: string) => void;
}

function InlineMarkdownImage({ src, alt }: { src: string; alt: string }) {
  const repo = getRepository();
  const isLocalAsset = src.startsWith('arecord-asset://');
  const assetId = isLocalAsset ? src.slice('arecord-asset://'.length) : '';

  const { data: asset } = useQuery({
    queryKey: ['media', assetId],
    queryFn: () => repo.getMediaAsset(assetId),
    enabled: isLocalAsset && Boolean(assetId),
  });

  const resolvedSrc = isLocalAsset
    ? resolveAssetUrl(asset, false)
    : safeExternalHref(src);

  if (!resolvedSrc) {
    return (
      <span
        className="my-1 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs"
        style={{
          backgroundColor: 'var(--surface-subtle)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <ImageIcon className="h-3.5 w-3.5 opacity-60" />
        <span>{alt || (isLocalAsset ? '本地图片加载中…' : '无效图片地址')}</span>
      </span>
    );
  }

  return (
    <figure className="my-2 overflow-hidden">
      <div
        className="inline-block max-w-full overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: 'var(--surface-subtle)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <CoverImage
          src={resolvedSrc}
          alt={alt || '正文配图'}
          className="max-h-[420px] max-w-full object-contain"
          fallback={
            <div
              className="flex items-center gap-1.5 px-4 py-3 text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ImageIcon className="h-4 w-4 opacity-50" />
              <span>图片加载失败：{alt || src}</span>
            </div>
          }
        />
      </div>
      {alt && (
        <figcaption
          className="mt-1 text-[11px]"
          style={{ color: 'var(--text-secondary)' }}
        >
          {alt}
        </figcaption>
      )}
    </figure>
  );
}

function renderInline(
  tokens: InlineToken[],
  existingItemsById?: Map<string, string>,
  onOpenLink?: (itemId: string) => void,
) {
  return tokens.map((tok, idx) => {
    if (tok.type === 'text') {
      return <Fragment key={idx}>{tok.text}</Fragment>;
    }
    if (tok.type === 'image' && tok.src) {
      return <InlineMarkdownImage key={idx} src={tok.src} alt={tok.text} />;
    }
    if (tok.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold">
          {tok.text}
        </strong>
      );
    }
    if (tok.type === 'italic') {
      return (
        <em key={idx} className="italic">
          {tok.text}
        </em>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          className="rounded px-1 py-0.5 text-[0.88em]"
          style={{ backgroundColor: 'var(--surface-subtle)' }}
        >
          {tok.text}
        </code>
      );
    }
    if (tok.type === 'highlight') {
      return (
        <mark
          key={idx}
          className="rounded px-1 py-0.5 text-inherit"
          style={{ backgroundColor: `var(--hl-${tok.color ?? 'yellow'})` }}
        >
          {tok.text}
        </mark>
      );
    }
    // 双向关联卡片：优先展示实时标题；若目标已删则优雅降级为置灰快照标题
    const targetId = tok.targetId ?? '';
    const isDeleted = existingItemsById !== undefined && !existingItemsById.has(targetId);
    const displayTitle = existingItemsById?.get(targetId) ?? tok.text;

    if (isDeleted) {
      return (
        <span
          key={idx}
          title="关联条目已删除"
          className="mx-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs line-through opacity-60"
          style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
        >
          <Unlink className="h-3 w-3" />
          {displayTitle}（已删除）
        </span>
      );
    }

    return (
      <button
        key={idx}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenLink?.(targetId);
        }}
        className="mx-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium transition-opacity hover:opacity-80"
        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
      >
        <Link2 className="h-3 w-3" />
        {displayTitle}
      </button>
    );
  });
}

export function MarkdownRenderer({
  content,
  existingItemsById,
  onOpenLink,
}: MarkdownRendererProps) {
  if (!content.trim()) {
    return (
      <p className="text-sm italic" style={{ color: 'var(--text-secondary)' }}>
        （无正文）
      </p>
    );
  }

  const lines = content.split('\n');

  return (
    <div className="flex flex-col gap-1.5 text-sm leading-relaxed">
      {lines.map((line, i) => {
        if (!line.trim()) {
          return <div key={i} className="h-1.5" />;
        }
        const standaloneImg = parseStandaloneImageLine(line);
        if (standaloneImg) {
          return <InlineMarkdownImage key={i} src={standaloneImg.src} alt={standaloneImg.alt} />;
        }
        if (line.startsWith('### ')) {
          return (
            <h4 key={i} className="mt-1 text-sm font-semibold">
              {renderInline(parseInlineTokens(line.slice(4)), existingItemsById, onOpenLink)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={i} className="mt-1.5 text-base font-semibold">
              {renderInline(parseInlineTokens(line.slice(3)), existingItemsById, onOpenLink)}
            </h3>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h2 key={i} className="mt-2 text-lg font-semibold">
              {renderInline(parseInlineTokens(line.slice(2)), existingItemsById, onOpenLink)}
            </h2>
          );
        }
        if (line.startsWith('> ')) {
          return (
            <blockquote
              key={i}
              className="border-l-2 pl-3 text-sm"
              style={{ borderColor: 'var(--accent)', color: 'var(--text-secondary)' }}
            >
              {renderInline(parseInlineTokens(line.slice(2)), existingItemsById, onOpenLink)}
            </blockquote>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span style={{ color: 'var(--accent)' }}>•</span>
              <span className="flex-1">
                {renderInline(parseInlineTokens(line.slice(2)), existingItemsById, onOpenLink)}
              </span>
            </div>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {renderInline(parseInlineTokens(line), existingItemsById, onOpenLink)}
          </p>
        );
      })}
    </div>
  );
}
