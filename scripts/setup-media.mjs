import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultModel, mediaPaths } from '../src/media-tools.mjs';
import { localEnvironment } from '../src/runtime.mjs';
import {
  archiveFor, browserWorks, ffmpegReady, installLocalTools, markWhisperBinding, mediaCommand,
  prepareBrowser, prepareChineseFont, preparePythonPackages, pythonReady, whisperReady,
} from './managed-media.mjs';

const model = {
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/' + defaultModel,
  sha256: '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898',
  size: 59_707_625,
};

async function setupModel(media) {
  if (media.model && existsSync(media.model)) return;
  if (process.env.WHISPER_MODEL) throw new Error('WHISPER_MODEL 指定的模型文件不存在。');
  const archive = await archiveFor(model);
  const temporary = media.managedModel + '.' + randomUUID() + '.part';
  try {
    await copyFile(archive, temporary);
    await rename(temporary, media.managedModel);
  } finally {
    await rm(temporary, { force: true });
  }
}

function commandGaps(media, useWhisperBinding = false) {
  return [
    ...(!pythonReady(media.python) ? ['Python'] : []),
    ...(!ffmpegReady(media.ffmpeg) ? ['带 libx264 的 FFmpeg'] : []),
    ...(mediaCommand(media.ffprobe, ['-version']).status !== 0 ? ['ffprobe'] : []),
    ...(!useWhisperBinding && !whisperReady(media) ? ['Whisper'] : []),
  ];
}

function hasPythonPackages(python) {
  return mediaCommand(python, ['-c', 'import PIL, numpy, playwright']).status === 0;
}

export async function checkMedia() {
  const media = mediaPaths();
  const missing = commandGaps(media);
  if (!media.model || !existsSync(media.model)) missing.push('Whisper 模型');
  if (!hasPythonPackages(media.python)) missing.push('Pillow / numpy / Playwright');
  else if (!(await browserWorks(media))) missing.push('可启动的 Chromium');
  return missing;
}

export async function setupMedia({ auto = false, check = false } = {}) {
  if (!check) {
    const { useWhisperBinding } = auto ? await installLocalTools() : {};
    const initial = mediaPaths();
    const missing = commandGaps(initial, useWhisperBinding);
    if (missing.length) throw new Error('尚缺系统工具：' + missing.join('、') + '。安装方式见 README。');
    await mkdir(initial.directory, { recursive: true, mode: 0o700 });
    if (!process.env.KOUBO_PYTHON && !existsSync(initial.managedPython)) {
      const setup = mediaCommand(initial.python, ['-m', 'venv', dirname(dirname(initial.managedPython))], { inherit: true });
      if (setup.status !== 0) throw new Error('无法创建 Python 环境。');
    }
    let media = mediaPaths();
    if (useWhisperBinding || !hasPythonPackages(media.python)) {
      console.log('正在准备 Python 剪辑组件…');
      preparePythonPackages(media, useWhisperBinding);
    }
    if (useWhisperBinding) await markWhisperBinding(media);
    media = mediaPaths();
    await prepareBrowser(media, { installSystemDeps: auto });
    if (auto) await prepareChineseFont();
    await setupModel(media);
  }
  const missing = await checkMedia();
  if (missing.length) throw new Error('尚缺：' + missing.join('、') + '。请运行安装向导或查看 README。');
  console.log('普通口播依赖检查通过。');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  localEnvironment();
  const args = process.argv.slice(2);
  const usage = '用法：node scripts/setup-media.mjs [--check | --auto]';
  if (args.length === 1 && args[0] === '--help') console.log(usage);
  else if (args.length > 1 || (args[0] && !['--check', '--auto'].includes(args[0]))) {
    console.error(usage);
    process.exitCode = 1;
  } else {
    setupMedia({ auto: args[0] === '--auto', check: args[0] === '--check' }).catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}
