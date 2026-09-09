'use client';

/* eslint-disable @next/next/no-img-element -- Local user attachments, no remote optimizer. */
import { useCallback, useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import { Film, LibraryBig, NotebookPen, Settings2, Trash2, Plus, Search, Grid2X2, List, ArrowLeft, CalendarDays, Pencil, X, FolderOpen, Download, Upload, ShieldCheck, ArrowUpRight, Moon, Sun, Check, RotateCcw, SlidersHorizontal, Clapperboard, ImagePlus } from 'lucide-react';
import { api, upload, download } from '@/lib/client';
import { statuses, fonts, type Library, type Work, type Preferences, type Category } from '@/lib/model';

const ReviewEditor = dynamic(() => import('./review-editor'), { ssr: false, loading: () => <div className="loading">正在准备写作空间…</div> });
type Tab = 'library' | 'journal' | 'trash' | 'settings';
const nav = [{ id: 'library', name: '我的片库', icon: LibraryBig }, { id: 'journal', name: '观后感', icon: NotebookPen }, { id: 'trash', name: '回收站', icon: Trash2 }, { id: 'settings', name: '设置与备份', icon: Settings2 }] as const;

function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="modal" onCancel={close} aria-label={title}><header><h2>{title}</h2><button className="icon-button" onClick={close} aria-label="关闭弹窗"><X size={20} /></button></header>{children}</dialog>;
}
function Cover({ work, large = false }: { work: Work; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  return <div className={`cover ${large ? 'large' : ''}`} style={{ '--cover-hue': String([...work.id].reduce((n, c) => n + c.charCodeAt(0), 0) % 100 + 225) } as React.CSSProperties}>
    {work.coverId && !failed ? <img src={`/api/attachments/${work.coverId}`} alt={`${work.title}封面`} onError={() => setFailed(true)} /> : <><div className="cover-orbit" /><Clapperboard size={large ? 38 : 30} strokeWidth={1} /><span>{work.title}</span><small>{work.year ?? '私人片库'}</small></>}
    {!large && <span className="cover-status">{statuses[work.entry?.status ?? 'want']}</span>}
  </div>;
}

export default function FilmApp() {
  const [data, setData] = useState<Library | null>(null);
  const [tab, setTab] = useState<Tab>('library');
  const [query, setQuery] = useState(''), [category, setCategory] = useState('all'), [statusFilter, setStatusFilter] = useState('all'), [sort, setSort] = useState('recent');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ workId: string; reviewId?: string } | null>(null);
  const [workForm, setWorkForm] = useState<{ work?: Work } | null>(null), [viewingWork, setViewingWork] = useState<Work | null>(null), [showCategories, setShowCategories] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const reload = useCallback(async () => { setData(await api<Library>('library')); }, []);
  useEffect(() => {
    let mounted = true;
    api<Library>('library').then(value => { if (mounted) setData(value); }).catch(e => { if (mounted) setError(e.message); });
    return () => { mounted = false; };
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = data?.preferences.theme ?? 'dark'; }, [data?.preferences.theme]);
  async function run(task: () => Promise<unknown>, message?: string) {
    try { setError(''); await task(); await reload(); if (message) setNotice(message); } catch (e) { setError((e as Error).message); }
  }
  async function preferences(patch: Partial<Preferences>) { if (data) await run(() => api('preferences', { ...data.preferences, ...patch })); }
  const active = data?.works.filter(w => !w.deletedAt) ?? [];
  const selected = data?.works.find(w => w.id === selectedId);
  const editingWork = data?.works.find(w => w.id === editor?.workId);
  if (editor && editingWork && data) return <ReviewEditor key={`${editor.workId}/${editor.reviewId ?? 'new'}`} work={editingWork} review={editingWork.reviews.find(r => r.id === editor.reviewId)} fontFamily={data.preferences.fontFamily} onSaved={reload} onClose={() => { setEditor(null); setSelectedId(editingWork.id); setTab('library'); void reload(); }} />;
  let filtered = active.filter(w => (category === 'all' || (category === 'none' ? w.categories.length === 0 : w.categories.some(c => c.categoryId === category))) && (statusFilter === 'all' || w.entry?.status === statusFilter));
  const normalized = query.toLocaleLowerCase().trim();
  if (normalized) filtered = filtered.filter(w => [w.title, w.aliases, ...w.reviews.filter(r => !r.deletedAt).flatMap(r => [r.title, r.plainText])].join('\n').toLocaleLowerCase().includes(normalized));
  filtered = [...filtered].sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, 'zh') : sort === 'year' ? (b.year ?? 0) - (a.year ?? 0) : b.updatedAt.localeCompare(a.updatedAt));
  const allReviews = active.flatMap(w => w.reviews.filter(r => !r.deletedAt).map(r => ({ ...r, work: w }))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon"><Film size={25} /></span><div><strong>映记</strong><small>FILM JOURNAL</small></div></div>
      <p className="sidebar-label">属于你的银幕记忆</p>
      <nav>{nav.map(item => <button key={item.id} className={`nav-item ${tab === item.id ? 'selected' : ''}`} onClick={() => { setTab(item.id); setSelectedId(null); }}><item.icon size={20} /><span>{item.name}</span>{item.id === 'library' && <small>{active.length}</small>}</button>)}</nav>
      <div className="sidebar-bottom"><ShieldCheck size={18} /><div>只在这台设备<small>你的感受，由你保管</small></div></div>
    </aside>
    <main className="main-area">
      {error && <div className="notice error" role="alert">{error}<button onClick={() => setError('')}>关闭</button></div>}
      {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice('')}>知道了</button></div>}
      {!data ? <div className="loading"><Film size={28} /><p>{error ? '未能打开本机片库' : '正在打开你的片库…'}</p>{error && <button className="button" onClick={() => void run(reload)}>重试</button>}</div> : <>
        {tab === 'library' && !selected && <>
          <header className="page-header"><div><span className="eyebrow">每一部，都有属于你的故事</span><h1>我的片库<span className="count">{active.length}</span></h1></div><button className="button primary" onClick={() => setWorkForm({})}><Plus size={19} />添加作品</button></header>
          <div className="library-tools"><label className="search-field"><Search size={18} /><input aria-label="搜索片库" placeholder="搜索作品、别名或你的观后感" value={query} onChange={e => setQuery(e.target.value)} />{query && <button aria-label="清空搜索" onClick={() => setQuery('')}><X size={16} /></button>}</label>
            <select aria-label="观看状态筛选" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">全部状态</option>{Object.entries(statuses).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
            <select aria-label="排序" value={sort} onChange={e => setSort(e.target.value)}><option value="recent">最近更新</option><option value="title">作品名称</option><option value="year">上映年份</option></select>
            <div className="segmented"><button aria-label="海报网格" className={data.preferences.view === 'grid' ? 'active' : ''} onClick={() => void preferences({ view: 'grid' })}><Grid2X2 size={18} /></button><button aria-label="列表视图" className={data.preferences.view === 'list' ? 'active' : ''} onClick={() => void preferences({ view: 'list' })}><List size={18} /></button></div>
          </div>
          <div className="category-row"><div className="category-tabs"><button className={category === 'all' ? 'active' : ''} onClick={() => setCategory('all')}>全部作品 <span>{active.length}</span></button>{data.categories.map(c => <button key={c.id} className={category === c.id ? 'active' : ''} onClick={() => setCategory(c.id)}><i style={{ background: c.color }} />{c.name}</button>)}<button className={category === 'none' ? 'active' : ''} onClick={() => setCategory('none')}>未分类</button></div><button className="icon-button" aria-label="管理分类" onClick={() => setShowCategories(true)}><SlidersHorizontal size={18} /></button></div>
          {filtered.length ? <div className={`work-collection ${data.preferences.view}`}>{filtered.map(work => <button key={work.id} className="work-card" onClick={() => setSelectedId(work.id)}><Cover work={work} /><div className="work-card-copy"><h3>{work.title}</h3><p>{work.year ?? '年份未记'}<span>·</span>{work.kind === 'movie' ? '电影' : '剧集'}{work.entry?.rating != null && <b>★ {work.entry.rating}</b>}</p><small>{work.reviews.filter(r => !r.deletedAt).length} 篇观后感</small></div></button>)}</div> : <div className="empty-library"><div className="empty-art"><span /><span /><span /><Film size={45} strokeWidth={1.2} /></div><span className="eyebrow">THE STORIES STAY WITH YOU</span><h2>{active.length ? '还没有匹配的作品' : '让散场后的感受，留下来。'}</h2><p>{active.length ? '试着换一个关键词，或调整分类与观看状态。' : '从一部电影开始，收藏作品，也收藏当时的自己。'}</p>{!active.length && <button className="button primary" onClick={() => setWorkForm({})}><Plus size={18} />记录第一部作品</button>}</div>}
          <footer className="library-footer"><span>{filtered.length} 部作品 · 保存在本机</span><span>银幕会暗下去，记忆不会。</span></footer>
        </>}
        {tab === 'library' && selected && <>
          <button className="back-link" onClick={() => setSelectedId(null)}><ArrowLeft size={17} />返回片库</button>
          <section className="work-detail"><Cover key={selected.coverId ?? selected.id} work={selected} large /><div className="detail-copy"><div className="eyebrow">{selected.kind === 'movie' ? '电影' : '剧集'} · {statuses[selected.entry?.status ?? 'want']}</div><h1>{selected.title}</h1><p className="muted">{[selected.year, selected.region, selected.genres].filter(Boolean).join(' / ') || '为这部作品补充一些资料吧'}</p>{selected.director && <p>导演 · {selected.director}</p>}{selected.cast && <p>演员 · {selected.cast}</p>}{selected.aliases && <p>别名 · {selected.aliases}</p>}<p className="synopsis">{selected.synopsis || '还没有简介。你的第一印象，也是一种开始。'}</p>{selected.sourceUrl && <a className="source-link" href={selected.sourceUrl} target="_blank" rel="noreferrer">打开资料链接<ArrowUpRight size={14} /></a>}<div className="detail-actions"><button className="button primary" onClick={() => setEditor({ workId: selected.id })}><Pencil size={17} />写观后感</button><button className="button" onClick={() => setViewingWork(selected)}><CalendarDays size={17} />记录观看</button><button className="icon-button" title="编辑作品" aria-label="编辑作品" onClick={() => setWorkForm({ work: selected })}><Settings2 size={19} /></button><button className="icon-button" title="移入回收站" aria-label="作品移入回收站" onClick={() => { if (confirm('作品及其观看历史、观后感将从片库隐藏，可在回收站恢复。确定移入吗？')) void run(async () => { await api('trash', { id: selected.id, type: 'work', restore: false }); setSelectedId(null); }); }}><Trash2 size={18} /></button></div></div></section>
          <div className="detail-columns"><section><div className="section-heading"><h2>观后感 <span>{selected.reviews.filter(r => !r.deletedAt).length}</span></h2><button onClick={() => setEditor({ workId: selected.id })}>新建一篇 <Plus size={15} /></button></div>{selected.reviews.filter(r => !r.deletedAt).map(r => <article key={r.id} className="note-card"><button className="note-main" onClick={() => setEditor({ workId: selected.id, reviewId: r.id })}><div className="note-date">{new Date(r.updatedAt).toLocaleDateString('zh-CN')}{r.spoiler && <span>含剧透</span>}</div><h3>{r.title || '未命名观后感'}</h3><p>{r.spoiler ? '这篇感想包含剧透，点击进入阅读与编辑。' : r.plainText.slice(0, 150) || '等待下一次灵感…'}</p></button><button className="icon-button note-remove" aria-label={`删除观后感 ${r.title}`} onClick={() => void run(() => api('trash', { id: r.id, type: 'review', restore: false }), '观后感已移入回收站')}><Trash2 size={16} /></button></article>)}{!selected.reviews.some(r => !r.deletedAt) && <div className="quiet-empty"><NotebookPen size={26} /><p>还没有感想。哪一个瞬间留在了你心里？</p></div>}</section>
          <section><div className="section-heading"><h2>观看足迹</h2></div>{selected.viewings.map(v => <div key={v.id} className="viewing-item"><CalendarDays size={17} /><div><strong>{v.date ?? '日期未记'}</strong><p>{v.note || '一次与作品的相遇'}</p></div></div>)}{!selected.viewings.length && <p className="muted">第一次看，或再次重温，都可以记在这里。</p>}<div className="detail-rating"><span>我的总体评分</span><strong>{selected.entry?.rating ?? '—'}<small> / 10</small></strong></div></section></div>
        </>}
        {tab === 'journal' && <><header className="page-header"><div><span className="eyebrow">回到那些让你停留的瞬间</span><h1>观后感<span className="count">{allReviews.length}</span></h1></div></header>{allReviews.map(r => <button className="journal-card" key={r.id} onClick={() => setEditor({ workId: r.workId, reviewId: r.id })}><span className="note-date">{new Date(r.updatedAt).toLocaleDateString('zh-CN')} · {r.work.title}</span><h2>{r.title || '未命名观后感'}</h2><p>{r.spoiler ? '包含剧透 · 点击查看' : r.plainText.slice(0, 180) || '等待下一次灵感…'}</p><ArrowUpRight size={20} /></button>)}{!allReviews.length && <div className="quiet-empty"><NotebookPen size={35} /><h2>你的第一篇感想，正待落笔</h2><p>在片库打开一部作品，点击「写观后感」。</p></div>}</>}
        {tab === 'trash' && <><header className="page-header"><div><span className="eyebrow">给记忆一个反悔的机会</span><h1>回收站</h1></div></header><p className="muted">移入回收站的内容保留在本机，也包含在完整备份中。</p>{data.works.filter(w => w.deletedAt).map(w => <div className="trash-row" key={w.id}><Film size={21} /><div className="grow"><strong>{w.title}</strong><p>作品 · 包含 {w.reviews.length} 篇观后感与 {w.viewings.length} 次观看</p></div><button className="button" onClick={() => void run(() => api('trash', { id: w.id, type: 'work', restore: true }), '作品已恢复')}><RotateCcw size={16} />恢复</button></div>)}{active.flatMap(w => w.reviews.filter(r => r.deletedAt).map(r => <div key={r.id} className="trash-row"><NotebookPen size={21} /><div className="grow"><strong>{r.title || '未命名观后感'}</strong><p>{w.title}</p></div><button className="button" onClick={() => void run(() => api('trash', { id: r.id, type: 'review', restore: true }), '观后感已恢复')}><RotateCcw size={16} />恢复</button></div>))}{!data.works.some(w => w.deletedAt || w.reviews.some(r => r.deletedAt)) && <div className="quiet-empty"><Trash2 size={30} /><p>这里空空的，所有记忆都还在原处。</p></div>}</>}
        {tab === 'settings' && <SettingsPanel data={data} preferences={preferences} reload={reload} />}
      </>}
    </main>
    {workForm && data && <WorkForm work={workForm.work} categories={data.categories} close={() => setWorkForm(null)} saved={async id => { await reload(); setWorkForm(null); setSelectedId(id); setTab('library'); }} />}
    {viewingWork && <ViewingForm work={viewingWork} close={() => setViewingWork(null)} saved={async () => { await reload(); setViewingWork(null); }} />}
    {showCategories && data && <CategoryForm categories={data.categories} close={() => setShowCategories(false)} reload={reload} />}
  </div>;
}

