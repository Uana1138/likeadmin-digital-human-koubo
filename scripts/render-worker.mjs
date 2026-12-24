import { spawn } from 'node:child_process';
import { rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, writeJson } from '../src/production.mjs';

const [dir, job, coverTitle] = process.argv.slice(2);
const file = join(dir, 'render-status.json');
const lock = join(dir, '.render-lock');
const state = await readJson(file);
if (state.status !== 'rendering' || state.job !== job) throw new Error('渲染任务已失效。');

async function run() {
  await writeJson(file, { ...state, pid: process.pid });
  const args = [fileURLToPath(new URL('./render.mjs', import.meta.url)), dir, ...(coverTitle ? ['--cover-title', coverTitle] : [])];
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const timeout = setTimeout(() => child.kill('SIGTERM'), 45 * 60_000);
  timeout.unref();
  let tail = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    process.stdout.write(chunk);
    tail = (tail + chunk).slice(-128 * 1024);
  });
  try {
    const code = await new Promise((resolve, reject) => child.once('close', resolve).once('error', reject));
    if (code !== 0) throw new Error('渲染进程异常退出。');
    const { video, cover, seconds, width, height, style, composition, outputs, transitions, coverSelection, audioMix, repairs, editing, chapters, review } =
      JSON.parse(tail.trimEnd().split('\n').at(-1));
    if (!video || !cover) throw new Error('渲染结果缺少视频或封面。');
    return { status: 'completed', video, cover, seconds, width, height, style, composition, outputs, transitions, coverSelection, audioMix, repairs, editing, chapters, review };
  } finally {
    clearTimeout(timeout);
  }
}

try {
  await writeJson(file, await run());
} catch (error) {
  console.error(error.message);
  await writeJson(file, { status: 'failed', message: '渲染失败，可查看本机渲染日志后重试。' });
} finally {
  await rmdir(lock);
}
