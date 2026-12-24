import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, copyFile, cp, mkdir, realpath, symlink, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { probeMedia, probeVideo } from '../src/workflow.mjs';
import { localEnvironment, root } from '../src/runtime.mjs';
import { mediaEnvironment, mediaPaths } from '../src/media-tools.mjs';
import { dimensions, nativeRatio, optionalJson, readJson, styles } from '../src/production.mjs';
import { compilePackaging } from '../src/packaging.mjs';
import { mixArguments, prepareAudio, projectAsset } from '../src/post-audio.mjs';

localEnvironment();
const [projectArg, ...flags] = process.argv.slice(2);
const reuse = flags[0] === '--reuse';
const options = reuse ? flags.slice(1) : flags;
const customTitle = options[0] === '--cover-title' && options[1];
if (!projectArg || (options.length && (!customTitle || customTitle.length > 16 || options.length !== 2))) {
  throw new Error('用法：node scripts/render.mjs <项目目录> [--reuse] [--cover-title 标题]');
}
const project = await realpath(resolve(projectArg));
const skill = join(root, 'skills/digital-human-koubo');
const templateRoot = join(skill, 'templates');
const modules = join(templateRoot, 'huazi-916/node_modules');
const { python, ffmpeg, chrome } = mediaPaths();
const job = join(project, 'renders', new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID().slice(0, 8));
const env = mediaEnvironment();
const run = (bin, args, cwd = project) => new Promise((done, reject) => {
  const child = spawn(bin, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] });
  child.on('error', reject);
  child.on('close', (code, signal) => code === 0 ? done() : reject(new Error(`${bin} 退出（${code ?? signal}）`)));
});
const original = (name, args) => run(python, [join(skill, 'scripts', name), ...args]);
const json = (file, data) => writeFile(join(job, file), JSON.stringify(data, null, 2));
const clipId = /^[A-Za-z][A-Za-z0-9_-]{0,19}$/;

const localAsset = file => projectAsset(project, file);

await access(join(modules, '@remotion/cli/remotion-cli.js')).catch(() => { throw new Error('请先安装 Remotion 模板依赖。'); });
const script = await readJson(join(project, 'script.json'));
const ids = await readJson(join(project, 'ids.json'));
const brief = await optionalJson(join(project, 'brief.json'), {});
const style = brief.style ?? 'B';
if (!Array.isArray(script) || !script.length || script.some(row => !clipId.test(row.id) || !/^[A-Za-z0-9_-]{1,96}$/.test(ids[row.id] ?? ''))) {
  throw new Error('请先下载 script.json 中的每段口播素材。');
}
if (!Object.hasOwn(styles, style)) throw new Error('未知剪辑风格。');
const native = nativeRatio(style);
const ratios = [...new Set(brief.ratios ?? [native])];
if (!ratios.length || ratios.some(ratio => !Object.hasOwn(dimensions, ratio))) throw new Error('画幅可选 16:9、9:16、3:4。');
const template = join(templateRoot, { A: 'lin-169', B: 'huazi-916', C: 'reference/launch-169', D: 'reference/tutorial-169', E: 'reference/multihost-169' }[style]);
const composition = { A: 'Lin', B: 'Huazi', C: 'Launch', D: 'Tutorial', E: 'HostRelay' }[style];

