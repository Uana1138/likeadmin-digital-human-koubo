import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('standard MCP client discovers and calls the tools over STDIO', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'koubo-mcp-test-'));
  const client = new Client({ name: 'koubo-test', version: '0.1.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/mcp.mjs', import.meta.url))],
    env: { KOUBO_WORK_DIR: workspace },
  });
  t.after(async () => { await client.close(); await rm(workspace, { recursive: true, force: true }); });
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.match(client.getInstructions(), /平台默认、从账号已有音色中选、或选本机录音新克隆/);
  assert.match(client.getInstructions(), /按编号发音频，等用户选定音色再试拍/);
  const voiceInput = tools.find(tool => tool.name === 'likeadmin_voice_quote').inputSchema.properties.request;
  assert.equal(voiceInput.anyOf.find(schema => schema.properties.action.const === 'clone').properties.chooseLocal.const, true);
  assert.deepEqual(tools.map(tool => tool.name), ['likeadmin_check_update', 'likeadmin_apply_update', 'likeadmin_update_status', 'likeadmin_budget', 'likeadmin_photo_upload', 'likeadmin_style_previews', 'likeadmin_packaging_gallery', 'likeadmin_plan', 'likeadmin_edit_plan', 'likeadmin_packaging_plan', 'likeadmin_audio_edits', 'likeadmin_cover_edit', 'likeadmin_role', 'likeadmin_roles', 'likeadmin_quality', 'likeadmin_quality_review',
    'likeadmin_sample_review', 'likeadmin_retake', 'likeadmin_asset_quote', 'likeadmin_asset_execute',
    'likeadmin_asset_status', 'likeadmin_take_import', 'likeadmin_assets', 'likeadmin_quote', 'likeadmin_submit', 'likeadmin_status', 'likeadmin_reconcile', 'likeadmin_download', 'likeadmin_render', 'likeadmin_render_status', 'likeadmin_workspace', 'likeadmin_voice_list', 'likeadmin_voice_quote', 'likeadmin_voice_execute', 'likeadmin_voice_download', 'likeadmin_voice_previews', 'likeadmin_persona_save', 'likeadmin_catalog']);
  const reply = await client.callTool({ name: 'likeadmin_workspace', arguments: {} });
  assert.equal(JSON.parse(reply.content[0].text).directory, workspace);
  const unconfirmedUpdate = await client.callTool({ name: 'likeadmin_apply_update', arguments: {
    agent: 'codex', version: '0.10.2', sha256: 'a'.repeat(64),
  } });
  assert.equal(unconfirmedUpdate.isError, true);

  const styleInput = tools.find(tool => tool.name === 'likeadmin_style_previews').inputSchema.properties.styles;
  assert.equal(styleInput.items.type, 'string');
  assert.equal(styleInput.minItems, 2);
  assert.equal(styleInput.maxItems, 2);
  for (const styles of [['D', 'B'], ['C', 'A'], ['E', 'C']]) {
    const result = await client.callTool({ name: 'likeadmin_style_previews', arguments: { styles } });
    assert.equal(result.isError, undefined);
    const [summary, ...images] = result.content;
    const { previews } = JSON.parse(summary.text);
    assert.deepEqual(previews.map(({ code }) => code), styles);
    assert.equal(images.length, 2);
    for (const [index, image] of images.entries()) {
      assert.equal(image.type, 'image');
      assert.equal(image.mimeType, 'image/jpeg');
      const jpeg = Buffer.from(image.data, 'base64');
      assert.deepEqual(jpeg.subarray(0, 3), Buffer.from([0xff, 0xd8, 0xff]));
      assert.deepEqual(jpeg, await readFile(previews[index].file));
    }
  }
  const invalid = await client.callTool({ name: 'likeadmin_style_previews', arguments: { styles: ['C', 'C'] } });
  assert.equal(invalid.isError, true);

  const gallery = await client.callTool({ name: 'likeadmin_packaging_gallery', arguments: { names: ['Countdown','MapRoute'] } });
  assert.equal(gallery.isError, undefined);
  const { previews } = JSON.parse(gallery.content[0].text);
  assert.deepEqual(previews.map(item => item.name), ['Countdown','MapRoute']);
  for (const [index, preview] of previews.entries()) {
    assert.equal(gallery.content[index + 1].type, 'image');
    assert.equal(gallery.content[index + 1].data, await readFile(preview.file,'base64'));
  }
  const saved = await client.callTool({ name: 'likeadmin_packaging_plan', arguments: {
    project: 'bilingual', entries: [{ use: 'TypedNameTag', at: 's2:Hello', until: 's2:end', optionsJson: '{"name":"Alex"}' }],
  } });
  assert.equal(saved.isError, undefined);
  const edit = JSON.parse(await readFile(join(workspace, 'bilingual', 'packaging.json'),'utf8'));
  const mix = await client.callTool({ name: 'likeadmin_audio_edits', arguments: { project: 'bilingual', autoEffects: false, music: null } });
  assert.equal(mix.isError, undefined);
  assert.deepEqual(JSON.parse(mix.content[0].text), { autoEffects: false, music: null });
  const cover = await client.callTool({ name: 'likeadmin_cover_edit', arguments: { project: 'bilingual', frameSeconds: 1.2 } });
  assert.equal(cover.isError, undefined);
  assert.deepEqual(JSON.parse(cover.content[0].text), { host: { t: 1.2 } });
  assert.deepEqual(edit.components, [{ use: 'TypedNameTag', at: 's2:Hello', until: 's2:end', name: 'Alex' }]);

  const project = 'bilingual';
  await client.callTool({ name: 'likeadmin_plan', arguments: { project, title: '教程', style: 'D' } });
  const scriptFile = join(workspace, project, 'script.json');
  const script = [{ id: 's1', t: '请打开工作台。' }, { id: 's2', t: '最后保存设置。' }];
  await writeFile(scriptFile, JSON.stringify(script));
  const storyboard = sections => client.callTool({ name: 'likeadmin_edit_plan', arguments: { project, sections } });
  const planned = await storyboard([{ id: 's1', heading: '工作台', anchor: '打开', assetNeed: '首屏截图' }]);
  assert.equal(planned.isError, undefined);
  assert.deepEqual(JSON.parse(planned.content[0].text).needsAssets, [{ id: 's1', assetNeed: '首屏截图' }]);
  assert.equal((await storyboard([{ id: 's1', anchor: '并不存在的台词' }])).isError, true);
  await storyboard([{ id: 's1', callout: '打开工作台' }]);
  assert.deepEqual(JSON.parse(await readFile(scriptFile, 'utf8')), script);
  const current = JSON.parse((await storyboard()).content[0].text).sections[0];
  assert.deepEqual([current.heading, current.anchor, current.callout], ['工作台', '打开', '打开工作台']);
  script[0].t = '先看介绍。';
  await writeFile(scriptFile, JSON.stringify(script));
  const changed = JSON.parse((await storyboard()).content[0].text).sections[0];
  assert.equal(changed.heading, undefined);
});
