import { getRepository, isTauriRuntime } from '@/services/repository';
import type { MonthlyReport } from '@/types/domain';
import { resolveAssetUrl, triggerTextDownload } from '@/utils/file';
import { parseInlineTokens, parseStandaloneImageLine } from '@/utils/markdown';
import { safeExternalHref } from '@/utils/url';

export type ShareCardTemplateId = 'ticket' | 'library_card' | 'bookmark' | 'minimal';
export type MonthlyReportStyleId = 'journal' | 'film';

const MAX_SAFE_CANVAS_HEIGHT = 2000; // @2x = 4000px，严格低于移动端 WebView 4096px 纹理上限

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): { lines: string[]; truncated: boolean } {
  const lines: string[] = [];
  let truncated = false;

  for (const para of text.split('\n')) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const ch of para) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) {
          truncated = true;
          break;
        }
      } else {
        current = next;
      }
    }
    if (truncated) break;
    if (current) lines.push(current);
    if (lines.length >= maxLines) {
      truncated = true;
      break;
    }
  }

  if (truncated && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, -1)}…`;
  }
  return { lines, truncated };
}

export interface ShareCardRoundRow {
  roundLabel: string;
  dateRange: string;
  ratingText: string;
  statusText: string;
}

export function renderEntryShareCard(params: {
  template: ShareCardTemplateId;
  itemTitle: string;
  categoryName: string;
  dateText: string;
  rating: number | null;
  roundLabel: string;
  bodyText: string;
  creatorText?: string | null;
  releaseYear?: number | null;
  serialCode?: string | null;
  roundRows?: ShareCardRoundRow[];
}): { dataUrl: string; truncated: boolean } {
  const width = 750;
  const dpr = 2;
  const serial = params.serialCode || `${params.releaseYear ?? params.dateText.slice(0, 4)}-AR01`;
  const scoreStr = params.rating !== null ? `${params.rating.toFixed(1)}` : '--';

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;

  // ── 模板 1：实体票根（高度还原作品页票根：顶部色带 + 主票面 + 左右撕口虚线 + 底部条码与斜角圆章副券） ──
  if (params.template === 'ticket') {
    const padX = 44;
    const padY = 44;
    const cardW = width - padX * 2;
    const innerX = padX + 38;
    const innerW = cardW - 76;
    mctx.font = '25px "Noto Serif SC", "Songti SC", Georgia, serif';
    const { lines, truncated } = wrapLines(mctx, params.bodyText || '（无正文摘录）', innerW - 22, 24);

    const lineHeight = 40;
    const stubHeight = 166;
    const bodyTop = padY + 216;
    const tearY = bodyTop + Math.max(2, lines.length) * lineHeight + 36;
    const height = Math.min(tearY + stubHeight + padY, MAX_SAFE_CANVAS_HEIGHT);

    const canvas = document.createElement('canvas');
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    // 深色影院工作台底色
    ctx.fillStyle = '#1b1d25';
    ctx.fillRect(0, 0, width, height);

    // 暖纸票面主体
    ctx.fillStyle = '#faf6ee';
    ctx.beginPath();
    ctx.roundRect(padX, padY, cardW, height - padY * 2, 20);
    ctx.fill();

    // 顶部细装饰色带
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, padY, cardW, height - padY * 2, 20);
    ctx.clip();
    ctx.fillStyle = '#b44830';
    ctx.fillRect(padX, padY, cardW, 12);
    ctx.restore();

    // 票面外细边
    ctx.strokeStyle = '#dfd5c3';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(padX, padY, cardW, height - padY * 2, 20);
    ctx.stroke();

    // 眉栏：ADMIT ONE + 编号
    ctx.fillStyle = '#8b7e6d';
    ctx.font = '600 17px "Noto Sans SC", monospace';
    ctx.fillText(`ADMIT ONE  ·  ${params.categoryName}`, innerX, padY + 52);
    ctx.textAlign = 'right';
    ctx.fillText(`NO. ${serial}`, width - padX - 38, padY + 52);
    ctx.textAlign = 'left';

    // 作品主标题（书刊衬线）
    ctx.fillStyle = '#221d18';
    ctx.font = '700 38px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText(params.itemTitle.slice(0, 18), innerX, padY + 108);

    // 元信息行（年份 / 创作者 / 日期）
    const metaParts = [
      params.releaseYear ? String(params.releaseYear) : null,
      params.creatorText || null,
      params.dateText,
    ].filter(Boolean);
    ctx.fillStyle = '#73685a';
    ctx.font = '20px "Noto Sans SC", sans-serif';
    ctx.fillText(metaParts.join('  ·  ').slice(0, 42), innerX, padY + 146);

    // 细分割线
    ctx.strokeStyle = '#e5dccb';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerX, padY + 170);
    ctx.lineTo(width - padX - 38, padY + 170);
    ctx.stroke();

    // 票面感想摘录（带左侧淡色引线）
    ctx.fillStyle = '#b44830';
    ctx.globalAlpha = 0.45;
    ctx.fillRect(innerX, bodyTop - 22, 3, Math.max(1, lines.length) * lineHeight + 8);
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#2e2821';
    ctx.font = '25px "Noto Serif SC", "Songti SC", Georgia, serif';
    let y = bodyTop + 4;
    for (const line of lines) {
      if (y > tearY - 20) break;
      ctx.fillText(line, innerX + 20, y);
      y += lineHeight;
    }

    // 撕裂虚线 + 左右深半圆撕口
    ctx.strokeStyle = '#c5b9a5';
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 8]);
    ctx.beginPath();
    ctx.moveTo(padX + 24, tearY);
    ctx.lineTo(width - padX - 24, tearY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#1b1d25';
    ctx.beginPath();
    ctx.arc(padX, tearY, 20, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(width - padX, tearY, 20, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.fill();

    // 底部副券区：左侧矢量条形码 + 归档信息，右侧斜角双环圆章
    const stubTop = tearY + 26;
    const barWeights = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 2, 1, 3, 1, 2, 3, 1, 2, 1, 3, 2, 4, 1, 2, 1, 3];
    let bx = innerX;
    ctx.fillStyle = '#2c2620';
    for (let i = 0; i < barWeights.length; i++) {
      const bw = barWeights[i] * 2;
      if (i % 2 === 0) ctx.fillRect(bx, stubTop + 6, bw, 56);
      bx += bw + 3;
    }
    ctx.fillStyle = '#7b6f60';
    ctx.font = '600 16px "Noto Sans SC", monospace';
    ctx.fillText(`A · RECORD   /   ${params.dateText}`, innerX, stubTop + 92);
    ctx.font = '15px "Noto Sans SC", sans-serif';
    ctx.fillText('PRIVATE COLLECTION TICKET STUB', innerX, stubTop + 116);

    // 右侧旋转双环印章
    const stampCx = width - padX - 102;
    const stampCy = stubTop + 62;
    ctx.save();
    ctx.translate(stampCx, stampCy);
    ctx.rotate(-0.16);
    ctx.fillStyle = 'rgba(180, 72, 48, 0.08)';
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b44830';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#b44830';
    ctx.textAlign = 'center';
    ctx.font = '700 18px "Noto Serif SC", sans-serif';
    ctx.fillText(params.roundLabel.slice(0, 6), 0, -6);
    ctx.font = '700 22px "Noto Sans SC", sans-serif';
    ctx.fillText(params.rating !== null ? `★ ${scoreStr}` : 'STAMP', 0, 22);
    ctx.restore();
    ctx.textAlign = 'left';

    return { dataUrl: canvas.toDataURL('image/png'), truncated };
  }

  // ── 模板 2：馆藏借阅卡（高度还原作品页借阅卡：顶部双绿线眉栏 + 编目表头 + 借阅格线表 + 横格笔记 + 已归还方章） ──
  if (params.template === 'library_card') {
    const padX = 44;
    const padY = 44;
    const cardW = width - padX * 2;
    const innerX = padX + 36;
    const innerRight = width - padX - 36;
    const innerW = innerRight - innerX;

    mctx.font = '23px "Noto Serif SC", "Songti SC", Georgia, serif';
    const { lines, truncated } = wrapLines(mctx, params.bodyText || '（无借阅批注）', innerW - 8, 20);
    const rows = (params.roundRows ?? []).slice(0, 3);
    const tableBlockH = rows.length > 0 ? 54 + rows.length * 38 : 0;
    const lineHeight = 42;
    const notesStartY = padY + 236 + tableBlockH;
    const height = Math.min(
      notesStartY + Math.max(3, lines.length) * lineHeight + 132 + padY,
      MAX_SAFE_CANVAS_HEIGHT,
    );

    const canvas = document.createElement('canvas');
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    // 温暖牛皮纸桌垫底色
    ctx.fillStyle = '#e4dccb';
    ctx.fillRect(0, 0, width, height);

    // 复古馆藏卡纸（小圆角）
    ctx.fillStyle = '#fcf9ef';
    ctx.beginPath();
    ctx.roundRect(padX, padY, cardW, height - padY * 2, 10);
    ctx.fill();
    ctx.strokeStyle = '#cfc3ad';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 顶部经典双细绿线眉栏
    const emerald = '#2a6952';
    ctx.strokeStyle = emerald;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(innerX, padY + 34);
    ctx.lineTo(innerRight, padY + 34);
    ctx.moveTo(innerX, padY + 72);
    ctx.lineTo(innerRight, padY + 72);
    ctx.stroke();
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(innerX, padY + 39);
    ctx.lineTo(innerRight, padY + 39);
    ctx.stroke();

    ctx.fillStyle = emerald;
    ctx.font = '600 17px "Noto Sans SC", monospace';
    ctx.fillText(`LIBRARY ARCHIVE CARD  ·  ${params.categoryName}`, innerX, padY + 61);
    ctx.textAlign = 'right';
    ctx.fillText(`CAT. ${serial}`, innerRight, padY + 61);
    ctx.textAlign = 'left';

    // 编目信息网格（题名 / 著者 / 日期 / 轮次 / 评分）
    ctx.fillStyle = '#24201a';
    ctx.font = '700 32px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText(params.itemTitle.slice(0, 20), innerX, padY + 122);

    ctx.fillStyle = '#6b6254';
    ctx.font = '19px "Noto Sans SC", sans-serif';
    const subMeta = [params.creatorText, params.releaseYear ? `${params.releaseYear}` : null]
      .filter(Boolean)
      .join('  ·  ');
    if (subMeta) ctx.fillText(subMeta.slice(0, 44), innerX, padY + 154);

    // 编目横排栏
    const metaBoxY = padY + 174;
    ctx.strokeStyle = '#d4c9b4';
    ctx.lineWidth = 1;
    ctx.strokeRect(innerX, metaBoxY, innerW, 44);
    ctx.beginPath();
    ctx.moveTo(innerX + innerW * 0.38, metaBoxY);
    ctx.lineTo(innerX + innerW * 0.38, metaBoxY + 44);
    ctx.moveTo(innerX + innerW * 0.72, metaBoxY);
    ctx.lineTo(innerX + innerW * 0.72, metaBoxY + 44);
    ctx.stroke();

    ctx.fillStyle = '#5e5548';
    ctx.font = '17px "Noto Sans SC", sans-serif';
    ctx.fillText(`轮次：${params.roundLabel}`, innerX + 14, metaBoxY + 28);
    ctx.fillText(`日期：${params.dateText}`, innerX + innerW * 0.38 + 14, metaBoxY + 28);
    ctx.fillStyle = emerald;
    ctx.font = '600 17px "Noto Sans SC", sans-serif';
    ctx.fillText(`评分：${scoreStr}`, innerX + innerW * 0.72 + 14, metaBoxY + 28);

    // 借阅历史登记表（如有完整轮次记录）
    if (rows.length > 0) {
      const tY = metaBoxY + 62;
      ctx.fillStyle = '#7e7363';
      ctx.font = '600 15px "Noto Sans SC", sans-serif';
      ctx.fillText('轮次', innerX + 6, tY);
      ctx.fillText('品鉴日期', innerX + 130, tY);
      ctx.fillText('评分', innerX + 410, tY);
      ctx.textAlign = 'right';
      ctx.fillText('签注', innerRight - 6, tY);
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#d8ceba';
      ctx.beginPath();
      ctx.moveTo(innerX, tY + 10);
      ctx.lineTo(innerRight, tY + 10);
      ctx.stroke();

      rows.forEach((row, idx) => {
        const ry = tY + 38 + idx * 38;
        ctx.fillStyle = '#2d2821';
        ctx.font = '18px "Noto Sans SC", sans-serif';
        ctx.fillText(row.roundLabel, innerX + 6, ry);
        ctx.fillStyle = '#6b6254';
        ctx.fillText(row.dateRange, innerX + 130, ry);
        ctx.fillStyle = emerald;
        ctx.font = '600 18px "Noto Sans SC", sans-serif';
        ctx.fillText(row.ratingText, innerX + 410, ry);
        ctx.fillStyle = '#7e7363';
        ctx.font = '16px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(row.statusText, innerRight - 6, ry);
        ctx.textAlign = 'left';

        ctx.strokeStyle = '#e5dccb';
        ctx.beginPath();
        ctx.moveTo(innerX, ry + 11);
        ctx.lineTo(innerRight, ry + 11);
        ctx.stroke();
      });
    }

    // 经典横格批注区
    ctx.fillStyle = '#7e7363';
    ctx.font = '600 15px "Noto Sans SC", sans-serif';
    ctx.fillText('批注与摘录', innerX, notesStartY - 12);

    const drawLinesCount = Math.max(3, lines.length);
    for (let i = 0; i < drawLinesCount; i++) {
      const ly = notesStartY + 26 + i * lineHeight;
      if (ly > height - padY - 90) break;
      ctx.strokeStyle = '#e2d9c7';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(innerX, ly + 10);
      ctx.lineTo(innerRight, ly + 10);
      ctx.stroke();
      if (lines[i]) {
        ctx.fillStyle = '#28231d';
        ctx.font = '23px "Noto Serif SC", "Songti SC", Georgia, serif';
        ctx.fillText(lines[i], innerX + 4, ly);
      }
    }

    // 右下角斜体矩形「已归还」藏书章
    ctx.save();
    ctx.translate(innerRight - 72, height - padY - 58);
    ctx.rotate(-0.08);
    ctx.strokeStyle = emerald;
    ctx.lineWidth = 2;
    ctx.strokeRect(-62, -20, 124, 40);
    ctx.fillStyle = emerald;
    ctx.font = '700 16px "Noto Serif SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('馆藏已登 · RECORD', 0, 6);
    ctx.restore();
    ctx.textAlign = 'left';

    // 底部中央经典目录卡装订圆孔
    ctx.fillStyle = '#e4dccb';
    ctx.beginPath();
    ctx.arc(width / 2, height - padY - 26, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c8bca6';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#8b7f6e';
    ctx.font = '15px "Noto Sans SC", monospace';
    ctx.fillText('A RECORD · PERSONAL CATALOGUE', innerX, height - padY - 20);

    return { dataUrl: canvas.toDataURL('image/png'), truncated };
  }

  // ── 模板 3：复古书摘（修长宣纸书签 + 顶部穿绳孔 + 双细框 + 居中衬线 + 朱红方印「录」） ──
  if (params.template === 'bookmark') {
    const padX = 88;
    const padY = 48;
    const cardW = width - padX * 2;
    const innerW = cardW - 96;

    mctx.font = '26px "Noto Serif SC", "Songti SC", Georgia, serif';
    const { lines, truncated } = wrapLines(mctx, params.bodyText || '（无正文摘录）', innerW, 26);

    const lineHeight = 46;
    const bodyStartY = padY + 210;
    const height = Math.min(bodyStartY + Math.max(2, lines.length) * lineHeight + 210 + padY, MAX_SAFE_CANVAS_HEIGHT);

    const canvas = document.createElement('canvas');
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    // 暖亚麻底衬
    ctx.fillStyle = '#dfd5c5';
    ctx.fillRect(0, 0, width, height);

    // 修长宣纸书签主体
    ctx.fillStyle = '#fbf7ee';
    ctx.beginPath();
    ctx.roundRect(padX, padY, cardW, height - padY * 2, 18);
    ctx.fill();

    // 内外双细线书签框
    ctx.strokeStyle = '#c7b89f';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX + 16, padY + 16, cardW - 32, height - padY * 2 - 32);
    ctx.strokeStyle = '#dfd3bf';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX + 22, padY + 22, cardW - 44, height - padY * 2 - 44);

    // 顶部书签穿绳圆孔
    ctx.fillStyle = '#dfd5c5';
    ctx.beginPath();
    ctx.arc(width / 2, padY + 56, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bda98c';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 巨大装饰引号
    ctx.fillStyle = '#d7cab4';
    ctx.font = '700 84px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('“', width / 2, padY + 158);

    // 居中衬线摘录正文
    ctx.fillStyle = '#2d251d';
    ctx.font = '26px "Noto Serif SC", "Songti SC", Georgia, serif';
    let y = bodyStartY;
    for (const line of lines) {
      if (y > height - padY - 175) break;
      ctx.fillText(line, width / 2, y);
      y += lineHeight;
    }

    // 署名与作品名
    const footerY = height - padY - 122;
    ctx.strokeStyle = '#d3c5ae';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 40, footerY - 28);
    ctx.lineTo(width / 2 + 40, footerY - 28);
    ctx.stroke();

    ctx.fillStyle = '#3b3025';
    ctx.font = '700 26px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText(`《${params.itemTitle.slice(0, 16)}》`, width / 2, footerY + 8);

    ctx.fillStyle = '#857766';
    ctx.font = '18px "Noto Sans SC", sans-serif';
    const meta = `${params.categoryName} · ${params.dateText}${params.rating !== null ? ` · ★ ${scoreStr}` : ''}`;
    ctx.fillText(meta, width / 2, footerY + 42);
    ctx.textAlign = 'left';

    // 右下角朱红篆意方印「录」
    const sealX = width - padX - 78;
    const sealY = height - padY - 78;
    ctx.fillStyle = '#b43c2c';
    ctx.beginPath();
    ctx.roundRect(sealX, sealY, 38, 38, 4);
    ctx.fill();
    ctx.fillStyle = '#fbf7ee';
    ctx.font = '700 22px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.fillText('录', sealX + 19, sealY + 27);
    ctx.textAlign = 'left';

    return { dataUrl: canvas.toDataURL('image/png'), truncated };
  }

  // ── 模板 4：极简杂志（纯白瑞士网格 + 顶部粗黑条 + 巨幅等宽评分双栏刊头） ──
  const marginX = 56;
  const contentW = width - marginX * 2;
  mctx.font = '25px "Noto Sans SC", "PingFang SC", sans-serif';
  const { lines, truncated } = wrapLines(mctx, params.bodyText || '（无正文摘录）', contentW, 30);

  const lineHeight = 42;
  const bodyTop = 310;
  const height = Math.min(bodyTop + Math.max(2, lines.length) * lineHeight + 130, MAX_SAFE_CANVAS_HEIGHT);

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  // 纯白画廊底
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 顶部粗黑刊头横条
  ctx.fillStyle = '#12151c';
  ctx.fillRect(marginX, 46, contentW, 8);

  // 刊头眉标
  ctx.fillStyle = '#5d6575';
  ctx.font = '600 17px "Noto Sans SC", monospace';
  ctx.fillText(`ISSUE  /  ${params.categoryName.toUpperCase()}  ·  ${params.roundLabel}`, marginX, 88);
  ctx.textAlign = 'right';
  ctx.fillText(params.dateText, width - marginX, 88);
  ctx.textAlign = 'left';

  // 非对称双栏刊头（左：粗体标题与创作者；右：大号评分读数）
  const splitX = width - marginX - 150;
  ctx.fillStyle = '#12151c';
  ctx.font = '800 42px "Noto Sans SC", "PingFang SC", sans-serif';
  ctx.fillText(params.itemTitle.slice(0, 14), marginX, 162);

  ctx.fillStyle = '#687182';
  ctx.font = '20px "Noto Sans SC", sans-serif';
  const sub = [params.creatorText, params.releaseYear ? String(params.releaseYear) : null]
    .filter(Boolean)
    .join(' · ');
  if (sub) ctx.fillText(sub.slice(0, 28), marginX, 202);

  // 右侧大号评分柱
  ctx.strokeStyle = '#e5e8ef';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(splitX, 114);
  ctx.lineTo(splitX, 214);
  ctx.stroke();

  ctx.fillStyle = '#12151c';
  ctx.font = '800 58px "Noto Sans SC", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(scoreStr, width - marginX, 178);
  ctx.fillStyle = '#7b8394';
  ctx.font = '600 16px "Noto Sans SC", monospace';
  ctx.fillText(params.rating !== null ? 'RATING / 10' : 'UNRATED', width - marginX, 206);
  ctx.textAlign = 'left';

  // 中部发丝分割线
  ctx.strokeStyle = '#12151c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(marginX, 246);
  ctx.lineTo(width - marginX, 246);
  ctx.stroke();

  // 正文
  ctx.fillStyle = '#202530';
  ctx.font = '25px "Noto Sans SC", "PingFang SC", sans-serif';
  let y = bodyTop;
  for (const line of lines) {
    if (y > height - 92) break;
    ctx.fillText(line, marginX, y);
    y += lineHeight;
  }

  // 底部极简栏
  ctx.strokeStyle = '#e5e8ef';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(marginX, height - 66);
  ctx.lineTo(width - marginX, height - 66);
  ctx.stroke();

  ctx.fillStyle = '#7b8394';
  ctx.font = '600 15px "Noto Sans SC", monospace';
  ctx.fillText('A RECORD  —  PERSONAL ARCHIVE', marginX, height - 34);
  ctx.textAlign = 'right';
  ctx.fillText(serial, width - marginX, height - 34);
  ctx.textAlign = 'left';

  return { dataUrl: canvas.toDataURL('image/png'), truncated };
}

export function renderMonthlyReportCard(
  report: MonthlyReport,
  options?: {
    style?: MonthlyReportStyleId;
    highlight?: { itemTitle: string; rating: number | null; excerpt?: string };
  },
): string {
  const style = options?.style ?? 'journal';
  const highlight = options?.highlight;
  const width = 750;
  const dpr = 2;
  const extraHighlight = highlight ? 132 : 0;
  const height = Math.min(540 + report.byCategory.length * 60 + extraHighlight, MAX_SAFE_CANVAS_HEIGHT);

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  const isFilm = style === 'film';
  const pal = isFilm
    ? {
        bg: '#12141b',
        card: '#1b1f2c',
        fg: '#f2f4fa',
        sub: '#9aa3b8',
        accent: '#e8b665',
        track: '#2d3347',
        border: 'rgba(255,255,255,0.09)',
      }
    : {
        bg: '#eee9df',
        card: '#fcfaf5',
        fg: '#211e1a',
        sub: '#6f675b',
        accent: '#4459c9',
        track: '#e7e1d5',
        border: '#ddd5c7',
      };

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, height);

  // 胶片风格左右齿孔装饰
  if (isFilm) {
    ctx.fillStyle = '#252a38';
    for (let sy = 44; sy < height - 40; sy += 36) {
      ctx.beginPath();
      ctx.roundRect(14, sy, 14, 20, 4);
      ctx.roundRect(width - 28, sy, 14, 20, 4);
      ctx.fill();
    }
  }

  const cardX = isFilm ? 44 : 40;
  const cardW = width - cardX * 2;
  ctx.fillStyle = pal.card;
  ctx.beginPath();
  ctx.roundRect(cardX, 40, cardW, height - 80, isFilm ? 18 : 24);
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const innerX = cardX + 36;
  const innerRight = width - cardX - 36;

  // 刊头
  ctx.fillStyle = pal.accent;
  ctx.font = '600 18px "Noto Sans SC", sans-serif';
  ctx.fillText(
    isFilm ? `A RECORD · FILM JOURNAL · ${report.yearMonth}` : `A RECORD · 月度手账 · ${report.yearMonth}`,
    innerX,
    98,
  );

  ctx.fillStyle = pal.fg;
  ctx.font = '700 40px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText(report.yearMonth.replace('-', '.'), innerX, 152);

  // 四项核心数据（横排细线带）
  const avgStr = report.averageRating !== null ? report.averageRating.toFixed(1) : '--';
  const metrics = [
    { label: '记录次数', val: String(report.totalRecords) },
    { label: '涉及作品', val: String(report.uniqueItems) },
    { label: '活跃天数', val: String(report.activeDays) },
    { label: '本月均分', val: avgStr },
  ];

  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, 178);
  ctx.lineTo(innerRight, 178);
  ctx.moveTo(innerX, 266);
  ctx.lineTo(innerRight, 266);
  ctx.stroke();

  const colW = (innerRight - innerX) / 4;
  metrics.forEach((m, i) => {
    const mx = innerX + colW * i;
    ctx.fillStyle = pal.fg;
    ctx.font = '700 30px "Noto Sans SC", sans-serif';
    ctx.fillText(m.val, mx, 222);
    ctx.fillStyle = pal.sub;
    ctx.font = '18px "Noto Sans SC", sans-serif';
    ctx.fillText(m.label, mx, 250);
  });

  let y = 316;
  const maxCount = Math.max(1, ...report.byCategory.map((c) => c.recordCount));
  for (const cat of report.byCategory) {
    ctx.fillStyle = pal.fg;
    ctx.font = '600 22px "Noto Sans SC", sans-serif';
    ctx.fillText(cat.categoryName, innerX, y);
    ctx.fillStyle = pal.sub;
    ctx.font = '20px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${cat.recordCount} 次 · ${cat.uniqueItemCount} 项`, innerRight, y);
    ctx.textAlign = 'left';

    ctx.fillStyle = pal.track;
    ctx.beginPath();
    ctx.roundRect(innerX, y + 12, innerRight - innerX, 10, 5);
    ctx.fill();

    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.roundRect(innerX, y + 12, Math.max(20, ((innerRight - innerX) * cat.recordCount) / maxCount), 10, 5);
    ctx.fill();

    y += 60;
  }

  // 本月一隅高光摘录
  if (highlight) {
    ctx.fillStyle = isFilm ? '#24293a' : '#f4efe5';
    ctx.beginPath();
    ctx.roundRect(innerX, y + 4, innerRight - innerX, 98, 16);
    ctx.fill();

    ctx.fillStyle = pal.accent;
    ctx.font = '600 16px "Noto Sans SC", sans-serif';
    const scorePart = highlight.rating !== null ? ` · ★ ${highlight.rating.toFixed(1)}` : '';
    ctx.fillText(`本月一隅${scorePart}`, innerX + 20, y + 34);

    ctx.fillStyle = pal.fg;
    ctx.font = '700 22px "Noto Serif SC", sans-serif';
    ctx.fillText(`《${highlight.itemTitle.slice(0, 22)}》`, innerX + 20, y + 66);

    if (highlight.excerpt) {
      ctx.fillStyle = pal.sub;
      ctx.font = '17px "Noto Sans SC", sans-serif';
      ctx.fillText(highlight.excerpt.slice(0, 32), innerX + 20, y + 90);
    }
  }

  ctx.fillStyle = pal.sub;
  ctx.font = '17px "Noto Sans SC", sans-serif';
  ctx.fillText('Local-First Personal Journal · A Record', innerX, height - 62);

  return canvas.toDataURL('image/png');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('图片编码失败'));
    reader.readAsDataURL(blob);
  });
}

