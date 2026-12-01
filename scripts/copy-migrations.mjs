import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('dist/server/db/migrations', { recursive: true });
cpSync('server/src/db/migrations', 'dist/server/db/migrations', { recursive: true });
