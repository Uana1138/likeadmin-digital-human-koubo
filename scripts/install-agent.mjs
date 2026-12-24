import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, lstat, mkdir, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { makeLikeAdmin } from '../src/likeadmin.mjs';
import { localConfigDir, localJson } from '../src/local-profile.mjs';
import { root } from '../src/runtime.mjs';
import { mediaPaths } from '../src/media-tools.mjs';
import { exportWorkBuddy, openClawArguments } from './extra-agents.mjs';
import { agentCommand } from '../src/agent-command.mjs';

const skillName = 'likeadmin-koubo';
const serverName = 'likeadmin-koubo-local';
const skill = join(root, 'skills', 'digital-human-koubo');
const mcp = join(root, 'src', 'mcp.mjs');
export const agents = {
  codex: { command: 'codex', folder: '.agents', name: 'Codex', invocation: '$likeadmin-koubo' },
  claude: { command: 'claude', folder: '.claude', name: 'Claude Code', invocation: '/likeadmin-koubo' },
  openclaw: { command: 'openclaw', folder: '.openclaw', name: 'OpenClaw', invocation: '/likeadmin-koubo' },
  workbuddy: { name: 'WorkBuddy', invocation: '使用 LikeAdmin 口播技能' },
};
const configDir = localConfigDir();
const credentials = join(configDir, 'credentials.json');

function agentProcess(command, args, options = {}) {
  const invocation = agentCommand(command, args);
  const env = { ...process.env };
  delete env.LIKEADMIN_API_KEY;
  delete env.KOUBO_LIKEADMIN_HELPER;
  return spawnSync(invocation.command, invocation.args, { stdio: 'inherit', ...options, env });
}

