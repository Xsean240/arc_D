import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('手动记录、中文富文本、重新打开、故障草稿和窄窗口', async ({ page, context }) => {
  const title = `浏览器验收-${randomUUID().slice(0, 6)}`;
  await page.goto('/');
  await page.getByRole('button', { name: '添加作品', exact: true }).click();
  await page.getByLabel('作品名称', { exact: true }).fill(title);
  await page.getByRole('button', { name: '保存作品', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: '记录观看', exact: true }).click();
  await page.getByLabel('观看日期', { exact: true }).fill('2020-05-06');
  await page.getByRole('button', { name: '保存观看记录' }).click();
  await expect(page.getByText('2020-05-06', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '写观后感', exact: true }).click();
  await page.getByLabel('观后感标题').fill('散场以后');
  const body = page.getByRole('textbox', { name: '观后感正文', exact: true });
  await body.fill('第一次观看，记住了窗外的雨。');
  await body.press('ControlOrMeta+a');
  await page.getByRole('button', { name: '粗体', exact: true }).click();
  await page.getByLabel('字体', { exact: true }).selectOption('serif');
  await page.getByLabel('字号', { exact: true }).selectOption('20px');
  await expect(body.locator('strong')).toContainText('第一次观看');
  await expect(page.getByRole('status')).toHaveText('已保存');
  await page.getByRole('button', { name: '返回作品', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: new RegExp(title) }).first().click();
  await page.locator('button.note-main').filter({ hasText: '散场以后' }).click();
  await expect(body.locator('strong')).toContainText('窗外的雨');
  await expect(body.locator('span[style*="font-family"]')).toBeVisible();

  // A dispatched composition sequence checks the save guard; real OS IME is separately documented.
  await body.dispatchEvent('compositionstart', { data: '新的' });
  await body.fill('新的中文内容');
  await page.waitForTimeout(1600);
  await expect(page.getByRole('status')).toHaveText('待保存');
  await body.dispatchEvent('compositionend', { data: '新的中文内容' });
  await expect(page.getByRole('status')).toHaveText('已保存');

  // Preserve a failed edit as a local draft and restore it in the same browser profile.
  await page.route('**/api/reviews', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: '测试写入失败' }) }));
  await body.fill('故障期间仍保留的文字');
  await expect(page.getByRole('status')).toHaveText('保存失败');
  await expect(page.getByRole('alert')).toContainText('测试写入失败');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '返回作品', exact: true }).click();
  await page.unroute('**/api/reviews');
  await page.locator('button.note-main').filter({ hasText: '散场以后' }).click();
  await page.getByRole('button', { name: '恢复草稿' }).click();
  await expect(body).toContainText('故障期间仍保留的文字');
  await expect(page.getByRole('status')).toHaveText('已保存');

  // Simultaneous editors must not overwrite each other's revisions.
  const second = await context.newPage();
  await second.goto('/');
  await second.getByRole('button', { name: new RegExp(title) }).first().click();
  await second.locator('button.note-main').filter({ hasText: '散场以后' }).click();
  await body.fill('第一标签页的新内容');
  await expect(page.getByRole('status')).toHaveText('已保存');
  await second.getByRole('textbox', { name: '观后感正文' }).fill('第二标签页的旧版本编辑');
  await expect(second.getByRole('status')).toHaveText('版本冲突');
  await second.getByRole('button', { name: '将当前内容另存副本' }).click();
  await expect(second.getByRole('status')).toHaveText('已保存');
  await second.close();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(body).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: 'test-results/editor-mobile.png', fullPage: true });
  await page.getByRole('button', { name: '返回作品' }).click();
  await page.getByRole('button', { name: '设置与备份', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出完整备份' }).click();
  const artifact = await download;
  expect(artifact.suggestedFilename()).toMatch(/\.filmzip$/);
  await artifact.saveAs('test-results/browser-backup.filmzip');
  await page.getByLabel('导入备份文件').setInputFiles('test-results/browser-backup.filmzip');
  await expect(page.getByRole('heading', { name: '导入预览' })).toBeVisible();
  await page.getByRole('button', { name: '确认导入' }).click();
  await expect(page.getByRole('status')).toContainText('导入完成');
  await page.getByRole('button', { name: '我的片库', exact: false }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/library-desktop.png', fullPage: true });
});

test('本机 HTTP 边界拒绝跨站和附件越界', async ({ request }) => {
  const cross = await request.post('/api/works', { headers: { Origin: 'https://attacker.example', 'X-Film-Request': '1' }, data: {} });
  expect(cross.status()).toBe(403);
  const noMarker = await request.post('/api/works', { data: {} });
  expect(noMarker.status()).toBe(403);
  const invalid = await request.get('/api/attachments/not-a-uuid');
  expect(invalid.status()).toBe(400);
});
