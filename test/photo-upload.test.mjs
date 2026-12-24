import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeLikeAdmin } from '../src/likeadmin.mjs';
import { choosePhoto, makePhotoUpload } from '../src/photo-upload.mjs';
import { makeProduction, readJson } from '../src/production.mjs';
import { makeWorkflow } from '../src/workflow.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jE1sAAAAASUVORK5CYII=', 'base64');
const url = 'https://oss.gpu.likeadmin.cn/openapi/example.png';

test('photo from a local picker uses the official multipart upload and binds a temporary project role', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'koubo-photo-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const photo = join(dir, '主持人.png');
  await writeFile(photo, png);
  const calls = [];
  let available = true;
  const api = makeLikeAdmin({
    key: 'test-key',
    fetchImpl: async (requestUrl, init) => {
      calls.push(init.method ?? 'GET');
      if (init.method !== 'POST') {
        assert.equal(requestUrl.href, url);
        assert.equal(init.headers, undefined);
        return available ? new Response(png, { headers: { 'content-type': 'image/png' } }) : new Response(null, { status: 403 });
      }
      assert.equal(requestUrl.href, 'https://api.likeadmin.cn/api/v1/upload');
      assert.equal(init.headers.Authorization, 'Bearer test-key');
      assert.equal(init.headers['Content-Type'], undefined);
      assert.deepEqual([...init.body.keys()], ['file']);
      const file = init.body.get('file');
      assert.equal(file.type, 'image/png');
      assert.equal(file.name, '主持人.png');
      assert.deepEqual(Buffer.from(await file.arrayBuffer()), png);
      return Response.json({ code: 1, data: { type: 'image', url, size: png.length } });
    },
  });
  const production = makeProduction({ workDir: dir, personaFile: join(dir, 'config/persona.json') });
  const upload = makePhotoUpload({ api, production, pick: async () => photo });
  const options = { chooseLocal: true, project: 'demo', role: 'host' };
  await assert.rejects(upload(options), /先确认/);
  await assert.rejects(upload({ ...options, imageFile: photo, confirmUpload: true }), /选一种/);
  const invalid = join(dir, '伪图片.png');
  await writeFile(invalid, Buffer.alloc(12));
  await assert.rejects(upload({ imageFile: invalid, confirmUpload: true }), /扩展名不符/);
  assert.deepEqual(calls, []);
  const result = await upload({ ...options, confirmUpload: true });
  assert.deepEqual(calls, ['POST', 'GET']);
  const { host } = await readJson(join(dir, 'demo', 'roles.json'));
  assert.equal(result.imageUrl, url);
  assert.equal(host.imageUrl, url);
  assert.equal(host.imageExpiresAt, result.imageExpiresAt);
  available = false;
  await assert.rejects(api.verifyUploadedPhotos([url, url]), /重新选择本机照片/);
  assert.deepEqual(calls, ['POST', 'GET', 'GET']);
  await assert.rejects(production.role({ project: 'demo', role: 'host', imageUrl: url, reuse: true }), /仅绑定当前作品/);

  const workflow = makeWorkflow({ workDir: dir, api: {} });
  await production.role({ project: 'demo', role: 'host', imageUrl: url, imageExpiresAt: '2020-01-01T00:00:00Z' });
  await assert.rejects(workflow.quote({
    project: 'demo', quality: 'standard',
    segments: [{ id: 's1', host: 'host', t: '测试口播', mode: 'audio', audioUrl: url }],
  }), /临时照片已到期/);
});

test('canceling the local file picker does not call the upload API', async () => {
  const upload = makePhotoUpload({ pick: async () => null, api: {
    uploadPhoto: () => assert.fail('unexpected upload'),
  } });
  assert.deepEqual(await upload({ chooseLocal: true, confirmUpload: true }), { status: 'cancelled' });
});

test('the Windows picker passes its script without shell quoting and returns a Unicode path', async () => {
  const file = String.raw`C:\节目素材\第一张 照片.png`;
  assert.equal(await choosePhoto({
    platform: 'win32',
    run: async (command, args, options) => {
      assert.equal(command, 'powershell.exe');
      assert.deepEqual(args.slice(0, 3), ['-NoProfile', '-STA', '-EncodedCommand']);
      const script = Buffer.from(args[3], 'base64').toString('utf16le');
      assert.match(script, /OpenFileDialog/);
      assert.match(script, /选择要临时上传/);
      assert.equal(options.encoding, 'utf8');
      return { stdout: file + '\r\n' };
    },
  }), file);
});

test('the Linux picker uses a desktop file dialog and explains the direct path fallback', async () => {
  const file = '/home/host/照片 输入.webp';
  const calls = [];
  assert.equal(await choosePhoto({
    platform: 'linux',
    env: { WAYLAND_DISPLAY: 'wayland-0' },
    run: async (command, args) => {
      calls.push(command);
      if (command === 'zenity') throw Object.assign(new Error(), { code: 'ENOENT' });
      assert.ok(args.includes('--getopenfilename'));
      return { stdout: file + '\n' };
    },
  }), file);
  assert.deepEqual(calls, ['zenity', 'kdialog']);
  await assert.rejects(choosePhoto({
    platform: 'linux', env: {}, run: () => assert.fail('a headless host should use a direct path'),
  }), /完整路径/);
});
