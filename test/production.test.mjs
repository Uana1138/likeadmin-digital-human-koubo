import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeAssets, assetInput, assetPrice, operations } from '../src/assets.mjs';
import { makeProduction, writeJson } from '../src/production.mjs';
import { makeWorkflow } from '../src/workflow.mjs';
import { makeLikeAdmin } from '../src/likeadmin.mjs';

const picture = 'https://oss.gpu.likeadmin.cn/portrait.png';
const audio = 'https://oss.gpu.likeadmin.cn/take.mp3';

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'koubo-test-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  return dir;
}
const tariff = points => ({ available: true, pricing_v2: { items: [
  { locked_params: { resolution: '1k' }, usage_unit: 'per_call', usage_unit_size: 1, price: { points } },
] } });

test('four-view job checks a live-shaped tariff, refuses increased price, and submits only once', async t => {
  const workDir = await scratch(t);
  const calls = [];
  let points = 4;
  const api = makeLikeAdmin({
    key: 'local-test-key',
    fetchImpl: async (url, config) => {
      assert.equal(url.origin, 'https://api.likeadmin.cn');
      const path = url.pathname;
      calls.push([config.method, path]);
      const data = path === '/api/v1/pricing' ? tariff(points) :
        path === '/api/v1/user/balance' ? { available_points: 100 } :
        path === '/api/v1/tasks' ? { task_id: 'task-1', status: 'pending' } :
        { task_status: 'completed', outputs: [{ image_url: picture }] };
      if (path === '/api/v1/tasks') {
        const body = JSON.parse(config.body);
        assert.equal(body.model, 'gpt-image-2.6');
        assert.equal(body.aspect_ratio, '16:9');
        assert.equal(body.resolution, '1k');
        assert.match(body.prompt, /左侧、右侧、背面/);
        assert.deepEqual(body.image_urls, [picture]);
      }
      return Response.json({ code: 1, data });
    },
  });
  const assets = makeAssets({ api, workDir });
  const project = 'role';
  const quote = await assets.quote({ project, operation: 'gpt_image', role: 'presenter', parameters: { image_urls: [picture] } });
  assert.equal(quote.points, 4);
  const args = { project, quoteId: quote.quoteId, maxPoints: 4 };
  points = 5;
  await assert.rejects(assets.execute(args), /上限不足/);
  points = 4;
  assert.equal((await assets.execute(args)).taskId, 'task-1');
  await assert.rejects(assets.execute(args), /不可提交/);
  const result = await assets.status(args);
  assert.equal(result.status, 'success');
  assert.deepEqual(result.urls, [picture]);
  assert.deepEqual(calls.filter(([method]) => method === 'POST'), [['POST', '/api/v1/tasks']]);
});

test('staged quote prevents batch until the downloaded first take is reviewed and accepted', async t => {
  const workDir = await scratch(t);
  const project = 'staged';
  const production = makeProduction({ workDir });
  await production.plan({ project, title: '测试', style: 'E', ratios: ['16:9','3:4'] });
  await production.role({ project, role: 'host', imageUrl: picture });
  let submitted = 0;
  const api = {
    pricing: async () => ({ standard: 3 }), account: async () => ({ availablePoints: 100 }),
    submit: async () => ({ taskId: String(++submitted), status: 'accepted' }),
    status: async () => ({ status: 'success', videoUrl: picture }),
    download: async () => new Response('fixture'),
  };
  const workflow = makeWorkflow({ workDir, api, audioProbe: async () => 5, probe: async () => ({ format: { duration: 2 } }) });
  const options = { project, quality: 'standard', segments: [
    { id: 's1', t: '第一段', host: 'host', audioUrl: audio },
    { id: 's2', t: 'Hello world', lang_code: 'en', host: 'host', audioUrl: audio },
  ] };
  const quote = await workflow.quote(options);
  const approve = { project, quoteId: quote.quoteId, maxPoints: 30 };
  await assert.rejects(workflow.submit({ ...approve, ids: ['s1', 's2'] }), /第一段/);
  assert.equal(submitted, 0);
  await workflow.submit({ ...approve, ids: ['s1'] });
  await workflow.download({ project, ids: ['s1'] });
  const extra = { id: 'cat', source: 'assets/acdeb10a-0039-4048-b3d0-cdbce1cc1909/result-1.mp4', t: 'Bonsoir !', lang_code: 'fr' };
  await assert.rejects(workflow.importTakes({ project, segments: [extra] }), /下载/);
  await assert.rejects(workflow.sampleReview({ project, accepted: true, note: '确认' }), /抽帧/);
  const folder = join(workDir, project, 'qa/s1');
  await mkdir(folder, { recursive: true });
  await writeJson(join(folder, 'report.json'), { taskId: 's1', frames: ['1','2','3','4'], visualReview: 'pending' });
  await production.review({ project, id: 's1', passed: true, note: '回听和四帧已检查' });
  await workflow.sampleReview({ project, accepted: true, note: '用户确认' });
  await workflow.submit({ ...approve, ids: ['s2'] });
  assert.equal(submitted, 2);
  await workflow.download({ project, ids: ['s2'] });
  await mkdir(join(workDir, project, extra.source, '..'), { recursive: true });
  await writeFile(join(workDir, project, extra.source), 'fixture');
  assert.deepEqual((await workflow.importTakes({ project, segments: [extra] })).ids, ['cat']);
  const reprice = await workflow.quote(options);
  assert.equal(reprice.totalPoints, 30);
  assert.equal(reprice.remainingPoints, 0);
  assert.equal(reprice.segments.at(-1).points, 0);
  assert.equal(reprice.segments.at(-1).imported, true);
  assert.equal((await workflow.status({ project, ids: ['cat'] }))[0].billingPending, undefined);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(join(workDir, project, 'ids.json'), 'utf8'))), ['s1', 's2', 'cat']);
  assert.deepEqual(JSON.parse(await readFile(join(workDir, project, 'script.json'), 'utf8')).map(row => row.id), ['s1', 's2', 'cat']);
  const reusable = join(workDir, 'authorized.mp4');
  await writeFile(reusable, 'fixture');
  const english = { id: 'return', source: reusable, t: 'Back to the studio.', lang_code: 'en', confirmReuse: true };
  await assert.rejects(workflow.importTakes({ project, segments: [english] }), /确认复用/);
  const localWorkflow = makeWorkflow({ workDir, api, allowLocalImport: true, probe: async () => ({ format: { duration: 2 } }) });
  assert.deepEqual((await localWorkflow.importTakes({ project, segments: [english] })).ids, ['return']);
  const retry = await workflow.retake({ project, id: 's2' });
  assert.equal(retry.status, 'unsubmitted');
  assert.equal(retry.previousTakes[0].taskId, '2');
  await assert.rejects(workflow.submit({ ...approve, ids: ['s2'] }), /失效/);
});

