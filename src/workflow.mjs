import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, readFile, realpath, rename, rmdir, unlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { join, relative, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { optionalJson, writeJson } from './production.mjs';
import { httpsMedia, taskId } from './likeadmin.mjs';
import { mediaEnvironment, mediaPaths } from './media-tools.mjs';

const exec = promisify(execFile);
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const active = new Set(['queued', 'accepted', 'pending', 'running', 'submitting', 'pending_confirmation', 'pending_usage']);
const failed = new Set(['failed', 'canceled', 'cancelled']);
const sum = values => Number(values.reduce((total, value) => total + value, 0).toFixed(8));

export async function downloadFile(api, url, target, limitBytes) {
  const response = await api.download(url);
  let bytes = 0;
  const limit = new Transform({ transform(chunk, _, done) {
    bytes += chunk.length;
    done(bytes > limitBytes ? new Error('素材下载大小超过上限。') : null, chunk);
  } });
  await pipeline(Readable.fromWeb(response.body), limit, createWriteStream(target, { flags: 'wx', mode: 0o600 }));
}

async function removeTemp(file) {
  await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
}

export function makeWorkflow({ api, workDir, probe = probeVideo, audioProbe = probeAudio, validateMedia = httpsMedia, persona, roleLibrary, budget, allowLocalImport = false }) {
  function projectDir(project) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(project)) throw new Error('项目名使用 1–48 位英文字母、数字、下划线或连字符。');
    return resolve(workDir, project);
  }

  async function transaction(project, action) {
    const dir = projectDir(project);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const lock = join(dir, '.lock');
    await mkdir(lock).catch(error => {
      if (error.code === 'EEXIST') throw new Error('项目正在处理。确认两个 Agent 都已退出后，可按 README 恢复残留锁。');
      throw error;
    });
    try {
      const file = join(dir, 'likeadmin-tasks.json');
      const state = await readJson(file).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      return await action({ dir, state, save: value => writeJson(file, value) });
    } finally {
      await rmdir(lock);
    }
  }

  function select(state, ids) {
    if (!state) throw new Error('请先运行口播估价。');
    if (!ids) return state.rows;
    return [...new Set(ids)].map(id => {
      const row = state.rows.find(item => item.id === id);
      if (!row) throw new Error(`找不到段落 ${id}。`);
      return row;
    });
  }

  function payload(segment, options, saved) {
    const mode = segment.mode ?? 'audio';
    const explicitImage = segment.imageUrl ?? options.imageUrl;
    if (!explicitImage && saved.imageExpiresAt && Date.parse(saved.imageExpiresAt) <= Date.now()) {
      throw new Error(`${segment.id} 的临时照片已到期，请重新选择本地照片上传。`);
    }
    const image = explicitImage ?? saved.imageUrl;
    const audio = segment.audioUrl ?? options.audioUrl ?? (mode === 'text' ? saved.referenceAudioUrl : undefined);
    if (!image || !audio) throw new Error(`${segment.id} 需要人物图片和音频的 HTTPS 地址。`);
    const body = {
      model: 'super-lipsync-pro',
      quality: options.quality,
      mode,
      image_url: validateMedia(image).href,
      audio_url: validateMedia(audio).href,
    };
    const prompt = segment.prompt ?? saved.prompt;
    if (prompt) body.prompt = prompt;
    if (mode === 'text') {
      if (!Number.isFinite(segment.estimatedSeconds) || segment.estimatedSeconds <= 0) {
        throw new Error(`${segment.id} 文案驱动需要填写预计成片秒数。`);
      }
      body.content = segment.t;
    }
    return body;
  }

  async function inputSeconds(dir, row) {
    if (row.body.mode === 'text') return row.estimatedSeconds;
    const temporary = join(dir, `audio-${randomUUID()}.part`);
    try {
      await downloadFile(api, row.body.audio_url, temporary, 32 * 1024 ** 2);
      return await audioProbe(temporary);
    } finally {
      await removeTemp(temporary);
    }
  }

  const pointsFor = (seconds, rate) => Math.ceil(seconds) * rate;

  async function quote(options) {
    return transaction(options.project, async ({ dir, state, save }) => {
      const segments = options.segments;
      const profile = await persona?.() ?? {};
      const roles = roleLibrary ? await roleLibrary({ project: options.project }) : await optionalJson(join(dir, 'roles.json'), {});
      const brief = await optionalJson(join(dir, 'brief.json'), {});
      if (segments.some(segment => !/^[A-Za-z][A-Za-z0-9_-]{0,19}$/.test(segment.id))) throw new Error('段落 ID 格式不正确。');
      if (new Set(segments.map(row => row.id)).size !== segments.length) throw new Error('段落 ID 必须唯一。');
      for (const row of segments) {
        if (row.host && !Object.hasOwn(roles, row.host) && !row.imageUrl) throw new Error(`还未配置角色 ${row.host}。`);
      }
      const quality = options.quality ?? state?.rows?.[0]?.body?.quality ?? 'max';
      const quoteOptions = { ...options, quality };
      const rows = segments.map(segment => ({
        id: segment.id, body: payload(segment, quoteOptions, { ...profile, ...(Object.hasOwn(roles, segment.host) ? roles[segment.host] : {}) }), estimatedSeconds: segment.estimatedSeconds, status: 'unsubmitted',
      }));
      if (state?.source === 'import') throw new Error('此项目正在使用素材导入入口。');
      const generated = state?.rows.filter(row => !row.imported) ?? [];
      const generationStarted = generated.some(row => row.status !== 'unsubmitted' || row.takes?.length);
      if (generationStarted) {
        if (JSON.stringify(state.segments) !== JSON.stringify(segments) || generated.some((row, index) => JSON.stringify(row.body) !== JSON.stringify(rows[index].body))) {
          throw new Error('已有生成记录。更换文案或素材请新建项目，保留原任务以便恢复。');
        }
      }
      const next = { segments, requireSample: Boolean(brief.requireSample || state?.requireSample), sampleReview: state?.sampleReview,
        rows: generationStarted ? state.rows : rows };
      await api.verifyUploadedPhotos?.(next.rows.filter(row => row.status === 'unsubmitted').map(row => row.body.image_url));
      const prices = await api.pricing();
      for (const row of next.rows) {
        if (row.status !== 'unsubmitted') continue;
        row.seconds = await inputSeconds(dir, row);
        if (next.requireSample && row.seconds > 15) throw new Error(`${row.id} 超过 15 秒，请先拆段。`);
        row.points = pointsFor(row.seconds, prices[row.body.quality]);
      }
      next.quoteId = randomUUID();
      next.quotedAt = Date.now();
      const scriptFile = join(dir, 'script.json');
      const script = segments.map(({ id, t, shot, lang_code, sub, host, heading, bullets, asset, translation, demo }) =>
        ({ id, t, shot, lang_code, sub, host, heading, bullets, asset, translation, demo }));
      if (next.rows.some(row => row.imported)) {
        const importedIds = new Set(next.rows.filter(row => row.imported).map(row => row.id));
        script.push(...(await readJson(scriptFile)).filter(row => importedIds.has(row.id)));
      }
      await writeJson(scriptFile, script);
      await save(next);
      return {
        project: options.project, quoteId: next.quoteId, quality, totalPoints: sum(next.rows.map(row => row.points ?? 0)),
        remainingPoints: sum(next.rows.filter(row => row.status === 'unsubmitted').map(row => row.points)),
        ...(brief.requireSample && api.account ? await api.account() : {}),
        segments: next.rows.map(({ id, points, seconds, status, body, imported }) => ({
          id, points: points ?? 0, seconds, status, durationEstimated: body?.mode === 'text', ...(imported ? { imported } : {}),
        })),
      };
    });
  }

  async function submit({ project, quoteId, maxPoints, ids, acceptTextEstimate = false }) {
    return transaction(project, async ({ dir, state, save }) => {
      const rows = select(state, ids);
      if (quoteId !== state.quoteId || Date.now() - state.quotedAt > 15 * 60_000) throw new Error('估价已失效，请重新估价并核对积分。');
      if (rows.some(row => row.status === 'pending_confirmation')) {
        throw new Error('上次提交的受理状态未确认。请先在算力超市核对，再关联原任务，避免重复扣费。');
      }
      const remaining = rows.filter(row => row.status === 'unsubmitted');
      if (state.requireSample && remaining.some(row => row.id !== state.rows[0].id) && !state.sampleReview?.accepted) {
        throw new Error('先提交、下载并质检第一段，取得用户确认后再提交剩余段落。');
      }
      const variable = remaining.some(row => row.body.mode === 'text');
      if (variable && (maxPoints !== undefined || !acceptTextEstimate)) {
        throw new Error('文案驱动按实际时长结算，无法保证积分上限。请改用录音驱动，或单独确认按实扣结算。');
      }
      if (!variable && remaining.length && (!Number.isFinite(maxPoints) || maxPoints < sum(state.rows.map(row => row.points ?? 0)))) {
        throw new Error('估价超过用户确认的项目积分上限。');
      }
      if (remaining.length) {
        await api.verifyUploadedPhotos?.(remaining.map(row => row.body.image_url));
        const prices = await api.pricing();
        for (const row of remaining) {
          if (pointsFor(await inputSeconds(dir, row), prices[row.body.quality]) > row.points) {
            throw new Error(`${row.id} 的最新估价高于已确认费用。`);
          }
        }
      }
      for (const row of remaining) {
        const budgetId = 'take:' + quoteId + ':' + row.id;
        if (budget) await budget.reserve(project, [{ id: budgetId, points: row.points, variable: row.body.mode === 'text' }]);
        row.budgetId = budgetId;
        // The market API does not document idempotency. Persist before sending and never replay automatically.
        row.status = 'pending_confirmation';
        await save(state);
        const result = await api.submit(row.body);
        row.taskId = taskId(result.taskId);
        row.status = result.status;
        await save(state);
      }
      return rows.map(({ id, taskId, status }) => ({ id, taskId, status }));
    });
  }

  async function refreshBilling(project, row) {
    if (!row.taskId || row.billedPoints !== undefined || !['success', 'result_missing', ...failed].includes(row.status) || !api.taskBilling) return;
    const bill = await api.taskBilling(row.taskId).catch(() => null);
    if (!bill?.settled) return;
    if (budget && row.budgetId) await budget.settle(project, row.budgetId, bill.actualPoints);
    row.billedPoints = bill.actualPoints;
  }

  async function status({ project, ids }) {
    return transaction(project, async ({ state, save }) => {
      const rows = select(state, ids);
      for (const row of rows) {
        if (!row.taskId || row.imported || state.source === 'import') continue;
        if (!row.file && !failed.has(row.status)) {
          const result = await api.status(row.taskId);
          row.status = result.status || row.status;
          if (!api.taskBilling) row.actualPoints = result.actualPoints ?? row.actualPoints;
        }
        await refreshBilling(project, row);
      }
      await save(state);
      return rows.map(({ id, taskId, status, billedPoints, actualPoints, imported }) => ({
        id, taskId, status, actualPoints: billedPoints ?? actualPoints,
        billingPending: api.taskBilling && taskId && billedPoints === undefined && !imported && state.source !== 'import' ? true : undefined,
        canDownload: status === 'success', running: active.has(status),
      }));
    });
  }

  async function reconcile({ project, id, providerTaskId }) {
    return transaction(project, async ({ state, save }) => {
      const [row] = select(state, [id]);
      if (row.status !== 'pending_confirmation' || row.taskId) throw new Error('此段落没有待核对的提交。');
      if (state.rows.some(item => item.taskId === providerTaskId)) throw new Error('该平台任务已关联其他段落。');
      const result = await api.status(providerTaskId);
      row.taskId = result.id;
      row.status = result.status;
      await refreshBilling(project, row);
      await save(state);
      return { id, taskId: row.taskId, status: row.status };
    });
  }

  async function download({ project, ids }) {
    return transaction(project, async ({ dir, state, save }) => {
      const rows = select(state, ids);
      await mkdir(join(dir, 'gen'), { recursive: true });
      for (const row of rows) {
        if (!row.taskId) throw new Error(`${row.id} 没有可查询的任务 ID。`);
        if (row.file) continue;
        const result = await api.status(row.taskId);
        if (result.status !== 'success') throw new Error(`${row.id} 尚未生成成功。`);
        // The original assembler expects this historical filename prefix.
        const filename = `gen/renoise-${row.id}.mp4`;
        const target = join(dir, filename);
        const temporary = `${target}.${randomUUID()}.part`;
        try {
          await downloadFile(api, result.videoUrl, temporary, 500 * 1024 ** 2);
          await probe(temporary);
          await rename(temporary, target);
        } finally {
          await removeTemp(temporary);
        }
        row.file = filename;
        row.status = 'success';
        await refreshBilling(project, row);
        await save(state);
      }
      await writeJson(join(dir, 'ids.json'), Object.fromEntries(state.rows.filter(row => row.file).map(row => [row.id, row.id])));
      return { directory: dir, ready: state.rows.every(row => row.file), files: rows.map(({ id, file }) => ({ id, file })) };
    });
  }

  async function importTakes({ project, segments }) {
    return transaction(project, async ({ dir, state, save }) => {
      const [brief, oldScript, oldIds] = await Promise.all([
        optionalJson(join(dir, 'brief.json'), {}), optionalJson(join(dir, 'script.json'), []), optionalJson(join(dir, 'ids.json'), {}),
      ]);
      if (!segments.length || new Set(segments.map(row => row.id)).size !== segments.length) throw new Error('段落 ID 必须唯一。');
      if (state && state.source !== 'import' && !state.rows.every(row => row.file)) {
        throw new Error('请先下载当前项目的全部已规划口播段，再追加其他生成入口的片段。');
      }
      if (brief.requireSample && !state?.sampleReview?.accepted && segments.length + oldScript.length > 1) throw new Error('先单独导入、质检第一段试拍并取得确认。');
      const assetDir = join(await realpath(dir), 'assets');
      const rows = [];
      for (const { source, confirmReuse, ...row } of segments) {
        if (!/^[A-Za-z][A-Za-z0-9_-]{0,19}$/.test(row.id) || Object.hasOwn(oldIds, row.id)) throw new Error('导入的段落 ID 已存在或格式无效。');
        const path = await realpath(resolve(dir, source));
        const generatedAsset = /^[0-9a-f-]{36}[/\\]result-[0-9]+\.mp4$/.test(relative(assetDir, path));
        const authorizedLocal = allowLocalImport && confirmReuse === true && /\.mp4$/i.test(path);
        if (!generatedAsset && !authorizedLocal) throw new Error('请导入项目内已下载的 LikeAdmin 素材，或确认复用已授权的本机 MP4。');
        const media = await probe(path);
        if (brief.requireSample && Number(media.format.duration) > 15.5) throw new Error(`${row.id} 超过单段 15 秒。`);
        rows.push({ ...row, path });
      }
      await mkdir(join(dir, 'gen'), { recursive: true });
      const next = state ?? { source: 'import', rows: [], segments: [] };
      for (const { path, ...row } of rows) {
        const file = `gen/renoise-${row.id}.mp4`;
        await copyFile(path, join(dir, file));
        next.rows.push({ id: row.id, taskId: row.id, file, status: 'success', imported: true });
        if (next.source === 'import') next.segments.push(row);
        oldIds[row.id] = row.id;
      }
      await writeJson(join(dir, 'script.json'), [...oldScript, ...rows.map(({ path, ...row }) => row)]);
      await writeJson(join(dir, 'ids.json'), oldIds);
      await save(next);
      return { ids: rows.map(row => row.id) };
    });
  }

  async function sampleReview({ project, accepted, note }) {
    return transaction(project, async ({ dir, state, save }) => {
      const [first] = select(state);
      if (!first.file) throw new Error('请先下载试拍片段。');
      const report = await optionalJson(join(dir, 'qa', first.id, 'report.json'), {});
      if (String(report.taskId) !== first.id || (accepted && report.visualReview !== 'passed') || !report.frames?.length) throw new Error('请先完成试拍回听、抽帧及画面评审。');
      state.sampleReview = { accepted, note, id: first.id, reviewedAt: new Date().toISOString() };
      await save(state);
      return state.sampleReview;
    });
  }

  async function retake({ project, id }) {
    return transaction(project, async ({ dir, state, save }) => {
      const [row] = select(state, [id]);
      if (row.imported || state.source === 'import') throw new Error('导入的片段请在原生成工具重新制作，再导入新作品。');
      if (!row.taskId || !['success', 'failed', 'canceled', 'cancelled'].includes(row.status)) {
        throw new Error('只可重拍已结束且有任务 ID 的段落。');
      }
      row.takes ??= [];
      if (row.file) {
        const source = join(dir, row.file);
        await rename(source, source.replace(/\.mp4$/, `-${row.taskId}.mp4`));
        await removeTemp(join(dir, 'qa', id, 'report.json'));
      }
      row.takes.push({ taskId: row.taskId, status: row.status, actualPoints: row.billedPoints ?? row.actualPoints, quotedPoints: row.points });
      const ids = Object.fromEntries(state.rows.filter(item => item !== row && item.file).map(item => [item.id, item.id]));
      await writeJson(join(dir, 'ids.json'), ids);
      for (const key of ['taskId', 'file', 'actualPoints', 'billedPoints', 'budgetId']) delete row[key];
      row.status = 'unsubmitted';
      if (id === state.rows[0].id) delete state.sampleReview;
      delete state.quoteId;
      await save(state);
      return { id, status: row.status, previousTakes: row.takes };
    });
  }

  return { quote, submit, status, reconcile, download, sampleReview, retake, importTakes };
}

export async function probeMedia(path) {
  const { stdout } = await exec(mediaPaths().ffprobe,
    ['-v', 'error', '-protocol_whitelist', 'file', '-show_streams', '-show_format', '-of', 'json', path],
    { timeout: 30_000, env: mediaEnvironment() });
  const data = JSON.parse(stdout);
  return data;
}

async function probeAudio(path) {
  const data = await probeMedia(path);
  const track = data.streams?.find(item => item.codec_type === 'audio');
  const duration = Number(track?.duration ?? data.format?.duration);
  if (!track || !Number.isFinite(duration) || duration <= 0) throw new Error('无法测得有效的驱动音频时长。');
  return duration;
}

export async function probeVideo(path) {
  const data = await probeMedia(path);
  if (!data.streams?.some(item => item.codec_type === 'video') || !data.streams.some(item => item.codec_type === 'audio') || !(Number(data.format?.duration) > 0)) {
    throw new Error('片段需要有效画面和音轨，才能按参考项目的流程做字幕。');
  }
  return data;
}
