import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeLikeAdmin } from '../src/likeadmin.mjs';
import { makeWorkflow } from '../src/workflow.mjs';

test('market quote, accepted submission, reconciliation and download for the reference assembler', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'koubo-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const sent = [];
  let bill = 3;
  const response = data => Response.json({ code: 1, data });
  const api = makeLikeAdmin({ key: 'fixture', mediaOrigins: ['https://media.example'], fetchImpl: async (url, options) => {
    if (url.origin === 'https://media.example') {
      assert.equal(options.headers, undefined);
      return new Response(url.pathname.endsWith('.mp4') ? 'test-video' : 'test-audio');
    }
    assert.equal(url.origin, 'https://api.likeadmin.cn');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.redirect, 'error');
    if (url.pathname.endsWith('/pricing')) {
      assert.equal(url.searchParams.get('app_code'), 'pic_lipsync');
      assert.equal(url.searchParams.get('api_code'), 'submit');
      return response({ pricing_v2: { items: ['standard', 'max', 'fast'].map(quality => ({
        locked_params: { quality }, billing_mode: 'usage', usage_unit: 'input_second', usage_unit_size: 1, price: { points: bill },
      })) } });
    }
    assert.equal(options.method, 'POST');
    const params = JSON.parse(options.body);
    if (url.pathname === '/api/v1/apps/pic_lipsync/submit') {
      assert.equal(params.model, 'super-lipsync-pro');
      assert.equal(params.quality, 'standard');
      assert.equal(params.image_url, 'https://media.example/person.jpg');
      assert.equal(params.audio_url, 'https://media.example/voice.mp3');
      assert.equal(params.request_key, undefined);
      sent.push(params.mode);
      if (params.mode === 'audio') {
        assert.equal(params.content, undefined);
        throw new Error('network interrupted');
      }
      assert.equal(params.content, '第二段');
      return response({ task_id: 'market-2', status: 'queued' });
    }
    assert.equal(url.pathname, '/api/v1/apps/pic_lipsync/query');
    assert.match(params.task_id, /^market-[12]$/);
    return response({ status: 'processing', result: { status: 'Completed', data: { results: [{ video_url: 'https://media.example/result.mp4' }] } } });
  } });
  const flow = makeWorkflow({
    api, workDir: directory,
    audioProbe: async source => {
      assert.equal(await readFile(source, 'utf8'), 'test-audio');
      return 7.2;
    },
    probe: async source => assert.equal(await readFile(source, 'utf8'), 'test-video'),
  });
  const plan = {
    project: 'example', imageUrl: 'https://media.example/person.jpg', audioUrl: 'https://media.example/voice.mp3', quality: 'standard',
    segments: [{ id: 's1', t: '第一段' }, { id: 's2', t: '第二段', mode: 'text', estimatedSeconds: 6 }],
  };
  const quote = await flow.quote(plan);
  assert.equal(quote.quality, 'standard');
  assert.equal(quote.totalPoints, 42);
  assert.equal(quote.segments[1].durationEstimated, true);
  const first = { project: 'example', quoteId: quote.quoteId, maxPoints: 42, ids: ['s1'] };
  await assert.rejects(flow.submit({ ...first, maxPoints: 41 }), /积分上限/);
  bill = 4;
  await assert.rejects(flow.submit(first), /最新估价/);
  bill = 3;
  await assert.rejects(flow.submit(first), /network interrupted/);
  assert.equal((await flow.status({ project: 'example' }))[0].status, 'pending_confirmation');
  await assert.rejects(flow.submit(first), /受理状态未确认/);
  assert.deepEqual(sent, ['audio']);
  await flow.reconcile({ project: 'example', id: 's1', providerTaskId: 'market-1' });
  await flow.submit(first);
  assert.equal((await flow.download({ project: 'example', ids: ['s1'] })).ready, false);
  await assert.rejects(flow.submit({ ...first, ids: ['s2'] }), /确认/);
  await assert.rejects(flow.submit({ ...first, ids: ['s2'], acceptTextEstimate: true }), /无法保证积分上限/);
  await flow.submit({ project: first.project, quoteId: first.quoteId, ids: ['s2', 's2'], acceptTextEstimate: true });
  assert.deepEqual(sent, ['audio', 'text']);
  const final = await flow.download({ project: 'example' });
  assert.equal(final.ready, true);
  assert.deepEqual(JSON.parse(await readFile(join(final.directory, 'ids.json'), 'utf8')), { s1: 's1', s2: 's2' });
  assert.deepEqual(JSON.parse(await readFile(join(final.directory, 'script.json'), 'utf8')), [
    { id: 's1', t: '第一段' }, { id: 's2', t: '第二段' },
  ]);
  await assert.rejects(flow.quote({ ...plan, imageUrl: 'https://media.example/other.jpg' }), /已有生成记录/);
  const continued = await flow.quote({ ...plan, quality: undefined });
  assert.equal(continued.quality, 'standard');
  assert.equal(continued.totalPoints, 42);
  assert.equal(continued.remainingPoints, 0);
  assert.deepEqual((await flow.status({ project: plan.project })).map(row => row.taskId), ['market-1', 'market-2']);
  await assert.rejects(flow.quote({ ...plan, quality: 'max' }), /已有生成记录/);
});

test('media download requires an approved origin and never forwards the account key', async () => {
  const api = makeLikeAdmin({ key: 'fixture', fetchImpl: async (_url, options) => {
    assert.equal(options.headers, undefined);
    return new Response(null, { status: 302, headers: { Location: 'https://unapproved.example/private' } });
  } });
  await assert.rejects(api.download('https://api.likeadmin.cn/video.mp4'), /LIKEADMIN_MEDIA_ORIGINS/);
  assert.throws(() => makeLikeAdmin({ site: 'https://untrusted.example', key: 'fixture' }), /仅用于/);
});
