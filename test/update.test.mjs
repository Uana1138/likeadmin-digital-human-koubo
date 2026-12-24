import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('update confirmation and ZIP integrity are checked before an existing installation changes', async t => {
  const scratch = await realpath(await mkdtemp(join(tmpdir(), 'koubo-update-')));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const profile = join(scratch, 'profile');
  const project = join(scratch, 'agent project');
  process.env.KOUBO_CONFIG_DIR = profile;
  const { makeUpdates } = await import('../src/update.mjs');
  const installed = join(profile, 'apps', '0.10.1', 'skills', 'digital-human-koubo');
  const skills = join(project, '.agents', 'skills');
  await mkdir(installed, { recursive: true });
  await mkdir(skills, { recursive: true });
  const link = join(skills, 'likeadmin-koubo');
  await symlink(installed, link, 'junction');
  const credentials = join(profile, 'credentials.json');
  await writeFile(credentials, '{"apiKey":"fixture"}\n');
  const releases = 'https://api.github.com/repos/Uana1138/likeadmin-digital-human-koubo/releases/latest';
  const url = 'https://github.com/Uana1138/likeadmin-digital-human-koubo/releases/download/v0.10.2/likeadmin-koubo-v0.10.2.zip';
  const sha256 = createHash('sha256').update('truth').digest('hex');
  const info = { tag_name: 'v0.10.2', draft: false, prerelease: false, body: 'Release notes',
    assets: [{ name: 'likeadmin-koubo-v0.10.2.zip', browser_download_url: url,
      state: 'uploaded', digest: 'sha256:' + sha256, size: 5 }],
  };
  let downloads = 0;
  const updates = makeUpdates({
    fetchImpl: async input => {
      if (String(input) === releases) return Response.json(info);
      assert.equal(String(input), url);
      downloads++;
      return new Response('wrong');
    },
  });
  const target = { agent: 'codex', project };
  const update = await updates.check(target);
  assert.equal(update.currentVersion, '0.10.1');
  assert.equal(update.latestVersion, '0.10.2');
  assert.equal(update.releaseNotes, 'Release notes');
  assert.equal(update.updateAvailable, true);
  assert.equal(downloads, 0);
  await assert.rejects(updates.apply({ ...target, version: '0.10.2', sha256: '0'.repeat(64) }), /发布包已变化/);
  assert.equal(downloads, 0);
  await assert.rejects(updates.apply({ ...target, version: '0.10.2', sha256 }), /SHA-256 校验失败/);
  assert.equal(downloads, 1);
  assert.equal(await realpath(link), await realpath(installed));
  assert.equal(await readFile(credentials, 'utf8'), '{"apiKey":"fixture"}\n');
  await assert.rejects(stat(join(profile, 'apps', '0.10.2')), { code: 'ENOENT' });
});