test('repricing a retake preserves imported clips when the only generated take needs replacement', async t => {
  const workDir = await scratch(t);
  const project = 'mixed';
  const api = {
    pricing: async () => ({ standard: 3 }),
    submit: async () => ({ taskId: '1', status: 'accepted' }),
    status: async () => ({ status: 'success', videoUrl: picture }),
    download: async () => new Response('fixture'),
  };
  const workflow = makeWorkflow({ workDir, api, allowLocalImport: true,
    audioProbe: async () => 3, probe: async () => ({ format: { duration: 3 } }) });
  const options = { project, quality: 'standard', imageUrl: picture, audioUrl: audio,
    segments: [{ id: 's1', t: '重新试拍。' }] };
  const first = await workflow.quote(options);
  await workflow.submit({ project, quoteId: first.quoteId, maxPoints: 9 });
  await workflow.download({ project });
  const source = join(workDir, 'fixture.mp4');
  await writeFile(source, 'fixture');
  await workflow.importTakes({ project, segments: [{ id: 's2', t: 'The next scene.', source, confirmReuse: true }] });
  await workflow.retake({ project, id: 's1' });

  const reprice = await workflow.quote(options);
  assert.deepEqual(reprice.segments.map(row => [row.id, row.status, row.points]), [
    ['s1', 'unsubmitted', 9], ['s2', 'success', 0],
  ]);
  const script = JSON.parse(await readFile(join(workDir, project, 'script.json'), 'utf8'));
  assert.deepEqual(script.map(row => row.id), ['s1', 's2']);
  const state = JSON.parse(await readFile(join(workDir, project, 'likeadmin-tasks.json'), 'utf8'));
  assert.equal(state.rows[0].takes[0].taskId, '1');
});

test('asset contracts cover fixed-point search and duration pricing without guessing the SKU', () => {
  const legacy = { available: true, pricing: { billing_type: 2, fixed_points: 10 } };
  assert.equal(assetPrice(legacy, {}, null).points, 10);
  const timed = { available: true, pricing_v2: { items: [{
    locked_params: { model: 'grok-imagine-video-1.5', resolution: '720P' },
    usage_unit: 'output_second', usage_unit_size: 1, price: { points: 15.34 },
  }] } };
  const body = assetInput('grok', { prompt: '一段口播' });
  assert.equal(assetPrice(timed, body, body.duration).points, 122.72);
  assert.throws(() => assetPrice(timed, { ...body, resolution: '1080p' }, 8), /计费档位/);
  assert.throws(() => assetInput('wan', { prompt: '空镜', callback_url: picture }), /不支持/);
  assert.equal(operations.lipsync.query, 'POST');
});

test('Wan 3.0 and both OmniHuman versions preserve their LikeAdmin contracts', () => {
  const wan = assetInput('wan3', { prompt: 'A wide shot', resolution: '480P', duration: 2,
    media: [{ type: 'first_frame', url: picture }] });
  assert.deepEqual(wan, {
    model: 'wan3.0-video', input: { prompt: 'A wide shot', media: [{ type: 'first_frame', url: picture }] },
    parameters: { duration: 2, resolution: '480P', ratio: '16:9', audio: false, watermark: false },
  });
  assert.deepEqual(assetPrice({ pricing_v2: { items: [
    { locked_params: { resolution: '480P' }, usage_unit: 'input_second', usage_unit_size: 1, price: { points: 24 } },
    { locked_params: { resolution: '720P' }, usage_unit: 'input_second', usage_unit_size: 1, price: { points: 50 } },
  ] } }, wan, 2), { points: 48, unit: 'input_second' });
  assert.throws(() => assetInput('wan3', { media: [{ type: 'last_frame', url: picture }] }), /首尾帧/);
  assert.equal(assetInput('omnihuman15', { image_url: picture, audio_url: audio }).image_url, picture);
  assert.deepEqual(assetInput('omnihuman2', { image_urls: [picture], audio_url: audio }).image_urls, [picture]);
  assert.throws(() => assetInput('omnihuman2', { audio_url: audio, image_urls: [picture, picture] }), /一张/);
});
