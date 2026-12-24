const market = 'https://api.likeadmin.cn';
const marketMedia = 'https://oss.gpu.likeadmin.cn';
const app = '/api/v1/apps/pic_lipsync';
const voiceApp = '/api/v1/apps/voice_tts';
const pricingPath = '/api/v1/pricing?type=app_api&app_code=pic_lipsync&api_code=submit';
const qualities = ['fast', 'standard', 'max'];
const statusFields = ['status', 'state', 'task_status', 'task_state', 'result_status', 'run_status'];
const responseFields = ['data', 'result', 'results', 'output', 'outputs', 'video', 'videos', 'files', 'items'];
const videoFields = ['video_url', 'video_uri', 'download_url', 'output_url', 'result_url', 'url', 'uri'];
const productionApps = new Set(['pic_lipsync', 'voice_tts', 'image_human', 'lipsync', 'grok_video', 'wan',
  'nano_banana', 'speech_recognition', 'web_search', 'web_fetch', 'music_generation', 'music_search', 'mmaudio', 'seedsvc']);
const productionModels = new Set(['gpt-image-2.6', 'gpt-image-2.5-sunburst', 'grok-imagine-video-1-5-preview', 'wan-3-0-video', 'wan3.0-video', 'omnihuman-1-5', 'omnihuman-2-0']);

export function taskId(value) {
  if (!['string', 'number'].includes(typeof value) || !/^[A-Za-z0-9_-]{1,128}$/.test(String(value))) {
    throw new Error('未找到有效的图片数字人任务 ID。');
  }
  return String(value);
}

export function httpsMedia(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('素材和成片需要使用 HTTPS 地址。');
  return url;
}

function responseNodes(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 6) return [];
  if (Array.isArray(value)) return value.flatMap(item => responseNodes(item, depth + 1));
  return [value, ...responseFields.flatMap(field => responseNodes(value[field], depth + 1))];
}

function queryResult(data, id) {
  const nodes = responseNodes(data);
  const values = new Set(nodes.flatMap(node => statusFields.map(field => String(node[field] ?? '').trim().toLowerCase())));
  const has = candidates => candidates.some(status => values.has(status));
  if (has(['failed', 'fail', 'failure', 'rejected', 'error', '失败', '拒绝'])) return { id, status: 'failed' };
  if (has(['canceled', 'cancelled'])) return { id, status: 'canceled' };
  const videoUrl = nodes.flatMap(node => videoFields.map(field => node[field])).find(value => {
    if (typeof value !== 'string') return false;
    try {
      return !/\.(png|jpe?g|webp|gif|mp3|wav|m4a|aac)$/i.test(httpsMedia(value).pathname);
    } catch {
      return false;
    }
  });
  const billing = nodes.map(node => node.usage?.actual_points).find(value => Number.isFinite(Number(value)) && value != null && value !== '');
  const actualPoints = billing === undefined ? undefined : Number(billing);
  if (has(['done', 'completed', 'complete', 'success', 'succeed', 'succeeded', 'finished'])) {
    return { id, status: videoUrl ? 'success' : 'result_missing', videoUrl, actualPoints };
  }
  if (has(['processing', 'running', 'executing', 'generating'])) return { id, status: 'running', actualPoints };
  if (has(['pending', 'queued', 'accepted', 'waiting'])) return { id, status: 'queued', actualPoints };
  return { id, status: videoUrl ? 'success' : 'running', videoUrl, actualPoints };
}

function assetResponse(data, id, kind) {
  const nodes = responseNodes(data);
  const statuses = nodes.flatMap(node => statusFields.map(field => String(node[field] ?? '').toLowerCase()));
  const failed = statuses.some(value => ['failed', 'error', 'failure', 'fail', 'rejected', '失败'].includes(value));
  const canceled = statuses.some(value => ['cancelled', 'canceled'].includes(value));
  const done = statuses.some(value => ['success', 'succeeded', 'completed', 'done', 'finished'].includes(value));
  const fields = [kind + '_url', kind + '_urls', kind, 'url', 'download_url', 'result_url', 'output_url'];
  const arrays = ['data', 'result', 'results', 'output', 'outputs', 'images', 'videos', 'audios', 'files', 'items', 'clips'];
  function links(value, depth = 0) {
    if (depth > 7) return [];
    if (Array.isArray(value)) return value.flatMap(entry => links(entry, depth + 1));
    if (typeof value === 'string') return value.startsWith('https://') ? [value] : [];
    if (!value || typeof value !== 'object') return [];
    return [...fields, ...arrays].flatMap(field => links(value[field], depth + 1));
  }
  const urls = [...new Set(links(data))].slice(0, 12);
  const actualPoints = nodes.map(node => node.usage?.actual_points).find(point => point != null);
  const status = failed ? 'failed' : canceled ? 'canceled' : urls.length ? 'success' : done ? 'result_missing' : 'running';
  return { taskId: id, status, ...(status === 'success' ? { urls } : {}), actualPoints };
}

