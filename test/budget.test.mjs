import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeAssets } from '../src/assets.mjs';
import { makeBudget } from '../src/budget.mjs';
import { makeLikeAdmin } from '../src/likeadmin.mjs';

test('a 4-point scene and its 24-point full-drive estimate cannot produce a 29.20-point hard-cap spend', async t => {
  const workDir = await mkdtemp(join(tmpdir(), 'koubo-budget-'));
  t.after(() => rm(workDir, { recursive: true, force: true }));
  let totalSubmitted = 0;
  let settled = false;
  const api = makeLikeAdmin({ key: 'test-key', fetchImpl: async (url, init) => {
    if (url.pathname === '/audio.mp3') return new Response('sample');
    if (url.pathname === '/api/v1/user/balance') return Response.json({ data: { available_points: 100 } });
    if (url.pathname === '/api/v1/pricing') {
      const avatar = url.searchParams.get('app_code') === 'image_human';
      return Response.json({ data: { pricing_v2: { items: [{
        locked_params: avatar ? { mode: 'standard' } : { resolution: '1k' },
        usage_unit: avatar ? 'input_second' : 'per_call', usage_unit_size: 1, price: { points: avatar ? 3 : 4 },
      }] } } });
    }
    if (url.pathname === '/api/v1/tasks' && init.method === 'GET') {
      return Response.json({ data: { lists: [
        { task_id: 'scene', status: 'completed', actual_points: 4 },
        { task_id: 'avatar', status: settled ? 'completed' : 'processing', actual_points: settled ? '25.20' : '0.00' },
      ] } });
    }
    if (url.pathname.endsWith('/query')) {
      return Response.json({ data: { result: { status: 'done', video_url: 'https://oss.gpu.likeadmin.cn/result.mp4' }, usage: { actual_points: 0 } } });
    }
    if (init.method === 'POST') {
      totalSubmitted++;
      return Response.json({ data: { task_id: url.pathname === '/api/v1/tasks' ? 'scene' : 'avatar', status: 'pending' } });
    }
    return Response.json({ data: { status: 'completed', results: [{ image_url: 'https://oss.gpu.likeadmin.cn/scene.jpg' }] } });
  } });
  const budget = makeBudget({ workDir });
  const assets = makeAssets({ api, workDir, budget, probe: async () => ({ format: { duration: 7.993 } }) });
  const project = 'cap';
  await budget.status({ project, limitPoints: 28 });
  const scene = await assets.quote({ project, operation: 'gpt_image', parameters: { prompt: '场景' } });
  await assets.execute({ project, quoteId: scene.quoteId, maxPoints: 4 });
  assert.equal((await assets.status({ project, quoteId: scene.quoteId })).actualPoints, 4);
  assert.equal((await budget.status({ project })).availablePoints, 24);

  const parameters = { file_url: 'https://oss.gpu.likeadmin.cn/scene.jpg', ref_file_url: 'https://oss.gpu.likeadmin.cn/audio.mp3' };
  const avatar = await assets.quote({ project, operation: 'avatar', parameters });
  assert.equal(avatar.points, 24);
  assert.equal(avatar.variable, true);
  await assert.rejects(assets.execute({ project, quoteId: avatar.quoteId, maxPoints: 24 }), /无法保证积分上限/);
  await assert.rejects(assets.execute({ project, quoteId: avatar.quoteId, acceptVariableBilling: true }), /当前项目禁止提交/);
  assert.equal(totalSubmitted, 1);

  const open = 'explicit-variable';
  const uncapped = await assets.quote({ project: open, operation: 'avatar', parameters });
  await assets.execute({ project: open, quoteId: uncapped.quoteId, acceptVariableBilling: true });
  assert.equal((await assets.status({ project: open, quoteId: uncapped.quoteId })).billingPending, true);
  settled = true;
  const charged = await assets.status({ project: open, quoteId: uncapped.quoteId });
  assert.equal(charged.actualPoints, 25.2);
  assert.equal((await budget.status({ project: open })).reservedPoints, 0);
  assert.equal(totalSubmitted, 2);
});

test('project ledger accounts for pending calls and stops after a predictable charge exceeds its quote', async t => {
  const workDir = await mkdtemp(join(tmpdir(), 'koubo-budget-'));
  t.after(() => rm(workDir, { recursive: true, force: true }));
  const budget = makeBudget({ workDir });
  await budget.status({ project: 'ledger', limitPoints: 28 });
  await budget.reserve('ledger', [{ id: 'asset:gpt', points: 4 }, { id: 'take:video', points: 24 }]);
  assert.equal((await budget.status({ project: 'ledger' })).availablePoints, 0);
  await assert.rejects(budget.reserve('ledger', [{ id: 'voice:tts', points: 1 }]), /项目总积分上限/);
  await budget.settle('ledger', 'asset:gpt', 4);
  await budget.settle('ledger', 'take:video', 25.2);
  const state = await budget.status({ project: 'ledger' });
  assert.equal(state.actualPoints, 29.2);
  assert.equal(state.overrun, true);
  await assert.rejects(budget.reserve('ledger', [{ id: 'another', points: 1 }]), /超过报价/);
});
