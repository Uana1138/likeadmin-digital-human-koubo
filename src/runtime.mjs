import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function localEnvironment() {
  try { loadEnvFile(join(root, '.env')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (process.env.KOUBO_BIN_DIRS) {
    process.env.PATH = [process.env.KOUBO_BIN_DIRS, process.env.PATH].filter(Boolean).join(delimiter);
  }
}

export const mediaOrigins = () => (process.env.LIKEADMIN_MEDIA_ORIGINS || 'https://oss.gpu.likeadmin.cn')
  .split(',').map(value => value.trim()).filter(Boolean);
