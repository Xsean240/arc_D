import type { SemanticHighlightToken } from '@/types/domain';

export const HIGHLIGHT_TOKENS: {
  id: SemanticHighlightToken;
  label: string;
  cssVar: string;
}[] = [
  { id: 'yellow', label: '暖黄', cssVar: 'var(--hl-yellow)' },
  { id: 'green', label: '松绿', cssVar: 'var(--hl-green)' },
  { id: 'blue', label: '晴蓝', cssVar: 'var(--hl-blue)' },
  { id: 'pink', label: '樱粉', cssVar: 'var(--hl-pink)' },
  { id: 'purple', label: '丁香', cssVar: 'var(--hl-purple)' },
];

export interface InlineToken {
  type: 'text' | 'bold' | 'italic' | 'code' | 'highlight' | 'link' | 'image';
  text: string;
  color?: SemanticHighlightToken;
  targetId?: string;
  src?: string;
}

const VALID_COLORS = new Set<string>(['yellow', 'green', 'blue', 'pink', 'purple']);

/** 提取正文中引用的本地媒体资产 ID（arecord-asset://<id>），用于同步 entry_media 引用计数 */
export function extractInlineImageAssetIds(markdown: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const re = /!\[[^\]]*\]\(arecord-asset:\/\/([a-zA-Z0-9_-]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown)) !== null) {
    const id = m[1];
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/** 检测整行是否为独立图片语法 ![alt](src) */
export function parseStandaloneImageLine(line: string): { alt: string; src: string } | null {
  const m = line.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
  if (!m) return null;
  return { alt: m[1].trim(), src: m[2].trim() };
}

/** 解析单行 Markdown 文本中的行内样式：图片、加粗、斜体、行内代码、语义高亮 ==[token]text==、双链 [[arecord:uuid|title]] */
export function parseInlineTokens(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern =
    /(!\[([^\]]*)\]\(([^)\s]+)\)|\[\[arecord:([^|\]]+)\|([^\]]+)\]\]|==\[(yellow|green|blue|pink|purple)\](.+?)==|==(.+?)==|\*\*(.+?)\*\*|\*(.+?)\*|`([^`]+)`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: line.slice(lastIndex, match.index) });
    }

    if (match[3]) {
      tokens.push({ type: 'image', text: (match[2] ?? '').trim(), src: match[3].trim() });
    } else if (match[4] && match[5]) {
      tokens.push({ type: 'link', targetId: match[4].trim(), text: match[5].trim() });
    } else if (match[6] && match[7]) {
      const color = VALID_COLORS.has(match[6])
        ? (match[6] as SemanticHighlightToken)
        : 'yellow';
      tokens.push({ type: 'highlight', color, text: match[7] });
    } else if (match[8]) {
      tokens.push({ type: 'highlight', color: 'yellow', text: match[8] });
    } else if (match[9]) {
      tokens.push({ type: 'bold', text: match[9] });
    } else if (match[10]) {
      tokens.push({ type: 'italic', text: match[10] });
    } else if (match[11]) {
      tokens.push({ type: 'code', text: match[11] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', text: line.slice(lastIndex) });
  }

  return tokens;
}

/** 统一导出降级规则：双链转为可读标题，语义高亮按规则降级为标准 ==高亮== 或纯净文本 */
export function degradeMarkdownForExport(
  markdown: string,
  options: {
    highlightMode: 'standard' | 'plain';
    liveTitleById?: Map<string, string>;
  },
): string {
  let out = markdown.replace(
    /\[\[arecord:([^|\]]+)\|([^\]]+)\]\]/g,
    (_m, id: string, snapshotTitle: string) => {
      const liveTitle = options.liveTitleById?.get(id.trim());
      return `《${liveTitle ?? snapshotTitle.trim()}》`;
    },
  );

  if (options.highlightMode === 'plain') {
    out = out.replace(/==\[(?:yellow|green|blue|pink|purple)\](.+?)==/g, '$1');
    out = out.replace(/==(.+?)==/g, '$1');
  } else {
    out = out.replace(/==\[(?:yellow|green|blue|pink|purple)\](.+?)==/g, '==$1==');
  }

  return out;
}
