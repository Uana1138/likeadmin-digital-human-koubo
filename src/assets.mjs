import { randomUUID } from 'node:crypto';
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { downloadFile, probeMedia } from './workflow.mjs';
import { httpsMedia, taskId } from './likeadmin.mjs';
import { optionalJson, projectDirectory, withLock, writeJson } from './production.mjs';

function app(code, action, query, kind, fields) {
  return { code, action, query, kind, fields: fields.split(' ') };
}

export const operations = {
  gpt_image: { model: 'gpt-image-2.6', query: 'GET', kind: 'image', fields: ['prompt', 'image_urls', 'resolution', 'aspect_ratio'] },
  gpt_image_sunburst: { model: 'gpt-image-2.5-sunburst', query: 'GET', kind: 'image', fields: ['prompt', 'image_urls', 'resolution', 'aspect_ratio'] },
  image: app('nano_banana', 'submit', 'GET', 'image', 'model action prompt image_urls resolution aspect_ratio'),
  grok: app('grok_video', 'submit', 'GET', 'video', 'model prompt image_urls duration resolution aspect_ratio'),
  wan: app('wan', 'create', 'GET', 'video', 'model prompt image_urls duration resolution size audio_url watermark negative_prompt image_with_roles'),
  wan3: { model: 'wan3.0-video', query: 'GET', kind: 'video', fields: ['prompt', 'media', 'duration', 'resolution', 'ratio', 'audio', 'seed', 'watermark'] },
  omnihuman15: { model: 'omnihuman-1-5', query: 'GET', kind: 'video', fields: ['image_url', 'audio_url', 'prompt', 'mask_url', 'seed', 'pe_fast_mode', 'output_resolution'] },
  omnihuman2: { model: 'omnihuman-2-0', query: 'GET', kind: 'video', fields: ['image_urls', 'audio_url', 'prompt', 'enable_watermark'] },
  avatar: app('image_human', 'submit', 'POST', 'video', 'file_url ref_file_url mode prompt'),
  lipsync: app('lipsync', 'submit', 'POST', 'video', 'model audio_url video_url fps mode'),
  music: app('music_generation', 'create', 'GET', 'audio', 'prompt style title custom instrumental type'),
  music_search: app('music_search', 'search', '', '', 'keyword page page_size'),
  web_search: app('web_search', 'search', '', '', 'query count localization need_content'),
  web_fetch: app('web_fetch', 'fetch', '', '', 'url'),
  sound: app('mmaudio', 'submit', 'POST', 'audio', 'input_url mode prompt duration audio_url'),
  voice_convert: app('seedsvc', 'submit', 'POST', 'audio', 'mode ref_audio source_audio'),
};

const defaults = {
  gpt_image: { model: operations.gpt_image.model, n: 1, resolution: '1k', aspect_ratio: '16:9' },
  gpt_image_sunburst: { model: operations.gpt_image_sunburst.model, n: 1, resolution: '2k', aspect_ratio: '16:9', channel: 'OpenaiM' },
  image: { model: 'nano-banana-2', resolution: '1K', aspect_ratio: '16:9' },
  grok: { model: 'grok-imagine-video-1.5', resolution: '720p', duration: 8, aspect_ratio: '16:9' },
  wan: { model: 'wan2.7', resolution: '720p', duration: 5, size: '16:9' },
  wan3: { duration: 5, resolution: '720P', ratio: '16:9', audio: false, watermark: false },
  omnihuman15: { model: operations.omnihuman15.model, output_resolution: '1080' },
  omnihuman2: { model: operations.omnihuman2.model },
  avatar: { mode: 'standard' }, lipsync: { model: 'xiaojiayu1.0' },
  music: { instrumental: true, type: 'generate' },
};
const urlFields = new Set(['image_url', 'mask_url', 'file_url', 'ref_file_url', 'audio_url', 'video_url', 'input_url', 'ref_audio', 'source_audio', 'url', 'image_urls']);
const extensions = { image: 'jpg', video: 'mp4', audio: 'm4a' };

