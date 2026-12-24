import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { makeLikeAdmin } from '../src/likeadmin.mjs';
import { makeMcpServer } from '../src/mcp-server.mjs';
import { chooseRecording, makeVoiceWorkflow } from '../src/voice-workflow.mjs';

test('LikeAdmin quotes a local recording, keeps multiple private voices available, and supports default speech', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'koubo-voice-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const recording = join(dir, 'recording.wav');
  await writeFile(recording, 'voice fixture');
  const paid = [];
  const voices = [];
  const speechRequests = [];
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
    if (url.pathname.endsWith('/list_voices')) {
      assert.equal(url.searchParams.get('self'), 'true');
      const title = url.searchParams.get('title');
      const items = title ? voices.filter(voice => voice.title === title) : voices;
      return response({ items, total: items.length });
    }
    paid.push(url.pathname);
    if (url.pathname.endsWith('/clone_voice')) {
      assert.ok(args.body instanceof FormData);
      assert.equal(args.headers['Content-Type'], undefined);
      assert.equal(args.body.get('visibility'), 'private');
      const file = args.body.get('voices');
      assert.equal(file.type, 'audio/wav');
      assert.equal(await file.text(), 'voice fixture');
      const id = 'cloned-voice-' + (voices.length + 1);
      voices.push({ model_id: id, title: args.body.get('title'), visibility: 'private' });
      return response({ result: { data: { model_id: id } }, usage: { actual_points: 200 } });
    }
    assert.equal(url.pathname, '/api/v1/apps/voice_tts/tts');
    speechRequests.push(JSON.parse(args.body));
    return response({ result: { audio_url: 'https://media.example/voice.mp3' }, usage: { actual_points: 0.15 } });
  } });
  let voiceId;
  const flow = makeVoiceWorkflow({ api, workDir: dir, persona: async () => ({ voiceId }), pick: async () => recording });
  const cloning = await flow.quote({ action: 'clone', title: '讲解音色', chooseLocal: true });
  assert.equal(cloning.points, 200);
  await assert.rejects(flow.execute({ quoteId: cloning.quoteId, maxPoints: 199 }), /高于/);
  assert.equal(paid.length, 0);
  const first = await flow.execute({ quoteId: cloning.quoteId, maxPoints: 200 });
  voiceId = first.voiceId;
  assert.deepEqual(await flow.execute({ quoteId: cloning.quoteId, maxPoints: 200 }), first);
  assert.equal(paid.length, 1);

  const speech = await flow.quote({ action: 'tts', text: '你好。' });
  assert.equal(speech.points, 0.15);
  assert.equal(speech.voiceId, first.voiceId);
  const audio = await flow.execute({ quoteId: speech.quoteId, maxPoints: 0.15 });
  assert.equal(audio.audioUrl, 'https://media.example/voice.mp3');
  assert.equal(paid.length, 2);
  const followUp = await flow.quote({ action: 'clone', title: '故事音色', audioFile: recording });
  const second = await flow.execute({ quoteId: followUp.quoteId, maxPoints: 200 });
  assert.notEqual(second.voiceId, first.voiceId);
  assert.deepEqual((await api.voiceList()).items.map(item => [item.title, item.voiceId]), [
    ['讲解音色', first.voiceId], ['故事音色', second.voiceId],
  ]);
  const [selected] = (await api.voiceList({ title: '故事音色' })).items;
  const selectedSpeech = await flow.quote({ action: 'tts', text: '另一个音色。', voiceId: selected.voiceId });
  await flow.execute({ quoteId: selectedSpeech.quoteId, maxPoints: selectedSpeech.points });
  const defaultSpeech = await flow.quote({ action: 'tts', text: '系统声音。', useDefaultVoice: true });
  await flow.execute({ quoteId: defaultSpeech.quoteId, maxPoints: defaultSpeech.points });
  assert.deepEqual(speechRequests, [
    { text: '你好。', reference_id: first.voiceId, format: 'mp3' },
    { text: '另一个音色。', reference_id: second.voiceId, format: 'mp3' },
    { text: '系统声音。', format: 'mp3' },
  ]);
});

test('cancelled or conflicting recording selections do not request a quote or upload', async () => {
  const flow = makeVoiceWorkflow({
    workDir: tmpdir(),
    api: { voicePricing: () => assert.fail('unexpected pricing call'), voiceSubmit: () => assert.fail('unexpected upload') },
    pick: async () => null,
  });
  const clone = { action: 'clone', title: '我的声音', chooseLocal: true };
  assert.deepEqual(await flow.quote(clone), { status: 'cancelled' });
  await assert.rejects(flow.quote({ ...clone, audioUrl: 'https://media.example/sample.wav' }), /一种录音来源/);
  await assert.rejects(flow.quote({ action: 'clone', title: '我的声音', audioFile: join(tmpdir(), 'sample.jpg') }), /WAV、MP3、OGG 或 FLAC/);
});

