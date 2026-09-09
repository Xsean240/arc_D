import { z } from 'zod';
import type { JSONContent } from '@tiptap/core';
import { editorSchema } from './editor-schema';

export const statuses = { want: '想看', watching: '在看', watched: '已看', paused: '搁置' } as const;
export const fonts = { 'sans-serif': '系统黑体', serif: '系统宋体', monospace: '等宽字体' } as const;
export const emptyDoc: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };
export const idSchema = z.uuid();
const short = z.string().max(200);
export const ratingSchema = z.number().min(0).max(10).multipleOf(0.5).nullable();
export const colorSchema = z.string().regex(/^#[\da-f]{6}$/i);
const urlSchema = z.union([z.literal(''), z.url().refine(v => ['http:', 'https:'].includes(new URL(v).protocol), '仅支持 http/https 链接')]);

export const workInput = z.object({
  id: idSchema.optional(), title: short.trim().min(1, '请填写作品名称'),
  aliases: z.string().max(1000).default(''), kind: z.enum(['movie', 'series']),
  year: z.number().int().min(1800).max(2200).nullable(),
  director: short.default(''), cast: z.string().max(2000).default(''),
  genres: short.default(''), region: short.default(''), synopsis: z.string().max(30000).default(''),
  sourceUrl: urlSchema.default(''), coverId: idSchema.nullable().default(null),
  status: z.enum(['want', 'watching', 'watched', 'paused']), rating: ratingSchema,
  categoryIds: z.array(idSchema).max(100),
});

export const categoryInput = z.object({ id: idSchema.optional(), name: z.string().trim().min(1).max(40), color: colorSchema, order: z.number().int().min(0).max(10000).default(0) });
export const viewingInput = z.object({ workId: idSchema, date: z.string().date().nullable(), note: z.string().max(2000).default('') });

// The same allow-list guards saved documents and imported documents.
export function validateDocument(value: unknown): value is JSONContent {
  let count = 0;
  function visit(v: unknown, depth: number): boolean {
    if (++count > 20000 || depth > 25 || !v || typeof v !== 'object' || Array.isArray(v)) return false;
    const node = v as JSONContent;
    const types = ['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'hardBreak', 'horizontalRule', 'image'];
    if (!node.type || !types.includes(node.type)) return false;
    if (node.type === 'text' && (typeof node.text !== 'string' || node.text.length === 0)) return false;
    if (node.text !== undefined && (node.type !== 'text' || typeof node.text !== 'string')) return false;
    if (node.attrs) {
      const allowed: Record<string, string[]> = { heading: ['level'], orderedList: ['start', 'type'], codeBlock: ['language'], image: ['src', 'alt', 'title', 'width', 'height'] };
      if (Object.keys(node.attrs).some(k => !(allowed[node.type!]?.includes(k)))) return false;
      if (node.type === 'heading' && ![1, 2, 3].includes(node.attrs.level)) return false;
      if (node.type === 'orderedList' && node.attrs.start != null && (!Number.isSafeInteger(node.attrs.start) || node.attrs.start < 1)) return false;
      if (node.type === 'image') {
        if (typeof node.attrs.src !== 'string' || !/^\/api\/attachments\/[\da-f-]{36}$/.test(node.attrs.src) || !idSchema.safeParse(node.attrs.src.split('/').at(-1)).success) return false;
        for (const key of ['alt', 'title']) if (node.attrs[key] != null && (typeof node.attrs[key] !== 'string' || node.attrs[key].length > 1000)) return false;
        for (const key of ['width', 'height']) if (node.attrs[key] != null && (!Number.isSafeInteger(node.attrs[key]) || node.attrs[key] < 1 || node.attrs[key] > 10000)) return false;
      }
    } else if (['image', 'heading'].includes(node.type)) return false;
    if (node.marks !== undefined && (!Array.isArray(node.marks) || !node.marks.every(mark => {
      if (!mark || !['bold', 'italic', 'strike', 'code', 'underline', 'textStyle', 'highlight'].includes(mark.type)) return false;
      if (!mark.attrs) return true;
      const allowed = mark.type === 'textStyle' ? ['color', 'fontFamily', 'fontSize'] : mark.type === 'highlight' ? ['color'] : [];
      return Object.entries(mark.attrs).every(([key, value]) => {
        if (!allowed.includes(key)) return false;
        if (value === null) return true;
        if (key === 'color') return typeof value === 'string' && (/^#[\da-f]{3,8}$/i.test(value) || /^rgb\(\d{1,3}, ?\d{1,3}, ?\d{1,3}\)$/.test(value));
        if (key === 'fontFamily') return typeof value === 'string' && value in fonts;
        if (key === 'fontSize') return ['14px', '16px', '18px', '20px', '24px', '28px'].includes(String(value));
        return false;
      });
    }))) return false;
    return node.content === undefined || (Array.isArray(node.content) && node.content.every(child => visit(child, depth + 1)));
  }
  if (!visit(value, 0) || (value as JSONContent).type !== 'doc' || !Array.isArray((value as JSONContent).content)) return false;
  try { editorSchema.nodeFromJSON(value).check(); return true; } catch { return false; }
}

export const documentSchema = z.custom<JSONContent>(validateDocument, '正文包含不支持的结构或格式');
export const reviewInput = z.object({
  id: idSchema, workId: idSchema, viewingId: idSchema.nullable(), title: z.string().max(200),
  body: documentSchema, rating: ratingSchema, spoiler: z.boolean(),
  revision: z.number().int().min(0),
});
export const preferencesInput = z.object({ theme: z.enum(['dark', 'light']), fontFamily: z.enum(['sans-serif', 'serif', 'monospace']), view: z.enum(['grid', 'list']) });
export function plainText(doc: JSONContent): string {
  if (doc.type === 'text') return doc.text ?? '';
  return (doc.content ?? []).map(plainText).join(['doc', 'bulletList', 'orderedList'].includes(doc.type ?? '') ? '\n' : '');
}
export function imageIds(doc: JSONContent): string[] {
  return [...(doc.type === 'image' ? [String(doc.attrs?.src).split('/').at(-1)!] : []), ...(doc.content ?? []).flatMap(imageIds)];
}
export type WorkInput = z.infer<typeof workInput>;
export type ReviewInput = z.infer<typeof reviewInput>;
export type Preferences = z.infer<typeof preferencesInput>;
export type Category = z.infer<typeof categoryInput> & { id: string };
export type Viewing = z.infer<typeof viewingInput> & { id: string; createdAt: string };
export type Review = Omit<ReviewInput, 'body'> & { body: string; plainText: string; schemaVersion: number; createdAt: string; updatedAt: string; deletedAt: string | null };
export type Work = Omit<WorkInput, 'status' | 'rating' | 'categoryIds'> & {
  id: string; createdAt: string; updatedAt: string; deletedAt: string | null;
  entry: { status: keyof typeof statuses; rating: number | null } | null;
  categories: { categoryId: string; workId: string }[]; viewings: Viewing[]; reviews: Review[];
};
export type Library = { works: Work[]; categories: Category[]; preferences: Preferences; dataDir: string };
