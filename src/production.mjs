import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rmdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mediaEnvironment, mediaPaths } from './media-tools.mjs';

export const styles = {
  A: '财经科技解说', B: '竖屏快节奏花字', C: '新品发布解读',
  D: '逐步操作教程', E: '多主持人、多语言与多场景',
};
export const dimensions = { '9:16': [1080, 1920], '16:9': [1920, 1080], '3:4': [1080, 1440] };
export const nativeRatio = style => style === 'B' ? '9:16' : '16:9';
export const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
export async function optionalJson(file, fallback) {
  try { return await readJson(file); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return fallback;
  }
}
export async function writeJson(file, value) {
  const temp = file + '.' + randomUUID();
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  await rename(temp, file);
}
export function projectDirectory(workDir, project) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(project)) throw new Error('项目名格式不正确。');
  return resolve(workDir, project);
}
export async function withLock(dir, lock, action) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, lock);
  await mkdir(path).catch(error => {
    if (error.code === 'EEXIST') throw new Error('此项目的同一操作正在进行。');
    throw error;
  });
  try { return await action(); } finally { await rmdir(path); }
}

const exec = promisify(execFile);
export function makeProduction({ root, workDir, personaFile }) {
  const dirFor = project => projectDirectory(workDir, project);
  const library = personaFile && join(dirname(personaFile), 'roles.json');

  async function roles({ project } = {}) {
    const shared = library ? await optionalJson(library, {}) : {};
    const current = project ? await optionalJson(join(dirFor(project), 'roles.json'), {}) : {};
    return { ...shared, ...current };
  }
  async function plan({ project, ...brief }) {
    const dir = dirFor(project);
    return withLock(dir, '.lock', async () => {
      const path = join(dir, 'brief.json');
      const previous = await optionalJson(path, {});
      const ratios = [...new Set(brief.ratios ?? [nativeRatio(brief.style)])];
      const saved = { ...previous, ...brief, ratios, requireSample: true };
      await writeJson(path, saved);
      return { ...saved, file: path };
    });
  }
  async function role({ project, role, reuse = false, ...fields }) {
    const dir = dirFor(project);
    return withLock(dir, '.lock', async () => {
      const file = join(dir, 'roles.json');
      const current = await optionalJson(file, {});
      const previous = Object.hasOwn(current, role) ? current[role] : {};
      const entry = { ...previous, ...fields };
      if (fields.imageUrl && fields.imageUrl !== previous.imageUrl && !fields.imageExpiresAt) delete entry.imageExpiresAt;
      if (reuse && entry.imageExpiresAt) throw new Error('临时上传的照片仅绑定当前作品，请保留原图以供下次上传。');
      if (reuse && !library) throw new Error('长期保存角色需要本机配置目录。');
      await writeJson(file, { ...current, [role]: entry });
      if (reuse) {
        await withLock(dirname(library), '.role-library-lock', async () => {
          const shared = await optionalJson(library, {});
          await writeJson(library, { ...shared, [role]: entry });
        });
      }
      return { role, ...entry, reusable: reuse };
    });
  }
  async function quality({ project, ids }) {
    const dir = dirFor(project);
    return withLock(dir, '.lock', async () => {
      const script = await readJson(join(dir, 'script.json'));
      const downloaded = await optionalJson(join(dir, 'ids.json'), {});
      const chosen = ids ?? script.map(row => row.id);
      const results = [];
      for (const id of [...new Set(chosen)]) {
        const row = script.find(segment => segment.id === id);
        if (!row || !/^[A-Za-z0-9_-]{1,96}$/.test(downloaded[id] ?? '')) throw new Error(id + ' 尚未下载。');
        const qualityScript = join(root, 'skills/digital-human-koubo/scripts/quality.py');
        const { stdout } = await exec(mediaPaths().python, [
          qualityScript, id, downloaded[id], row.lang_code ?? 'zh', row.t,
        ], { cwd: dir, env: mediaEnvironment(), timeout: 5 * 60_000, maxBuffer: 256_000 });
        results.push(JSON.parse(stdout));
      }
      return results;
    });
  }

  async function review({ project, id, passed, note }) {
    const dir = dirFor(project);
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,19}$/.test(id)) throw new Error('段落 ID 格式不正确。');
    return withLock(dir, '.lock', async () => {
      const ids = await readJson(join(dir, 'ids.json'));
      const file = join(dir, 'qa', id, 'report.json');
      const report = await optionalJson(file, {});
      if (!report.frames?.length || report.taskId !== String(ids[id])) throw new Error('请先对当前版本执行回听和抽帧。');
      const updated = { ...report, visualReview: passed ? 'passed' : 'failed', note, reviewedAt: new Date().toISOString() };
      await writeJson(file, updated);
      return updated;
    });
  }

  return { plan, role, roles, quality, review };
}