test('the recording picker accepts the configured audio file types', async () => {
  const recording = '/tmp/我的声音.flac';
  assert.equal(await chooseRecording({
    platform: 'darwin',
    run: async (command, args) => {
      assert.equal(command, '/usr/bin/osascript');
      assert.match(args.join(' '), /选择用于克隆音色的本机录音/);
      assert.match(args.join(' '), /WAV、MP3、OGG 或 FLAC/);
      assert.doesNotMatch(args.join(' '), / of type /);
      return { stdout: recording + '\n' };
    },
  }), recording);
  const windows = String.raw`C:\节目素材\主播声音.ogg`;
  assert.equal(await chooseRecording({
    platform: 'win32',
    run: async (command, args) => {
      assert.equal(command, 'powershell.exe');
      assert.match(Buffer.from(args.at(-1), 'base64').toString('utf16le'), /\*\.wav;\*\.mp3;\*\.ogg;\*\.flac/);
      return { stdout: windows + '\r\n' };
    },
  }), windows);
  assert.equal(await chooseRecording({
    platform: 'linux', env: { DISPLAY: ':0' },
    run: async (command, args) => {
      assert.equal(command, 'zenity');
      assert.ok(args.includes('--file-filter=录音 | *.wav *.mp3 *.ogg *.flac *.WAV *.MP3 *.OGG *.FLAC'));
      return { stdout: recording + '\n' };
    },
  }), recording);
});

test('MCP returns playable previews labeled with the selected voice and reuses the saved files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'koubo-audition-'));
  const project = 'test-preview';
  const phrase = '欢迎收看今天的节目。';
  const submissions = [];
  const downloads = [];
  const api = {
    voicePricing: async () => ({ points: 50, units: 1000, unit: 'character' }),
    voiceSubmit: async (action, body) => {
      assert.equal(action, 'tts');
      submissions.push(body);
      return { audioUrl: `https://media.example/${body.reference_id}.mp3`, actualPoints: .55 };
    },
    download: async url => {
      const name = new URL(url).pathname.slice(1);
      downloads.push(name);
      return new Response(name);
    },
  };
  const flow = makeVoiceWorkflow({ api, workDir: dir, probe: async () => ({ streams: [{ codec_type: 'audio' }] }) });
  const server = makeMcpServer({ workDir: dir, root: dir, workflow: {}, renderJobs: {}, api, voice: flow, local: true });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-audition', version: '1.0.0' });
  t.after(async () => { await client.close(); await server.close(); await rm(dir, { recursive: true, force: true }); });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const call = (name, args) => client.callTool({ name, arguments: args });
  const data = result => {
    assert.equal(result.isError, undefined, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const quote = (voiceId, text = phrase, currentProject = project) =>
    call('likeadmin_voice_quote', { project: currentProject, request: { action: 'tts', voiceId, text } }).then(data);
  const synthesize = ({ quoteId, points }) => call('likeadmin_voice_execute', { quoteId, maxPoints: points }).then(data);
  const first = await quote('voice-a');
  const second = await quote('voice-b');
  const samples = [{ title: '讲解声', quoteId: first.quoteId }, { title: '故事声', quoteId: second.quoteId }];
  const preview = (list = samples) => call('likeadmin_voice_previews', { project, samples: list });
  assert.equal(submissions.length, 0);
  await synthesize(first);
  const pending = data(await preview());
  assert.deepEqual(pending.samples.map(({ status }) => status), ['ready', 'unavailable']);
  assert.equal(submissions.length, 1);
  assert.deepEqual(downloads, ['voice-a.mp3']);

  const other = await quote('voice-c', '不同的试听台词。');
  assert.equal((await preview([samples[0], { title: '不同台词', quoteId: other.quoteId }])).isError, true);
  const foreign = await quote('voice-d', phrase, 'different-project');
  assert.equal((await preview([samples[0], { title: '其他作品', quoteId: foreign.quoteId }])).isError, true);
  assert.equal((await preview([samples[0], samples[0]])).isError, true);
  assert.deepEqual(downloads, ['voice-a.mp3']);

  await synthesize(second);
  const result = await preview();
  const available = data(result);
  assert.equal(available.text, phrase);
  assert.deepEqual(available.samples.map(({ number, title, voiceId, status }) => [number, title, voiceId, status]), [
    [1, '讲解声', 'voice-a', 'ready'], [2, '故事声', 'voice-b', 'ready'],
  ]);
  const audio = result.content.filter(item => item.type === 'audio');
  assert.equal(audio.length, 2);
  for (const [index, sample] of available.samples.entries()) {
    assert.equal(audio[index].mimeType, 'audio/mpeg');
    assert.deepEqual(Buffer.from(audio[index].data, 'base64'), await readFile(sample.file));
    assert.equal(Buffer.from(audio[index].data, 'base64').toString(), sample.voiceId + '.mp3');
  }
  assert.deepEqual(data(await preview()), available);
  assert.deepEqual(downloads, ['voice-a.mp3', 'voice-b.mp3']);
  assert.deepEqual(submissions.map(body => [body.reference_id, body.text]), [
    ['voice-a', phrase], ['voice-b', phrase],
  ]);
  const selected = await quote(available.samples[1].voiceId, '这是正式口播。');
  assert.equal(selected.voiceId, 'voice-b');
});

test('an incomplete account list points users back to known voice IDs', async () => {
  let result = { total: 3, items: [] };
  const api = makeLikeAdmin({ key: 'fixture-key',
    fetchImpl: async () => Response.json({ code: 1, data: result }),
  });
  const incomplete = await api.voiceList();
  assert.equal(incomplete.total, 3);
  assert.match(incomplete.notice, /没有返回音色详情/);
  assert.equal((await api.voiceList({ page: 2 })).notice, undefined);
  result = { total: 0, items: [] };
  assert.equal((await api.voiceList()).notice, undefined);
});
