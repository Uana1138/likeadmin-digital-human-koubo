import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, copyFile, cp, mkdir, realpath, symlink, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { probeMedia, probeVideo } from '../src/workflow.mjs';
import { localEnvironment, root } from '../src/runtime.mjs';
import { mediaEnvironment, mediaPaths } from '../src/media-tools.mjs';
import { dimensions, nativeRatio, optionalJson, readJson, styles, writeJson } from '../src/production.mjs';
import { compilePackaging } from '../src/packaging.mjs';
import { cueInScene, linScene, matchEditSections, orderRelay, styleOverlays } from '../src/editing.mjs';
import { timedDemo } from '../src/advanced-editing.mjs';
import { groupChapters, timelineChapters, timelineMontage } from '../src/long-form.mjs';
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
const imageFile = /\.(?:jpg|jpeg|png|webp)$/i;
const stagedFiles = new Set(['main.mp4']);

const localAsset = file => projectAsset(project, file);

await access(join(modules, '@remotion/cli/remotion-cli.js')).catch(() => { throw new Error('请先安装 Remotion 模板依赖。'); });
const originalScript = await readJson(join(project, 'script.json'));
const ids = await readJson(join(project, 'ids.json'));
const brief = await optionalJson(join(project, 'brief.json'), {});
const roles = await optionalJson(join(project, 'roles.json'), {});
const style = brief.style ?? 'B';
if (!Array.isArray(originalScript) || !originalScript.length || originalScript.some(row => !clipId.test(row.id) || !/^[A-Za-z0-9_-]{1,96}$/.test(ids[row.id] ?? ''))) {
  throw new Error('请先下载 script.json 中的每段口播素材。');
}
if (!Object.hasOwn(styles, style)) throw new Error('未知剪辑风格。');
const native = nativeRatio(style);
const ratios = [...new Set(brief.ratios ?? [native])];
if (!ratios.length || ratios.some(ratio => !Object.hasOwn(dimensions, ratio))) throw new Error('画幅可选 16:9、9:16、3:4。');
const template = join(templateRoot, { A: 'lin-169', B: 'huazi-916', C: 'reference/launch-169', D: 'reference/tutorial-169', E: 'reference/multihost-169' }[style]);
const composition = { A: 'Lin', B: 'Huazi', C: 'Launch', D: 'Tutorial', E: 'HostRelay' }[style];

