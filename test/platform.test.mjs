import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { agentCommand } from '../src/agent-command.mjs';
import { mediaEnvironment, mediaPaths } from '../src/media-tools.mjs';

test('Windows invokes npm and Agent entry points without a command shell', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'koubo 安装 '));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const exe = join(dir, 'codex.exe');
  const npm = join(dir, 'node_modules', 'npm');
  const entry = join(npm, 'bin', 'npm-cli.js');
  await mkdir(join(npm, 'bin'), { recursive: true });
  await writeFile(exe, '');
  await writeFile(entry, '');
  await writeFile(join(npm, 'package.json'), JSON.stringify({ bin: { npm: 'bin/npm-cli.js' } }));
  const windows = { platform: 'win32', path: '"' + dir + '"', node: process.execPath };
  const args = ['mcp', 'add', '测试', '--', join(dir, '%project% with spaces')];
  assert.deepEqual(agentCommand('codex', args, windows), { command: exe, args });
  assert.deepEqual(agentCommand('npm', ['ci'], windows), { command: process.execPath, args: [entry, 'ci'] });
});

test('media tooling finds the managed Windows and Unix layouts and respects path overrides', () => {
  const configDir = join(tmpdir(), 'koubo 工具');
  const media = join(configDir, 'media');
  const windowsPython = join(media, 'venv', 'Scripts', 'python.exe');
  const linuxPython = join(media, 'venv', 'bin', 'python');
  const installed = new Set([windowsPython, linuxPython, join(media, 'ggml-base-q5_1.bin')]);
  const options = { configDir, env: {}, exists: path => installed.has(path) };
  assert.equal(mediaPaths({ ...options, platform: 'win32' }).python, windowsPython);
  assert.equal(mediaPaths({ ...options, platform: 'linux' }).python, linuxPython);
  assert.equal(mediaPaths({ ...options, platform: 'linux' }).model, join(media, 'ggml-base-q5_1.bin'));
  const env = mediaEnvironment({
    KOUBO_PYTHON: 'python-custom', KOUBO_FFMPEG: 'ffmpeg-custom', KOUBO_FFPROBE: 'ffprobe-custom',
    KOUBO_WHISPER: 'whisper-custom', KOUBO_CHROME: 'chrome-custom', WHISPER_MODEL: 'model-custom',
    LIKEADMIN_API_KEY: 'private', KOUBO_LIKEADMIN_HELPER: 'private',
  });
  assert.equal(env.PYTHONUTF8, '1');
  assert.equal(env.KOUBO_FFMPEG, 'ffmpeg-custom');
  assert.equal(env.KOUBO_WHISPER, 'whisper-custom');
  assert.equal(env.WHISPER_MODEL, 'model-custom');
  assert.equal(env.KOUBO_CHROME, 'chrome-custom');
  assert.equal(env.LIKEADMIN_API_KEY, undefined);
  assert.equal(env.KOUBO_LIKEADMIN_HELPER, undefined);
});

test('the media download probe works without FFprobe on PATH', { skip: process.platform === 'win32' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'koubo 向导 '));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const bin = join(dir, 'media', 'bin');
  await mkdir(bin, { recursive: true });
  const expected = { streams: [{ codec_type: 'video' }], format: { duration: '8.000' } };
  await writeFile(join(bin, 'ffprobe'), `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify(expected)}'\n`, { mode: 0o755 });
  const workflow = new URL('../src/workflow.mjs', import.meta.url);
  const result = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { probeMedia } from ${JSON.stringify(workflow.href)}; console.log(JSON.stringify(await probeMedia('fixture.mp4')));`,
  ], {
    encoding: 'utf8', env: { ...process.env, KOUBO_CONFIG_DIR: dir, KOUBO_FFPROBE: '', PATH: dir },
  });
  assert.deepEqual(JSON.parse(result), expected);
});
