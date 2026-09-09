'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { editorExtensions } from '@/lib/editor-schema';
import { ArrowLeft, Bold, Italic, List, ListOrdered, Quote, Undo2, Redo2, ImagePlus, Save, Download, Highlighter } from 'lucide-react';
import { api, upload, download, RequestError } from '@/lib/client';
import { emptyDoc, fonts, reviewInput, plainText, type ReviewInput, type Work, type Review } from '@/lib/model';

type Props = { work: Work; review?: Review; fontFamily: string; onClose: () => void; onSaved: () => Promise<void> };
export default function ReviewEditor({ work, review, fontFamily, onClose, onSaved }: Props) {
  const [fields, setFields] = useState<ReviewInput>(() => ({ id: review?.id ?? crypto.randomUUID(), workId: work.id, viewingId: review?.viewingId ?? null, title: review?.title ?? '', body: review ? JSON.parse(review.body) : emptyDoc, rating: review?.rating ?? null, spoiler: review?.spoiler ?? false, revision: review?.revision ?? 0 }));
  const current = useRef(fields);
  const [status, setStatus] = useState(review ? '已保存' : '尚未填写');
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState<ReviewInput | null>(null);
  const [draftWarning, setDraftWarning] = useState('');
  const recoveryPending = useRef(true);
  const dirty = useRef(false), composing = useRef(false), pending = useRef(false), paused = useRef(false), sequence = useRef(0);
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const [words, setWords] = useState(() => plainText(fields.body).length);
  const lastChange = useRef(0);
  const [draftOwner] = useState(() => {
    try { const id = sessionStorage.getItem('film-writer') || crypto.randomUUID(); sessionStorage.setItem('film-writer', id); return id; }
    catch { return crypto.randomUUID(); }
  });
  const draftPrefix = `film-draft:${work.id}:${review?.id ?? 'new'}:`;
  const draftKey = `${draftPrefix}${draftOwner}`;
  const recoveredKey = useRef<string | null>(null);

  const storeDraft = useCallback((value: ReviewInput) => {
    try { localStorage.setItem(draftKey, JSON.stringify({ value, savedAt: Date.now() })); }
    catch { setDraftWarning('浏览器草稿空间不可用，请保持页面开启直到数据库保存成功。'); }
  }, [draftKey]);
  const change = useCallback((patch: Partial<ReviewInput>) => {
    current.current = { ...current.current, ...patch };
    sequence.current++; dirty.current = true; lastChange.current = Date.now();
    if (!paused.current) setStatus('待保存');
    setFields(current.current); setWords(plainText(current.current.body).length); storeDraft(current.current);
  }, [storeDraft]);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: editorExtensions,
    content: fields.body,
    editorProps: {
      attributes: { class: 'writing-content', 'aria-label': '观后感正文', role: 'textbox', 'aria-multiline': 'true' },
      handleDOMEvents: {
        compositionstart: () => { composing.current = true; return false; },
        compositionend: () => { composing.current = false; lastChange.current = Date.now(); return false; },
      },
    },
    onUpdate: ({ editor: instance }) => change({ body: instance.getJSON() }),
  });
  useEffect(() => {
    Promise.resolve().then(() => {
      try {
        const candidates = Object.keys(localStorage).filter(key => key.startsWith(draftPrefix)).map(key => ({ key, raw: localStorage.getItem(key)! })).sort((a, b) => (JSON.parse(b.raw).savedAt ?? 0) - (JSON.parse(a.raw).savedAt ?? 0));
        const candidate = candidates.find(item => item.key === draftKey) ?? candidates[0];
        const stored = candidate?.raw;
        if (stored) {
          const parsed = reviewInput.safeParse(JSON.parse(stored).value);
          if (parsed.success && parsed.data.workId === work.id && JSON.stringify(parsed.data) !== JSON.stringify(current.current)) { recoveredKey.current = candidate.key; setRecovery(parsed.data); return; }
        }
      } catch { setDraftWarning('本机草稿无法解析，数据库中的文章仍可读取。'); }
      recoveryPending.current = false;
    });
  }, [draftKey, draftPrefix, work.id]);
  const save = useCallback(async () => {
    if (!dirty.current || pending.current || composing.current || recoveryPending.current || paused.current) return;
    const sent = { ...current.current }, generation = sequence.current;
    pending.current = true; setStatus('正在保存'); setError('');
    try {
      const saved = await api<Review>('reviews', sent);
      current.current = { ...current.current, revision: saved.revision }; setFields(current.current);
      if (sequence.current === generation) {
        dirty.current = false; setStatus('已保存');
        try { localStorage.removeItem(draftKey); } catch { /* Database is the durable source. */ }
      } else { storeDraft(current.current); setStatus('待保存'); }
      await onSaved().catch(() => setError('文章已保存，但片库列表刷新失败。返回片库后可重试刷新。'));
    } catch (e) {
      paused.current = true; setStatus(e instanceof RequestError && e.status === 409 ? '版本冲突' : '保存失败');
      setError(e instanceof Error ? e.message : '保存失败'); storeDraft(current.current);
    } finally { pending.current = false; }
  }, [draftKey, onSaved, storeDraft]);
  useEffect(() => { saveRef.current = save; }, [save]);
  useEffect(() => {
    const timer = setInterval(() => { if (Date.now() - lastChange.current > 900) void saveRef.current(); }, 400);
    const beforeUnload = (e: BeforeUnloadEvent) => { if (dirty.current || pending.current) e.preventDefault(); };
    window.addEventListener('beforeunload', beforeUnload);
    return () => { clearInterval(timer); window.removeEventListener('beforeunload', beforeUnload); };
  }, []);
  function recover() {
    if (!recovery) return;
    current.current = recovery; setFields(recovery); editor?.commands.setContent(recovery.body, { emitUpdate: false });
    recoveryPending.current = false; setRecovery(null); change({});
    if (recoveredKey.current && recoveredKey.current !== draftKey) {
      // Keep the other tab's draft intact; only this tab's slot is written or cleared.
      setDraftWarning('已恢复另一写作窗口的草稿；原窗口的草稿仍保留。');
    }
  }
  function saveCopy() {
    current.current = { ...current.current, id: crypto.randomUUID(), revision: 0, title: `${current.current.title || '观后感'}（副本）` };
    paused.current = false; change({}); void saveRef.current();
  }
  async function addImage(file?: File) {
    if (!file) return;
    try { const result = await upload(file); editor?.chain().focus().setImage({ src: result.src, alt: file.name }).run(); }
    catch (e) { setError((e as Error).message); }
  }
  function exportMarkdown() {
    const content = `# ${fields.title || work.title}\n\n${plainText(current.current.body)}\n\n---\n阅读导出：字体、颜色、图片与部分排版未保留。完整恢复请使用设置中的备份。\n`;
    download(new Blob([content], { type: 'text/markdown;charset=utf-8' }), '观后感.md');
  }
  return <section className="editor-page">
    <header className="editor-header">
      <button className="icon-button" aria-label="返回作品" onClick={() => { if (!dirty.current || confirm('仍有未保存的修改。已尽力保留本机草稿，确定返回吗？')) onClose(); }}><ArrowLeft size={21} /></button>
      <div className="grow"><span className="eyebrow">写下此刻的感受</span><div>{work.title}</div></div>
      <span role="status" className={`save-state ${error ? 'warning-text' : ''}`}>{status}</span>
      <button className="button subtle" title="导出为阅读用 Markdown，部分格式和图片不保留" onClick={exportMarkdown}><Download size={16} /><span className="hide-small">阅读导出</span></button>
      <button className="button primary" onClick={() => { if (status !== '版本冲突') { paused.current = false; void save(); } }} disabled={status === '版本冲突'}><Save size={16} />保存</button>
    </header>
    {recovery && <div className="notice">发现未完成的本机草稿。<button onClick={recover}>恢复草稿</button><button onClick={() => { if (recoveredKey.current === draftKey) localStorage.removeItem(draftKey); recoveryPending.current = false; setRecovery(null); }}>使用数据库版本</button></div>}
    {draftWarning && <div className="notice">{draftWarning}</div>}
    {error && <div className="notice error" role="alert">{error}{status === '版本冲突' && <button onClick={saveCopy}>将当前内容另存副本</button>}</div>}
    <div className="editor-paper" style={{ fontFamily }}>
      <input className="review-title" aria-label="观后感标题" placeholder="给这段感受起个名字…" maxLength={200} value={fields.title} onChange={e => change({ title: e.target.value })} />
      <div className="review-meta">
        <label>关联观看<select value={fields.viewingId ?? ''} onChange={e => change({ viewingId: e.target.value || null })}><option value="">独立感想</option>{work.viewings.map(v => <option key={v.id} value={v.id}>{v.date ?? '日期未记'} {v.note.slice(0, 15)}</option>)}</select></label>
        <label>本篇评分<select value={fields.rating ?? ''} onChange={e => change({ rating: e.target.value === '' ? null : Number(e.target.value) })}><option value="">未评分</option>{Array.from({ length: 21 }, (_, i) => <option key={i} value={i / 2}>{i / 2} 分</option>)}</select></label>
        <label className="checkbox"><input type="checkbox" checked={fields.spoiler} onChange={e => change({ spoiler: e.target.checked })} />包含剧透</label>
      </div>
      <div className="editor-toolbar" aria-label="文字格式工具栏">
        <select aria-label="字体" defaultValue="sans-serif" onChange={e => editor?.chain().focus().setFontFamily(e.target.value).run()}>{Object.entries(fonts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="字号" defaultValue="18px" onChange={e => editor?.chain().focus().setFontSize(e.target.value).run()}>{[14, 16, 18, 20, 24, 28].map(n => <option key={n} value={`${n}px`}>{n}</option>)}</select>
        <select aria-label="段落样式" defaultValue="0" onChange={e => Number(e.target.value) ? editor?.chain().focus().toggleHeading({ level: Number(e.target.value) as 1 | 2 | 3 }).run() : editor?.chain().focus().setParagraph().run()}><option value="0">正文</option><option value="1">标题一</option><option value="2">标题二</option><option value="3">标题三</option></select>
        <button aria-label="粗体" className={editor?.isActive('bold') ? 'active' : ''} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold size={17} /></button>
        <button aria-label="斜体" onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic size={17} /></button>
        <label className="color-picker" title="文字颜色"><span>A</span><input aria-label="文字颜色" type="color" defaultValue="#b9a2e5" onChange={e => editor?.chain().focus().setColor(e.target.value).run()} /></label>
        <button aria-label="高亮" onClick={() => editor?.chain().focus().toggleHighlight({ color: '#66542f' }).run()}><Highlighter size={17} /></button>
        <button aria-label="无序列表" onClick={() => editor?.chain().focus().toggleBulletList().run()}><List size={17} /></button>
        <button aria-label="有序列表" onClick={() => editor?.chain().focus().toggleOrderedList().run()}><ListOrdered size={17} /></button>
        <button aria-label="引用" onClick={() => editor?.chain().focus().toggleBlockquote().run()}><Quote size={17} /></button>
        <label className="toolbar-upload" title="插入图片"><ImagePlus size={17} /><input type="file" aria-label="插入图片" accept="image/png,image/jpeg,image/webp" onChange={e => { void addImage(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <button aria-label="撤销" onClick={() => editor?.chain().focus().undo().run()}><Undo2 size={17} /></button><button aria-label="重做" onClick={() => editor?.chain().focus().redo().run()}><Redo2 size={17} /></button>
      </div>
      <EditorContent editor={editor} />
      <footer className="writing-footer"><span>{words} 字</span><span>感受值得留下，长短都好。</span></footer>
    </div>
  </section>;
}
