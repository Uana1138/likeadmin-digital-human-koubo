import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const launcher = join(root, 'src/mcp.mjs');
for (const directory of ['.agents', '.claude', '.cursor']) {
  const skills = join(root, directory, 'skills');
  await mkdir(skills, { recursive: true });
  await symlink('../../skills/digital-human-koubo', join(skills, 'digital-human-koubo'), 'junction').catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
}
for (const path of ['.mcp.json', '.cursor/mcp.json']) {
  const file = join(root, path);
  const config = await readFile(file, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
  if (!config.mcpServers?.['likeadmin-koubo']) {
    config.mcpServers = { ...config.mcpServers, 'likeadmin-koubo': { type: 'stdio', command: process.execPath, args: [launcher] } };
    await writeFile(file, `${JSON.stringify(config, null, 2)}\n`);
  }
}

const codexFile = join(root, '.codex/config.toml');
await mkdir(dirname(codexFile), { recursive: true });
const codex = await readFile(codexFile, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
if (!/\[mcp_servers\.(?:likeadmin-koubo|"likeadmin-koubo")\]/.test(codex)) {
  await writeFile(codexFile, `${codex.trimEnd()}\n\n[mcp_servers.likeadmin-koubo]\ncommand = ${JSON.stringify(process.execPath)}\nargs = [${JSON.stringify(launcher)}]\n`);
}
process.stdout.write('当前目录的 Codex、Claude Code、Cursor Skill 和 MCP 配置已就绪。\n');
