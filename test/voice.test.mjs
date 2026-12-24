import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeLikeAdmin } from '../src/likeadmin.mjs';
import { makeVoiceWorkflow } from '../src/voice-workflow.mjs';

test('local voice cloning uploads a private recording and a stored voice can be reused for paid speech', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'koubo-voice-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const recording = join(dir, 'recording.wav');
  await writeFile(recording, 'voice fixture');
  const paid = [];
  const api = makeLikeAdmin({ key: 'test-secret', fetchImpl: async (url, args) => {
    const response = data => Response.json({ code: 1, data });
    assert.equal(url.origin, 'https://api.likeadmin.cn');
    assert.equal(args.headers.Authorization, 'Bearer test-secret');
    if (url.pathname === '/api/v1/pricing') {
      const clone = url.searchParams.get('api_code') === 'clone_voice';
      return response({ pricing_v2: { items: [{
        billing_mode: clone ? 'fixed' : 'usage', usage_unit: clone ? 'per_call' : 'character',
        usage_unit_size: clone ? 1 : 1000, price: { points: clone ? 200 : 50 },
      }] } });
    }
    paid.push(url.pathname);
    if (url.pathname.endsWith('/clone_voice')) {
      assert.ok(args.body instanceof FormData);
      assert.equal(args.headers['Content-Type'], undefined);
      assert.equal(args.body.get('title'), '固定音色');
      assert.equal(args.body.get('visibility'), 'private');
      assert.equal(await args.body.get('voices').text(), 'voice fixture');
      return response({ result: { data: { model_id: 'cloned-voice' } }, usage: { actual_points: 200 } });
    }
    assert.equal(url.pathname, '/api/v1/apps/voice_tts/tts');
    assert.deepEqual(JSON.parse(args.body), { text: '你好。', reference_id: 'cloned-voice', format: 'mp3' });
    return response({ result: { audio_url: 'https://media.example/voice.mp3' }, usage: { actual_points: 0.15 } });
  } });
  let voiceId;
  const flow = makeVoiceWorkflow({ api, workDir: dir, persona: async () => ({ voiceId }) });
  const cloning = await flow.quote({ action: 'clone', title: '固定音色', audioFile: recording });
  assert.equal(cloning.points, 200);
  await assert.rejects(flow.execute({ quoteId: cloning.quoteId, maxPoints: 199 }), /高于/);
  assert.equal(paid.length, 0);
  const first = await flow.execute({ quoteId: cloning.quoteId, maxPoints: 200 });
  voiceId = first.voiceId;
  assert.deepEqual(await flow.execute({ quoteId: cloning.quoteId, maxPoints: 200 }), first);
  assert.equal(paid.length, 1);

  const speech = await flow.quote({ action: 'tts', text: '你好。' });
  assert.equal(speech.points, 0.15);
  assert.equal(speech.voiceId, 'cloned-voice');
  const audio = await flow.execute({ quoteId: speech.quoteId, maxPoints: 0.15 });
  assert.equal(audio.audioUrl, 'https://media.example/voice.mp3');
  assert.equal(paid.length, 2);
});
