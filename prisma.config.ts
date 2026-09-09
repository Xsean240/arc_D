import { defineConfig } from 'prisma/config';
import path from 'node:path';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? `file:${path.resolve('.local-data/film.db').replaceAll('\\', '/')}` },
});
