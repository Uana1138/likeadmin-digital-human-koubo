import { randomUUID } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, isAbsolute, join } from 'node:path';
import { projectDirectory, withLock } from './production.mjs';
import { downloadFile, probeMedia } from './workflow.mjs';
import { httpsMedia } from './likeadmin.mjs';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const allowedFormats = new Set(['.wav', '.mp3', '.ogg', '.flac']);
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const missing = error => error.code === 'ENOENT';

async function inspectAudio(file) {
  if (!isAbsolute(file) || !allowedFormats.has(extname(file).toLowerCase())) {
    throw new Error('请选择本机 WAV、MP3、OGG 或 FLAC 录音的绝对路径。');
  }
  const value = await stat(file).catch(() => null);
  if (!value?.isFile() || value.size < 1 || value.size > 64 * 1024 ** 2) {
    throw new Error('录音无法读取，或超过本机上传的 64 MiB 上限。');
  }
  return { size: value.size, mtimeMs: value.mtimeMs };
}

export function makeVoiceWorkflow({ api, workDir, persona, budget }) {
  const dir = join(workDir, '.voice-jobs');
  const active = new Set();

  async function price(action, input) {
    const rate = await api.voicePricing(action);
    const characters = action === 'tts' ? Array.from(input.text).length : undefined;
    const points = action === 'clone' ? rate.points : Math.ceil(characters * rate.points * 100 / rate.units) / 100;
    return { points, characters, unit: rate.unit };
  }

  async function quote(args, project) {
    let input;
    let file;
    if (args.action === 'clone') {
      if (Boolean(args.audioUrl) === Boolean(args.audioFile)) throw new Error('克隆音色时请选择一个录音链接或一个本机录音文件。');
      if (args.audioFile) file = { path: args.audioFile, ...await inspectAudio(args.audioFile) };
      input = { title: args.title, visibility: 'private' };
      if (args.audioUrl) input.audio_url = httpsMedia(args.audioUrl).href;
    } else {
      const profile = await persona?.() ?? {};
      const referenceId = args.voiceId ?? (args.useDefaultVoice ? undefined : profile.voiceId);
      if (!referenceId && !args.useDefaultVoice) throw new Error('请选择已有音色 ID，或明确选择平台默认音色。');
      if (referenceId && !/^[A-Za-z0-9_-]{1,128}$/.test(referenceId)) throw new Error('音色 ID 格式不正确。');
      input = { text: args.text, format: 'mp3', ...(referenceId ? { reference_id: referenceId } : {}),
        ...(args.prosody && Object.keys(args.prosody).length ? { prosody: args.prosody } : {}) };
    }
    const estimate = await price(args.action, input);
    const quoteId = randomUUID();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, quoteId + '.json'), JSON.stringify({ action: args.action, project, input, file, estimate, createdAt: Date.now() }), { mode: 0o600, flag: 'wx' });
    return { quoteId, project, action: args.action, ...estimate, voiceId: input.reference_id };
  }

  async function execute({ quoteId, maxPoints }) {
    if (!uuid.test(quoteId)) throw new Error('语音报价 ID 不正确。');
    const quoteFile = join(dir, quoteId + '.json');
    const receipt = join(dir, quoteId + '.receipt.json');
    if (active.has(quoteId)) throw new Error('同一个语音请求正在提交。');
    active.add(quoteId);
    try {
      const prior = await readJson(receipt).catch(error => { if (!missing(error)) throw error; });
      if (prior?.result) return prior.result;
      if (prior) throw new Error('上次语音请求的受理状态未确认，请先在算力超市核对。');
      const quote = await readJson(quoteFile).catch(error => {
        if (!missing(error)) throw error;
        throw new Error('请先获取语音报价。');
      });
      if (Date.now() - quote.createdAt > 15 * 60_000) throw new Error('语音报价已过期，请重新报价。');
      const latest = await price(quote.action, quote.input);
      if (!Number.isFinite(maxPoints) || quote.estimate.points > maxPoints || latest.points > Math.min(maxPoints, quote.estimate.points)) {
        throw new Error('语音现价高于已确认报价。');
      }

      let body = quote.input;
      if (quote.file) {
        const checked = await inspectAudio(quote.file.path);
        if (checked.size !== quote.file.size || checked.mtimeMs !== quote.file.mtimeMs) throw new Error('录音文件已变更，请重新报价。');
        body = new FormData();
        for (const [key, value] of Object.entries(quote.input)) body.append(key, value);
        const mimes = { '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.flac': 'audio/flac' };
        body.append('voices', await openAsBlob(quote.file.path, { type: mimes[extname(quote.file.path).toLowerCase()] }), basename(quote.file.path));
      }
      const budgetId = 'voice:' + quoteId;
      if (budget && quote.project) await budget.reserve(quote.project, [{ id: budgetId, points: latest.points }]);
      await writeFile(receipt, JSON.stringify({ status: 'pending_confirmation' }), { flag: 'wx', mode: 0o600 }).catch(error => {
        if (error.code !== 'EEXIST') throw error;
        throw new Error('这个报价已提交过，请先查原请求。');
      });
      const result = await api.voiceSubmit(quote.action, body);
      if (budget && quote.project) await budget.settle(quote.project, budgetId, Number(result.actualPoints ?? NaN));
      const temporary = receipt + '.' + randomUUID();
      await writeFile(temporary, JSON.stringify({ status: 'completed', result }), { mode: 0o600, flag: 'wx' });
      await rename(temporary, receipt);
      return result;
    } finally {
      active.delete(quoteId);
    }
  }

  async function download({ project, quoteId }) {
    if (!uuid.test(quoteId)) throw new Error('语音报价 ID 不正确。');
    const quote = await readJson(join(dir, quoteId + '.json')).catch(error => { if (!missing(error)) throw error; });
    if (quote?.project !== project || quote?.action !== 'tts') throw new Error('该配音不属于当前项目。');
    const directory = join(projectDirectory(workDir, project), 'assets', 'voice');
    const filename = quoteId + '.mp3';
    const target = join(directory, filename);
    return withLock(directory, filename + '.lock', async () => {
      const existing = await stat(target).catch(error => { if (!missing(error)) throw error; });
      if (!existing?.isFile()) {
        const receipt = await readJson(join(dir, quoteId + '.receipt.json')).catch(error => { if (!missing(error)) throw error; });
        if (!receipt?.result?.audioUrl) throw new Error('该配音尚未合成。');
        const temporary = target + '.' + randomUUID();
        try {
          await downloadFile(api, receipt.result.audioUrl, temporary, 64 * 1024 ** 2);
          const { streams } = await probeMedia(temporary);
          if (!streams.some(stream => stream.codec_type === 'audio')) throw new Error('合成结果没有音频轨。');
          await rename(temporary, target);
        } finally {
          await rm(temporary, { force: true });
        }
      }
      return { file: target, relativePath: ['assets', 'voice', filename].join('/') };
    });
  }

  return { quote, execute, download };
}