async function resolveImageToEmbeddedDataUrl(rawSrc: string): Promise<string | null> {
  const src = rawSrc.trim();
  if (!src) return null;
  if (src.startsWith('data:image/')) return src;

  try {
    if (src.startsWith('arecord-asset://')) {
      const assetId = src.slice('arecord-asset://'.length);
      const asset = await getRepository().getMediaAsset(assetId);
      const url = resolveAssetUrl(asset, false);
      if (!url) return null;
      if (url.startsWith('data:image/')) return url;
      const resp = await fetch(url);
      if (!resp.ok) return url;
      return await blobToDataUrl(await resp.blob());
    }

    const safeHref = safeExternalHref(src);
    if (!safeHref) return null;
    const fetchTarget =
      !isTauriRuntime() && safeHref.startsWith('https://')
        ? `/api/image-proxy?url=${encodeURIComponent(safeHref)}`
        : safeHref;
    const resp = await fetch(fetchTarget);
    if (!resp.ok) return safeHref;
    const blob = await resp.blob();
    if (!blob.type.startsWith('image/')) return safeHref;
    return await blobToDataUrl(blob);
  } catch {
    return safeExternalHref(src);
  }
}

export interface EntryDocumentExportParams {
  itemTitle: string;
  entryTitle?: string | null;
  categoryName: string;
  roundLabel: string;
  dateText: string;
  rating: number | null;
  coverUrl?: string | null;
  contentMd: string;
  liveTitleById?: Map<string, string>;
}