const plan = await optionalJson(join(project, 'editing.json'), {});
const script = orderRelay(plan, style, originalScript);
const chapterGroups = groupChapters(plan.style === style ? plan.chapters : undefined, script);
const order = script.map(row => row.id);
const reorder = script.some((row, i) => row.id !== originalScript[i].id);
let scriptFile = 'script.json';
if (reorder) {
  await mkdir(job, { recursive: true });
  scriptFile = join(job, 'ordered-script.json');
  await json('ordered-script.json', script);
}
const cachedOrderFile = join(project, 'cut', 'assembly-order.json');
const cachedOrder = await optionalJson(cachedOrderFile, null);
const orderChanged = cachedOrder ? JSON.stringify(cachedOrder) !== JSON.stringify(order) : reorder;
if (!reuse || orderChanged) {
  const raw = await probeVideo(join(project, `gen/renoise-${ids[originalScript[0].id]}.mp4`));
  const { width, height } = raw.streams.find(track => track.codec_type === 'video');
  const size = `${width - width % 2}x${height - height % 2}`;
  const args = [scriptFile, 'ids.json', '--size', size, '--out', 'joined_normalized.mp4'];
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
      const sceneAudio = speaker === 'scene' || (Object.hasOwn(roles, speaker) && roles[speaker]?.kind === 'animal');
      await original('voicefx/unify.py', [voiceDir, ...(sceneAudio ? ['--scene'] : []), ...clips]);
    }
    await original('assemble.py', [...args, '--rejoin', '--voice-dir', voiceDir]);
  }
  await writeJson(cachedOrderFile, order);
}
const joined = join(project, 'cut/joined.mp4');
const media = await probeVideo(joined);
const duration = Number(media.format.duration);
await mkdir(job, { recursive: true });
await cp(template, job, { recursive: true, filter: src => basename(src) !== 'node_modules' });
await mkdir(join(job, 'public'), { recursive: true });
await symlink(modules, join(job, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
await copyFile(joined, join(job, 'public/main.mp4'));
await original('align.py', [scriptFile, '--out', join(job, 'src/tl.json')]);
const tl = await readJson(join(job, 'src/tl.json'));
const sourceTimes = new Map(tl.segs.map(row => [row.id, row]));
const title = brief.title ?? '数字人口播';
const disclosure = '内容由 AI 数字人演绎';
const userEdit = await optionalJson(join(project, 'edit.json'), null);
const edit = userEdit ?? {
  preset: brief.preset ?? '标准', badge: disclosure,
  title: { left: title.slice(0, 8), right: script[0].t.slice(0, 14) }, keys: [], chapters: [],
};
const linPlan = style === 'A' ? await optionalJson(join(project, 'plan.json'), null) : null;
const sections = linPlan ? script : matchEditSections(plan, style, script);
const scenes = [];
for (const [index, row] of sections.entries()) {
  const timing = tl.segs[index];
  if (row.id !== timing?.id) throw new Error('文稿与字幕段落不匹配。');
  const role = Object.hasOwn(roles, row.host) ? roles[row.host] : undefined;
  const { id, t, heading, callout, source, kind, anchor, anchorOccurrence, compareAsset, cutout, cutoutOffset, trend, figures,
    unit, place, preview, focus, route, math, saleBeats, presentation } = row;
  const asset = row.asset ? await stageAsset(row.asset, index, timing.end - timing.start) : '';
  let displayAsset = asset;
  let imageSize;
  if (asset && imageFile.test(row.asset) && (row.kind === 'evidence' || compareAsset || focus)) {
    if (style === 'A') displayAsset = await stageAsset(row.asset, index, 0, true);
    const { streams } = await probeMedia(join(job, 'public', displayAsset));
    const picture = streams.find(stream => stream.codec_type === 'video');
    if (picture) imageSize = { iw: picture.width, ih: picture.height };
  }
  const scene = { id, text: t, a: timing.start, b: timing.end, heading: heading || t.slice(0, 38), hasHeading: Boolean(heading), bullets: row.bullets ?? [],
    host: row.host ?? '', label: role?.name || row.host || '', language: row.lang_code || '', translation: row.translation || '',
    demo: row.demo || '', shot: row.shot || '', asset, displayAsset, imageSize, callout, source, kind, anchor, anchorOccurrence,
    compareAsset, cutout, cutoutOffset, trend, figures, unit, place, preview, focus, route, math, saleBeats, presentation,
    substitutions: row.sub, roleKind: role?.kind };
  if (style === 'D' && anchor) {
    scene.calloutAt = Math.min(timing.end - .38, cueInScene(scene, tl, anchor, timing.start + .35));
  }
  if (style === 'C' || style === 'D') {
    scene.demoSteps = await Promise.all(timedDemo(scene, row.demoSteps, tl).map(async (step, n) => {
      if (step.mode !== 'asset') return step;
      const { videoFrom, ...item } = step;
      const showFor = step.until - step.at;
      const asset = await stageAsset(step.asset, `${index}-demo-${n}`, showFor, true, videoFrom);
      const track = step.focus && (await probeMedia(join(job, 'public', asset))).streams.find(item => item.codec_type === 'video');
      return { ...item, asset, aspect: track ? track.width / track.height : undefined };
    }));
  }
  if (['C', 'D', 'E'].includes(style) && row.montage?.length) {
    scene.montage = timelineMontage(scene, row.montage, sourceTimes, cueInScene(scene, tl, anchor, scene.a));
  }
  scenes.push(scene);
}
const chapters = timelineChapters(chapterGroups, scenes);
const presets = await readJson(join(skill, 'references', 'packaging-presets.json'));
const saved = await optionalJson(join(project, 'packaging.json'), null);
const editorial = linPlan ? [] : styleOverlays({ style, preset: presets[style], scenes, timeline: tl, strength: brief.preset ?? edit.preset });
const pack = await stagePackAssets(compilePackaging({
  preset: presets[style].default_overlays, timeline: tl, title, scenes, edit, saved, editorial, style, chapters,
}));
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
  const useNamedChapters = chapters.length && !edit.chapters.length;
  if (useNamedChapters) edit.chapters = chapters.map(chapter => ({ at: chapter.at, t: chapter.title }));
  if (!userEdit || !Object.hasOwn(userEdit, 'keys')) {
    edit.keys = [...new Set(scenes.flatMap(scene => [scene.anchor, ...scene.bullets]
      .filter(word => word && word.length <= 16 && scene.text.includes(word))))];
  }
  for (const [index, scene] of scenes.entries()) {
    if (!chapters.length && scene.hasHeading && index < 9) edit.chapters.push({ at: scene.a, t: scene.heading });
    if (scene.asset) edit.showcase.push({ from: scene.a, to: scene.b, note: scene.source || '示意画面', items: [{ src: scene.asset, fit: 'contain' }] });
  }
  await json('src/edit.json', edit);
  await original('check_edit.py', [join(job, 'src')]);
} else {
  const cuesPath = join(job, 'src/cues.json');
  await original('lin_subs.py', [scriptFile, '--tl', join(job, 'src/tl.json'), '--out', cuesPath]);
  const { subs } = await readJson(cuesPath);
  if (style === 'A') {
    if (pack.length) {
      const kit = join(templateRoot, 'packaging', 'src', 'kit');
      await cp(kit, join(job, 'src/kit'), { recursive: true });
      await copyFile(join(root, 'scripts/lin-root.tsx'), join(job, 'src/Root.tsx'));
      await json('src/pack.json', pack);
    }
    if (linPlan) {
      await original('lin_scenes.py', ['plan.json', '--tl', join(job, 'src/tl.json'), '--out', join(job, 'src/scenes.json')]);
      const prepared = await readJson(join(job, 'src/scenes.json'));
      await json('src/scenes.json', { ...prepared, config: { ...prepared.config, audio: 'voice.wav' } });
      for (const name of ['broll', 'stickers', 'cutouts', 'cut']) {
        const source = await localAsset(name).catch(error => { if (error.code !== 'ENOENT') throw error; });
        if (source) await cp(source, join(job, 'public', name), {
          recursive: true, filter: name === 'cut' ? src => src === source || /\.(webm|mov)$/.test(src) && !basename(src).startsWith('joined') : undefined,
        });
      }
    } else await json('src/scenes.json', { total: tl.total, config: { audio: 'voice.wav' }, scenes: scenes.map(scene => linScene(scene, title, tl)) });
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
    const visualScenes = scenes.map(({ id, a, b, heading, bullets, host, label, language, translation, asset, demo, shot, kind, place,
      demoSteps, presentation, roleKind, montage }) =>
      ({ id, a, b, heading, bullets, host, label, language, translation, asset, demo, shot, kind, place, demoSteps, presentation, roleKind, montage }));
    await json('src/production.json', { title, style, composition, total: tl.total, scenes: visualScenes, speakers, cues: subs, pack, disclosure });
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
    if (stagedFiles.has(value)) return value;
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

async function stageAsset(file, index, seconds, keepImage = style !== 'A', start = 0) {
  const source = await localAsset(file);
  const ext = extname(source).toLowerCase();
  const folder = keepImage ? 'media' : 'broll';
  await mkdir(join(job, 'public', folder), { recursive: true });
  if (keepImage && imageFile.test(ext)) {
    const dest = `${folder}/segment-${index}${ext}`;
    await copyFile(source, join(job, 'public', dest));
    stagedFiles.add(dest);
    return dest;
  }
  const dest = `${folder}/segment-${index}.mp4`;
  if (start) {
    const { format } = await probeMedia(source);
    if (!(Number(format.duration) > start)) throw new Error('演示起点超过录像时长：' + file);
  }
  const input = ['-v', 'error', '-protocol_whitelist', 'file', ...(imageFile.test(ext) ? ['-loop', '1'] : ['-stream_loop', '-1']),
    ...(start ? ['-ss', String(start)] : []), '-i', source];
  await run(ffmpeg, [...input, '-an', '-t', String(seconds + .15), '-vf', 'scale=1280:-2,fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', join(job, 'public', dest)]);
  stagedFiles.add(dest);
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
const reviewInputs = [];
const coverHold = .5;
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
  await original('cover_first.py', [input, coverFile, final, '--hold', String(coverHold), ...(templateAudio ? [] : ['--audio', voiceMix])]);
  const { streams, format } = await probeVideo(final);
  const video = streams.find(track => track.codec_type === 'video');
  const audio = streams.find(track => track.codec_type === 'audio');
  const coverMedia = await probeMedia(coverFile);
  if (video.width !== width || video.height !== height || coverMedia.streams[0].width !== width || coverMedia.streams[0].height !== height) {
    throw new Error(`成片或封面尺寸与 ${ratio} 不符。`);
  }
  outputs.push({ ratio, video: final, cover: coverFile, seconds: Number(format.duration), width, height,
    audioVideoGap: Math.abs(Number(video.duration) - Number(audio.duration)) });
  reviewInputs.push({ ratio, video: final, picture: input, audio: templateAudio ? input : voiceMix });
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
const editing = { sections: sections.filter((row, index) => row !== script[index]).map(row => row.id),
  components: [...new Set(pack.map(row => row.use))] };
let review;
if (duration >= 90 || chapters.length > 1) {
  const request = join(job, 'review-input.json');
  const report = join(job, 'review.json');
  await json('review-input.json', { duration, coverHold, chapters, exports: reviewInputs,
    scenes: scenes.map(({ id, a, b }) => ({ id, a, b })) });
  try {
    await original('review_delivery.py', [request, report]);
    const result = await readJson(report);
    review = { file: report, status: result.status, checkpoints: result.checks.length, frames: result.frames.length };
  } catch (error) {
    process.stderr.write(`成片复核报告未生成：${error.message}\n`);
    review = { status: 'needs_review', message: '请手动检查长片的开头、中段和结尾。' };
  }
}
const deliveredChapters = chapters.map(chapter => ({ ...chapter,
  at: +(chapter.at + coverHold).toFixed(3), until: +(chapter.until + coverHold).toFixed(3) }));
const delivery = { style, composition, outputs, transitions, coverSelection, audioMix, repairs, editing,
  ...(deliveredChapters.length ? { chapters: deliveredChapters } : {}), ...(review ? { review } : {}) };
await json('delivery.json', delivery);
process.stdout.write(`${JSON.stringify({ ...outputs[0], ...delivery })}\n`);