export function assetInput(name, fields, role) {
  const op = Object.hasOwn(operations, name) && operations[name];
  if (!op) throw new Error('未知的素材能力。');
  const body = { ...defaults[name] };
  for (const [key, value] of Object.entries(fields)) {
    if (!op.fields.includes(key)) throw new Error(`该接口不支持字段 ${key}。`);
    if (['image_urls', 'mask_url'].includes(key) !== Array.isArray(value) && urlFields.has(key)) {
      throw new Error('请按接口要求提供单个 HTTPS 地址或地址列表。');
    }
    if (urlFields.has(key)) body[key] = Array.isArray(value) ? value.map(url => httpsMedia(url).href) : httpsMedia(value).href;
    else body[key] = value;
  }
  if (name === 'wan3') {
    if (role) throw new Error('角色四视图请使用图像模型。');
    return wan3Input(body);
  }
  if (role) {
    if (!['image', 'gpt_image', 'gpt_image_sunburst'].includes(name) || !body.image_urls?.length) throw new Error('制作角色四视图需要原始照片 HTTPS 地址。');
    body.prompt = '以上传照片为准，生成同一个人的四视图，在 16:9 画面中四格并排显示正面、左侧、右侧、背面。保持同一身份、服装、发型和身材，中性表情，浅灰无缝背景，无字幕、文字和水印。' + (body.prompt ?? '');
    body.aspect_ratio = '16:9';
  }
  if (name === 'image') body.action = body.image_urls?.length ? 'edit' : 'generate';
  if (name === 'music' && body.type !== 'generate') throw new Error('此入口仅生成新的配乐。');
  for (const key of ['prompt', 'query', 'keyword']) {
    const required = { prompt: ['image', 'gpt_image', 'gpt_image_sunburst', 'grok', 'wan', 'music'], query: ['web_search'], keyword: ['music_search'] };
    if (required[key].includes(name) && (typeof body[key] !== 'string' || !body[key].trim())) throw new Error(`缺少 ${key}。`);
  }
  for (const key of ({ avatar: ['file_url', 'ref_file_url'], lipsync: ['audio_url', 'video_url'], web_fetch: ['url'],
    omnihuman15: ['image_url', 'audio_url'], omnihuman2: ['audio_url'], sound: ['input_url'], voice_convert: ['ref_audio', 'source_audio'] }[name] ?? [])) {
    if (typeof body[key] !== 'string') throw new Error(`缺少 ${key}。`);
  }
  if (['grok', 'wan'].includes(name) && (!Number.isInteger(body.duration) || body.duration < 2 || body.duration > 15)) {
    throw new Error('请填写 2–15 秒的整数时长。');
  }
  if (name === 'wan' && (body.model === 'wan2.7-videoedit' || body.image_with_roles)) {
    throw new Error('此入口支持 Wan 单段生成和参考图生成；请用 image_urls 传入参考图。');
  }
  if (name === 'omnihuman2' && body.image_urls?.length !== 1) throw new Error('OmniHuman 2.0 需要一张参考图片。');
  if (name === 'omnihuman15' && (!['720', '1080'].includes(body.output_resolution) || (body.mask_url?.length ?? 0) > 5)) {
    throw new Error('OmniHuman 1.5 支持 720P / 1080P 和最多五张主体蒙版。');
  }
  if (['omnihuman2', 'omnihuman15'].includes(name) && body.prompt !== undefined &&
      (typeof body.prompt !== 'string' || [...body.prompt].length > 300)) throw new Error('提示词最多 300 字。');
  return body;
}

const wanMediaLimits = { first_frame: 1, last_frame: 1, reference_image: 10, reference_video: 5, reference_audio: 5, file: 1, link: 1 };

