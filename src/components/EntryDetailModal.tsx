import {
  BookmarkSimple,
  CalendarBlank,
  CaretDown,
  CaretRight,
  Clock,
  DownloadSimple,
  FileHtml,
  FilePdf,
  NotePencil,
  PencilSimple,
  Plus,
  ShareNetwork,
  Star,
  Trash,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { ModalShell } from '@/components/ModalShell';
import type { Category, Entry } from '@/types/domain';

const PRECISION_LABEL: Record<Entry['datePrecision'], string> = {
  day: '精确到日',
  month: '精确到月',
  year: '精确到年',
};

function formatDateDisplay(entry: Entry): string {
  if (entry.entryType !== 'full_round') return entry.occurredOn;
  if (!entry.endedOn) return `${entry.occurredOn} ~ 进行中`;
  if (entry.endedOn === entry.occurredOn) return entry.occurredOn;
  return `${entry.occurredOn} ~ ${entry.endedOn}`;
}

function formatIsoBrief(iso: string): string {
  return iso.replace('T', ' ').slice(0, 16);
}

interface EntryDetailModalProps {
  entry: Entry;
  itemTitle: string;
  category: Category;
  parentRound?: Entry | null;
  childNotes?: Entry[];
  existingItemsById: Map<string, string>;
  onClose: () => void;
  onEdit: (entry: Entry) => void;
  onDelete?: (entryId: string) => void;
  onShare: (entry: Entry) => void;
  onExportMd: (entry: Entry) => void;
  onExportPdf?: (entry: Entry) => Promise<void> | void;
  onExportHtml?: (entry: Entry) => Promise<void> | void;
  onOpenEntry: (target: Entry) => void;
  onAddChildNote?: (round: Entry) => void;
  onOpenLinkedItem: (itemId: string) => void;
}

export function EntryDetailModal({
  entry,
  itemTitle,
  category,
  parentRound = null,
  childNotes = [],
  existingItemsById,
  onClose,
  onEdit,
  onDelete,
  onShare,
  onExportMd,
  onExportPdf,
  onExportHtml,
  onOpenEntry,
  onAddChildNote,
  onOpenLinkedItem,
}: EntryDetailModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notesCollapsed, setNotesCollapsed] = useState(false);
  const [exportingDoc, setExportingDoc] = useState<'pdf' | 'html' | null>(null);

  const isLogMode = category.recordMode === 'log';
  const isFullRound = entry.entryType === 'full_round';
  const isOngoing = isFullRound && !entry.endedOn;

  const badgeText = isFullRound
    ? `第 ${entry.roundNumber ?? '?'} 次品鉴`
    : entry.entryType === 'progress_note'
      ? `过程随记${entry.progressLabel ? ` · ${entry.progressLabel}` : ''}`
      : '日志';

  return (
    <ModalShell
      ariaLabel={`${itemTitle} · ${badgeText} 详情`}
      hakimiTag="MANUSCRIPT // READING FOLIO"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      headerLeft={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-0.5 text-xs font-medium"
            style={{
              backgroundColor:
                entry.entryType === 'progress_note'
                  ? 'var(--surface-subtle)'
                  : 'var(--accent-soft)',
              color:
                entry.entryType === 'progress_note'
                  ? 'var(--text-secondary)'
                  : 'var(--accent)',
            }}
          >
            {entry.entryType === 'progress_note' ? (
              <NotePencil weight="duotone" className="h-3.5 w-3.5" />
            ) : (
              <BookmarkSimple weight="duotone" className="h-3.5 w-3.5" />
            )}
            <span>{badgeText}</span>
          </span>
          {isOngoing && (
            <span
              className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: 'var(--hl-yellow)', color: 'var(--text-primary)' }}
            >
              进行中
            </span>
          )}
          <span className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
            {itemTitle}
          </span>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {onExportPdf && (
              <button
                type="button"
                disabled={exportingDoc !== null}
                onClick={async () => {
                  setExportingDoc('pdf');
                  try {
                    await onExportPdf(entry);
                  } finally {
                    setExportingDoc(null);
                  }
                }}
                title="生成含内嵌图片的排版文档并另存为 PDF"
                className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <FilePdf weight="duotone" className="h-3.5 w-3.5" />
                <span>{exportingDoc === 'pdf' ? '准备 PDF…' : '导出 PDF'}</span>
              </button>
            )}
            {onExportHtml && (
              <button
                type="button"
                disabled={exportingDoc !== null}
                onClick={async () => {
                  setExportingDoc('html');
                  try {
                    await onExportHtml(entry);
                  } finally {
                    setExportingDoc(null);
                  }
                }}
                title="将全部图片内嵌进单个离线 HTML 文件，分享不裂图"
                className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
              >
                <FileHtml weight="duotone" className="h-3.5 w-3.5" />
                <span>{exportingDoc === 'html' ? '打包中…' : '单文件 HTML'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onShare(entry)}
              className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
            >
              <ShareNetwork weight="duotone" className="h-3.5 w-3.5" />
              <span>分享长图</span>
            </button>
            <button
              type="button"
              onClick={() => onExportMd(entry)}
              className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-primary)' }}
            >
              <DownloadSimple weight="duotone" className="h-3.5 w-3.5" />
              <span>导出 MD</span>
            </button>
            {!isLogMode &&
              onDelete &&
              (confirmDelete ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      onDelete(entry.id);
                    }}
                    className="pressable rounded-xl bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    确认删除
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="pressable rounded-xl px-2.5 py-1.5 text-xs"
                    style={{ backgroundColor: 'var(--surface-subtle)' }}
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="pressable inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-red-500"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  <Trash weight="duotone" className="h-3.5 w-3.5" />
                  <span>删除</span>
                </button>
              ))}
          </div>

          <button
            type="button"
            onClick={() => onEdit(entry)}
            className="pressable inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <PencilSimple weight="duotone" className="h-4 w-4" />
            <span>编辑 / 调整记录</span>
          </button>
        </div>
      }
    >
      {/* 元信息胶囊行 */}
      <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
        <span
          className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 tabular-nums"
          style={{ backgroundColor: 'var(--surface-subtle)' }}
        >
          <CalendarBlank weight="duotone" className="h-3.5 w-3.5" />
          <span>{formatDateDisplay(entry)}</span>
          <span className="opacity-70">（{PRECISION_LABEL[entry.datePrecision]}）</span>
        </span>

        {category.enableRating && entry.entryType !== 'progress_note' && (
          <span
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-semibold tabular-nums"
            style={{
              backgroundColor: entry.rating !== null ? 'var(--accent-soft)' : 'var(--surface-subtle)',
              color: entry.rating !== null ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <Star weight="fill" className="h-3.5 w-3.5" />
            <span>{entry.rating !== null ? `${entry.rating.toFixed(1)} / 10` : '未评分'}</span>
          </span>
        )}

        {parentRound && (
          <button
            type="button"
            onClick={() => onOpenEntry(parentRound)}
            className="pressable inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <BookmarkSimple weight="duotone" className="h-3.5 w-3.5" />
            <span>
              归属：第 {parentRound.roundNumber ?? '?'} 次品鉴（{formatDateDisplay(parentRound)}）
            </span>
          </button>
        )}
      </div>

      {/* 标题 */}
      {entry.title && <h1 className="mt-4 text-xl font-bold tracking-tight">{entry.title}</h1>}

      {/* 正文阅读区 */}
      <div
        className="mt-4 rounded-2xl border p-5"
        style={{
          backgroundColor: 'var(--surface-card)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <MarkdownRenderer
          content={entry.contentMd}
          existingItemsById={existingItemsById}
          onOpenLink={(linkedId) => {
            onClose();
            onOpenLinkedItem(linkedId);
          }}
        />
      </div>

      {/* 完整轮次下属过程随记概览（整框点击展开/顶栏整行折叠） */}
      {isFullRound && (childNotes.length > 0 || onAddChildNote) && (
        <div
          onClick={() => {
            if (childNotes.length > 0 && notesCollapsed) {
              setNotesCollapsed(false);
            }
          }}
          className={`mt-4 rounded-2xl border p-3.5 transition-colors ${
            childNotes.length > 0 && notesCollapsed
              ? 'cursor-pointer hover:border-[var(--border-strong)]'
              : ''
          }`}
          style={{
            backgroundColor: 'var(--surface-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            role={childNotes.length > 0 ? 'button' : undefined}
            tabIndex={childNotes.length > 0 ? 0 : undefined}
            onClick={(e) => {
              if (childNotes.length === 0) return;
              e.stopPropagation();
              setNotesCollapsed((v) => !v);
            }}
            onKeyDown={(e) => {
              if (childNotes.length === 0) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setNotesCollapsed((v) => !v);
              }
            }}
            className={`flex items-center justify-between gap-2 ${
              childNotes.length > 0 ? 'cursor-pointer select-none' : ''
            }`}
          >
            <div
              className="inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {notesCollapsed ? (
                <CaretRight weight="bold" className="h-3.5 w-3.5 opacity-65" />
              ) : (
                <CaretDown weight="bold" className="h-3.5 w-3.5 opacity-65" />
              )}
              <span>本轮包含的过程随记（{childNotes.length} 条）</span>
            </div>

            {onAddChildNote && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddChildNote(entry);
                }}
                className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Plus weight="bold" className="h-3 w-3" />
                <span>记一条随记</span>
              </button>
            )}
          </div>

          {!notesCollapsed && childNotes.length > 0 && (
            <div
              className="mt-2.5 flex flex-col gap-2 border-l-2 pl-3"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              {childNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onOpenEntry(note)}
                  className="pressable flex w-full flex-col rounded-xl border p-3 text-left"
                  style={{
                    backgroundColor: 'var(--surface-card)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium" style={{ color: 'var(--accent)' }}>
                      {note.progressLabel ? `随记 · ${note.progressLabel}` : '过程随记'}
                    </span>
                    <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {note.occurredOn}
                    </span>
                  </div>
                  {note.title && <div className="mt-1 text-xs font-semibold">{note.title}</div>}
                  <p
                    className="mt-1 line-clamp-2 text-xs leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {note.contentPlain || '（无正文）'}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 创建 / 修改时间戳 */}
      <div
        className="mt-4 flex flex-wrap items-center gap-3 text-[11px]"
        style={{ color: 'var(--text-secondary)' }}
      >
        <span className="inline-flex items-center gap-1">
          <Clock weight="duotone" className="h-3.5 w-3.5" />
          创建于 {formatIsoBrief(entry.createdAt)}
        </span>
        {entry.updatedAt !== entry.createdAt && (
          <span>· 最后调整于 {formatIsoBrief(entry.updatedAt)}</span>
        )}
      </div>
    </ModalShell>
  );
}
