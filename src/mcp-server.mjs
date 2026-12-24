import { dirname, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { savePersona } from './local-profile.mjs';
import { dimensions, nativeRatio, optionalJson, projectDirectory, styles, withLock, writeJson } from './production.mjs';
import { saveAudioEdits } from './post-audio.mjs';
import { operations } from './assets.mjs';
import { components, packagingPlan } from './packaging.mjs';

const project = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/);
const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,19}$/);
const mediaUrl = z.string().url().max(4096).refine(value => value.startsWith('https://'), '需要 HTTPS 素材地址');
const voiceId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const ids = z.array(id).min(1).max(100).optional();
const target = { project, ids };
const localAsset = z.string().min(1).max(1024);
const styleCode = z.enum(Object.keys(styles));
const previewFiles = {
  A: 'A_finance_explainer.jpg',
  B: 'B_huazi_koubo.jpg',
  C: 'C_launch_side.jpg',
  D: 'D_tutorial.jpg',
  E: 'E_multi_host.jpg',
};
const segment = z.object({
  id,
  t: z.string().trim().min(1).max(500),
  host: id.optional(),
  heading: z.string().max(80).optional(),
  translation: z.string().max(180).optional(),
  bullets: z.array(z.string().max(110)).max(5).optional(),
  asset: localAsset.optional(),
  demo: z.string().max(600).optional(),
  shot: z.enum(['full', 'pip', 'vlog', 'depth']).optional(),
  lang_code: z.string().regex(/^[a-z]{2,3}$/).optional(),
  sub: z.record(z.string(), z.string()).optional(),
  imageUrl: mediaUrl.optional(),
  audioUrl: mediaUrl.optional(),
  mode: z.enum(['audio', 'text']).default('audio'),
  estimatedSeconds: z.number().positive().max(600).optional(),
  prompt: z.string().max(800).optional(),
});

