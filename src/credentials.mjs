import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute } from 'node:path';

const exec = promisify(execFile);

export function marketCredentials(env = process.env) {
  const helper = env.KOUBO_LIKEADMIN_HELPER;
  if (!helper) return undefined;
  return async () => {
    if (!isAbsolute(helper)) throw new Error('KOUBO_LIKEADMIN_HELPER 应指向可信本机凭据脚本的绝对路径。');
    // The helper reads an existing local credential. Its stdout is captured only in memory.
    const source = "import runpy,sys\norigin,key=runpy.run_path(sys.argv[1])['credentials']()\nif origin == 'https://api.likeadmin.cn': sys.stdout.write(key)";
    try {
      const { stdout } = await exec(env.KOUBO_PYTHON || 'python3', ['-c', source, helper], { timeout: 24_000, maxBuffer: 8192 });
      return stdout.trim();
    } catch {
      throw new Error('无法读取已有算力超市授权，请检查本机后台连接或配置 LIKEADMIN_API_KEY。');
    }
  };
}
