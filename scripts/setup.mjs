import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rename, rm, stat } from 'node:fs/promises';
import { delimiter, basename, join, resolve } from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { agentCommand } from '../src/agent-command.mjs';
import { localConfigDir } from '../src/local-profile.mjs';
import { localEnvironment, root } from '../src/runtime.mjs';
import { agents, installAgent, reportInstallError, runAgentCommand, upgradeAgent } from './install-agent.mjs';
import { setupMedia } from './setup-media.mjs';
import { makeUpdates } from '../src/update.mjs';

const supported = new Set(['darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64', 'win32-x64']);
const dependencies = {
  codex: '@openai/codex@0.180.0',
  claude: '@anthropic-ai/claude-code@2.1.358',
};

async function storedApplication(profile) {
  const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  if (metadata.name !== 'likeadmin-koubo' || !/^\d+\.\d+\.\d+$/.test(metadata.version)) {
    throw new Error('无法识别 LikeAdmin 口播发布包。');
  }
  const versions = join(profile, 'apps');
  const application = join(versions, metadata.version);
  if (root === application || await stat(join(application, 'scripts/setup.mjs')).then(info => info.isFile(), () => false)) {
    return application;
  }
  await mkdir(versions, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(versions, '.install-'));
  const excluded = new Set(['node_modules', '__pycache__', '.DS_Store', '.env', '.git', 'projects']);
  try {
    for (const name of ['scripts', 'src', 'skills', 'package.json', 'package-lock.json', 'README.md', 'CHANGELOG.md', 'LICENSE', 'NOTICE.md', 'THIRD_PARTY.md']) {
      await cp(join(root, name), join(staging, name), { recursive: true, filter: source => !excluded.has(basename(source)) });
    }
    await rename(staging, application).catch(async error => {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)
        || !(await stat(join(application, 'scripts/setup.mjs')).then(info => info.isFile(), () => false))) throw error;
    });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return application;
}

async function ask(message) {
  if (!stdin.isTTY) throw new Error('请在终端中运行安装向导，或用 --agent 指定 Agent。');
  const input = createInterface({ input: stdin, output: stdout });
  try { return (await input.question(message)).trim(); }
  finally { input.close(); }
}

async function chooseAgent(name, offerUpdate = false) {
  if (name === undefined) {
    console.log('1. Codex\n2. Claude Code\n3. OpenClaw\n4. WorkBuddy');
    if (offerUpdate) console.log('0. 检查更新');
    const answer = await ask('选择要接入的 Agent [1–4]（回车选 Codex）：');
    if (offerUpdate && answer === '0') return null;
    name = { '': 'codex', 1: 'codex', 2: 'claude', 3: 'openclaw', 4: 'workbuddy' }[answer];
  }
  if (!Object.hasOwn(agents, name)) throw new Error('请选择 Codex、Claude Code、OpenClaw 或 WorkBuddy。');
  return name;
}

async function checkInTerminal(agent, project, checkOnly = false) {
  const updates = makeUpdates();
  const found = await updates.check({ agent, project });
  if (checkOnly) {
    console.log(JSON.stringify(found));
    return;
  }
  console.log(`当前版本 v${found.currentVersion}，最新版本 v${found.latestVersion}`);
  if (!found.updateAvailable) {
    console.log('已使用最新版本。');
    return;
  }
  console.log(found.releaseNotes || found.releaseUrl);
  if (!/^y(?:es)?$/i.test(await ask('下载、校验并安装这个版本？[y/N] '))) return;
  const result = await updates.apply({ agent, project, version: found.latestVersion, sha256: found.sha256 });
  console.log(`当前版本 v${result.currentVersion}。`);
  if (result.file) console.log(`连接器配置：${result.file}\n技能包：${result.skillArchive}`);
  if (result.action) console.log(result.action);
}

function hasAgent(name) {
  try {
    const call = agentCommand(name, ['--version']);
    return spawnSync(call.command, call.args, { stdio: 'ignore', windowsHide: true, timeout: 15_000 }).status === 0;
  } catch {
    return false;
  }
}

function useInstalledAgentPath(profile) {
  const bin = join(profile, 'agents', 'node_modules', '.bin');
  process.env.PATH = [bin, process.env.PATH].filter(Boolean).join(delimiter);
}