if (!reuse) {
  const raw = await probeVideo(join(project, `gen/renoise-${ids[script[0].id]}.mp4`));
  const { width, height } = raw.streams.find(track => track.codec_type === 'video');
  const size = `${width - width % 2}x${height - height % 2}`;
  const args = ['script.json', 'ids.json', '--size', size, '--out', 'joined_normalized.mp4'];
  await original('assemble.py', args);
  if (script.length > 1) {
    const families = new Map();
    for (const row of script) {
      const speaker = row.host ?? '';
      if (!families.has(speaker)) families.set(speaker, []);
      families.get(speaker).push(`cut/${row.id}.mp4`);
    }
    const voiceDir = join(job, 'matched-audio');
    await mkdir(voiceDir, { recursive: true });
    for (const [speaker, clips] of families) {
      await original('voicefx/unify.py', [voiceDir, ...(speaker === 'scene' ? ['--scene'] : []), ...clips]);
    }
    await original('assemble.py', [...args, '--rejoin', '--voice-dir', voiceDir]);
  }
}
const joined = join(project, 'cut/joined.mp4');
const media = await probeVideo(joined);
const duration = Number(media.format.duration);
await mkdir(job, { recursive: true });
await cp(template, job, { recursive: true, filter: src => basename(src) !== 'node_modules' });
await mkdir(join(job, 'public'), { recursive: true });
await symlink(modules, join(job, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
await copyFile(joined, join(job, 'public/main.mp4'));
await original('align.py', ['script.json', '--out', join(job, 'src/tl.json')]);
const tl = await readJson(join(job, 'src/tl.json'));
const title = brief.title ?? '数字人口播';
const disclosure = '内容由 AI 数字人演绎';
const edit = await optionalJson(join(project, 'edit.json'), {
  preset: brief.preset ?? '标准', badge: disclosure,
  title: { left: title.slice(0, 8), right: script[0].t.slice(0, 14) }, keys: [], chapters: [],
});
const roles = await optionalJson(join(project, 'roles.json'), {});
const scenes = script.map((row, index) => {
  const timing = tl.segs[index];
  if (row.id !== timing?.id) throw new Error('文稿与字幕段落不匹配。');
  const role = Object.hasOwn(roles, row.host) ? roles[row.host] : undefined;
  return { id: row.id, a: timing.start, b: timing.end, heading: row.heading || row.t.slice(0, 38),
    bullets: row.bullets ?? [], host: row.host ?? '', label: role?.name || row.host || '', language: row.lang_code || '',
    translation: row.translation || '', demo: row.demo || '', shot: row.shot || '', asset: '' };
});
const presets = await readJson(join(skill, 'references', 'packaging-presets.json'));
const saved = await optionalJson(join(project, 'packaging.json'), null);
const pack = await stagePackAssets(compilePackaging({ preset: presets[style].default_overlays, timeline: tl, title, scenes, edit, saved }));
const config = await optionalJson(join(project, 'audio-edits.json'), {});
const legacySounds = style === 'B' && edit.soundEffects === true;
const audio = await prepareAudio({ directory: project, brief, config, pack, timeline: tl, preset: presets[style].sound, skipAutoEffects: legacySounds });
let voice = join(project, 'cut/joined.mov');
if (audio.repairs.length) {
  const patch = join(job, 'audio-repairs.json');
  const repaired = join(job, 'repaired-voice.wav');
  await json('audio-repairs.json', audio.repairs);
  await original('repair_audio.py', [voice, patch, repaired]);
  voice = repaired;
}
const voiceMix = join(job, 'public/voice.wav');
await run(ffmpeg, mixArguments({ voice, ...audio, preset: presets[style].sound, duration, output: voiceMix }));

if (style === 'B') {
  const effects = legacySounds && await localAsset('sfx').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (effects) await cp(effects, join(job, 'public/sfx'), { recursive: true });
  edit.soundEffects = Boolean(effects);
  if (brief.preset) edit.preset = brief.preset;
  edit.pack = pack;
  edit.showcase ??= [];
  edit.chapters ??= [];
  for (const [index, row] of script.entries()) {
    const { start, end } = tl.segs[index];
    if (row.heading && index < 9) edit.chapters.push({ at: start, t: row.heading });
    if (row.asset) {
      const src = await stageAsset(row.asset, index, end - start);
      edit.showcase.push({ from: start, to: end, note: '示意画面', items: [{ src, fit: 'contain' }] });
    }
  }
  await json('src/edit.json', edit);
  await original('check_edit.py', [join(job, 'src')]);
} else {
  const cuesPath = join(job, 'src/cues.json');
  await original('lin_subs.py', ['script.json', '--tl', join(job, 'src/tl.json'), '--out', cuesPath]);
  const { subs } = await readJson(cuesPath);
  for (const [index, row] of script.entries()) {
    const scene = scenes[index];
    if (row.asset) scene.asset = await stageAsset(row.asset, index, scene.b - scene.a);
  }
  if (style === 'A') {
    if (pack.length) {
      const kit = join(templateRoot, 'packaging', 'src', 'kit');
      await cp(kit, join(job, 'src/kit'), { recursive: true });
      await copyFile(join(root, 'scripts/lin-root.tsx'), join(job, 'src/Root.tsx'));
      await json('src/pack.json', pack);
    }
    const generated = scenes.map((row, i) => row.asset?.endsWith('.mp4') ? {
      type: 'broll', fit: 'contain', a: row.a, b: row.b, clip: row.asset.split('/').at(-1).replace(/\.mp4$/, ''), clipLen: row.b - row.a,
      pip: 'none', card: [title, row.heading], cardAt: row.a + .15,
    } : script[i].heading || row.bullets.length ? {
      type: 'board', a: row.a, b: row.b, pip: 'none', tag: title, title: row.heading,
      items: row.bullets, itemsAt: row.bullets.map((_, index) => row.a + index * .35),
    } : { type: 'host', a: row.a, b: row.b });
    const manual = await optionalJson(join(project, 'plan.json'), null);
    if (manual) {
      await original('lin_scenes.py', ['plan.json', '--tl', join(job, 'src/tl.json'), '--out', join(job, 'src/scenes.json')]);
      const prepared = await readJson(join(job, 'src/scenes.json'));
      await json('src/scenes.json', { ...prepared, config: { ...prepared.config, audio: 'voice.wav' } });
      for (const name of ['broll', 'stickers', 'cutouts', 'cut']) {
        const source = await localAsset(name).catch(error => { if (error.code !== 'ENOENT') throw error; });
        if (source) await cp(source, join(job, 'public', name), {
          recursive: true, filter: name === 'cut' ? src => src === source || /\.(webm|mov)$/.test(src) && !basename(src).startsWith('joined') : undefined,
        });
      }
    } else await json('src/scenes.json', { total: tl.total, config: { audio: 'voice.wav' }, scenes: generated });
  } else {
    await copyFile(join(root, 'scripts/production-layout.tsx'), join(job, 'src/production-layout.tsx'));
    await copyFile(join(root, 'scripts/production-root.tsx'), join(job, 'src/Root.tsx'));
    const speakers = [];
    if (style === 'E') {
      for (const scene of scenes) {
        if (!scene.host || speakers.some(speaker => speaker.id === scene.host)) continue;
        const picture = `speaker-${speakers.length + 1}.jpg`;
        const at = scene.a + Math.min(.7, (scene.b - scene.a) / 2);
        await run(ffmpeg, ['-v', 'error', '-ss', at.toFixed(3), '-i', joined,
          '-frames:v', '1', '-vf', 'scale=960:-2', join(job, 'public', picture)]);
        speakers.push({ id: scene.host, name: scene.label, picture });
      }
    }
    await json('src/production.json', { title, style, composition, total: tl.total, scenes, speakers, cues: subs, pack, disclosure });
  }
}

async function stagePackAssets(items) {
  const staged = new Map();
  async function visit(value, key = '') {
    if (Array.isArray(value)) return Promise.all(value.map(entry => visit(entry, key)));
    if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value)
      .map(async ([name, entry]) => [name, await visit(entry, name)])));
    if (!['src', 'a', 'b', 'cutout', 'sound'].includes(key) || typeof value !== 'string' ||
      !/\.(?:jpg|jpeg|png|webp|mp4|webm|mov|wav|mp3)$/i.test(value)) return value;
    if (!staged.has(value)) {
      const name = `pack-${staged.size + 1}${extname(value).toLowerCase()}`;
      staged.set(value, (async () => {
        const source = await localAsset(value).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
        if (!source) return value;
        await copyFile(source, join(job, 'public', name));
        return name;
      })());
    }
    return staged.get(value);
  }
  return visit(items);
}

