import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const source = name => new URL('../' + name, import.meta.url);

test('the renderer completes after the process that accepted the MCP job exits', async t => {
  const root = await mkdtemp(join(tmpdir(), 'koubo-render-worker-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workDir = join(root, 'projects');
  const projectDir = join(workDir, 'demo');
  for (const folder of [projectDir, join(root, 'scripts'), join(root, 'src')]) await mkdir(folder, { recursive: true });
  await Promise.all([
    cp(fileURLToPath(source('scripts/render-worker.mjs')), join(root, 'scripts', 'render-worker.mjs')),
    writeFile(join(root, 'src', 'production.mjs'), 'export { readJson, writeJson } from ' + JSON.stringify(source('src/production.mjs').href) + ';\n'),
    writeFile(join(projectDir, 'script.json'), '[{"id":"s1"}]'),
    writeFile(join(projectDir, 'ids.json'), '{"s1":"take1"}'),
    writeFile(join(root, 'scripts', 'render.mjs'), [
      "import { setTimeout } from 'node:timers/promises';",
      'await setTimeout(350);',
      'console.log(JSON.stringify({ video: "video.mp4", cover: "cover.jpg", seconds: 5 }));',
    ].join('\n')),
  ]);
  const entry = [
    'import { makeRenderJobs } from ' + JSON.stringify(source('src/render-jobs.mjs').href) + ';',
    'const render = makeRenderJobs(' + JSON.stringify({ root, workDir }) + ');',
    'const state = await render.start({ project: "demo" });',
    'await new Promise(resolve => process.stdout.write(JSON.stringify(state), resolve));',
    'process.exit(0);',
  ].join('\n');
  const { stdout } = await exec(process.execPath, ['--input-type=module', '-e', entry]);
  assert.deepEqual(JSON.parse(stdout), { project: 'demo', status: 'rendering' });
  const file = join(projectDir, 'render-status.json');
  for (let attempt = 0; attempt < 100; attempt++) {
    const state = JSON.parse(await readFile(file, 'utf8'));
    if (state.status === 'completed') {
      assert.equal(state.video, 'video.mp4');
      assert.equal(state.cover, 'cover.jpg');
      return;
    }
    assert.equal(state.status, 'rendering');
    await pause(40);
  }
  assert.fail('Detached worker did not persist the completed render');
});
