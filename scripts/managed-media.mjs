import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { localConfigDir } from '../src/local-profile.mjs';
import { mediaEnvironment, mediaPaths } from '../src/media-tools.mjs';

const catalog = JSON.parse(readFileSync(new URL('./managed-downloads.json', import.meta.url)));
const platform = process.platform + '-' + process.arch;
const tools = catalog[platform];
const executable = name => name + (process.platform === 'win32' ? '.exe' : '');
const directory = () => join(localConfigDir(), 'media');
const binDir = () => join(directory(), 'bin');
const uv = () => join(binDir(), executable('uv'));

export function mediaCommand(exe, args, { inherit = false, env = {} } = {}) {
  return spawnSync(exe, args, {
    env: { ...mediaEnvironment(), ...env }, windowsHide: true, encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
    ...(inherit ? {} : { timeout: 20_000, maxBuffer: 512 * 1024 }),
  });
}

export function runMedia(exe, args, env) {
  const result = mediaCommand(exe, args, { inherit: true, env });
  if (result.status !== 0) throw new Error(`${basename(exe)} 执行失败。`, { cause: result.error });
}

export async function fetchVerified(asset, destination) {
  const temporary = destination + '.' + randomUUID() + '.part';
  const hash = createHash('sha256');
  let bytes = 0;
  try {
    const response = await fetch(asset.url, { signal: AbortSignal.timeout(600_000) });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const verify = new Transform({
      transform(chunk, _, next) {
        bytes += chunk.length;
        if (bytes > asset.size) return next(new Error('下载大小不符合预期'));
        hash.update(chunk);
        next(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), verify, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }));
    if (hash.digest('hex') !== asset.sha256) throw new Error('SHA256 校验失败');
    await rename(temporary, destination);
  } catch (error) {
    throw new Error(`${basename(destination)} 下载失败（${error.message}）。可以重新运行安装向导。`, { cause: error });
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function archiveFor(asset) {
  if (!asset) throw new Error(`当前系统 ${platform} 缺少内置的依赖下载，请按 README 配置此工具。`);
  const folder = process.env.KOUBO_DOWNLOAD_CACHE || join(localConfigDir(), 'downloads');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const name = basename(new URL(asset.url).pathname);
  const archive = join(folder, name);
  if (existsSync(archive)) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    if (hash.digest('hex') === asset.sha256) return archive;
  }
  console.log(`下载 ${name}…`);
  await fetchVerified(asset, archive);
  return archive;
}

async function installCompressed(name) {
  const archive = await archiveFor(tools?.[name]);
  const destination = join(binDir(), executable(name));
  const temporary = destination + '.' + randomUUID() + '.part';
  await mkdir(binDir(), { recursive: true, mode: 0o700 });
  try {
    await pipeline(createReadStream(archive), createGunzip(), createWriteStream(temporary, { flags: 'wx', mode: 0o755 }));
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function findFile(folder, filename, depth = 3) {
  const entries = await readdir(folder, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && entry.name === filename) return join(folder, filename);
    if (entry.isDirectory() && depth > 0) {
      const found = await findFile(join(folder, entry.name), filename, depth - 1);
      if (found) return found;
    }
  }
}

async function installArchive(name, destination) {
  const archive = await archiveFor(tools?.[name]);
  const temporary = await mkdtemp(join(directory(), '.install-'));
  const unpacked = join(temporary, 'unpacked');
  await mkdir(unpacked);
  try {
    runMedia('tar', ['-xf', archive, '-C', unpacked]);
    const path = await findFile(unpacked, executable(name === 'whisper' ? 'whisper-cli' : name));
    if (!path) throw new Error(`下载包不包含 ${name}。`);
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
    if (name === 'whisper') {
      await chmod(path, 0o755);
      await rename(dirname(path), destination);
    } else {
      await chmod(path, 0o755);
      await rename(path, destination);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export function pythonReady(python) {
  return mediaCommand(python, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']).status === 0;
}

export function ffmpegReady(ffmpeg) {
  const check = mediaCommand(ffmpeg, ['-hide_banner', '-encoders']);
  return check.status === 0 && /\blibx264\b/.test(check.stdout);
}

export function whisperReady(media) {
  return media.whisperBinding
    ? mediaCommand(media.python, ['-c', 'import pywhispercpp.model']).status === 0
    : mediaCommand(media.whisper, ['--help']).status === 0;
}

const uvEnvironment = () => ({
  UV_CACHE_DIR: join(directory(), 'uv-cache'),
  UV_PYTHON_INSTALL_DIR: join(directory(), 'python'),
  UV_NO_MODIFY_PATH: '1',
});

export async function installLocalTools() {
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const initial = mediaPaths();
  const ffmpeg = !ffmpegReady(initial.ffmpeg) && !process.env.KOUBO_FFMPEG;
  const ffprobe = mediaCommand(initial.ffprobe, ['-version']).status !== 0 && !process.env.KOUBO_FFPROBE;
  const whisper = !whisperReady(initial) && !process.env.KOUBO_WHISPER;
  const needPython = !process.env.KOUBO_PYTHON && !pythonReady(initial.managedPython);
  const downloads = [
    ...(ffmpeg ? [installCompressed('ffmpeg')] : []),
    ...(ffprobe ? [installCompressed('ffprobe')] : []),
    ...(whisper && process.platform !== 'darwin' ? [installArchive('whisper', join(directory(), 'whisper-bin'))] : []),
    ...(needPython && !existsSync(uv()) ? [installArchive('uv', uv())] : []),
  ];
  const results = await Promise.allSettled(downloads);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;

  if (needPython) {
    console.log('正在准备本机 Python 环境…');
    runMedia(uv(), ['venv', '--python', '3.12', '--managed-python', dirname(dirname(initial.managedPython))], uvEnvironment());
  }
  return { useWhisperBinding: process.platform === 'darwin' && whisper };
}

export function preparePythonPackages(media, useWhisperBinding) {
  const bindingVersion = process.arch === 'x64' ? '1.2.0' : '1.4.1';
  const packages = ['pillow', 'numpy', 'playwright', ...(useWhisperBinding ? [`pywhispercpp==${bindingVersion}`] : [])];
  if (existsSync(uv()) && media.python === media.managedPython) {
    runMedia(uv(), ['pip', 'install', '--only-binary', ':all:', '--python', media.python, ...packages], uvEnvironment());
  } else {
    runMedia(media.python, ['-m', 'pip', 'install', '--only-binary', ':all:', ...packages]);
  }
}

export async function markWhisperBinding(media) {
  if (mediaCommand(media.python, ['-c', 'import pywhispercpp.model']).status !== 0) {
    throw new Error('本机 Whisper 无法启动，请重新运行安装向导。');
  }
  await writeFile(join(directory(), 'whisper-python'), '', { mode: 0o600 });
}

function browserStarts(python, executablePath, diagnostic = false) {
  const result = mediaCommand(python, ['-c', [
    'import sys',
    'from playwright.sync_api import sync_playwright',
    'with sync_playwright() as p:',
    '    p.chromium.launch(executable_path=sys.argv[1], headless=True, timeout=10000).close()',
  ].join('\n'), executablePath]);
  if (diagnostic && result.status !== 0 && result.stderr) console.error(result.stderr.split('\n').filter(Boolean).slice(0, 8).join('\n'));
  return result.status === 0;
}

export async function browserWorks(media, diagnostic = false) {
  return Boolean(media.chrome && await stat(media.chrome).then(info => info.isFile(), () => false)
    && browserStarts(media.python, media.chrome, diagnostic));
}

export async function prepareBrowser(media, { installSystemDeps = false } = {}) {
  if (await browserWorks(media)) return;
  if (process.env.KOUBO_CHROME) {
    await browserWorks(media, true);
    throw new Error('KOUBO_CHROME 指定的浏览器无法启动。');
  }
  const known = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    : process.platform === 'linux' ? ['/usr/bin/chromium', '/usr/bin/google-chrome', '/snap/bin/chromium']
      : [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
        .filter(Boolean).map(folder => join(folder, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  let chrome = known.find(candidate => existsSync(candidate) && browserStarts(media.python, candidate));
  if (!chrome) {
    const browserEnv = { PLAYWRIGHT_BROWSERS_PATH: join(directory(), 'browsers') };
    console.log('正在准备封面用的 Chromium 浏览器…');
    runMedia(media.python, ['-m', 'playwright', 'install', 'chromium'], browserEnv);
    const result = mediaCommand(media.python, ['-c', 'from playwright.sync_api import sync_playwright\nwith sync_playwright() as p: print(p.chromium.executable_path)'], { env: browserEnv });
    chrome = result.stdout?.trim();
    if (result.status !== 0 || !chrome || !existsSync(chrome)) throw new Error('无法读取 Chromium 安装路径。');
    if (!browserStarts(media.python, chrome, true)) {
      if (!installSystemDeps || process.platform !== 'linux') throw new Error('Chromium 无法启动，请查看上面的错误。');
      console.log('正在补齐 Linux 浏览器系统库。终端可能提示输入本机管理员密码。');
      runMedia(media.python, ['-m', 'playwright', 'install-deps', 'chromium'], browserEnv);
      if (!browserStarts(media.python, chrome, true)) throw new Error('Chromium 系统库准备完成后仍无法启动。');
    }
  }
  await writeFile(join(directory(), 'chromium-path.txt'), chrome + '\n', { mode: 0o600 });
}

export async function prepareChineseFont() {
  if (process.platform !== 'linux') return;
  const installed = mediaCommand('fc-list', [':lang=zh', '-f', '%{family}']);
  if (installed.status === 0 && installed.stdout.trim()) return;
  const folder = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'fonts', 'LikeAdmin');
  const filename = 'NotoSansCJKsc-Regular.otf';
  const destination = join(folder, filename);
  if (!existsSync(destination)) {
    const archive = await archiveFor({
      url: 'https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans/OTF/SimplifiedChinese/' + filename,
      sha256: '2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b',
      size: 16_437_364,
    });
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await copyFile(archive, destination);
  }
  mediaCommand('fc-cache', [folder]);
}