function prepareAgent(name, profile) {
  if (name === 'workbuddy') return;
  const directory = join(profile, 'agents');
  useInstalledAgentPath(profile);
  if (hasAgent(name)) {
    console.log(`已找到 ${agents[name].name}。`);
    return;
  }
  if (name === 'openclaw') throw new Error('请先安装或更新 OpenClaw，并让 openclaw 命令可用：https://docs.openclaw.ai/install');
  console.log(`正在为当前账户安装官方 ${agents[name].name} 命令行客户端…`);
  runAgentCommand('npm', [
    'install', '--prefix', directory, '--no-audit', '--no-fund', '--no-progress',
    '--no-update-notifier', '--save-exact', dependencies[name],
  ]);
  if (!hasAgent(name)) throw new Error(`${agents[name].name} 安装后无法启动。`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      agent: { type: 'string' }, project: { type: 'string' }, help: { type: 'boolean' },
      'no-launch': { type: 'boolean' }, 'enter-key': { type: 'boolean' }, 'open-agent': { type: 'string' },
      'check-update': { type: 'boolean' }, update: { type: 'boolean' }, 'activate-update': { type: 'string' },
    },
  });
  if (values.help) {
    console.log('用法：运行本系统的安装入口 [--agent codex|claude|openclaw|workbuddy] [--project 目录] [--no-launch] [--check-update | --update]');
    return;
  }
  if (!supported.has(process.platform + '-' + process.arch)) {
    throw new Error('安装向导支持 Windows x64、macOS x64/ARM64 和 Linux x64/ARM64。');
  }
  const project = values.project ? resolve(values.project) : undefined;
  const profile = localConfigDir();
  if (values['activate-update'] !== undefined) {
    if (!Object.hasOwn(agents, values.agent)) throw new Error('更新需要指定已有安装的 Agent。');
    useInstalledAgentPath(profile);
    console.log(JSON.stringify(await upgradeAgent(values.agent, project, values['activate-update'])));
    return;
  }
  if (values['check-update'] || values.update) {
    localEnvironment();
    useInstalledAgentPath(profile);
    await checkInTerminal(await chooseAgent(values.agent), project, values['check-update']);
    return;
  }
  const client = values['open-agent'];
  if (client !== undefined) {
    if (!['codex', 'claude'].includes(client)) throw new Error('可打开 Codex 或 Claude Code。');
    localEnvironment();
    useInstalledAgentPath(profile);
    runAgentCommand(agents[client].command, [], { cwd: project || resolve(process.env.KOUBO_WORK_DIR || join(profile, 'projects')) });
    return;
  }
  const application = await storedApplication(profile);
  if (application !== root) {
    const argumentsForApp = [join(application, 'scripts', 'setup.mjs'), ...process.argv.slice(2)];
    const child = spawnSync(process.execPath, argumentsForApp, { stdio: 'inherit', windowsHide: true });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
    return;
  }

  localEnvironment();
  console.log('\nLikeAdmin 数字人口播安装向导\n');
  const name = await chooseAgent(values.agent, true);
  if (name === null) {
    useInstalledAgentPath(profile);
    await checkInTerminal(await chooseAgent(), project);
    return;
  }
  const agent = agents[name];
  if (name === 'openclaw' && project) throw new Error('OpenClaw 使用当前账户的 MCP 注册表，请省略 --project。');
  const projects = resolve(process.env.KOUBO_WORK_DIR || join(profile, 'projects'));
  await mkdir(projects, { recursive: true, mode: 0o700 });
  const runtimeEnv = { KOUBO_WORK_DIR: projects };
  await installAgent(name, {
    project, runtimeEnv, enterKey: values['enter-key'],
    prepare: async () => {
      prepareAgent(name, profile);
      await setupMedia({ auto: true });
      for (const key of ['PATH', 'KOUBO_PYTHON', 'KOUBO_FFMPEG', 'KOUBO_FFPROBE', 'KOUBO_WHISPER', 'KOUBO_CHROME', 'WHISPER_MODEL']) {
        if (process.env[key]) runtimeEnv[key] = process.env[key];
      }
    },
  });
  console.log(`\n作品会保存在 ${projects}`);
  console.log(`试用示例：${agent.invocation} 用我选的照片做普通竖屏口播，先报价，确认后再试拍。`);
  if (!values['no-launch'] && stdin.isTTY && ['codex', 'claude'].includes(name)) {
    const open = await ask(`现在打开 ${agent.name}？[Y/n] `);
    if (!open || /^y(?:es)?$/i.test(open)) runAgentCommand(agent.command, [], { cwd: project || projects });
  }
}

main().catch(reportInstallError);
