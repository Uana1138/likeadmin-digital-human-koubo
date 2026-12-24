import { join } from 'node:path';
import { localConfigDir } from '../src/local-profile.mjs';
import { writeJson } from '../src/production.mjs';
import { makeUpdates } from '../src/update.mjs';

const [jobId, payload] = process.argv.slice(2);
if (!/^[a-f0-9-]{36}$/.test(jobId)) throw new Error('更新任务编号无效。');
const file = join(localConfigDir(), 'updates', jobId + '.json');
try {
  const result = await makeUpdates().apply(JSON.parse(payload));
  await writeJson(file, { status: 'completed', ...result });
} catch (error) {
  await writeJson(file, { status: 'failed', message: error.message });
  process.exitCode = 1;
}
