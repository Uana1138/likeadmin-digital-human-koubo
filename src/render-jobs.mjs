import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdir, open, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { optionalJson, projectDirectory, readJson, withLock, writeJson } from './production.mjs';

function workerGone(state) {
  if (!state?.startedAt || Date.now() - state.startedAt < 60_000) return false;
  if (!state.pid) return true;
  try {
    process.kill(state.pid, 0);
    return false;
  } catch (error) {
    return error.code === 'ESRCH';
  }
}

export function makeRenderJobs({ root, workDir, slots = { active: 0, limit: 2 }, launch = spawn }) {
  async function status({ project }) {
    const state = await optionalJson(join(projectDirectory(workDir, project), 'render-status.json'), { status: 'not_started' });
    if (state.status === 'rendering' && workerGone(state)) return { status: 'failed', message: '本机渲染进程已退出，可重试。' };
    const { pid, job, startedAt, ...publicState } = state;
    return publicState;
  }

  async function start({ project, coverTitle }) {
    const dir = projectDirectory(workDir, project);
    const [script, ids] = await Promise.all([readJson(join(dir, 'script.json')), readJson(join(dir, 'ids.json'))]).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      throw new Error('请先提交并下载全部数字人片段。');
    });
    if (!script.length || !script.every(row => ids[row.id])) throw new Error('还有片段等待下载。');

    const brief = await optionalJson(join(dir, 'brief.json'), {});
    if (brief.requireSample) {
      const tasks = await optionalJson(join(dir, 'likeadmin-tasks.json'), {});
      if (!tasks.sampleReview?.accepted) throw new Error('先完成试拍回听、抽帧与确认。');
      for (const row of script) {
        const qa = await optionalJson(join(dir, 'qa', row.id, 'report.json'), {});
        if (String(qa.taskId) !== String(ids[row.id]) || qa.visualReview !== 'passed') {
          throw new Error('先完成 ' + row.id + ' 的回听、抽帧与质检记录。');
        }
      }
    }

    return withLock(dir, '.render-control', async () => {
      const lock = join(dir, '.render-lock');
      const file = join(dir, 'render-status.json');
      try {
        await mkdir(lock);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        const state = await optionalJson(file, null);
        if (state?.status !== 'rendering' || !workerGone(state)) return { status: 'rendering', project };
        await rmdir(lock);
        await mkdir(lock);
      }
      if (slots.active >= slots.limit) {
        await rmdir(lock);
        throw new Error('渲染正在排队，请稍后再开始。');
      }
      const job = randomUUID();
      slots.active++;
      let log;
      try {
        await writeJson(file, { status: 'rendering', job, startedAt: Date.now() });
        log = await open(join(dir, 'render.log'), 'w', 0o600);
        const env = { ...process.env };
        delete env.LIKEADMIN_API_KEY;
        delete env.KOUBO_LIKEADMIN_HELPER;
        const child = launch(process.execPath, [join(root, 'scripts/render-worker.mjs'), dir, job, coverTitle || ''], {
          env, detached: true, windowsHide: true, stdio: ['ignore', log.fd, log.fd],
        });
        await once(child, 'spawn');
        child.once('exit', () => slots.active--);
        child.unref();
        return { status: 'rendering', project };
      } catch (error) {
        slots.active--;
        await writeJson(file, { status: 'failed', message: '未能启动本机渲染。' });
        await rmdir(lock);
        throw error;
      } finally {
        await log?.close();
      }
    });
  }

  return { start, status };
}
