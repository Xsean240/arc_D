import { mkdirSync, openSync, closeSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const mode = process.argv[2] ?? 'start';
if (!['dev', 'start'].includes(mode)) throw new Error('Unsupported mode');
const dataDir = path.resolve(process.env.FILM_DATA_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), 'FilmJournal'));
mkdirSync(dataDir, { recursive: true });
// Some Windows environments require the SQLite file to exist before migrate deploy.
closeSync(openSync(path.join(dataDir, 'film.db'), 'a'));
const env = { ...process.env, FILM_DATA_DIR: dataDir, DATABASE_URL: `file:${path.join(dataDir, 'film.db').replaceAll('\\', '/')}`, NEXT_TELEMETRY_DISABLED: '1' };
const migrated = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env, stdio: 'inherit' });
if (migrated.status !== 0) process.exit(migrated.status || 1);
const port = env.FILM_PORT || '3210';
console.log(`\n映记 · http://127.0.0.1:${port}\n数据目录：${dataDir}\n`);
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', mode, '--hostname', '127.0.0.1', '--port', port, ...(mode === 'dev' ? ['--webpack'] : [])], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', code => process.exit(code || 0));
