import {
  Bold,
  Check,
  Columns2,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  Maximize2,
  Pencil,
  Quote,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { getRepository } from '@/services/repository';
import { pushBackHandler } from '@/utils/backStack';
import type { SemanticHighlightToken } from '@/types/domain';
import { readFileAsDataUrl } from '@/utils/file';
import { HIGHLIGHT_TOKENS } from '@/utils/markdown';

export interface LinkCandidate {
  id: string;
  title: string;
  categoryName?: string;
}

interface MarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  linkCandidates?: LinkCandidate[];
  editorTitle?: string;
}

const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || '');
const MOD_LABEL = IS_MAC ? '⌘' : 'Ctrl+';

function ToolbarIconButton({
  label,
  shortcut,
  disabled,
  active,
  onClick,
  children,
}: {
  label: string;
  shortcut: string;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <div className="group relative inline-flex">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={`${label} (${shortcut})`}
        title={`${label}（${shortcut}）`}
        className="pressable rounded-lg p-1.5 transition-colors hover:bg-black/5 disabled:opacity-40"
        style={{
          backgroundColor: active ? 'var(--accent-soft)' : undefined,
          color: active ? 'var(--accent)' : undefined,
        }}
      >
        {children}
      </button>
      <div
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-40 mt-1.5 hidden -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 sm:flex"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <span className="font-medium">{label}</span>
        <kbd
          className="rounded px-1 py-0.5 font-mono text-[10px]"
          style={{
            backgroundColor: 'var(--surface-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {shortcut}
        </kbd>
      </div>
    </div>
  );
}

export function MarkdownEditor({
  value,
  onChange,
  placeholder = '写下此刻的感受，支持 Markdown、语义高亮、直接粘贴/插入图片与 [[ 双链引用...',
  rows = 6,
  linkCandidates = [],
  editorTitle = '正文书写',
}: MarkdownEditorProps) {
  const repo = getRepository();
  const inlineRef = useRef<HTMLTextAreaElement | null>(null);
  const expandedRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [expandedLayout, setExpandedLayout] = useState<'write' | 'split' | 'preview'>('split');
  const [showHighlightMenu, setShowHighlightMenu] = useState(false);
  const [linkQuery, setLinkQuery] = useState<string | null>(null);
  const [imageNote, setImageNote] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  // 大框书写打开时，Esc 与安卓系统侧滑返回均优先仅收起大框，绝不误关底层表单弹窗
  useEffect(() => {
    if (!expanded) return;
    const popBack = pushBackHandler(() => setExpanded(false));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    requestAnimationFrame(() => {
      expandedRef.current?.focus();
    });
    return () => {
      popBack();
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [expanded]);

  const activeTextarea = () => (expanded ? expandedRef.current : inlineRef.current);

  const insertAtCursor = (snippet: string) => {
    const el = activeTextarea();
    if (!el) {
      onChange(`${value}${snippet}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = `${value.slice(0, start)}${snippet}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + snippet.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const wrapSelection = (before: string, after: string, fallback = '文本') => {
    const el = activeTextarea();
    if (!el) {
      onChange(`${value}${before}${fallback}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || fallback;
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const prefixCurrentLine = (prefix: string) => {
    const el = activeTextarea();
    if (!el) {
      onChange(`${value}\n${prefix}`);
      return;
    }
    const start = el.selectionStart;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const next = `${value.slice(0, lineStart)}${prefix}${value.slice(lineStart)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length);
    });
  };

  const applyHighlight = (token: SemanticHighlightToken) => {
    wrapSelection(`==[${token}]`, '==', '高亮内容');
    setShowHighlightMenu(false);
  };

  const insertImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setImageNote('仅支持插入图片文件');
      return;
    }
    setUploadingImage(true);
    setImageNote('正在存入本地媒体库...');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const asset = await repo.importImageBase64(dataUrl, 'balanced');
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[\[\]()]/g, '') || '插图';
      const prefix = value && !value.endsWith('\n') ? '\n' : '';
      insertAtCursor(`${prefix}![${alt}](arecord-asset://${asset.id})\n`);
      setImageNote('已存入本地并插入正文（离线可见，导出 PDF / HTML 自动内嵌）');
    } catch (err) {
      setImageNote(err instanceof Error ? err.message : '插入图片失败');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleImageInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await insertImageFile(file);
    }
    e.target.value = '';
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    void insertImageFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLTextAreaElement>) => {
    const file = Array.from(e.dataTransfer?.files ?? []).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    void insertImageFile(file);
  };

  const handleEditorKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const key = e.key.toLowerCase();

    if (!e.shiftKey && key === '1') {
      e.preventDefault();
      prefixCurrentLine('# ');
    } else if (!e.shiftKey && key === '2') {
      e.preventDefault();
      prefixCurrentLine('## ');
    } else if (!e.shiftKey && key === '3') {
      e.preventDefault();
      prefixCurrentLine('### ');
    } else if (!e.shiftKey && key === 'b') {
      e.preventDefault();
      wrapSelection('**', '**', '加粗文本');
    } else if (!e.shiftKey && key === 'i') {
      e.preventDefault();
      wrapSelection('*', '*', '斜体文本');
    } else if (e.shiftKey && key === 'q') {
      e.preventDefault();
      prefixCurrentLine('> ');
    } else if (e.shiftKey && key === 'l') {
      e.preventDefault();
      prefixCurrentLine('- ');
    } else if (e.shiftKey && key === 'h') {
      e.preventDefault();
      applyHighlight('yellow');
    } else if (!e.shiftKey && key === 'k' && linkCandidates.length > 0) {
      e.preventDefault();
      setLinkQuery((q) => (q === null ? '' : null));
    } else if (e.shiftKey && key === 'i') {
      e.preventDefault();
      imageInputRef.current?.click();
    } else if (e.shiftKey && key === 'p') {
      e.preventDefault();
      if (expanded) {
        setExpandedLayout((l) => (l === 'preview' ? 'split' : 'preview'));
      } else {
        setPreview((v) => !v);
      }
    } else if (e.shiftKey && key === 'e') {
      e.preventDefault();
      setExpanded((v) => !v);
    }
  };

  const insertLinkCard = (candidate: LinkCandidate) => {
    const el = activeTextarea();
    const tag = `[[arecord:${candidate.id}|${candidate.title}]]`;
    if (!el) {
      onChange(`${value}${tag}`);
      setLinkQuery(null);
      return;
    }
    const pos = el.selectionStart;
    const beforeCursor = value.slice(0, pos);
    const triggerIdx = Math.max(beforeCursor.lastIndexOf('[['), beforeCursor.lastIndexOf('@'));
    const replaceFrom = linkQuery !== null && triggerIdx >= 0 ? triggerIdx : pos;
    const next = `${value.slice(0, replaceFrom)}${tag}${value.slice(pos)}`;
    onChange(next);
    setLinkQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      const caret = replaceFrom + tag.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleTextChange = (nextVal: string, cursorPos: number) => {
    onChange(nextVal);
    if (linkCandidates.length === 0) return;
    const before = nextVal.slice(0, cursorPos);
    const match = before.match(/(?:\[\[|@)([^\s\[\]@]{0,24})$/);
    setLinkQuery(match ? match[1] : null);
  };

  const filteredLinks =
    linkQuery === null
      ? []
      : linkCandidates
          .filter((c) => c.title.toLowerCase().includes(linkQuery.toLowerCase()))
          .slice(0, 6);

  const charCount = value.replace(/\s/g, '').length;

  const renderFormatButtons = (isDisabled: boolean) => (
    <div className="flex flex-wrap items-center gap-0.5">
      <ToolbarIconButton
        label="一级标题"
        shortcut={`${MOD_LABEL}1`}
        disabled={isDisabled}
        onClick={() => prefixCurrentLine('# ')}
      >
        <Heading1 className="h-3.5 w-3.5" />
      </ToolbarIconButton>
      <ToolbarIconButton
        label="二级标题"
        shortcut={`${MOD_LABEL}2`}
        disabled={isDisabled}
        onClick={() => prefixCurrentLine('## ')}
      >
        <Heading2 className="h-3.5 w-3.5" />
      </ToolbarIconButton>
      <ToolbarIconButton
        label="三级标题"
        shortcut={`${MOD_LABEL}3`}
        disabled={isDisabled}
        onClick={() => prefixCurrentLine('### ')}
      >
        <Heading3 className="h-3.5 w-3.5" />
      </ToolbarIconButton>
      <ToolbarIconButton
        label="加粗"
        shortcut={`${MOD_LABEL}B`}
        disabled={isDisabled}
        onClick={() => wrapSelection('**', '**', '加粗文本')}
      >
        <Bold className="h-3.5 w-3.5" />
      </ToolbarIconButton>
      <ToolbarIconButton
        label="斜体"
        shortcut={`${MOD_LABEL}I`}
        disabled={isDisabled}
        onClick={() => wrapSelection('*', '*', '斜体文本')}
      >
        <Italic className="h-3.5 w-3.5" />
      </ToolbarIconButton>
      <ToolbarIconButton
        label="引用"
        shortcut={`${MOD_LABEL}Shift+Q`}
        disabled={isDisabled}
        onClick={() => prefixCurrentLine('> ')}
      >
        <Quote className="h-3.5 w-3.5" />
      </ToolbarIconButton>
      <ToolbarIconButton
        label="无序列表"
        shortcut={`${MOD_LABEL}Shift+L`}
        disabled={isDisabled}
        onClick={() => prefixCurrentLine('- ')}
      >
        <List className="h-3.5 w-3.5" />
      </ToolbarIconButton>

      {/* 主题自适应语义高亮色板 */}
      <div className="relative">
        <ToolbarIconButton
          label="语义高亮"
          shortcut={`${MOD_LABEL}Shift+H`}
          disabled={isDisabled}
          active={showHighlightMenu}
          onClick={() => setShowHighlightMenu((v) => !v)}
        >
          <Highlighter className="h-3.5 w-3.5" />
        </ToolbarIconButton>
        {showHighlightMenu && !isDisabled && (
          <div
            className="absolute left-0 top-9 z-40 flex gap-1.5 rounded-xl border p-1.5 shadow-lg"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {HIGHLIGHT_TOKENS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => applyHighlight(t.id)}
                className="rounded-lg px-2 py-1 text-[11px] font-medium"
                style={{ backgroundColor: t.cssVar }}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 正文插入本地图片（亦支持直接 Ctrl+V 粘贴或拖拽图片） */}
      <ToolbarIconButton
        label="插入本地图片"
        shortcut={`${MOD_LABEL}Shift+I`}
        disabled={isDisabled || uploadingImage}
        onClick={() => imageInputRef.current?.click()}
      >
        <ImagePlus className="h-3.5 w-3.5" />
      </ToolbarIconButton>

      {linkCandidates.length > 0 && (
        <ToolbarIconButton
          label="双向关联条目"
          shortcut={`${MOD_LABEL}K / [[`}
          disabled={isDisabled}
          active={linkQuery !== null}
          onClick={() => setLinkQuery((q) => (q === null ? '' : null))}
        >
          <Link2 className="h-3.5 w-3.5" />
        </ToolbarIconButton>
      )}
    </div>
  );

  const renderLinkPicker = () =>
    linkQuery !== null && (
      <div
        className="border-b p-2 text-xs"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div
          className="mb-1 flex items-center justify-between"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>插入关联条目（匹配 “{linkQuery || '全部'}”）</span>
          <button type="button" onClick={() => setLinkQuery(null)}>
            关闭
          </button>
        </div>
        {filteredLinks.length === 0 ? (
          <p className="py-1 opacity-70">无匹配条目</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {filteredLinks.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => insertLinkCard(c)}
                className="rounded-lg px-2.5 py-1 text-left transition-colors"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {c.title}
              </button>
            ))}
          </div>
        )}
      </div>
    );

  const expandedModal =
    expanded && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${editorTitle} · 大框书写`}
            onClick={() => setExpanded(false)}
            className="animate-backdrop-enter fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-0 backdrop-blur-xs sm:p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal-enter flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden border shadow-2xl sm:h-[88dvh] sm:rounded-3xl"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {/* 专注写作顶栏 */}
              <div
                className="safe-header-pt flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 pb-3 sm:px-5 sm:py-3"
                style={{
                  backgroundColor: 'var(--surface-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <h3 className="truncate text-sm font-semibold">{editorTitle}</h3>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[11px] tabular-nums"
                    style={{
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {charCount} 字
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="inline-flex rounded-xl p-0.5 text-[11px] font-medium"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedLayout('write')}
                      className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
                      style={{
                        backgroundColor:
                          expandedLayout === 'write' ? 'var(--surface-elevated)' : 'transparent',
                        color:
                          expandedLayout === 'write'
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>专注写作</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedLayout('split')}
                      className="pressable hidden items-center gap-1 rounded-lg px-2.5 py-1 md:inline-flex"
                      style={{
                        backgroundColor:
                          expandedLayout === 'split' ? 'var(--surface-elevated)' : 'transparent',
                        color:
                          expandedLayout === 'split'
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      <Columns2 className="h-3 w-3" />
                      <span>分栏预览</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedLayout('preview')}
                      className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1"
                      style={{
                        backgroundColor:
                          expandedLayout === 'preview' ? 'var(--surface-elevated)' : 'transparent',
                        color:
                          expandedLayout === 'preview'
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      <Eye className="h-3 w-3" />
                      <span>预览</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    title="完成并回到表单 (Esc)"
                    className="pressable inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>完成书写</span>
                  </button>
                </div>
              </div>

              {/* 格式化工具栏 */}
              <div
                className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {renderFormatButtons(expandedLayout === 'preview')}
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  支持直接粘贴 / 拖入本地图片 · 悬停图标查看快捷键
                </span>
              </div>

              {imageNote && (
                <div
                  className="flex items-center justify-between border-b px-4 py-1.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--accent)',
                  }}
                >
                  <span>{imageNote}</span>
                  <button type="button" onClick={() => setImageNote(null)}>
                    知道了
                  </button>
                </div>
              )}

              {expandedLayout !== 'preview' && renderLinkPicker()}

              {/* 宽敞主体编辑区 */}
              <div className="min-h-0 flex-1 overflow-hidden">
                {expandedLayout === 'preview' ? (
                  <div className="custom-scrollbar h-full overflow-y-auto px-6 py-5">
                    <div className="mx-auto max-w-3xl">
                      <MarkdownRenderer content={value} />
                    </div>
                  </div>
                ) : expandedLayout === 'split' ? (
                  <div
                    className="grid h-full grid-cols-1 divide-y md:grid-cols-2 md:divide-x md:divide-y-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <textarea
                      ref={expandedRef}
                      value={value}
                      onKeyDown={handleEditorKeyDown}
                      onPaste={handlePaste}
                      onDrop={handleDrop}
                      onChange={(e) => handleTextChange(e.target.value, e.target.selectionStart)}
                      placeholder={placeholder}
                      className="custom-scrollbar h-full w-full resize-none bg-transparent p-5 text-[15px] leading-7 outline-none"
                    />
                    <div
                      className="custom-scrollbar hidden h-full overflow-y-auto p-5 md:block"
                      style={{ backgroundColor: 'var(--surface-card)' }}
                    >
                      <MarkdownRenderer content={value} />
                    </div>
                  </div>
                ) : (
                  <textarea
                    ref={expandedRef}
                    value={value}
                    onKeyDown={handleEditorKeyDown}
                    onPaste={handlePaste}
                    onDrop={handleDrop}
                    onChange={(e) => handleTextChange(e.target.value, e.target.selectionStart)}
                    placeholder={placeholder}
                    className="custom-scrollbar mx-auto block h-full w-full max-w-3xl resize-none bg-transparent px-6 py-5 text-[15px] leading-7 outline-none"
                  />
                )}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleImageInputChange(e)}
      />

      <div
        className="relative rounded-2xl border"
        style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
      >
        {/* 顶部快捷工具栏（overflow-visible 保证悬停快捷键提示完整展示） */}
        <div
          className="relative z-20 flex flex-wrap items-center justify-between gap-1 rounded-t-2xl border-b px-2 py-1.5"
          style={{ backgroundColor: 'var(--surface-subtle)', borderColor: 'var(--border-subtle)' }}
        >
          {renderFormatButtons(preview)}

          <div className="flex items-center gap-1">
            <div className="group relative inline-flex">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                title={`大框书写（${MOD_LABEL}Shift+E）`}
                className="pressable inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                <Maximize2 className="h-3 w-3" />
                <span>大框书写</span>
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute right-0 top-full z-40 mt-1.5 hidden items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 sm:flex"
                style={{
                  backgroundColor: 'var(--surface-elevated)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>宽屏专注书写</span>
                <kbd
                  className="rounded px-1 py-0.5 font-mono text-[10px]"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {MOD_LABEL}Shift+E
                </kbd>
              </div>
            </div>

            <div className="group relative inline-flex">
              <button
                type="button"
                onClick={() => setPreview((v) => !v)}
                title={`${preview ? '返回编辑' : '切换预览'}（${MOD_LABEL}Shift+P）`}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: preview ? 'var(--accent-soft)' : 'transparent',
                  color: preview ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {preview ? <Pencil className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {preview ? '编辑' : '预览'}
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute right-0 top-full z-40 mt-1.5 hidden items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 sm:flex"
                style={{
                  backgroundColor: 'var(--surface-elevated)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>{preview ? '返回编辑' : '实时预览'}</span>
                <kbd
                  className="rounded px-1 py-0.5 font-mono text-[10px]"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {MOD_LABEL}Shift+P
                </kbd>
              </div>
            </div>
          </div>
        </div>

        {imageNote && !expanded && (
          <div
            className="flex items-center justify-between border-b px-3 py-1.5 text-[11px]"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--accent)',
            }}
          >
            <span>{imageNote}</span>
            <button type="button" onClick={() => setImageNote(null)}>
              关闭
            </button>
          </div>
        )}

        {!preview && renderLinkPicker()}

        {preview ? (
          <div className="min-h-[140px] p-3">
            <MarkdownRenderer content={value} />
          </div>
        ) : (
          <textarea
            ref={inlineRef}
            rows={rows}
            value={value}
            onKeyDown={handleEditorKeyDown}
            onPaste={handlePaste}
            onDrop={handleDrop}
            onChange={(e) => handleTextChange(e.target.value, e.target.selectionStart)}
            placeholder={placeholder}
            className="custom-scrollbar w-full resize-y rounded-b-2xl bg-transparent p-3 text-sm leading-relaxed outline-none"
          />
        )}
      </div>
      {expandedModal}
    </>
  );
}