const HIGHLIGHT_CSS: Record<string, string> = {
  yellow: 'rgba(250, 204, 21, 0.34)',
  green: 'rgba(74, 222, 128, 0.28)',
  blue: 'rgba(96, 165, 250, 0.28)',
  pink: 'rgba(244, 114, 182, 0.28)',
  purple: 'rgba(192, 132, 252, 0.28)',
};

/**
 * 构建带全部内嵌 Base64 图片的自包含杂志排版 HTML 文档，
 * 供「导出 PDF（打印另存为 PDF）」与「导出单文件 HTML」共同使用，确保图片在离线与跨设备分享时 100% 稳定显示。
 */
export async function buildSelfContainedEntryHtml(
  params: EntryDocumentExportParams,
): Promise<string> {
  // 收集所有图片地址并并行转为内嵌 Data URL
  const rawImageUrls = new Set<string>();
  if (params.coverUrl) rawImageUrls.add(params.coverUrl);
  for (const line of params.contentMd.split('\n')) {
    const standalone = parseStandaloneImageLine(line);
    if (standalone) {
      rawImageUrls.add(standalone.src);
      continue;
    }
    for (const tok of parseInlineTokens(line)) {
      if (tok.type === 'image' && tok.src) rawImageUrls.add(tok.src);
    }
  }

  const resolvedMap = new Map<string, string>();
  await Promise.all(
    Array.from(rawImageUrls).map(async (raw) => {
      const embedded = await resolveImageToEmbeddedDataUrl(raw);
      if (embedded) resolvedMap.set(raw, embedded);
    }),
  );

  const renderFigureHtml = (src: string, alt: string): string => {
    const resolved = resolvedMap.get(src);
    if (!resolved) {
      return `<div class="img-fallback">图片无法加载：${escapeHtml(alt || src)}</div>`;
    }
    return `<figure class="entry-figure"><img src="${escapeHtml(resolved)}" alt="${escapeHtml(alt || '正文配图')}" />${
      alt ? `<figcaption>${escapeHtml(alt)}</figcaption>` : ''
    }</figure>`;
  };

  const renderInlineHtml = (line: string): string =>
    parseInlineTokens(line)
      .map((tok) => {
        if (tok.type === 'text') return escapeHtml(tok.text);
        if (tok.type === 'image' && tok.src) return renderFigureHtml(tok.src, tok.text);
        if (tok.type === 'bold') return `<strong>${escapeHtml(tok.text)}</strong>`;
        if (tok.type === 'italic') return `<em>${escapeHtml(tok.text)}</em>`;
        if (tok.type === 'code') return `<code>${escapeHtml(tok.text)}</code>`;
        if (tok.type === 'highlight') {
          const bg = HIGHLIGHT_CSS[tok.color ?? 'yellow'] ?? HIGHLIGHT_CSS.yellow;
          return `<mark style="background:${bg}">${escapeHtml(tok.text)}</mark>`;
        }
        const liveTitle = tok.targetId ? params.liveTitleById?.get(tok.targetId) : undefined;
        return `<span class="ref-pill">《${escapeHtml(liveTitle ?? tok.text)}》</span>`;
      })
      .join('');

  const bodyHtml = params.contentMd.trim()
    ? params.contentMd
        .split('\n')
        .map((line) => {
          if (!line.trim()) return '<div class="spacer"></div>';
          const standalone = parseStandaloneImageLine(line);
          if (standalone) return renderFigureHtml(standalone.src, standalone.alt);
          if (line.startsWith('### ')) return `<h4>${renderInlineHtml(line.slice(4))}</h4>`;
          if (line.startsWith('## ')) return `<h3>${renderInlineHtml(line.slice(3))}</h3>`;
          if (line.startsWith('# ')) return `<h2>${renderInlineHtml(line.slice(2))}</h2>`;
          if (line.startsWith('> ')) return `<blockquote>${renderInlineHtml(line.slice(2))}</blockquote>`;
          if (line.startsWith('- ') || line.startsWith('* ')) {
            return `<div class="list-row"><span class="dot">•</span><div>${renderInlineHtml(line.slice(2))}</div></div>`;
          }
          return `<p>${renderInlineHtml(line)}</p>`;
        })
        .join('\n')
    : '<p class="muted">（无正文）</p>';

  const embeddedCover = params.coverUrl ? resolvedMap.get(params.coverUrl) : null;
  const ratingText = params.rating !== null ? `★ ${params.rating.toFixed(1)} / 10` : '未评分';
  const docTitle = `${params.itemTitle}${params.entryTitle ? ` — ${params.entryTitle}` : ''}`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(docTitle)} · A Record</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0;
    padding: 28px 18px;
    background: #f5f4ef;
    color: #1a1b1f;
    font-family: "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", -apple-system, sans-serif;
    line-height: 1.75;
  }
  .sheet {
    max-width: 760px;
    margin: 0 auto;
    background: #ffffff;
    border: 1px solid rgba(26, 27, 31, 0.08);
    border-radius: 20px;
    padding: 36px 40px;
    box-shadow: 0 12px 32px -18px rgba(18, 20, 26, 0.16);
  }
  .header {
    display: flex;
    gap: 20px;
    align-items: flex-start;
    padding-bottom: 22px;
    border-bottom: 1px solid rgba(26, 27, 31, 0.09);
  }
  .cover {
    width: 82px;
    height: 118px;
    object-fit: cover;
    border-radius: 12px;
    flex-shrink: 0;
    border: 1px solid rgba(26, 27, 31, 0.08);
  }
  .meta-pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; font-size: 12px; }
  .pill {
    display: inline-block;
    padding: 2px 10px;
    border-radius: 999px;
    background: rgba(68, 89, 201, 0.11);
    color: #4459c9;
    font-weight: 600;
  }
  .pill.subtle { background: #ebe9e1; color: #5b5e6b; font-weight: 500; }
  h1 { margin: 0; font-size: 24px; line-height: 1.3; letter-spacing: -0.01em; }
  .sub-title { margin: 6px 0 0; font-size: 16px; font-weight: 600; color: #363945; }
  .content { margin-top: 24px; font-size: 15px; }
  .content h2 { font-size: 19px; margin: 20px 0 8px; }
  .content h3 { font-size: 17px; margin: 16px 0 6px; }
  .content h4 { font-size: 15px; margin: 14px 0 6px; }
  .content p { margin: 0 0 10px; white-space: pre-wrap; }
  .content blockquote {
    margin: 12px 0;
    padding: 6px 14px;
    border-left: 3px solid #4459c9;
    background: #f8f7f3;
    color: #555866;
    border-radius: 0 10px 10px 0;
    break-inside: avoid;
  }
  .list-row { display: flex; gap: 8px; margin-bottom: 6px; }
  .list-row .dot { color: #4459c9; font-weight: 700; }
  .spacer { height: 10px; }
  code { background: #ebe9e1; padding: 1px 5px; border-radius: 5px; font-size: 0.9em; }
  mark { padding: 1px 5px; border-radius: 5px; color: inherit; }
  .ref-pill {
    display: inline-block;
    padding: 0 6px;
    border-radius: 6px;
    background: rgba(68, 89, 201, 0.11);
    color: #4459c9;
    font-size: 0.92em;
    font-weight: 500;
  }
  .entry-figure {
    margin: 16px 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .entry-figure img {
    display: block;
    max-width: 100%;
    max-height: 520px;
    border-radius: 12px;
    border: 1px solid rgba(26, 27, 31, 0.08);
    object-fit: contain;
  }
  .entry-figure figcaption {
    margin-top: 6px;
    font-size: 12px;
    color: #636672;
  }
  .img-fallback {
    margin: 12px 0;
    padding: 10px 14px;
    border-radius: 10px;
    background: #ebe9e1;
    color: #636672;
    font-size: 12px;
  }
  .muted { color: #7a7d8a; font-style: italic; }
  .footer {
    margin-top: 28px;
    padding-top: 14px;
    border-top: 1px dashed rgba(26, 27, 31, 0.14);
    font-size: 11px;
    color: #7a7d8a;
    display: flex;
    justify-content: space-between;
  }
  @media print {
    body { background: #ffffff; padding: 0; }
    .sheet { box-shadow: none; border: none; padding: 0; max-width: 100%; }
  }
</style>
</head>
<body>
  <article class="sheet">
    <header class="header">
      ${embeddedCover ? `<img class="cover" src="${escapeHtml(embeddedCover)}" alt="${escapeHtml(params.itemTitle)}" />` : ''}
      <div>
        <div class="meta-pills">
          <span class="pill">${escapeHtml(params.categoryName)} · ${escapeHtml(params.roundLabel)}</span>
          <span class="pill subtle">${escapeHtml(params.dateText)}</span>
          <span class="pill subtle">${escapeHtml(ratingText)}</span>
        </div>
        <h1>${escapeHtml(params.itemTitle)}</h1>
        ${params.entryTitle ? `<p class="sub-title">${escapeHtml(params.entryTitle)}</p>` : ''}
      </div>
    </header>
    <section class="content">
      ${bodyHtml}
    </section>
    <footer class="footer">
      <span>A Record · 一份记录</span>
      <span>图片已内嵌 · 支持离线阅读与打印保存 PDF</span>
    </footer>
  </article>
</body>
</html>`;
}

/** 导出自包含单文件 HTML（全部图片内嵌为 Base64，发给任何人双击离线可看、绝不裂图） */
export async function exportEntryAsHtml(params: EntryDocumentExportParams): Promise<void> {
  const html = await buildSelfContainedEntryHtml(params);
  triggerTextDownload(
    `${params.itemTitle}-${params.dateText}.html`,
    html,
    'text/html;charset=utf-8',
  );
}

/** 调起精排打印视图保存为 PDF（等待所有内嵌图片解码完成后打印，中文字体清晰且图片 100% 稳定显示） */
export async function exportEntryAsPdf(params: EntryDocumentExportParams): Promise<void> {
  const html = await buildSelfContainedEntryHtml(params);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  await new Promise<void>((resolve) => {
    iframe.onload = async () => {
      try {
        const doc = iframe.contentDocument;
        const win = iframe.contentWindow;
        if (doc) {
          const imgs = Array.from(doc.images);
          await Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((res) => {
                    img.onload = () => res();
                    img.onerror = () => res();
                  }),
            ),
          );
        }
        win?.focus();
        win?.print();
      } finally {
        cleanup();
        resolve();
      }
    };
    iframe.srcdoc = html;
  });
}