export function makeLikeAdmin({ site = market, key, loadKey, mediaOrigins = [], fetchImpl = fetch }) {
  const base = new URL(site);
  if (base.href !== market + '/') throw new Error('此项目的账户密钥仅用于 https://api.likeadmin.cn。');
  const media = new Set([base.origin, marketMedia, ...mediaOrigins.map(value => httpsMedia(value).origin)]);
  let currentKey = key;

  function approvedMedia(value) {
    const url = httpsMedia(value);
    if (!media.has(url.origin)) throw new Error(`素材使用 ${url.origin}，请核对后加入 LIKEADMIN_MEDIA_ORIGINS。`);
    return url;
  }

  async function request(path, body, timeout = 45_000) {
    currentKey ||= await loadKey?.();
    if (!currentKey) throw new Error('请在项目 .env 或进程环境中配置 LIKEADMIN_API_KEY。');
    const headers = { Authorization: 'Bearer ' + currentKey, Accept: 'application/json' };
    const multipart = body instanceof FormData;
    if (body && !multipart) headers['Content-Type'] = 'application/json';
    const response = await fetchImpl(new URL(path, base), {
      method: body ? 'POST' : 'GET', headers, body: multipart ? body : (body ? JSON.stringify(body) : undefined),
      redirect: 'error', signal: AbortSignal.timeout(timeout),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || payload.error || (payload.code !== undefined && Number(payload.code) !== 1)) {
      const code = Number.isInteger(Number(payload?.code)) ? Number(payload.code) : null;
      const requestId = String(payload?.request_id ?? response.headers.get('x-request-id') ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 100);
      throw new Error(`LikeAdmin 请求未成功（HTTP ${response.status}${code === null ? '' : `，业务代码 ${code}`}${requestId ? `，请求 ${requestId}` : ''}）。`);
    }
    return payload.data ?? payload;
  }

  async function pricing() {
    const data = await request(pricingPath);
    const items = data.pricing_v2?.items ?? [];
    if (data.available === false) throw new Error('当前账户的图片数字人暂不可用。');
    return Object.fromEntries(qualities.map(quality => {
      const item = items.find(item => item.locked_params?.quality === quality && item.usage_unit === 'input_second');
      if (!item || item.billing_mode !== 'usage' || Number(item.usage_unit_size) !== 1 || typeof item.price?.points !== 'number' || !Number.isFinite(item.price.points) || item.price.points < 0) {
        throw new Error(`未找到 ${quality} 档的有效按秒积分价格。`);
      }
      return [quality, item.price.points];
    }));
  }

  async function download(source) {
    if (!source) throw new Error('任务已完成，但尚未提供可下载的视频。');
    let url = approvedMedia(source);
    for (let redirects = 0; redirects <= 3; redirects++) {
      const response = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(120_000) });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = approvedMedia(new URL(location, url));
        continue;
      }
      if (!response.ok || !response.body) throw new Error(`素材下载失败（HTTP ${response.status}）。`);
      return response;
    }
    throw new Error('素材下载重定向次数超限。');
  }

  async function checkPhoto(url) {
    const response = await download(url);
    const mimeType = (response.headers.get('content-type') ?? '').split(';')[0];
    await response.body.cancel();
    if (!mimeType.startsWith('image/')) throw new Error('LikeAdmin 临时链接未返回可读取的图片。');
    return mimeType;
  }

  async function taskBilling(id) {
    const key = taskId(id);
    for (let page = 1; page <= 3; page++) {
      const data = await request('/api/v1/tasks?' + new URLSearchParams({ page: String(page), per_page: '50' }));
      const rows = data.lists ?? data.items ?? [];
      const row = rows.find(item => String(item.task_id) === key);
      if (row) {
        const terminal = ['completed', 'success', 'failed', 'cancelled', 'canceled'].includes(row.status);
        const amount = row.actual_points;
        if (terminal && amount != null && String(amount).trim() && Number.isFinite(Number(amount)) && Number(amount) >= 0) {
          return { settled: true, actualPoints: Number(amount) };
        }
        return { settled: false };
      }
      if (rows.length < (Number(data.per_page) || 50)) break;
    }
    return { settled: false };
  }

  async function verifyUploadedPhotos(values) {
    for (const value of new Set(values.filter(Boolean))) {
      const url = httpsMedia(value);
      if (url.origin !== marketMedia || !url.pathname.startsWith('/openapi/')) continue;
      try {
        await checkPhoto(url);
      } catch (cause) {
        throw new Error('LikeAdmin 临时照片目前无法读取，请重新选择本机照片上传，再报价生成。', { cause });
      }
    }
  }

  async function uploadPhoto(image, name) {
    const form = new FormData();
    form.append('file', image, name);
    const data = await request('/api/v1/upload', form, 120_000);
    if (typeof data.url !== 'string' || data.type !== 'image') throw new Error('LikeAdmin 上传未返回有效的照片地址。');
    const imageUrl = approvedMedia(data.url).href;
    const mimeType = await checkPhoto(imageUrl);
    return { imageUrl, mimeType, size: Number(data.size) || image.size };
  }

  return {
    uploadPhoto,
    taskBilling,
    verifyUploadedPhotos,
    assetPricing: op => request('/api/v1/pricing?' + new URLSearchParams(op.model
      ? { type: 'model', model: op.model }
      : { type: 'app_api', app_code: op.code, api_code: op.action })),
    assetSubmit: async (op, body) => {
      const data = await request(op.model ? '/api/v1/tasks' : `/api/v1/apps/${op.code}/${op.action}`, body, 120_000);
      if (!op.query) {
        const actual = data.usage?.actual_points ?? data.usage?.points_cost;
        return { status: 'success', result: data, actualPoints: actual == null ? undefined : Number(actual) };
      }
      const id = taskId(responseNodes(data).map(node => node.task_id ?? node.elastic_task_id ?? node.id).find(value => value != null));
      return assetResponse(data, id, op.kind);
    },
    assetStatus: async (op, id) => {
      const key = taskId(id);
      const path = `/api/v1/apps/${op.code}/query`;
      const data = op.model ? await request('/api/v1/tasks/' + key) :
        op.query === 'GET' ? await request(path + '?task_id=' + key) : await request(path, { task_id: key });
      return assetResponse(data, key, op.kind);
    },
    approvedMedia,
    catalog: async () => {
      const [apps, models] = await Promise.all([request('/api/v1/apps'), request('/api/v1/models')]);
      const rows = data => Array.isArray(data) ? data : data.items ?? data.lists ?? [];
      return {
        apps: rows(apps).filter(item => productionApps.has(item.code)).map(({ code, name }) => ({ code, name })),
        models: [...new Map(rows(models).filter(item => productionModels.has(item.id)).map(
          item => [item.id, { id: item.id, name: item.name }],
        )).values()],
      };
    },
    account: async () => {
      const data = await request('/api/v1/user/balance');
      if (data.available_points == null || !Number.isFinite(Number(data.available_points))) {
        throw new Error('算力超市未返回有效账户。');
      }
      return { availablePoints: Number(data.available_points) };
    },
    capabilities: async () => {
      const details = await request(app);
      const apis = details.apis?.map(item => item.code) ?? [];
      if (!['submit', 'query'].every(code => apis.includes(code))) throw new Error('当前账户缺少提交或查询权限。');
      return { available: true, model: 'super-lipsync-pro', modes: ['audio', 'text'], pointsPerInputSecond: await pricing() };
    },
    pricing,
    voicePricing: async action => {
      const apiCode = action === 'clone' ? 'clone_voice' : 'tts';
      const data = await request(`/api/v1/pricing?type=app_api&app_code=voice_tts&api_code=${apiCode}`);
      const items = data.pricing_v2?.items ?? [];
      const [item] = items;
      const valid = action === 'clone'
        ? item?.billing_mode === 'fixed' && item.usage_unit === 'per_call'
        : item?.billing_mode === 'usage' && item.usage_unit === 'character';
      if (data.available === false || items.length !== 1 || !valid || !Number.isFinite(Number(item.price?.points)) ||
          Number(item.price.points) < 0 || !Number.isFinite(Number(item.usage_unit_size)) || Number(item.usage_unit_size) <= 0) {
        throw new Error('LikeAdmin 未提供可识别的语音计费规则。');
      }
      return { points: Number(item.price.points), units: Number(item.usage_unit_size), unit: item.usage_unit };
    },
    voiceList: async ({ title, page = 1 } = {}) => {
      const query = new URLSearchParams({ self: 'true', page_size: '20', page_number: String(page) });
      if (title) query.set('title', title);
      const data = await request(voiceApp + '/list_voices?' + query);
      const items = (data.items ?? []).map(item => ({
        voiceId: item.model_id ?? item.id, title: item.title, visibility: item.visibility,
      }));
      const missingItems = page === 1 && Number(data.total) > 0 && items.length === 0;
      return { total: data.total, page, items,
        ...(missingItems ? { notice: 'LikeAdmin 返回了音色数量，但没有返回音色详情。可继续使用已知的音色 ID 或平台默认音色。' } : {}) };
    },
    voiceSubmit: async (action, body) => {
      const data = await request(voiceApp + (action === 'clone' ? '/clone_voice' : '/tts'), body, 120_000);
      const nodes = responseNodes(data);
      const actualPoints = nodes.map(item => item.usage?.actual_points).find(value => value != null);
      if (action === 'clone') {
        const voiceId = nodes.map(item => item.model_id).find(Boolean) ?? data.id ?? data.result?.id ?? data.result?.data?.id;
        if (typeof voiceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(voiceId)) throw new Error('克隆请求未返回可用音色 ID。');
        return { voiceId, actualPoints };
      }
      const audioUrl = nodes.map(item => item.audio_url).find(Boolean);
      if (!audioUrl) throw new Error('合成请求未返回音频地址。');
      return { audioUrl: httpsMedia(audioUrl).href, actualPoints };
    },
    submit: async body => {
      const data = await request(app + '/submit', body);
      const id = taskId(data.task_id ?? data.data?.task_id ?? data.id ?? data.elastic_task_id);
      return { taskId: id, status: queryResult(data, id).status };
    },
    status: async id => queryResult(await request(app + '/query', { task_id: taskId(id) }), id),
    download,
  };
}