export function makeMcpServer({ root, workDir, workflow, api, renderJobs, local, personaFile, voice, production, assets, photoUpload, budget, updates, getOutput = path => path }) {
  const server = new McpServer({ name: 'likeadmin-koubo', version: '0.10.2' }, {
    instructions: '用户尚未选定风格或希望对比时，调用 likeadmin_style_previews 展示两种风格。用户问包装效果时，调用 likeadmin_packaging_gallery 发图。指定组件和台词卡点时，用 likeadmin_packaging_plan 保存。用户已经明确的设置直接沿用。使用本人 LikeAdmin 账号。先报价并取得确认，再生成、下载和本机渲染。',
  });
  function register(name, description, inputSchema, action, readOnlyHint = false) {
    server.registerTool(name, { description, inputSchema, annotations: { readOnlyHint, destructiveHint: false } }, async args => {
      try {
        const result = await action(args);
        return { content: [{ type: 'text', text: JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] };
      }
    });
  }

  if (local && updates) {
    const scope = {
      agent: z.enum(['codex', 'claude', 'openclaw', 'workbuddy']),
      project: z.string().max(4096).optional().describe('仅项目级安装填写该 Agent 项目的本机绝对路径。账户级安装省略。'),
    };
    register('likeadmin_check_update', '检查当前 Agent 安装的口播版本，读取最新正式版本及发布说明。此步骤只查询。', scope, updates.check, true);
    register('likeadmin_apply_update', '用户看过更新内容并明确确认安装这个版本后，下载、校验并升级其本机口播安装。按检查结果传相同版本和 SHA-256。', {
      ...scope, version: z.string().regex(/^\d{1,8}\.\d{1,8}\.\d{1,8}$/),
      sha256: z.string().regex(/^[0-9a-f]{64}$/), confirmed: z.literal(true),
    }, updates.start);
    register('likeadmin_update_status', '查询当前本机的升级结果。安装成功后按结果提示重新加载 Skill 和 MCP。', {
      jobId: z.string().uuid(),
    }, updates.status, true);
  }

  if (budget) {
    register('likeadmin_budget', '查询项目总预算、已结算和预留积分。仅在用户明确同意时传 limitPoints 设置项目上限。', {
      project, limitPoints: z.number().finite().nonnegative().optional(),
    }, budget.status);
  }

  if (local && photoUpload) {
    register('likeadmin_photo_upload', '使用本人的 LikeAdmin API Key，上传用户授权的 JPG、PNG 或 WebP。用户先明确同意发给 api.likeadmin.cn，再传完整路径或打开本机选图窗口。返回可立即用于模型的临时 HTTPS 地址，可同时绑定当前项目角色。', {
      imageFile: z.string().min(1).max(4096).optional(), chooseLocal: z.boolean().optional(),
      confirmUpload: z.literal(true), project: project.optional(), role: id.optional(),
    }, photoUpload);
  }

  server.registerTool('likeadmin_style_previews', {
    description: '推荐风格或对比预览时，传入按推荐顺序排列的两个不同风格代码，返回两张对应的 JPEG。把实际图片发给用户并说明推荐理由，再让用户选方案。可在配置 LikeAdmin Key 前预览。',
    inputSchema: {
      styles: z.array(styleCode).length(2).refine(([first, second]) => first !== second, '请选择两种不同的风格。'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async ({ styles: selected }) => {
    const previews = selected.map(code => ({
      code, name: styles[code], ratio: nativeRatio(code),
      file: join(root, 'skills', 'digital-human-koubo', 'assets', 'styles', previewFiles[code]),
    }));
    try {
      const images = await Promise.all(previews.map(async ({ file }) => ({
        type: 'image', mimeType: 'image/jpeg', data: await readFile(file, 'base64'),
      })));
      const metadata = previews.map(({ file, ...preview }) => local ? { ...preview, file } : preview);
      return { content: [{ type: 'text', text: JSON.stringify({ previews: metadata }) }, ...images] };
    } catch {
      return { isError: true, content: [{ type: 'text', text: '本地风格预览图缺失，请使用包含预览素材的发布包。' }] };
    }
  });

  server.registerTool('likeadmin_packaging_gallery', {
    description: '免费发送剪辑包装图鉴。可以看总览、按类别看，或按组件名看最多三张详情图。把收到的图片展示给用户。',
    inputSchema: {
      group: z.enum(['开场', '证据', '教程', '人物', '节奏']).optional(),
      names: z.array(z.enum(components)).min(1).max(3).optional(),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async ({ group, names }) => {
    try {
      const folder = join(root, 'skills', 'digital-human-koubo', 'assets', 'packaging');
      const catalog = JSON.parse(await readFile(join(folder, 'index.json'), 'utf8'));
      const selections = names ? [...new Set(names)].map(name => {
        const entry = catalog.entries[name];
        return { name, title: entry.label, file: join(folder, 'each', `${entry.sample}.jpg`) };
      }) : [{ title: group ? `${group}包装` : '口播包装图鉴', file: join(folder, group ? catalog.groups[group].file : catalog.file) }];
      const images = await Promise.all(selections.map(async ({ file }) => ({
        type: 'image', mimeType: 'image/jpeg', data: await readFile(file, 'base64'),
      })));
      const previews = selections.map(({ file, ...entry }) => local ? { ...entry, file } : entry);
      const examples = components.filter(name => catalog.entries[name] && (!group || catalog.entries[name].group === group));
      return { content: [{ type: 'text', text: JSON.stringify({ previews, groups: Object.keys(catalog.groups), examples }) }, ...images] };
    } catch {
      return { isError: true, content: [{ type: 'text', text: '包装图鉴素材缺失，请使用完整发布包。' }] };
    }
  });

  if (production) {
    register('likeadmin_plan', '保存经用户确认的风格、画幅、花字强度和配乐。按参考流程先试拍再批量。', {
      project, title: z.string().trim().min(1).max(80), style: styleCode,
      ratios: z.array(z.enum(Object.keys(dimensions))).min(1).max(3).optional(),
      preset: z.enum(['克制', '标准', '热闹']).optional(), seconds: z.number().positive().max(3600).optional(),
      music: localAsset.optional(),
    }, production.plan);
    if (local) {
      const cue = z.union([z.number().nonnegative(), z.string().max(180)]).optional();
      register('likeadmin_packaging_plan', '设置本机包装。默认叠加风格预设，可替换或移除默认组件。at、until 及嵌套时间字段可用秒数或「s2:关键词」。optionsJson 填组件参数的 JSON 对象字符串，图片使用当前项目内的本机文件。', {
        project, mode: z.enum(['merge', 'replace']).default('merge'),
        entries: z.array(z.object({ use: z.enum(components), at: cue, until: cue,
          optionsJson: z.string().max(5000).optional() })).max(80).optional(),
        remove: z.array(z.enum(components)).max(50).optional(),
      }, args => packagingPlan(workDir, args));
      register('likeadmin_audio_edits', '保存本机声音后期。配乐和音效须由用户提供或明确授权使用，文件放在项目内。配乐自动让位给人声。修补仅替换选中区间的声音，不改画面。', {
        project, music: localAsset.nullable().optional(), autoEffects: z.boolean().optional(),
        effects: z.array(z.object({ file: localAsset, at: z.union([z.number().nonnegative(), z.string().max(180)]),
          gain: z.number().min(-48).max(0).optional() })).max(100).optional(),
        repairs: z.array(z.object({ id, file: localAsset, from: z.number().min(0), to: z.number().positive(),
          sourceFrom: z.number().min(0), sourceTo: z.number().positive() })).max(50).optional(),
      }, args => saveAudioEdits(workDir, args));
      register('likeadmin_cover_edit', '设置独立封面标题，或选用候选图上标记的秒数。frameSeconds 为 null 时恢复自动选帧。封面参数在下次本机导出时生效。', {
        project, title: z.string().trim().min(1).max(16).optional(),
        frameSeconds: z.number().nonnegative().max(3600).nullable().optional(),
      }, ({ project, title, frameSeconds }) => {
        const directory = projectDirectory(workDir, project);
        const file = join(directory, 'cover.json');
        return withLock(directory, '.lock', async () => {
          const cover = await optionalJson(file, {});
          if (title !== undefined) cover.title = title;
          if (frameSeconds !== undefined) {
            cover.host = { ...cover.host };
            if (frameSeconds === null) delete cover.host.t;
            else cover.host.t = frameSeconds;
          }
          await writeJson(file, cover);
          return cover;
        });
      });
    }
    register('likeadmin_role', '保存项目内的角色、肖像、参考音色、服装、声音描述和提示词。角色四视图用素材报价和生成。', {
      project, role: id, name: z.string().max(80).optional(),
      imageUrl: mediaUrl, sheetUrl: mediaUrl.optional(), referenceAudioUrl: mediaUrl.optional(),
      voiceId: voiceId.optional(), outfit: z.string().max(500).optional(), voiceDescription: z.string().max(500).optional(),
      prompt: z.string().max(800).optional(), reuse: z.boolean().optional(),
    }, production.role);
    register('likeadmin_roles', '查看可复用的本机角色，以及指定项目的角色覆盖。', {
      project: project.optional(),
    }, production.roles, true);
    register('likeadmin_quality', '本机 Whisper 独立回听，逐段比对文案并抽四帧。返回试听视频和检查帧，由 Agent 或用户检查画面烧字、异常和口型。', target, production.quality);
    register('likeadmin_quality_review', '回听并查看该段四帧后记录质检。识别分偏低的段先人工核对实际发音。', {
      project, id, passed: z.boolean(), note: z.string().trim().min(1).max(1000),
    }, production.review);
    register('likeadmin_sample_review', '记录用户对第一段试拍的决定。回听、看抽帧及展示试拍后，用户确认才可批量。', {
      project, accepted: z.boolean(), note: z.string().trim().min(1).max(1000),
    }, workflow.sampleReview);
    register('likeadmin_retake', '把单段已结束的任务标记为待重拍并保留历史。需重新报价与确认才会生成。', {
      project, id,
    }, workflow.retake);
  }
  if (assets) {
    register('likeadmin_asset_quote', '报价照片四视图、场景、贴纸、B-roll、原生口播视频、音乐、音效和联网资料。role 用于四视图。', {
      project, operation: z.enum(Object.keys(operations)), role: id.optional(), segmentId: id.optional(),
      parameters: z.record(z.unknown()),
    }, assets.quote);
    register('likeadmin_asset_execute', '执行用户已确认的素材报价。可控档位传 maxPoints；按生成时长等变量计费的请求只能在用户另外明确同意按实扣且项目未设上限时传 acceptVariableBilling。', {
      project, quoteId: z.string().uuid(), maxPoints: z.number().finite().nonnegative().optional(),
      acceptVariableBilling: z.boolean().optional(),
    }, assets.execute);
    register('likeadmin_asset_status', '查询异步素材或同步搜索结果，可下载到本机项目。仅在平台已核实后用 reconcileTaskId 关联受理不明的任务。', {
      project, quoteId: z.string().uuid(), download: z.boolean().optional(), reconcileTaskId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
    }, assets.status);
    register('likeadmin_take_import', '把项目内经报价生成并下载的有声视频素材接入质检和剪辑。第一段先单独导入试拍。', {
      project, segments: z.array(segment.extend({ source: localAsset }).omit({ mode: true })).min(1).max(100),
    }, workflow.importTakes);
  }

  register('likeadmin_assets', '免费查询算力超市余额、图片数字人模型、驱动模式和每秒积分。', {}, async () => {
    const [capabilities, account] = await Promise.all([api.capabilities(), api.account()]);
    return { ...capabilities, ...account };
  }, true);

  register('likeadmin_quote', '为参考项目的 script.json 段落估价，保存本地分段计划。生成前把档位、分段、时长和总积分告诉用户。', {
    project, imageUrl: mediaUrl.optional(), audioUrl: mediaUrl.optional(),
    quality: z.enum(['fast', 'standard', 'max']).optional().describe('新项目默认 max。已有报价时省略该字段会沿用原档位。'),
    segments: z.array(segment).min(1).max(100),
  }, workflow.quote);

  register('likeadmin_submit', '提交已估价的部分段落，会消费用户积分。仅在用户明确确认该报价后调用。按原流程先试拍一段。', {
    project, quoteId: z.string().uuid(), maxPoints: z.number().finite().nonnegative().optional(),
    ids: z.array(id).min(1).max(100),
    acceptTextEstimate: z.boolean().optional(),
  }, workflow.submit);

  register('likeadmin_status', '查询当前项目的数字人分段状态，保留已成功的片段。', target, workflow.status);
  register('likeadmin_reconcile', '受理状态不明时，关联已从平台核实为本段的平台任务 ID。此操作不重新提交。', {
    project, id, providerTaskId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  }, workflow.reconcile);
  register('likeadmin_download', '下载已完成的图片数字人片段为原剪辑脚本的 gen 文件，写入 ids.json。', target, async args => {
    const result = await workflow.download(args);
    return local ? result : { ready: result.ready, files: result.files };
  });
  register('likeadmin_render', '按制作方案在本机输出字幕、独立封面和首帧封面成片。先下载并质检全部分段。', {
    project, coverTitle: z.string().trim().min(1).max(16).optional(),
  }, renderJobs.start);
  register('likeadmin_render_status', '查询后期渲染，完成时返回成片和独立封面的地址。', { project }, async args => {
    const result = await renderJobs.status(args);
    if (result.status !== 'completed') return result;
    const { video, cover, outputs, transitions, ...metadata } = result;
    return {
      ...metadata, video: await getOutput(video, 'video'), cover: await getOutput(cover, 'cover'),
      ...(local ? { outputs, transitions,
        ...(metadata.coverSelection?.candidates?.length ? { coverCandidates: join(dirname(cover), 'candidates.jpg') } : {})
      } : {}),
    };
  }, true);
  if (local) {
    register('likeadmin_workspace', '返回本机独立口播项目的作品目录和本机剪辑渲染入口。', {}, async () => ({
      directory: workDir,
      projectRoot: root,
      renderer: join(root, 'scripts/render.mjs'),
      personaFile,
    }), true);
  }
  if (voice) {
    register('likeadmin_voice_list', '免费列出自己账号可用的 LikeAdmin 音色。已有克隆音色可以直接复用。', {
      title: z.string().max(80).optional(), page: z.number().int().positive().optional(),
    }, api.voiceList, true);
    register('likeadmin_voice_quote', '查询语音克隆或文字转语音的现价。克隆可以用已授权的本机录音或 HTTPS 录音链接。', {
      project: project.optional(),
      request: z.discriminatedUnion('action', [
        z.object({ action: z.literal('clone'), title: z.string().trim().min(1).max(100),
          audioUrl: mediaUrl.optional(), audioFile: z.string().max(4096).optional() }),
        z.object({ action: z.literal('tts'), text: z.string().trim().min(1).max(500),
          voiceId: voiceId.optional(), useDefaultVoice: z.boolean().optional(),
          prosody: z.object({ speed: z.number().min(0.5).max(2), volume: z.number().min(-10).max(10),
            normalize_loudness: z.boolean() }).partial().optional() }),
      ]),
    }, ({ request, project }) => voice.quote(request, project));
    register('likeadmin_voice_execute', '执行用户已确认的语音报价，会扣该用户的积分。克隆返回私人音色 ID，合成返回口播音频链接。', {
      quoteId: z.string().uuid(), maxPoints: z.number().finite().nonnegative(),
    }, voice.execute);
    if (local && voice.download) register('likeadmin_voice_download', '把当前项目已合成的配音保存为本机修音或剪辑素材，无需再次提交语音。', {
      project, quoteId: z.string().uuid(),
    }, voice.download);
    register('likeadmin_persona_save', '将用户明确要求长期复用的形象或音色保存在本机。临时签名素材链接用于单个作品。', {
      voiceId: voiceId.optional(), imageUrl: mediaUrl.optional(), referenceAudioUrl: mediaUrl.optional(),
    }, fields => savePersona(personaFile, fields));
    register('likeadmin_catalog', '免费核对当前账号可见的口播、配音、图像、视频、搜索和配乐能力。', {}, api.catalog, true);
  }
  return server;
}