export function runAgentCommand(command, args, options) {
  const result = agentProcess(command, args, options);
  if (result.error?.code === 'ENOENT') throw new Error(`未找到 ${command}，请先安装并确认它在 PATH 中。`);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} 执行失败，请查看上面的错误后重试。`);
}

async function installDeps() {
  const packages = [
    [root, 'node_modules/@modelcontextprotocol/sdk/package.json'],
    [join(skill, 'templates', 'huazi-916'), 'node_modules/@remotion/cli/remotion-cli.js'],
  ];
  for (const [cwd, required] of packages) {
    const installed = await access(join(cwd, required)).then(() => true, () => false);
    if (!installed) runAgentCommand('npm', ['ci', '--no-audit', '--no-fund', '--no-progress', '--no-update-notifier'], { cwd });
  }
}

async function readKey(enterKey) {
  if (!enterKey) {
    const fromEnv = process.env.LIKEADMIN_API_KEY?.trim();
    if (fromEnv) return fromEnv;
    const saved = (await localJson(credentials)).apiKey;
    if (typeof saved === 'string' && saved.trim()) return saved.trim();
  }
  if (!process.stdin.isTTY) throw new Error('请在本机终端运行安装程序，以便输入密钥。');
  const sink = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const input = createInterface({ input: process.stdin, output: sink, terminal: true, historySize: 0 });
  const controller = new AbortController();
  input.once('close', () => controller.abort());
  process.stderr.write('现在粘贴或键入 LikeAdmin API Key（屏幕不显示字符），然后按回车：');
  try {
    return (await input.question('', { signal: controller.signal })).trim();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('密钥输入已取消，可重新运行安装。');
    throw error;
  } finally {
    input.close();
    process.stderr.write('\n');
  }
}

function isManagedAppPath(file, expected) {
  if (typeof file !== 'string') return false;
  const [version, ...parts] = relative(join(configDir, 'apps'), file).split(sep);
  return /^\d+\.\d+\.\d+$/.test(version) && parts.join('/') === expected;
}

async function prepareSkill(source, destination) {
  await mkdir(dirname(destination), { recursive: true });
  const existing = await lstat(destination).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!existing) {
    await symlink(source, destination, 'junction');
    return;
  }
  if (existing.isSymbolicLink()) {
    const currentTarget = await realpath(destination).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    const nextTarget = await realpath(source);
    if (currentTarget === nextTarget) return;
    if (isManagedAppPath(currentTarget, 'skills/' + source.split(sep).at(-1))) {
      const staging = destination + '.' + randomUUID();
      const backup = staging + '.old';
      await symlink(source, staging, 'junction');
      try {
        await rename(destination, backup);
        try {
          await rename(staging, destination);
        } catch (error) {
          await rename(backup, destination);
          throw error;
        }
        await rm(backup);
      } finally {
        await rm(staging, { force: true });
      }
      return;
    }
  }
  const old = await readFile(join(destination, 'SKILL.md'), 'utf8').catch(() => '');
  const current = await readFile(join(source, 'SKILL.md'), 'utf8');
  if (old !== current) throw new Error(`已存在一份不同的 Skill：${destination}。请保留原件后再安装。`);
}

async function registerCodex(config, env, upgradeOnly = false) {
  await mkdir(dirname(config), { recursive: true });
  const current = await readFile(config, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  const entry = [
    `[mcp_servers.${serverName}]`,
    `command = ${JSON.stringify(process.execPath)}`,
    `args = [${JSON.stringify(mcp)}]`,
    `[mcp_servers.${serverName}.env]`,
    ...Object.entries(env).map(([key, value]) => `${key} = ${JSON.stringify(value)}`),
  ].join('\n');
  const section = /^[ \t]*\[mcp_servers\.(?:likeadmin-koubo-local|"likeadmin-koubo-local")\][^\r\n]*(?:\r?\n(?!(?:[ \t]*\[))[^\r\n]*)*/m.exec(current);
  if (section) {
    const argsLine = /^[ \t]*args\s*=\s*(.+)$/m.exec(section[0]);
    let previousArgs;
    try { previousArgs = JSON.parse(argsLine?.[1]); } catch {}
    if (Array.isArray(previousArgs) && previousArgs.length === 1 && previousArgs[0] === mcp) return;
    if (!Array.isArray(previousArgs) || previousArgs.length !== 1 || !isManagedAppPath(previousArgs[0], 'src/mcp.mjs')) {
      throw new Error('Codex 中已有另一份同名 MCP 配置，请核对连接。');
    }
    if (!/^[ \t]*command\s*=/m.test(section[0])) throw new Error('Codex 的旧 MCP 配置缺少启动命令。');
    const updated = section[0]
      .replace(/^[ \t]*command\s*=.+$/m, () => `command = ${JSON.stringify(process.execPath)}`)
      .replace(/^[ \t]*args\s*=.+$/m, () => `args = [${JSON.stringify(mcp)}]`);
    await writeFile(config, current.slice(0, section.index) + updated + current.slice(section.index + section[0].length));
    return;
  }
  if (upgradeOnly) throw new Error('未找到可更新的 Codex 用户 MCP 配置。');
  await writeFile(config, [current.trimEnd(), entry].filter(Boolean).join('\n\n') + '\n');
}

async function registerClaude(config, env, upgradeOnly = false) {
  const current = await readFile(config, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
  const entry = { type: 'stdio', command: process.execPath, args: [mcp], env };
  const previous = current.mcpServers?.[serverName];
  if (previous) {
    if (previous.type !== 'stdio' || !Array.isArray(previous.args) || previous.args.length !== 1) {
      throw new Error('Claude Code 中已有另一份同名 MCP 配置，请核对连接。');
    }
    if (previous.args[0] === mcp) return;
    if (!isManagedAppPath(previous.args[0], 'src/mcp.mjs')) throw new Error('Claude Code 中已有另一份同名 MCP 配置，请核对连接。');
    current.mcpServers[serverName] = { ...previous, command: entry.command, args: entry.args };
  } else {
    if (upgradeOnly) throw new Error('未找到可更新的 Claude Code 用户 MCP 配置。');
    current.mcpServers = { ...current.mcpServers, [serverName]: entry };
  }
  const staging = config + '.' + randomUUID();
  try {
    await writeFile(staging, JSON.stringify(current, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    await rename(staging, config);
  } finally {
    await rm(staging, { force: true });
  }
}

export async function installAgent(name, wizard) {
  const usage = `用法：node scripts/install-${name}.mjs [--project <目录>] [--finance]`;
  const includeFinance = !wizard && process.argv.includes('--finance');
  const args = wizard ? [] : process.argv.slice(2).filter(arg => arg !== '--finance');
  if (args.includes('--help')) {
    console.log(usage);
    return;
  }
  if (args.length && (args.length !== 2 || args[0] !== '--project' || !args[1])) throw new Error(usage);
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('请使用 Node.js 22 或更新版本。');

  const project = wizard?.project || (args.length ? resolve(args[1]) : null);
  const agent = agents[name];
  if (!project && !wizard) runAgentCommand(agent.command, ['--version']);
  const apiKey = await readKey(wizard?.enterKey);
  if (!apiKey || /\s/.test(apiKey)) throw new Error('密钥不能为空或包含空格。请从算力超市重新复制完整的 API Key。');
  const account = await makeLikeAdmin({ key: apiKey }).account();
  if (wizard) {
    console.log('LikeAdmin Key 验证通过，正在准备本机环境。');
    await wizard.prepare();
  }
  await installDeps();
  await mkdir(configDir, { recursive: true, mode: 0o700 });
  const temporary = credentials + '.' + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify({ apiKey }) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temporary, credentials);
  } finally {
    await rm(temporary, { force: true });
  }

  const env = { KOUBO_CONFIG_DIR: configDir, ...wizard?.runtimeEnv };
  if (name === 'workbuddy') {
    const { file, skillArchive } = await exportWorkBuddy({
      directory: join(project ?? configDir, 'workbuddy', root.split(sep).at(-1)),
      root, source: skill, env, name: serverName, mcp, python: mediaPaths().python,
    });
    console.log('LikeAdmin Key 已验证。');
    console.log('在 WorkBuddy 的连接器中添加自定义连接，粘贴以下 JSON 文件的内容：\n' + file);
    console.log('在技能管理中导入以下 ZIP：\n' + skillArchive);
    return;
  }
  const openClawDirectory = name === 'openclaw' && process.env.OPENCLAW_STATE_DIR;
  const skillRoot = openClawDirectory || join(project ?? homedir(), agent.folder);
  const destination = join(skillRoot, 'skills', skillName);
  await prepareSkill(skill, destination);
  if (includeFinance) {
    await prepareSkill(join(root, 'skills', 'finance-explainer'), join(dirname(destination), 'likeadmin-finance-explainer'));
  }

  if (name === 'openclaw') {
    const show = agentProcess(agent.command, ['mcp', 'show', serverName, '--json'], {
      stdio: 'pipe', encoding: 'utf8', timeout: 20_000,
    });
    if (show.error) throw show.error;
    let previous;
    if (show.status === 0) {
      previous = JSON.parse(show.stdout);
      if (previous.args?.[0] !== mcp && !isManagedAppPath(previous.args?.[0], 'src/mcp.mjs')) {
        throw new Error('OpenClaw 已有同名连接，请核对后再安装。');
      }
    }
    runAgentCommand(agent.command, openClawArguments({ name: serverName, mcp, root, env, previous }));
    console.log('已注册本机 MCP，可运行 openclaw mcp probe ' + serverName + ' 检查。');
  } else if (project) {
    if (name === 'codex') await registerCodex(join(project, '.codex', 'config.toml'), env);
    else await registerClaude(join(project, '.mcp.json'), env);
  } else {
    const scope = name === 'claude' ? ['--scope', 'user', '--transport', 'stdio'] : [];
    const existing = agentProcess(agent.command, ['mcp', 'get', serverName], {
      stdio: 'pipe', encoding: 'utf8', timeout: 20_000,
    });
    if (existing.status === 0) {
      if (name === 'codex') await registerCodex(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'config.toml'), env, true);
      else await registerClaude(join(process.env.CLAUDE_CONFIG_DIR || homedir(), '.claude.json'), env, true);
    } else {
      const pairs = Object.entries(env).flatMap(([key, value]) => ['--env', `${key}=${value}`]);
      runAgentCommand(agent.command, ['mcp', 'add', ...scope, serverName, ...pairs, '--', process.execPath, mcp]);
    }
  }

  console.log(`LikeAdmin 已连接，当前可用 ${account.availablePoints} 点。`);
  console.log(`打开 ${agent.name} 新会话，输入 ${agent.invocation} 开始。`);
  if (!wizard) console.log('剪辑依赖可运行 node scripts/setup-media.mjs --check 检查。');
}

export function reportInstallError(error) {
  console.error(error.message);
  process.exitCode = 1;
}
