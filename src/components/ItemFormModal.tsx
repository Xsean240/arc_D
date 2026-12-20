import { AlertTriangle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { MarkdownEditor } from '@/components/MarkdownEditor';
import { ModalShell } from '@/components/ModalShell';
import { StatusSelectPill } from '@/components/StatusSelectPill';
import { getRepository } from '@/services/repository';
import type { Category, DatePrecision, DedupCandidate, Item, ItemStatus } from '@/types/domain';

function localToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface ItemFormModalProps {
  category: Category;
  initialItem?: Item | null;
  onClose: () => void;
  onSaved: (itemId: string) => void;
  onJumpExisting: (itemId: string) => void;
}

export function ItemFormModal({
  category,
  initialItem,
  onClose,
  onSaved,
  onJumpExisting,
}: ItemFormModalProps) {
  const repo = getRepository();
  const isEdit = Boolean(initialItem);
  const isLogQuickCreate = !isEdit && category.recordMode === 'log';

  const [title, setTitle] = useState(initialItem?.title ?? '');
  const [originalTitle, setOriginalTitle] = useState(initialItem?.originalTitle ?? '');
  const [releaseYearText, setReleaseYearText] = useState(
    initialItem?.releaseYear ? String(initialItem.releaseYear) : '',
  );
  const [creatorName, setCreatorName] = useState(initialItem?.creators[0]?.name ?? '');
  const [status, setStatus] = useState<ItemStatus>(initialItem?.status ?? 'wishlist');
  const [synopsis, setSynopsis] = useState(initialItem?.synopsis ?? '');
  const [sourceUrl, setSourceUrl] = useState(initialItem?.sourceUrl ?? '');
  const [coverUrl, setCoverUrl] = useState(initialItem?.coverUrl ?? '');

  // 日志模式单层快速录入专用字段
  const [logDate, setLogDate] = useState(localToday());
  const [logPrecision, setLogPrecision] = useState<DatePrecision>('day');
  const [logRatingText, setLogRatingText] = useState('');
  const [logContent, setLogContent] = useState('');

  const [duplicates, setDuplicates] = useState<DedupCandidate[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 新建档案模式条目时，实时执行同分类查重
  useEffect(() => {
    if (isEdit || isLogQuickCreate) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setDuplicates([]);
      return;
    }
    const timer = window.setTimeout(() => {
      const yearNum = releaseYearText.trim() ? Number(releaseYearText.trim()) : undefined;
      void repo
        .checkDuplicateItems({
          categoryId: category.id,
          title: trimmed,
          releaseYear: Number.isInteger(yearNum) ? yearNum : undefined,
        })
        .then(setDuplicates)
        .catch(() => setDuplicates([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [category.id, isEdit, isLogQuickCreate, releaseYearText, repo, title]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('标题不能为空');
      return;
    }

    setSubmitting(true);
    try {
      if (isLogQuickCreate) {
        let parsedRating: number | null = null;
        if (category.enableRating && logRatingText.trim() !== '') {
          const num = Number(logRatingText.trim());
          if (!Number.isFinite(num) || num < 0 || num > 10) {
            setError('评分需在 0.0 到 10.0 之间');
            setSubmitting(false);
            return;
          }
          parsedRating = Math.round(num * 10) / 10;
        }
        const res = await repo.createLogRecord({
          categoryId: category.id,
          title: trimmedTitle,
          contentMd: logContent,
          rating: parsedRating,
          occurredOn: logDate.trim() || localToday(),
          datePrecision: logPrecision,
        });
        onSaved(res.item.id);
        return;
      }

      const yearVal = releaseYearText.trim() ? Number(releaseYearText.trim()) : undefined;
      if (yearVal !== undefined && (!Number.isInteger(yearVal) || yearVal < 1800 || yearVal > 2150)) {
        setError('发行年份格式不正确');
        setSubmitting(false);
        return;
      }

      const creators = creatorName.trim()
        ? [{ role: '创作者', name: creatorName.trim() }]
        : [];

      if (initialItem) {
        const updated = await repo.updateItem({
          id: initialItem.id,
          title: trimmedTitle,
          originalTitle: originalTitle.trim() || null,
          status,
          coverUrl: coverUrl.trim() || null,
          synopsis: synopsis.trim() || null,
          releaseDate: yearVal ? String(yearVal) : initialItem.releaseDate,
          releaseYear: yearVal ?? null,
          creators,
          sourceUrl: sourceUrl.trim() || null,
        });
        onSaved(updated.id);
      } else {
        const created = await repo.createItem({
          categoryId: category.id,
          title: trimmedTitle,
          originalTitle: originalTitle.trim() || undefined,
          status,
          coverUrl: coverUrl.trim() || undefined,
          synopsis: synopsis.trim() || undefined,
          releaseDate: yearVal ? String(yearVal) : undefined,
          releaseYear: yearVal,
          creators,
          sourceUrl: sourceUrl.trim() || undefined,
        });
        onSaved(created.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle = isEdit
    ? `编辑「${category.name}」条目`
    : isLogQuickCreate
      ? `新建「${category.name}」日志`
      : `新建「${category.name}」档案`;

  return (
    <ModalShell
      title={modalTitle}
      ariaLabel={modalTitle}
      hakimiTag="REGISTRY // NEW SPECIMEN"
      onClose={onClose}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
          <div>
            <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
              {isLogQuickCreate ? '日志标题 *' : '作品名称 *'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isLogQuickCreate ? '例如：周末河岸骑行 30km' : '例如：千与千寻'}
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          {/* 同分类查重非强制提示 */}
          {duplicates.length > 0 && (
            <div
              className="rounded-2xl border p-3 text-xs"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
              }}
            >
              <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--accent)' }}>
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>当前分类已有同名条目，可直接新增品鉴轮次或随记：</span>
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {duplicates.map((dup) => (
                  <div
                    key={dup.itemId}
                    className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2"
                    style={{ backgroundColor: 'var(--surface-card)' }}
                  >
                    <div>
                      <span className="font-medium">{dup.title}</span>
                      {dup.releaseYear ? ` (${dup.releaseYear})` : ''} · 已品鉴 {dup.completedCount} 次
                    </div>
                    <button
                      type="button"
                      onClick={() => onJumpExisting(dup.itemId)}
                      className="shrink-0 rounded-lg px-2.5 py-1 font-medium text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      去新增记录
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-2 opacity-80">如确属不同作品，可忽略此提示并继续新建独立条目。</p>
            </div>
          )}

          {isLogQuickCreate ? (
            <>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                    发生日期
                  </label>
                  <input
                    type={logPrecision === 'day' ? 'date' : logPrecision === 'month' ? 'month' : 'number'}
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                    精度
                  </label>
                  <select
                    value={logPrecision}
                    onChange={(e) => {
                      const next = e.target.value as DatePrecision;
                      setLogPrecision(next);
                      const today = localToday();
                      setLogDate(
                        next === 'year'
                          ? today.slice(0, 4)
                          : next === 'month'
                            ? today.slice(0, 7)
                            : today,
                      );
                    }}
                    className="rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <option value="day">精确到日</option>
                    <option value="month">精确到月</option>
                    <option value="year">精确到年</option>
                  </select>
                </div>
              </div>

              {category.enableRating && (
                <div>
                  <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                    评分（0.0 ~ 10.0，可选）
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={logRatingText}
                    onChange={(e) => setLogRatingText(e.target.value)}
                    placeholder="可留空"
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  感受正文（Markdown · 语义高亮）
                </label>
                <MarkdownEditor
                  value={logContent}
                  onChange={setLogContent}
                  placeholder="直接记录今天的见闻与想法..."
                  rows={5}
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                    原名 / 别名（可选）
                  </label>
                  <input
                    type="text"
                    value={originalTitle}
                    onChange={(e) => setOriginalTitle(e.target.value)}
                    placeholder="例如：Spirited Away"
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                    上映 / 发行年份（可选）
                  </label>
                  <input
                    type="number"
                    value={releaseYearText}
                    onChange={(e) => setReleaseYearText(e.target.value)}
                    placeholder="例如：2001"
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  作者 / 导演 / 工作室（可选）
                </label>
                <input
                  type="text"
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder="例如：宫崎骏"
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                  style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  当前状态
                </label>
                <StatusSelectPill value={status} onChange={setStatus} fullWidth />
              </div>

              <div>
                <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                  简介（可选）
                </label>
                <textarea
                  rows={3}
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  placeholder="作品简介或备注..."
                  className="w-full resize-y rounded-xl border px-3 py-2 text-sm outline-none"
                  style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                    信息源溯源链接（可选）
                  </label>
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://neodb.social/..."
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>
                    封面图链接（可选，亦可在详情页本地上传）
                  </label>
                  <input
                    type="url"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ backgroundColor: 'var(--surface-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
              </div>
            </>
          )}

          {error && <p className="text-xs text-red-500">{error}</p>}

          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm"
              style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--text-secondary)' }}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {submitting
                ? '保存中...'
                : duplicates.length > 0
                  ? '仍作为独立条目新建'
                  : isEdit
                    ? '保存修改'
                    : '创建'}
            </button>
          </div>
        </form>
    </ModalShell>
  );
}