async function stageAsset(file, index, seconds) {
  const source = await localAsset(file);
  const ext = extname(source).toLowerCase();
  const folder = style === 'A' ? 'broll' : 'media';
  await mkdir(join(job, 'public', folder), { recursive: true });
  if (style !== 'A' && ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    const dest = `${folder}/segment-${index}${ext}`;
    await copyFile(source, join(job, 'public', dest));
    return dest;
  }
  const dest = `${folder}/segment-${index}.mp4`;
  const input = ['-v', 'error', ...(['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ['-loop', '1'] : ['-stream_loop', '-1']), '-i', source];
  await run(ffmpeg, [...input, '-an', '-t', String(seconds + .15), '-vf', 'scale=1280:-2,fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', join(job, 'public', dest)]);
  return dest;
}

const clean = join(job, '无封面.mp4');
const templateAudio = style === 'B' && (edit.soundEffects || edit.music || (edit.voice && edit.voice !== 'voice.wav'));
const pictureEdit = templateAudio ? clean : join(job, '画面.mp4');
const cliArgs = [join(modules, '@remotion/cli/remotion-cli.js'), 'render', 'src/index.ts', composition, pictureEdit, '--concurrency=2'];
if (!templateAudio) cliArgs.push('--muted');
if (chrome) cliArgs.push('--browser-executable=' + chrome);
await run(process.execPath, cliArgs, job);
if (!templateAudio) {
  await run(ffmpeg, ['-v', 'error', '-i', pictureEdit, '-i', voiceMix,
    '-map', '0:v:0', '-map', '1:a:0', '-af', 'apad', '-shortest', '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', clean]);
}


const cover = await optionalJson(join(project, 'cover.json'), { title: title.slice(0, 16), sub: script[0].t.slice(0, 20) });
const host = { video: 'public/main.mp4', range: [0, Math.min(duration, Math.max(scenes[0].b, 2), 12)] };
if (typeof cover.host?.t === 'number' && Number.isFinite(cover.host.t)) host.t = Math.max(0, Math.min(duration - 0.1, cover.host.t));
const referenceProps = [];
for (const [index, prop] of (cover.props ?? []).slice(0, 2).entries()) {
  if (typeof prop.image !== 'string') continue;
  const source = await localAsset(prop.image);
  const filename = `cover-prop-${index}${extname(source) || '.jpg'}`;
  await copyFile(source, join(job, filename));
  referenceProps.push({ ...prop, image: filename });
}
await json('cover.json', { ...cover, title: customTitle || cover.title || title.slice(0, 16), ratios, out_dir: 'cover', host, props: referenceProps });
await original('make_cover.py', [join(job, 'cover.json')]);
const coverSelection = await optionalJson(join(job, 'cover', 'selection.json'), null);
const outputs = [];
for (const ratio of ratios) {
  const [width, height] = dimensions[ratio];
  const label = ratio.replace(':', 'x');
  let input = clean;
  if (ratio !== native) {
    input = join(job, `画幅-${label}.mp4`);
    await run(ffmpeg, ['-v', 'error', '-i', clean, '-vf',
      `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x10131a,setsar=1`,
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-c:a', 'copy', input]);
  }
  const coverFile = join(job, `cover/cover_${label}.jpg`);
  const final = join(job, ratios.length === 1 ? '成片.mp4' : `成片-${label}.mp4`);
  await original('cover_first.py', [input, coverFile, final, ...(templateAudio ? [] : ['--audio', voiceMix])]);
  const { streams, format } = await probeVideo(final);
  const video = streams.find(track => track.codec_type === 'video');
  const audio = streams.find(track => track.codec_type === 'audio');
  const coverMedia = await probeMedia(coverFile);
  if (video.width !== width || video.height !== height || coverMedia.streams[0].width !== width || coverMedia.streams[0].height !== height) {
    throw new Error(`成片或封面尺寸与 ${ratio} 不符。`);
  }
  outputs.push({ ratio, video: final, cover: coverFile, seconds: Number(format.duration), width, height,
    audioVideoGap: Math.abs(Number(video.duration) - Number(audio.duration)) });
}
const transitions = [];
for (const [index, row] of tl.segs.slice(1).entries()) {
  const frame = join(job, `过渡-${row.id}.jpg`);
  const at = Math.max(0, Math.min(duration - .1, tl.segs[index].end + .14));
  await run(ffmpeg, ['-v', 'error', '-ss', at.toFixed(3), '-i', clean, '-frames:v', '1', '-vf', 'scale=720:-2', frame]);
  transitions.push({ id: row.id, at, frame });
}
const audioMix = { ducking: Boolean(audio.music), effects: audio.effects.length, loudnessTarget: presets[style].sound.loudness };
const repairs = audio.repairs.map(({ id, start, end }) => ({ id, start, end }));
const delivery = { style, composition, outputs, transitions, coverSelection, audioMix, repairs };
await json('delivery.json', delivery);
process.stdout.write(`${JSON.stringify({ ...outputs[0], ...delivery })}\n`);