function wan3Input({ prompt, media = [], ...parameters }) {
  const { duration, resolution, ratio, audio, watermark, seed } = parameters;
  if (prompt !== undefined && (typeof prompt !== 'string' || prompt.length > 20_000)) throw new Error('提示词最多 20,000 字符。');
  if (!Array.isArray(media) || media.length > 22 || (!prompt?.trim() && !media.length)) throw new Error('请提供提示词或有效的参考素材。');
  if (!Number.isInteger(duration) || duration < 2 || duration > 30 ||
      !['480P', '720P', '1080P'].includes(resolution) || !['16:9', '9:16', '4:3', '3:4', '1:1', 'adaptive'].includes(ratio) ||
      typeof audio !== 'boolean' || typeof watermark !== 'boolean' ||
      (seed !== undefined && (!Number.isInteger(seed) || seed < 0 || seed > 2147483647))) throw new Error('Wan 3.0 的时长、分辨率、画幅或布尔参数有误。');
  const counts = new Map();
  const references = media.map(item => {
    const type = item?.type;
    if (!Object.hasOwn(wanMediaLimits, type)) throw new Error('Wan 3.0 参考素材类型无效。');
    counts.set(type, (counts.get(type) ?? 0) + 1);
    if (counts.get(type) > wanMediaLimits[type]) throw new Error('同种 Wan 3.0 参考素材数量超限。');
    return { type, url: httpsMedia(item.url).href };
  });
  const frames = counts.has('first_frame') || counts.has('last_frame');
  if ((counts.has('last_frame') && !counts.has('first_frame')) ||
      (frames && [...counts.keys()].some(type => !['first_frame', 'last_frame'].includes(type))) ||
      (counts.has('file') && counts.has('link'))) throw new Error('请分别使用首尾帧模式或多素材参考模式。');
  const input = { ...(prompt?.trim() ? { prompt } : {}), ...(references.length ? { media: references } : {}) };
  return { model: operations.wan3.model, input, parameters };
}

export function assetPrice(data, body, seconds) {
  if (data.available === false) throw new Error('当前账号未开通该 LikeAdmin API。');
  const items = data.pricing_v2?.items ?? [];
  const parameters = { ...body, ...body.parameters };
  const matching = items.filter(item => Object.entries(item.locked_params ?? {}).every(([key, value]) =>
    parameters[key] != null && String(parameters[key]).toLowerCase() === String(value).toLowerCase()));
  const specificity = item => Object.keys(item.locked_params ?? {}).length;
  matching.sort((a, b) => specificity(b) - specificity(a));
  const [item, next] = matching;
  const legacy = data.pricing;
  if (!items.length && Number(legacy?.billing_type) === 2 && legacy.fixed_points != null && Number.isFinite(Number(legacy.fixed_points)) && Number(legacy.fixed_points) >= 0) {
    return { points: Number(legacy.fixed_points), unit: 'per_call' };
  }
  if (!item || (next && specificity(next) === specificity(item))) throw new Error('无法唯一匹配 LikeAdmin 计费档位。');
  const rate = Number(item.price?.points);
  const unit = item.usage_unit;
  const size = Number(item.usage_unit_size);
  const quantity = unit === 'per_call' ? 1 : ['input_second', 'output_second'].includes(unit) ? seconds : NaN;
  if (!Number.isFinite(rate) || rate < 0 || !(size > 0) || !(quantity > 0)) throw new Error('该档位缺少可靠的定价或计量数据。');
  return { points: Math.ceil(quantity / size) * rate, unit };
}

