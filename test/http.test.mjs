import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { makeHttpServer } from '../src/http.mjs';

test('HTTP MCP authenticates each caller and isolates projects with the same name', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'koubo-http-'));
  const callerKeys = ['customer-a', 'customer-b'];
  const submitted = [];
  const serve = makeHttpServer({
    publicUrl: 'http://127.0.0.1:8787', workDir: directory, namespaceKey: 'fixture'.repeat(5), origins: ['https://media.example'],
    fetchImpl: async (url, options) => {
      assert.equal(url.origin, 'https://api.likeadmin.cn');
      const key = options.headers.Authorization.replace(/^Bearer /, '');
      if (!callerKeys.includes(key)) return Response.json({ code: 0 }, { status: 401 });
      const respond = data => Response.json({ code: 1, data });
      if (url.pathname === '/api/v1/user/balance') return respond({ available_points: 100 });
      if (url.pathname === '/api/v1/pricing') return respond({
        available: true,
        pricing_v2: { items: Object.entries({ fast: 2, standard: 3, max: 4 }).map(([quality, points]) => ({
          locked_params: { quality }, billing_mode: 'usage', usage_unit: 'input_second', usage_unit_size: 1, price: { points },
        })) },
      });
      if (url.pathname === '/api/v1/apps/pic_lipsync/submit') {
        submitted.push({ key, quality: JSON.parse(options.body).quality });
        return respond({ task_id: 'only-for-a', status: 'queued' });
      }
      assert.fail('unexpected API call');
    },
  });
  serve.listen(0, '127.0.0.1');
  await once(serve, 'listening');
  const url = new URL(`http://127.0.0.1:${serve.address().port}/mcp`);
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map(client => client.close()));
    await new Promise(done => serve.close(done));
    await rm(directory, { recursive: true, force: true });
  });

  const raw = await fetch(url, { method: 'POST' });
  assert.equal(raw.status, 401);
  const crossOrigin = await fetch(url, { method: 'POST', headers: { Origin: 'https://other.example' } });
  assert.equal(crossOrigin.status, 403);
  const connect = async key => {
    const client = new Client({ name: key, version: '1.0.0' });
    clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${key}` } },
    }));
    return client;
  };
  const invalid = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer bad-key' } });
  assert.equal(invalid.status, 401);
  const [a, b] = await Promise.all(callerKeys.map(connect));
  const call = (client, name, args) => client.callTool({ name, arguments: args });
  const list = await a.listTools();
  assert.ok(list.tools.some(tool => tool.name === 'likeadmin_render'));
  assert.ok(!list.tools.some(tool => tool.name === 'likeadmin_workspace'));
  assert.ok(!list.tools.some(tool => tool.name === 'likeadmin_apply_update'));
  const preview = await call(a, 'likeadmin_style_previews', { styles: ['B', 'C'] });
  assert.equal(preview.isError, undefined);
  assert.ok(JSON.parse(preview.content[0].text).previews.every(item => !Object.hasOwn(item, 'file')));
  assert.deepEqual(preview.content.slice(1).map(item => item.type), ['image', 'image']);
  const plan = {
    project: 'demo', imageUrl: 'https://media.example/avatar.png', audioUrl: 'https://media.example/sample.wav',
    segments: [{ id: 's1', t: '测试', mode: 'text', estimatedSeconds: 8 }],
  };
  const rate = await call(a, 'likeadmin_quote', plan);
  assert.equal(rate.isError, undefined);
  const { quoteId, quality, totalPoints } = JSON.parse(rate.content[0].text);
  assert.equal(quality, 'max');
  assert.equal(totalPoints, 32);
  const approved = { project: 'demo', quoteId, ids: ['s1'], acceptTextEstimate: true };
  assert.equal((await call(b, 'likeadmin_submit', approved)).isError, true);
  assert.equal((await call(a, 'likeadmin_submit', approved)).isError, undefined);
  const fastRate = await call(a, 'likeadmin_quote', { ...plan, project: 'demo-fast', quality: 'fast' });
  assert.equal(fastRate.isError, undefined);
  const fastQuote = JSON.parse(fastRate.content[0].text);
  assert.equal(fastQuote.quality, 'fast');
  assert.equal(fastQuote.totalPoints, 16);
  assert.equal((await call(a, 'likeadmin_submit', {
    ...approved, project: 'demo-fast', quoteId: fastQuote.quoteId,
  })).isError, undefined);
  assert.deepEqual(submitted, [
    { key: 'customer-a', quality: 'max' },
    { key: 'customer-a', quality: 'fast' },
  ]);
  const wrongOrigin = await call(b, 'likeadmin_quote', { ...plan, imageUrl: 'https://other.example/avatar.png' });
  assert.equal(wrongOrigin.isError, true);
  assert.match(wrongOrigin.content[0].text, /LIKEADMIN_MEDIA_ORIGINS/);
});
