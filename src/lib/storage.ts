import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import path from 'node:path';
import os from 'node:os';
import { mkdirSync } from 'node:fs';

export const dataDir = path.resolve(process.env.FILM_DATA_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), 'FilmJournal'));
const globalDb = globalThis as unknown as { filmDb?: PrismaClient };
export function db() {
  if (!globalDb.filmDb) {
    mkdirSync(path.join(dataDir, 'attachments'), { recursive: true });
    globalDb.filmDb = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${path.join(dataDir, 'film.db')}` }) });
  }
  return globalDb.filmDb;
}

// Serialize mutations and exports within this single-process local application.
// Database CAS still protects review revisions across processes.
let tail: Promise<unknown> = Promise.resolve();
export function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = tail.then(operation, operation);
  tail = result.catch(() => undefined);
  return result;
}
