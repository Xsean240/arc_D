import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, closeSync, openSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { workInput, reviewInput, validateDocument, emptyDoc } from '../src/lib/model';
import { guard, AppError, readBytes } from '../src/lib/http';

mkdirSync('.test-data', { recursive: true });
const directory = mkdtempSync(path.resolve('.test-data/core-'));
process.env.FILM_DATA_DIR = directory;
process.env.DATABASE_URL = `file:${path.join(directory, 'film.db').replaceAll('\\', '/')}`;
closeSync(openSync(path.join(directory, 'film.db'), 'a'));
const migrated = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env: process.env, encoding: 'utf8' });
assert.equal(migrated.status, 0, migrated.stderr);
const { db, exclusive } = await import('../src/lib/storage');
const { saveWork, saveCategory, saveViewing, readLibrary } = await import('../src/lib/library');
const { saveReview } = await import('../src/lib/journal');
const { exportBackup, previewBackup, importBackup } = await import('../src/lib/backup');
const { uploadImage, attachmentPath, hash } = await import('../src/lib/attachments');
after(async () => { await db().$disconnect(); });
const work = workInput.parse({ title: '测试作品：雨后散场', kind: 'movie', year: 2001, status: 'watched', rating: 8.5, categoryIds: [] });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=', 'base64');

test('请求边界：跨站请求、危险正文、无效日期和超限请求被拒绝', async () => {
  assert.throws(() => guard(new Request('http://127.0.0.1:3210/api/works', { method: 'POST', headers: { host: '127.0.0.1:3210', origin: 'https://attacker.example', 'x-film-request': '1' } })), AppError);
  assert.throws(() => guard(new Request('http://127.0.0.1:3210/api/works', { method: 'POST', headers: { host: '127.0.0.1:3210' } })), AppError);
  guard(new Request('http://127.0.0.1:3210/api/works', { method: 'POST', headers: { host: '127.0.0.1:3210', origin: 'http://127.0.0.1:3210', 'x-film-request': '1' } }));
  assert.equal(validateDocument({ type: 'doc', content: [{ type: 'image', attrs: { src: 'https://attacker.example/track' } }] }), false);
  assert.equal(validateDocument({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'textStyle', attrs: { fontFamily: 'url(evil)' } }] }] }] }), false);
  await assert.rejects(readBytes(new Request('http://localhost', { method: 'POST', body: '123456' }), 5), /过大/);
  await assert.rejects(saveViewing({ workId: randomUUID(), date: '2025-02-30', note: '' }));
});

