import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { writeJson } from '../src/production.mjs';

const zip = [
  'from pathlib import Path',
  'from zipfile import ZipFile, ZIP_DEFLATED',
  'import sys',
  'root, dest = (Path(arg) for arg in sys.argv[1:])',
  "ignored = {'node_modules', '__pycache__', '.DS_Store'}",
  "with ZipFile(dest, 'w', ZIP_DEFLATED) as archive:",
  '    for item in sorted(root.rglob("*")):',
  '        relative = item.relative_to(root)',
  '        if item.is_file() and not item.is_symlink() and not ignored.intersection(relative.parts):',
  "            archive.write(item, Path('likeadmin-koubo') / relative)",
].join('\n');

export async function exportWorkBuddy({ directory, root, source, env, name, mcp, node = process.execPath, python, previous }) {
  const file = join(directory, 'mcp.json');
  const skillArchive = join(directory, 'likeadmin-koubo-skill.zip');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeJson(file, {
    ...previous,
    mcpServers: { ...previous?.mcpServers, [name]: {
      timeout: 120_000, ...previous?.mcpServers?.[name], type: 'stdio', command: node, args: [mcp], cwd: root, env,
    } },
  });
  const packed = spawnSync(python, ['-c', zip, source, skillArchive], { stdio: 'inherit', windowsHide: true });
  if (packed.error || packed.status !== 0) throw new Error('WorkBuddy 技能压缩失败。');
  return { file, skillArchive };
}

export function openClawArguments({ name, node = process.execPath, mcp, root, env, previous }) {
  if (previous) {
    const savedEnv = { ...previous.env, ...env };
    if (Object.values(savedEnv).includes('__OPENCLAW_REDACTED__')) {
      throw new Error('OpenClaw 的旧连接有自定义密钥，请先核对连接配置再升级。');
    }
    return ['mcp', 'set', name, JSON.stringify({ ...previous, command: node, args: [mcp], cwd: root, env: savedEnv })];
  }
  return ['mcp', 'add', name, '--no-probe', '--timeout', '150', '--command', node, '--arg', mcp, '--cwd', root,
    ...Object.entries(env).flatMap(([key, value]) => ['--env', key + '=' + value])];
}
