import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export function localConfigDir() {
  return resolve(process.env.KOUBO_CONFIG_DIR || join(homedir(), '.config', 'likeadmin-koubo'));
}

export async function localJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error(`无法读取本机配置 ${file}，请检查文件和 JSON 格式。`);
  }
}

export async function savePersona(file, fields) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const previous = await localJson(file);
  const next = { ...previous, ...fields };
  const temporary = file + '.' + randomUUID();
  await writeFile(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  await rename(temporary, file);
  return {
    imageConfigured: Boolean(next.imageUrl), referenceAudioConfigured: Boolean(next.referenceAudioUrl), voiceId: next.voiceId,
  };
}