function WorkForm({ work, categories, close, saved }: { work?: Work; categories: Category[]; close: () => void; saved: (id: string) => Promise<void> }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [coverId, setCoverId] = useState(work?.coverId ?? null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? '');
    try {
      const result = await api<{ id: string }>('works', { id: work?.id, title: text('title'), aliases: text('aliases'), kind: text('kind'), year: text('year') ? Number(text('year')) : null, director: text('director'), cast: text('cast'), genres: text('genres'), region: text('region'), synopsis: text('synopsis'), sourceUrl: text('sourceUrl'), coverId, status: text('status'), rating: text('rating') ? Number(text('rating')) : null, categoryIds: form.getAll('categoryIds') });
      await saved(result.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <Modal title={work ? '编辑作品' : '添加作品'} close={close}><form onSubmit={submit} className="form-body">
    <p className="muted">只填片名也能开始。资料可以慢慢补齐。</p>{error && <div role="alert" className="notice error">{error}</div>}
    <label>作品名称<input name="title" aria-label="作品名称" required maxLength={200} defaultValue={work?.title} placeholder="例如：一部让你念念不忘的电影" /></label>
    <div className="form-grid"><label>作品类型<select name="kind" defaultValue={work?.kind ?? 'movie'}><option value="movie">电影</option><option value="series">剧集</option></select></label><label>上映年份<input name="year" type="number" min={1800} max={2200} defaultValue={work?.year ?? ''} placeholder="可留空" /></label></div>
    <div className="form-grid"><label>观看状态<select name="status" defaultValue={work?.entry?.status ?? 'want'}>{Object.entries(statuses).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></label><label>总体评分<select name="rating" defaultValue={work?.entry?.rating ?? ''}><option value="">未评分</option>{Array.from({ length: 21 }, (_, i) => <option key={i} value={i / 2}>{i / 2} 分</option>)}</select></label></div>
    <fieldset><legend>自定义分类</legend><div className="checks">{categories.length ? categories.map(c => <label className="checkbox" key={c.id}><input type="checkbox" name="categoryIds" value={c.id} defaultChecked={work?.categories.some(link => link.categoryId === c.id)} />{c.name}</label>) : <span className="muted">可稍后在片库的「管理分类」中创建。</span>}</div></fieldset>
    <label className="cover-upload"><ImagePlus size={19} />{coverId ? '更换本机封面图片' : '添加本机封面图片'}<input aria-label="封面图片" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async e => { const file = e.target.files?.[0]; if (!file) return; setBusy(true); try { setCoverId((await upload(file)).id); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }} />{coverId && <Check size={17} />}</label>
    <details open={!!work}><summary>更多作品资料</summary><label>别名<input name="aliases" defaultValue={work?.aliases} maxLength={1000} /></label><div className="form-grid"><label>导演<input name="director" defaultValue={work?.director} maxLength={200} /></label><label>地区<input name="region" defaultValue={work?.region} maxLength={200} /></label></div><label>演员<input name="cast" defaultValue={work?.cast} maxLength={2000} /></label><label>题材<input name="genres" defaultValue={work?.genres} maxLength={200} placeholder="例如：剧情 / 科幻" /></label><label>简介<textarea name="synopsis" rows={4} defaultValue={work?.synopsis} maxLength={30000} /></label><label>百科或其他资料链接<input name="sourceUrl" type="url" defaultValue={work?.sourceUrl} placeholder="https://…" /></label></details>
    <footer className="form-actions"><button type="button" className="button" onClick={close}>取消</button><button className="button primary" disabled={busy}>{busy ? '正在保存…' : '保存作品'}</button></footer>
  </form></Modal>;
}
function ViewingForm({ work, close, saved }: { work: Work; close: () => void; saved: () => Promise<void> }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <Modal title="记录一次观看" close={close}><form className="form-body" onSubmit={async e => { e.preventDefault(); const form = new FormData(e.currentTarget); setBusy(true); try { await api('viewings', { workId: work.id, date: form.get('date') || null, note: form.get('note') }); await saved(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}><p>{work.title}</p>{error && <div className="notice error" role="alert">{error}</div>}<label>观看日期<input type="date" name="date" aria-label="观看日期" /></label><p className="field-hint">不记得日期可以留空，也可以补记过去的观看。</p><label>观看备注<textarea name="note" maxLength={2000} rows={3} placeholder="在哪里看、和谁一起，或当时的心情…" /></label><footer className="form-actions"><button className="button" type="button" onClick={close}>取消</button><button className="button primary" disabled={busy}>保存观看记录</button></footer></form></Modal>;
}
function CategoryForm({ categories, close, reload }: { categories: Category[]; close: () => void; reload: () => Promise<void> }) {
  const [selected, setSelected] = useState<Category | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [reset, setReset] = useState(0);
  return <Modal title="管理分类" close={close}><div className="form-body"><p className="muted">给作品一个自己的归处。排序数值越小，位置越靠前。</p>{error && <div className="notice error" role="alert">{error}</div>}<div className="category-manager">{categories.map(c => <div key={c.id}><i style={{ background: c.color }} /><span className="grow">{c.name}</span><button aria-label={`编辑分类 ${c.name}`} onClick={() => { setSelected(c); setReset(reset + 1); }}><Pencil size={16} /></button><button aria-label={`删除分类 ${c.name}`} onClick={async () => { if (!confirm('只删除分类，作品和观后感会保留。继续吗？')) return; try { await api('categories/delete', { id: c.id }); await reload(); } catch (e) { setError((e as Error).message); } }}><Trash2 size={16} /></button></div>)}</div>
    <form key={reset} onSubmit={async e => { e.preventDefault(); const form = new FormData(e.currentTarget); setBusy(true); try { await api('categories', { id: selected?.id, name: form.get('name'), color: form.get('color'), order: Number(form.get('order')) }); await reload(); setSelected(null); setReset(reset + 1); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}><label>分类名称<input aria-label="分类名称" name="name" required maxLength={40} defaultValue={selected?.name} placeholder="例如：值得重看" /></label><div className="form-grid"><label>颜色<input type="color" name="color" defaultValue={selected?.color ?? '#b9a2e5'} /></label><label>排序<input type="number" name="order" min={0} max={10000} defaultValue={selected?.order ?? categories.length} /></label></div><footer className="form-actions">{selected && <button className="button" type="button" onClick={() => { setSelected(null); setReset(reset + 1); }}>取消编辑</button>}<button className="button primary" disabled={busy}>{selected ? '保存分类' : '创建分类'}</button></footer></form></div></Modal>;
}
type Preview = { works: number; reviews: number; viewings: number; attachments: number; duplicates: number; conflicts: number; checksum: string };
function SettingsPanel({ data, preferences, reload }: { data: Library; preferences: (p: Partial<Preferences>) => Promise<void>; reload: () => Promise<void> }) {
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState<Preview | null>(null), [mode, setMode] = useState('keep');
  async function exportAll() {
    setBusy(true); setError('');
    try { const response = await fetch('/api/backup'); if (!response.ok) throw new Error((await response.json()).error); download(await response.blob(), `映记-${new Date().toISOString().slice(0, 10)}.filmzip`); setMessage('完整备份已生成，请确认浏览器的下载保存位置。'); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function importRequest(path: string, value: File) {
    const response = await fetch(`/api/backup/${path}`, { method: 'POST', headers: { 'X-Film-Request': '1' }, body: value });
    const result = await response.json(); if (!response.ok) throw new Error(result.error); return result;
  }
  return <><header className="page-header"><div><span className="eyebrow">把这里布置成你喜欢的样子</span><h1>设置与备份</h1></div></header>{error && <div className="notice error" role="alert">{error}</div>}{message && <div className="notice" role="status">{message}</div>}
    <section className="settings-card"><h2>外观</h2><div className="setting-row"><div><strong>界面主题</strong><p>深色的安静，或浅色的明亮。</p></div><div className="segmented"><button aria-label="深色主题" className={data.preferences.theme === 'dark' ? 'active' : ''} onClick={() => void preferences({ theme: 'dark' })}><Moon size={17} />深色</button><button aria-label="浅色主题" className={data.preferences.theme === 'light' ? 'active' : ''} onClick={() => void preferences({ theme: 'light' })}><Sun size={17} />浅色</button></div></div><div className="setting-row"><div><strong>默认正文字体</strong><p>文章中单独设置的文字样式优先保留。</p></div><select aria-label="默认正文字体" value={data.preferences.fontFamily} onChange={e => void preferences({ fontFamily: e.target.value as Preferences['fontFamily'] })}>{Object.entries(fonts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div></section>
    <section className="settings-card"><h2>数据与备份</h2><p className="muted">把作品、感受和图片一起带走。换一台电脑，也能接着记录。</p><div className="data-path"><FolderOpen size={20} /><div><small>当前本机数据目录</small><code>{data.dataDir}</code></div></div><div className="backup-actions"><button className="button primary" disabled={busy} onClick={() => void exportAll()}><Download size={17} />导出完整备份</button><label className={`button ${busy ? 'disabled' : ''}`}><Upload size={17} />选择备份并预览<input aria-label="导入备份文件" type="file" accept=".filmzip,.zip" disabled={busy} onChange={async e => { const value = e.target.files?.[0]; e.target.value = ''; if (!value) return; setBusy(true); setPreview(null); setError(''); try { const result = await importRequest('preview', value); setFile(value); setPreview(result); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }} /></label></div><p className="field-hint">支持本应用 v1 格式备份，文件上限 50 MB，解压上限 120 MB。默认不包含密钥。</p>
      {preview && file && <div className="import-preview"><h3>导入预览</h3><p>{preview.works} 部作品 · {preview.reviews} 篇观后感 · {preview.viewings} 次观看 · {preview.attachments} 张图片</p><p>{preview.duplicates} 条相同记录，{preview.conflicts} 处内容冲突。</p><label>导入策略<select aria-label="导入策略" value={mode} onChange={e => setMode(e.target.value)}><option value="keep">合并：已有记录保留本机版本</option><option value="copy">全部另存为副本（会新增整份记录）</option></select></label><p className="field-hint">合并会跳过已有 ID 的记录并补充新记录和分类关系。执行前自动备份；现有片库的外观设置不覆盖。</p><div className="form-actions"><button className="button" disabled={busy} onClick={() => { setFile(null); setPreview(null); }}>取消</button><button className="button primary" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { const result = await importRequest(`import?mode=${mode}`, file); await reload(); setMessage(`${result.message} 自动备份文件：${result.safetyName}`); setPreview(null); setFile(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>确认导入</button></div></div>}
    </section>
    <section className="settings-card"><h2>作品资料</h2><div className="setting-row"><div><strong>手动录入与资料链接</strong><p>可添加百科等来源链接，支持本机封面和资料编辑。</p></div><span className="small-badge">当前可用</span></div><div className="setting-row"><div><strong>自动资料搜索</strong><p>百科接口在当前网络下尚未连通。自动采集正在验证，当前版本不提供在线搜索。</p></div><span className="small-badge muted">待接入</span></div></section>
    <footer className="settings-footer"><Film size={17} /> 映记 0.1 · 本机个人影视记录</footer>
  </>;
}
