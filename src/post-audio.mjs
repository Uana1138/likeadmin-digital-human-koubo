import { realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { cueTime } from './packaging.mjs';
import { optionalJson, projectDirectory, withLock, writeJson } from './production.mjs';
import { probeMedia } from './workflow.mjs';

export async function projectAsset(directory, file) {
  const base = await realpath(directory);
  const path = await realpath(resolve(base, file));
  const rel = relative(base, path);
  if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) throw new Error('剪辑素材必须位于当前项目目录。');
  return path;
}

export async function saveAudioEdits(workDir, { project, music, autoEffects, effects, repairs }) {
  const dir = projectDirectory(workDir, project);
  const file = join(dir, 'audio-edits.json');
  return withLock(dir, '.lock', async () => {
    const result = await optionalJson(file, {});
    const inputs = [music, ...(effects ?? []).map(item => item.file), ...(repairs ?? []).map(item => item.file)];
    for (const input of new Set(inputs.filter(Boolean))) {
      const resolved = await projectAsset(dir, input);
      if (!(await probeMedia(resolved)).streams.some(stream => stream.codec_type === 'audio')) {
        throw new Error('该本机素材没有音频轨。');
      }
    }
    if (music !== undefined) result.music = music;
    if (autoEffects !== undefined) result.autoEffects = autoEffects;
    if (effects !== undefined) result.effects = effects;
    if (repairs !== undefined) result.repairs = repairs;
    await writeJson(file, result);
    return result;
  });
}

const automatic = {
  TiltLine: 'whoosh.wav', SlamText: 'impact.wav', WordStack: 'impact.wav',
  KeywordStack: 'pop.wav', NumberSpike: 'pop.wav', TypedNameTag: 'click.wav',
  SearchTyping: 'click.wav', CompareWipe: 'whoosh.wav', ChapterCard: 'ding.wav',
  EvidenceCard: 'pop.wav', CalloutPill: 'pop.wav', ZoomFocus: 'whoosh.wav',
};

export async function prepareAudio({ directory, brief, config, pack, timeline, preset, skipAutoEffects = false }) {
  const musicFile = Object.hasOwn(config, 'music') ? config.music : brief.music;
  const music = musicFile ? await projectAsset(directory, musicFile) : undefined;
  const effects = [];
  if (config.autoEffects !== false && !skipAutoEffects) {
    const names = Object.values(automatic);
    const available = new Map();
    await Promise.all([...new Set(names)].map(async name => {
      const path = await projectAsset(directory, join('sfx', name)).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (path) available.set(name, path);
    }));
    const cues = pack.flatMap(item => {
      const file = available.get(automatic[item.use]);
      const at = item.at ?? item.items?.[0]?.at ?? item.words?.[0]?.at;
      return file && Number.isFinite(at) ? [{ at, file, gain: -13 }] : [];
    }).sort((a, b) => a.at - b.at);
    const interval = 60 / (preset?.sfx_per_min?.[1] ?? 6);
    for (const cue of cues) {
      if (!effects.length || cue.at - effects.at(-1).at >= interval) effects.push(cue);
    }
  }
  for (const cue of config.effects ?? []) {
    effects.push({ file: await projectAsset(directory, cue.file), at: cueTime(cue.at, timeline),
      gain: Math.min(0, Math.max(-48, cue.gain ?? -12)) });
  }
  const repairs = [];
  for (const repair of config.repairs ?? []) {
    const segment = timeline.segs.find(item => item.id === repair.id);
    if (!segment) throw new Error('声音修补引用了不存在的片段 ' + repair.id);
    const from = repair.from;
    const to = repair.to;
    if (to <= from || to - from < .08 || to > segment.end - segment.start + .005) {
      throw new Error('声音修补范围应位于单个片段内，且不少于 0.08 秒。');
    }
    if (repair.sourceTo <= repair.sourceFrom) throw new Error('替换音频的结束时间必须晚于开始时间。');
    const start = segment.start + from;
    const end = Math.min(segment.end, segment.start + to);
    repairs.push({ file: await projectAsset(directory, repair.file), id: repair.id, start, end,
      sourceFrom: repair.sourceFrom, sourceTo: repair.sourceTo });
  }
  repairs.sort((a, b) => a.start - b.start);
  if (repairs.some((repair, index) => index && repair.start < repairs[index - 1].end - .001)) throw new Error('声音修补范围不能重叠。');
  return { music, effects: effects.filter(cue => cue.at >= 0 && cue.at < timeline.total), repairs };
}

export function mixArguments({ voice, music, effects, duration, preset = {}, output }) {
  const direct = ['-v', 'error', '-i', voice];
  const target = preset.loudness ?? -16;
  const loudnorm = 'loudnorm=I=' + target + ':TP=-1.5:LRA=11';
  const filters = [];
  const inputs = ['[voice]'];
  let source = 1;
  const limit = duration.toFixed(5);
  if (music) {
    direct.push('-stream_loop', '-1', '-protocol_whitelist', 'file,pipe', '-i', music);
    filters.push('[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[voice][key]');
    filters.push('[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=' + limit +
      ',volume=' + (preset.duck_db ?? -18) + 'dB[bed]');
    filters.push('[bed][key]sidechaincompress=threshold=0.018:ratio=8:attack=25:release=260:makeup=1[ducked]');
    inputs.push('[ducked]');
    source++;
  } else if (effects.length) {
    filters.push('[0:a]aresample=48000,aformat=channel_layouts=stereo[voice]');
  }
  for (const effect of effects) {
    direct.push('-protocol_whitelist', 'file,pipe', '-i', effect.file);
    const label = 'fx' + source;
    filters.push('[' + source + ':a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=4,volume=' +
      effect.gain + 'dB,adelay=' + Math.round(effect.at * 1000) + ':all=1[' + label + ']');
    inputs.push('[' + label + ']');
    source++;
  }
  if (music || effects.length) {
    filters.push(inputs.join('') + 'amix=inputs=' + inputs.length + ':duration=first:normalize=0,' + loudnorm + '[mixed]');
    direct.push('-filter_complex', filters.join(';'), '-map', '[mixed]');
  } else {
    direct.push('-af', loudnorm);
  }
  return [...direct, '-vn', '-c:a', 'pcm_s16le', '-ar', '48000', output];
}
