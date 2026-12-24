import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

const npmPackages = {
  npm: 'npm',
  openclaw: 'openclaw',
  codex: '@openai/codex',
  claude: '@anthropic-ai/claude-code',
};

// Use native executables or npm's actual bin entry. Windows .cmd shims need
// shell parsing, which can damage paths and arguments containing spaces or %.
export function agentCommand(name, args, { platform = process.platform, path = process.env.PATH, node = process.execPath } = {}) {
  if (platform !== 'win32') return { command: name, args };
  const directories = [...(path ?? '').split(';').map(value => value.replace(/^"|"$/g, '')).filter(Boolean), dirname(node)];
  for (const dir of directories) {
    const native = join(dir, name + '.exe');
    if (existsSync(native)) return { command: native, args };
    for (const modules of [join(dir, 'node_modules'), ...(dir.endsWith(sep + '.bin') ? [dirname(dir)] : [])]) {
      if (!Object.hasOwn(npmPackages, name)) continue;
      const packageDir = join(modules, npmPackages[name]);
      const manifest = join(packageDir, 'package.json');
      if (!existsSync(manifest)) continue;
      const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
      const entry = typeof bin === 'string' ? bin : bin?.[name];
      if (!entry) continue;
      const program = resolve(packageDir, entry);
      if (!program.startsWith(resolve(packageDir) + sep) || !existsSync(program)) continue;
      if (/\.exe$/i.test(program)) return { command: program, args };
      if (/\.(?:[cm]?js)$/i.test(program)) return { command: node, args: [program, ...args] };
    }
  }
  throw new Error(`未找到 ${name}，请在 Windows 安装它并确认已加入 PATH。`);
}
