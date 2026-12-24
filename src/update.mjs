import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { isAbsolute, join, relative } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { installedAgentVersion } from '../scripts/install-agent.mjs';
import { localConfigDir } from './local-profile.mjs';
import { mediaPaths } from './media-tools.mjs';
import { optionalJson, withLock, writeJson } from './production.mjs';
import { root } from './runtime.mjs';

const repository = 'Uana1138/likeadmin-digital-human-koubo';
const latestUrl = `https://api.github.com/repos/${repository}/releases/latest`;
const repositoryUrl = `https://github.com/${repository}`;
const downloadHosts = new Set(['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com']);
const versionPattern = /^\d{1,8}\.\d{1,8}\.\d{1,8}$/;
const maxArchiveSize = 128 * 1024 * 1024;
const exec = promisify(execFile);
const jobIdPattern = /^[a-f0-9-]{36}$/;

function newerVersion(candidate, installed) {
  const current = installed.split('.').map(Number);
  for (const [index, version] of candidate.split('.').map(Number).entries()) {
    if (version !== current[index]) return version > current[index];
  }
  return false;
}

async function latestRelease(fetchImpl) {
  const response = await fetchImpl(latestUrl, {
    headers: { Accept: 'application/vnd.github+json' }, redirect: 'error', signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub Releases 查询失败（HTTP ${response.status}），请稍后重试。`);
  const data = await response.json();
  const version = typeof data.tag_name === 'string' && data.tag_name.startsWith('v') ? data.tag_name.slice(1) : '';
  if (!versionPattern.test(version) || data.draft !== false || data.prerelease !== false) {
    throw new Error('GitHub Releases 未返回可升级的正式版本。');
  }
  const name = `likeadmin-koubo-v${version}.zip`;
  const assets = (Array.isArray(data.assets) ? data.assets : []).filter(asset => asset.name === name);
  const url = `${repositoryUrl}/releases/download/v${version}/${name}`;
  const asset = assets[0];
  if (assets.length !== 1 || asset.state !== 'uploaded' || asset.browser_download_url !== url ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest ?? '') ||
    !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > maxArchiveSize) {
    throw new Error('正式发布包缺少有效的下载地址或 SHA-256 校验信息。');
  }
  return {
    version, url, size: asset.size, sha256: asset.digest.slice(7),
    notes: String(data.body ?? '').slice(0, 6000), releaseUrl: `${repositoryUrl}/releases/tag/v${version}`,
  };
}

async function downloadRelease(release, file, fetchImpl) {
  const signal = AbortSignal.timeout(180_000);
  let url = new URL(release.url);
  for (let redirects = 0; redirects < 5; redirects++) {
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !downloadHosts.has(url.hostname)) {
      throw new Error('GitHub 发布包跳转到了未经许可的下载地址。');
    }
    const response = await fetchImpl(url, { redirect: 'manual', signal });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error('GitHub 发布包缺少跳转地址。');
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body) throw new Error(`GitHub 发布包下载失败（HTTP ${response.status}）。`);
    const hash = createHash('sha256');
    let received = 0;
    const validate = new Transform({
      transform(chunk, _, done) {
        received += chunk.length;
        if (received > release.size) return done(new Error('下载文件超过发布包声明的大小。'));
        hash.update(chunk);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), validate, createWriteStream(file, { flags: 'wx', mode: 0o600 }));
    if (received !== release.size || hash.digest('hex') !== release.sha256) throw new Error('发布包大小或 SHA-256 校验失败。');
    return;
  }
  throw new Error('GitHub 发布包跳转次数过多。');
}

async function reuseVerifiedApp(candidate, destination) {
  const destinationRoot = await realpath(destination);
  for (const entry of await readdir(candidate, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const from = join(entry.parentPath, entry.name);
    const to = join(destinationRoot, relative(candidate, from));
    const data = await readFile(to).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!data || !data.equals(await readFile(from))) {
      throw new Error('本机已有同版应用文件，但内容与正式发布包有差异。请检查该版本目录后再试。');
    }
  }
}

export function makeUpdates({ profile = localConfigDir(), fetchImpl = fetch } = {}) {
  function projectPath(project) {
    if (project && !isAbsolute(project)) throw new Error('项目级更新需要现有 Agent 项目的绝对路径。');
    return project;
  }

  async function check({ agent, project }) {
    const currentVersion = await installedAgentVersion(agent, projectPath(project));
    const release = await latestRelease(fetchImpl);
    return {
      currentVersion, latestVersion: release.version, releaseNotes: release.notes, releaseUrl: release.releaseUrl,
      updateAvailable: newerVersion(release.version, currentVersion), sha256: release.sha256,
    };
  }

  async function apply({ agent, project, version, sha256 }) {
    projectPath(project);
    return withLock(profile, '.update-lock', async () => {
      const currentVersion = await installedAgentVersion(agent, project);
      const release = await latestRelease(fetchImpl);
      if (release.version !== version || release.sha256 !== sha256) throw new Error('发布包已变化，请重新检查并确认更新。');
      if (!newerVersion(release.version, currentVersion)) return { updated: false, currentVersion };
      const apps = join(profile, 'apps');
      await mkdir(apps, { recursive: true, mode: 0o700 });
      const staging = await mkdtemp(join(apps, '.update-'));
      try {
        const archive = join(staging, 'release.zip');
        await downloadRelease(release, archive, fetchImpl);
        const candidate = join(staging, 'app');
        await exec(mediaPaths().python, [join(root, 'scripts', 'unpack-update.py'), archive, candidate, version], { timeout: 90_000 });
        const application = join(apps, version);
        await rename(candidate, application).catch(async error => {
          if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) throw error;
          await reuseVerifiedApp(candidate, application);
        });
        const args = [join(application, 'scripts', 'setup.mjs'), '--activate-update', currentVersion, '--agent', agent];
        if (project) args.push('--project', project);
        const env = { ...process.env, KOUBO_CONFIG_DIR: profile };
        delete env.LIKEADMIN_API_KEY;
        const { stdout } = await exec(process.execPath, args, { env, timeout: 240_000, maxBuffer: 2 * 1024 * 1024 });
        const result = JSON.parse(stdout.trim().split('\n').at(-1));
        return { updated: true, previousVersion: currentVersion, currentVersion: version, ...result };
      } catch (error) {
        const reason = typeof error.stderr === 'string' && error.stderr.trim()
          ? error.stderr.trim().split(/\r?\n/).at(-1) : error.message;
        throw new Error(`更新未完成：${reason}`);
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
    });
  }

  async function start({ agent, project, version, sha256 }) {
    const found = await check({ agent, project });
    if (found.latestVersion !== version || found.sha256 !== sha256) throw new Error('发布包已变化，请重新检查并确认更新。');
    if (!found.updateAvailable) return { status: 'current', currentVersion: found.currentVersion };
    const jobId = randomUUID();
    const dir = join(profile, 'updates');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const file = join(dir, jobId + '.json');
    await writeJson(file, { status: 'updating', version, startedAt: Date.now() });
    const env = { ...process.env, KOUBO_CONFIG_DIR: profile };
    delete env.LIKEADMIN_API_KEY;
    try {
      const worker = spawn(process.execPath, [
        join(root, 'scripts', 'update-worker.mjs'), jobId, JSON.stringify({ agent, project, version, sha256 }),
      ], { env, detached: true, stdio: 'ignore', windowsHide: true });
      await once(worker, 'spawn');
      worker.unref();
    } catch (error) {
      await writeJson(file, { status: 'failed', message: '未能启动本机更新进程。' });
      throw error;
    }
    return { status: 'updating', jobId, version };
  }

  async function status({ jobId }) {
    if (!jobIdPattern.test(jobId)) throw new Error('更新任务编号无效。');
    const saved = await optionalJson(join(profile, 'updates', jobId + '.json'), null);
    if (!saved) throw new Error('未找到这个本机更新任务。');
    if (saved.status === 'updating' && Date.now() - saved.startedAt > 9 * 60_000) {
      return { status: 'failed', message: '更新进程未在预计时间内完成，请检查安装向导。' };
    }
    return saved;
  }

  return { check, apply, start, status };
}