test('个人记录、附件、版本冲突及完整备份恢复', async t => {
  const category = await saveCategory({ name: '值得重看', color: '#b9a2e5', order: 1 });
  const attachment = await uploadImage(png);
  const { id } = await saveWork({ ...work, categoryIds: [category.id], coverId: attachment.id });
  const first = await saveViewing({ workId: id, date: '2002-01-02', note: '第一次' });
  const second = await saveViewing({ workId: id, date: null, note: '重看，日期不记得' });
  const input = reviewInput.parse({ id: randomUUID(), workId: id, viewingId: first.id, title: '多年后仍然记得', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '中文感想与一段回忆', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { fontFamily: 'serif', fontSize: '20px', color: '#b9a2e5' } }] }] }, { type: 'image', attrs: { src: attachment.src } }] }, rating: 9, spoiler: false, revision: 0 });
  const saved = await saveReview(input);
  await saveReview({ ...input, id: randomUUID(), viewingId: second.id, title: '重看', body: emptyDoc });
  await t.test('A07/A08 两次观看、可空日期、多篇文章分别保存', async () => {
    const library = await readLibrary();
    assert.equal(library.works[0].viewings.length, 2);
    assert.equal(library.works[0].reviews.length, 2);
    assert.ok(library.works[0].viewings.some(v => v.date === null));
    assert.ok(library.works[0].viewings.some(v => v.date === '2002-01-02'));
  });
  await t.test('A12 旧修订不能覆盖较新正文', async () => {
    await saveReview({ ...input, revision: saved.revision, title: '较新版本' });
    await assert.rejects(saveReview({ ...input, revision: saved.revision, title: '旧标签页覆盖' }), (e: unknown) => e instanceof AppError && e.status === 409);
    assert.equal((await db().review.findUniqueOrThrow({ where: { id: input.id } })).title, '较新版本');
  });
  await t.test('A06 删除分类只移除关系', async () => {
    await db().category.delete({ where: { id: category.id } });
    assert.equal(await db().work.count(), 1); assert.equal(await db().review.count(), 2);
    assert.equal(await db().workCategory.count(), 0);
    const newCategory = await saveCategory({ name: '片单', color: '#b9a2e5', order: 0 });
    await db().workCategory.create({ data: { workId: id, categoryId: newCategory.id } });
  });
  const backup = await exclusive(exportBackup);
  const initialWorks = await db().work.findMany();
  const initialReviews = await db().review.findMany();
  await t.test('A15 完整导出、空白数据库恢复、附件校验', async () => {
    // This is an isolated temporary test DB, never the user's library.
    await db().work.deleteMany(); await db().category.deleteMany(); await db().attachment.deleteMany();
    // Files deliberately remain: simulate a fresh directory by moving the single fixture aside.
    const fs = await import('node:fs/promises');
    await fs.rename(attachmentPath(attachment.id), attachmentPath(attachment.id) + '.test-fixture');
    await exclusive(() => importBackup(backup, 'keep'));
    assert.deepEqual(await db().work.findMany(), initialWorks);
    assert.deepEqual(await db().review.findMany(), initialReviews);
    assert.equal(await db().workCategory.count(), 1);
    assert.equal(hash(await readFile(attachmentPath(attachment.id))), hash(png));
  });
  await t.test('A16 重复导入不增加记录；冲突保留本机或整份另存', async () => {
    await exclusive(() => importBackup(backup, 'keep'));
    assert.equal(await db().work.count(), 1); assert.equal(await db().review.count(), 2);
    await db().work.update({ where: { id }, data: { title: '本机修正' } });
    assert.ok((await previewBackup(backup)).conflicts > 0);
    await exclusive(() => importBackup(backup, 'keep'));
    assert.equal((await db().work.findUniqueOrThrow({ where: { id } })).title, '本机修正');
    await exclusive(() => importBackup(backup, 'copy'));
    assert.equal(await db().work.count(), 2); assert.equal(await db().review.count(), 4);
  });
  await t.test('A17 损坏校验、未知版本及不安全压缩路径拒绝', async () => {
    const files = unzipSync(backup);
    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    await assert.rejects(previewBackup(zipSync({ ...files, 'data.json': strToU8('{}') })), /校验/);
    await assert.rejects(previewBackup(zipSync({ ...files, 'manifest.json': strToU8(JSON.stringify({ ...manifest, version: 999 })) })), /校验/);
    await assert.rejects(previewBackup(zipSync({ ...files, '../escape': strToU8('unsafe') })), /路径/);
    assert.equal(await db().work.count(), 2);
  });
  await t.test('A18 数据库中途失败回滚记录并清理新附件', async () => {
    const beforeFiles = await readdir(path.join(directory, 'attachments'));
    const before = await db().review.count();
    await db().$executeRawUnsafe(`CREATE TRIGGER test_reject_import BEFORE INSERT ON Work BEGIN SELECT RAISE(ABORT, 'test fault'); END`);
    try { await assert.rejects(exclusive(() => importBackup(backup, 'copy'))); }
    finally { await db().$executeRawUnsafe('DROP TRIGGER test_reject_import'); }
    assert.equal(await db().review.count(), before);
    assert.equal(await db().work.count(), 2);
    assert.deepEqual(await readdir(path.join(directory, 'attachments')), beforeFiles);
  });
  await t.test('A11 数据库拒绝写入时不产生成功记录', async () => {
    await db().$executeRawUnsafe(`CREATE TRIGGER test_reject_save BEFORE INSERT ON Review BEGIN SELECT RAISE(ABORT, 'test fault'); END`);
    try { await assert.rejects(saveReview({ ...input, id: randomUUID(), revision: 0 })); }
    finally { await db().$executeRawUnsafe('DROP TRIGGER test_reject_save'); }
    assert.equal(await db().review.count(), 4);
  });
});