export function makeAssets({ api, workDir, budget, probe = probeMedia }) {
  function transaction(project, id, action) {
    const dir = projectDirectory(workDir, project);
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('素材报价编号无效。');
    const directory = join(dir, 'assets', id);
    return withLock(directory, '.lock', async () => {
      const file = join(directory, 'task.json');
      const record = await optionalJson(file, null);
      return action(record, row => writeJson(file, row), directory, dir);
    });
  }

  async function priced(name, body, directory) {
    const op = operations[name];
    const media = body.input?.media ?? [];
    await api.verifyUploadedPhotos?.([
      ...(body.image_urls ?? []), ...(body.image_url ? [body.image_url] : []), ...(body.mask_url ?? []),
      ...media.filter(item => ['first_frame', 'last_frame', 'reference_image'].includes(item.type)).map(item => item.url),
      ...(name === 'avatar' ? [body.file_url] : []),
    ]);
    const data = await api.assetPricing(op);
    let seconds = body.parameters?.duration ?? body.duration;
    const timed = {
      lipsync: ['audio_url', 'video_url'], avatar: ['ref_file_url'], wan: ['audio_url'],
      omnihuman15: ['audio_url'], omnihuman2: ['audio_url'],
    }[name] ?? [];
    const references = media.filter(item => ['reference_audio', 'reference_video'].includes(item.type));
    const urls = [...timed.filter(key => body[key]).map(key => ({ url: body[key] })), ...references];
    const totals = new Map();
    for (const { url, type } of urls) {
      const tmp = join(directory, 'input-' + randomUUID());
      try {
        await downloadFile(api, url, tmp, 250 * 1024 ** 2);
        const { format } = await probe(tmp);
        const duration = Number(format.duration);
        if (!Number.isFinite(duration) || duration <= 0) throw new Error('无法探测输入素材时长。');
        if (name === 'omnihuman15' && duration >= 60) throw new Error('OmniHuman 1.5 的配音须小于 60 秒。');
        if (name === 'omnihuman2' && (duration < 4 || duration > 300)) throw new Error('OmniHuman 2.0 的配音须为 4–300 秒。');
        if (type) {
          const total = (totals.get(type) ?? 0) + duration;
          if (duration < 1 || total > 15) throw new Error('Wan 3.0 的视频或音频参考单段至少 1 秒，同类合计至多 15 秒。');
          totals.set(type, total);
        } else {
          seconds = Math.max(seconds ?? 0, duration);
        }
      } finally {
        await rm(tmp, { force: true });
      }
    }
    seconds = Math.max(seconds ?? 0, ...totals.values());
    const price = assetPrice(data, body, seconds);
    return { ...price, seconds, variable: price.unit !== 'per_call' };
  }

  async function quote({ project, operation, parameters, role, segmentId }) {
    const id = randomUUID();
    const body = assetInput(operation, parameters, role);
    return transaction(project, id, async (_, save, directory) => {
      const [price, balance] = await Promise.all([priced(operation, body, directory), api.account()]);
      const quotedAt = Date.now();
      await save({ operation, body, role, segmentId, price, quotedAt, status: 'quoted' });
      return { project, quoteId: id, operation, ...price, ...balance, expiresInSeconds: 900 };
    });
  }

  function execute({ project, quoteId, maxPoints, acceptVariableBilling = false }) {
    return transaction(project, quoteId, async (record, save, directory, dir) => {
      if (!record || record.status !== 'quoted') throw new Error('此报价不可提交，请查询原任务。');
      if (record.price.variable !== false && (maxPoints !== undefined || !acceptVariableBilling)) {
        throw new Error('该任务可能按生成结果结算，无法保证积分上限。请使用可控档位，或由用户单独确认按实扣结算。');
      }
      if (Date.now() - record.quotedAt > 900_000) throw new Error('报价已过期。');
      if (record.segmentId) {
        const [brief, tasks] = await Promise.all([
          optionalJson(join(dir, 'brief.json'), {}),
          optionalJson(join(dir, 'likeadmin-tasks.json'), {}),
        ]);
        if (brief.requireSample && !tasks.sampleReview?.accepted && tasks.rows?.some(row => row.id !== record.segmentId)) {
          throw new Error('先完成试拍与用户确认，再生成其他口播段。');
        }
        if (brief.requireSample && !tasks.sampleReview?.accepted) {
          const marker = join(dir, 'sample-asset.json');
          await withLock(dir, '.sample-asset-lock', async () => {
            const current = await optionalJson(marker, {});
            if (current.id && current.id !== record.segmentId) throw new Error('已有另一段试拍待确认。');
            await writeJson(marker, { id: record.segmentId });
          });
        }
      }
      const price = await priced(record.operation, record.body, directory);
      const { availablePoints } = await api.account();
      if (price.variable !== record.price.variable || price.points > Math.min(availablePoints, record.price.points) ||
          (!price.variable && (!Number.isFinite(maxPoints) || maxPoints < price.points))) {
        throw new Error('当前积分、报价或用户确认的上限不足，请重新报价。');
      }
      if (budget) await budget.reserve(project, [{ id: 'asset:' + quoteId, points: price.points, variable: price.variable }]);
      record.status = 'pending_confirmation';
      await save(record);
      const op = operations[record.operation];
      const result = await api.assetSubmit(op, record.body);
      Object.assign(record, result);
      if (!op.query) {
        const points = result.actualPoints;
        if (Number.isFinite(points) && points >= 0) {
          record.billedPoints = points;
          if (budget) await budget.settle(project, 'asset:' + quoteId, points);
        }
      }
      await save(record);
      return { quoteId, ...result };
    });
  }

  function status({ project, quoteId, download = false, reconcileTaskId }) {
    return transaction(project, quoteId, async (record, save, directory, dir) => {
      if (!record) throw new Error('未找到该素材任务。');
      const op = operations[record.operation];
      if (reconcileTaskId) {
        if (!op.query || record.status !== 'pending_confirmation' || record.taskId) throw new Error('此素材没有待核对的异步任务。');
        record.taskId = taskId(reconcileTaskId);
      }
      if (record.taskId && !['success', 'failed', 'canceled'].includes(record.status)) {
        Object.assign(record, await api.assetStatus(op, record.taskId));
        await save(record);
      }
      if (download && record.status === 'success' && op.kind && !record.files?.length) {
        if (!record.urls?.length) throw new Error('成功回执中没有可下载素材。');
        const files = [];
        for (const [index, url] of record.urls.entries()) {
          const tmp = join(directory, randomUUID() + '.part');
          try {
            await downloadFile(api, url, tmp, 300 * 1024 ** 2);
            const { streams, format } = await probeMedia(tmp);
            const track = streams.find(stream => stream.codec_type === (op.kind === 'audio' ? 'audio' : 'video'));
            if (!track) throw new Error('素材类型与任务不一致。');
            const ext = op.kind === 'image' ? ({ mjpeg: 'jpg', png: 'png', webp: 'webp' }[track.codec_name]) :
              op.kind === 'audio' && format.format_name.includes('mp3') ? 'mp3' :
              op.kind === 'audio' && format.format_name === 'wav' ? 'wav' :
              format.format_name.includes('webm') ? 'webm' : extensions[op.kind];
            if (!ext) throw new Error('暂不支持该图片编码。');
            const target = join(directory, `result-${index + 1}.${ext}`);
            await rename(tmp, target);
            files.push({ path: target, relativePath: target.slice(dir.length + 1), url });
          } finally {
            await rm(tmp, { force: true });
          }
        }
        record.files = files;
        await save(record);
      }
      const terminal = ['success', 'failed', 'canceled', 'result_missing'].includes(record.status);
      if (record.taskId && terminal && record.billedPoints === undefined && api.taskBilling) {
        const bill = await api.taskBilling(record.taskId).catch(() => null);
        if (bill?.settled) {
          record.billedPoints = bill.actualPoints;
          if (budget) await budget.settle(project, 'asset:' + quoteId, bill.actualPoints);
          await save(record);
        }
      }
      const { status, taskId: providerTaskId, urls, files, result, billedPoints, role } = record;
      return { quoteId, status, taskId: providerTaskId, urls, files, result, actualPoints: billedPoints, billingPending: billedPoints === undefined && record.status !== 'quoted', role };
    });
  }
  return { quote, execute, status };
}
