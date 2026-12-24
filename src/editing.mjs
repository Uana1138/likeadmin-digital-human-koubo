import { join } from 'node:path';
import { projectAsset } from './post-audio.mjs';
import { nativeRatio, optionalJson, projectDirectory, readJson, withLock, writeJson } from './production.mjs';
import { editorialTime, linMath, salesOverlays } from './advanced-editing.mjs';
import { chapterBatches, groupChapters } from './long-form.mjs';

const image = /\.(?:jpg|jpeg|png|webp)$/i;
const visual = /\.(?:jpg|jpeg|png|webp|mp4|mov|webm)$/i;
const pricePattern = /(?:[¥￥$€£]\s*\d[\d,.]*|\d[\d,.]*\s*(?:万元|元))/u;
const short = (text, length) => [...text].slice(0, length).join('');

export async function saveEditPlan(workDir, { project, sections, order, chapters }) {
  const dir = projectDirectory(workDir, project);
  const file = join(dir, 'editing.json');
  return withLock(dir, '.lock', async () => {
    const [brief, script, previous] = await Promise.all([
      optionalJson(join(dir, 'brief.json'), {}), optionalJson(join(dir, 'script.json'), []), optionalJson(file, {}),
    ]);
    if (!brief.style || !script.length) throw new Error('请先保存风格和定稿分段，再保存逐段剪辑方案。');
    const current = previous.style === brief.style ? previous.sections : [];
    const scriptById = new Map(script.map(row => [row.id, row]));
    if (order && (brief.style !== 'E' || order.length !== script.length || new Set(order).size !== script.length || order.some(id => !scriptById.has(id)))) {
      throw new Error('E 风格的出场顺序必须列出当前文稿的全部段落 ID，每段一次。');
    }
    if (!sections && order === undefined && chapters === undefined) return describePlan(brief.style, previous, script, file);
    const byId = new Map((current ?? []).filter(row => row.spoken === scriptById.get(row.id)?.t).map(row => [row.id, row]));
    const updates = new Map();
    for (const section of sections ?? []) {
      const row = scriptById.get(section.id);
      if (!row || updates.has(section.id)) throw new Error('剪辑方案的段落 ID 必须对应当前文稿且不能重复：' + section.id);
      const updated = { ...byId.get(section.id), ...section, spoken: row.t };
      const resolved = { ...row, ...updated };
      if (updated.anchor && !row.t.toLowerCase().includes(updated.anchor.toLowerCase())) {
        throw new Error(section.id + ' 的卡点应使用该段实际台词中的词。');
      }
      const advanced = [updated.math, updated.saleBeats, updated.demoSteps];
      const matchStyle = [brief.style === 'A', brief.style === 'B', ['C', 'D'].includes(brief.style)];
      if (advanced.some((item, i) => item && !matchStyle[i])) {
        throw new Error('公式和算例用于 A，带货节拍用于 B，分步画面演示用于 C 或 D。');
      }
      const mathCues = updated.math?.mode === 'formula' ? updated.math.terms :
        updated.math ? [...updated.math.parts, updated.math.result, updated.math.note] : [];
      const cues = [...mathCues, ...(updated.saleBeats ?? []), ...(updated.demoSteps ?? [])];
      for (const item of cues) {
        const word = item?.cue?.word;
        if (word && !row.t.toLowerCase().includes(word.toLowerCase())) {
          throw new Error(section.id + ' 的逐项卡点在台词中找不到：' + word);
        }
      }
      if (resolved.compareAsset && (!image.test(resolved.asset || '') || !image.test(resolved.compareAsset))) {
        throw new Error('前后对比需要当前项目内的两张图片。');
      }
      if (updated.asset && !visual.test(updated.asset)) throw new Error('剪辑素材请选择图片或视频文件。');
      if (updated.saleBeats?.some(item => item.kind === 'compare') && !resolved.compareAsset) {
        throw new Error('带货对比节拍需要先提供前后两张图片。');
      }
      const demoAssets = (updated.demoSteps ?? []).filter(step => step.mode === 'asset').map(step => step.asset);
      if (demoAssets.some(path => !visual.test(path))) throw new Error('分步演示请选择本机图片或视频。');
      if (updated.montage) {
        if (!['C', 'D', 'E'].includes(brief.style)) throw new Error('开场和回顾蒙太奇用于 C、D 或 E。');
        if (updated.montage.some(clip => !scriptById.has(clip.segment))) throw new Error('蒙太奇只能引用本项目已有的段落。');
      }
      for (const path of new Set([updated.asset, updated.compareAsset, updated.cutout, ...demoAssets].filter(Boolean))) {
        await projectAsset(dir, path);
      }
      updates.set(section.id, updated);
    }
    for (const [id, entry] of updates) byId.set(id, entry);
    const existingOrder = previous.style === brief.style ? previous.order : undefined;
    const existingChapters = previous.style === brief.style ? previous.chapters : undefined;
    const saved = { style: brief.style, sections: script.flatMap(row => byId.has(row.id) ? [byId.get(row.id)] : []),
      order: order === undefined ? existingOrder : order ?? undefined,
      chapters: chapters === undefined ? existingChapters : chapters ?? undefined };
    groupChapters(saved.chapters, orderRelay(saved, brief.style, script));
    await writeJson(file, saved);
    return describePlan(brief.style, saved, script, file);
  });
}

function describePlan(style, plan, script, file) {
  const ordered = orderRelay(plan, style, script);
  const sections = matchEditSections(plan, style, ordered);
  let chapters = [];
  let chapterIssue;
  try {
    if (plan.style === style) chapters = groupChapters(plan.chapters, ordered);
  } catch (error) { chapterIssue = error.message; }
  return { style, file, sections, order: ordered.map(row => row.id), chapters, batches: chapterBatches(chapters), chapterIssue,
    needsAssets: sections.filter(row => row.assetNeed && !row.asset).map(({ id, assetNeed }) => ({ id, assetNeed })) };
}

export function orderRelay(plan, style, script) {
  if (style !== 'E' || plan?.style !== style || plan.order?.length !== script.length || new Set(plan.order).size !== script.length) return script;
  const byId = new Map(script.map(row => [row.id, row]));
  return plan.order.every(id => byId.has(id)) ? plan.order.map(id => byId.get(id)) : script;
}

export function matchEditSections(plan, style, script) {
  const entries = new Map((plan?.style === style ? plan.sections ?? [] : []).map(section => [section.id, section]));
  return script.map(row => {
    const planned = entries.get(row.id);
    if (planned?.spoken !== row.t) return row;
    const { spoken, ...editorial } = planned;
    return { ...row, ...editorial };
  });
}

export function cueInScene(scene, timeline, word, fallback) {
  return editorialTime(scene, timeline, { word, occurrence: word === scene.anchor ? scene.anchorOccurrence : undefined }, fallback);
}

export function styleOverlays({ style, preset, scenes, timeline, strength }) {
  const overlays = [];
  const vertical = nativeRatio(style) === '9:16';
  const cadence = preset.rhythm.stimulus_every_s;
  let lastEvent = 0;
  for (const [index, scene] of scenes.entries()) {
    const sales = style === 'B' && scene.saleBeats?.length;
    const cutoutFrom = scene.cutout ? scene.a + (scene.cutoutOffset || 0) : scene.a;
    const start = Math.max(scene.a + .16, sales ? scene.a : cutoutFrom, index === 0 && !sales ? 2.1 : 0);
    const clock = word => cueInScene(scene, timeline, word, start);
    const at = Math.max(start, Math.min(clock(scene.anchor), scene.b - .65));
    if (at + .48 >= scene.b) continue;
    const until = Math.min(scene.b, at + 2.6);
    const cue = { at, until };
    const heading = short(scene.heading, 18);
    const price = scene.text.match(pricePattern)?.[0];
    const points = scene.bullets.slice(0, 4);
    let item;
    if (sales) {
      const beats = salesOverlays(scene, timeline, start, strength);
      overlays.push(...beats);
      lastEvent = beats.at(-1)?.at ?? lastEvent;
    } else if (scene.math || scene.demoSteps?.length) {
      // The native formula or step sequence owns the demonstration area.
      item = undefined;
    } else if (scene.cutout) {
      item = { use: 'TextBehind', src: 'main.mp4', cutout: scene.cutout, ...cue,
        cutoutFrom, lines: [{ t: short(scene.anchor || heading, 12) }] };
    } else if (scene.compareAsset && scene.displayAsset) {
      item = { use: 'CompareWipe', ...cue, a: scene.displayAsset, b: scene.compareAsset,
        ...(vertical ? {} : { box: { x: 730, y: 315, w: 1110, h: 555 } }) };
    } else if (style === 'A' && scene.trend?.length >= 2) {
      item = { use: 'LineDraw', ...cue, title: heading, xLabels: scene.trend.map(point => point.label),
        max: Math.max(1, ...scene.trend.map(point => point.value)) * 1.1,
        series: [{ label: heading, color: '#78e6eb', data: scene.trend.map(point => point.value) }], source: scene.source };
    } else if (style === 'A' && scene.kind === 'evidence' && scene.imageSize) {
      item = { use: 'EvidenceCard', ...cue, src: scene.displayAsset, ...scene.imageSize, label: heading, source: scene.source };
    } else if (style === 'D' && scene.focus && scene.imageSize) {
      const { x, y, w, h } = scene.focus;
      const { iw, ih } = scene.imageSize;
      item = { use: 'ZoomFocus', ...cue, src: scene.displayAsset, iw, ih, box: { x: 75, y: 269, w: 1341, h: 630 },
        focus: { x: x * iw, y: y * ih, w: w * iw, h: h * ih }, label: short(scene.callout || heading, 14) };
    } else if ((style === 'A' || style === 'E') && scene.route?.length >= 2) {
      const [first] = scene.route;
      const spread = (until - at) / (scene.route.length + 1);
      const pins = scene.route.map((point, index) => ({ ...point, at: at + index * spread }));
      item = { use: 'MapRoute', ...cue, camera: [{ lon: first.lon, lat: first.lat, zoom: 1, at }],
        pins, title: { text: heading, at }, routes: pins.slice(1).map((point, index) => ({
          from: [pins[index].lon, pins[index].lat], to: [point.lon, point.lat], at: pins[index].at, dur: spread,
        })) };
    } else if (style === 'B' && price) {
      const priceAt = Math.max(start, Math.min(clock(scene.anchor || price), scene.b - .65));
      item = { use: 'NumberSpike', at: priceAt, until: Math.min(scene.b, priceAt + 1.9), text: price, label: heading, y: .28 };
    } else if (scene.kind === 'recap' && points.length > 1) {
      const split = Math.ceil(points.length / 2);
      item = { use: 'RecapBoard', ...cue, columns: [
        { title: '要点', color: '#7de1bd', items: points.slice(0, split) },
        { title: '回顾', color: '#ffcf7d', items: points.slice(split) },
      ], reveal: [split, points.length - split] };
    } else if (style === 'B' && points.length > 1 && strength !== '克制') {
      item = { use: 'KeywordStack', ...cue, items: points.slice(0, 3).map((t, i) => ({ t: short(t, 12), at: Math.min(until, at + i * .26) })) };
    } else if (style === 'C' && price && !scene.bullets.length && !scene.asset && !scene.demo) {
      item = { use: 'Odometer', ...cue, value: price, label: heading, x: 1080, y: 590, size: 108 };
    } else if (style === 'A' && index > 0 && scene.kind === 'chapter') {
      item = { use: 'ChapterCard', ...cue, until: Math.min(until, at + 1.6), n: String(index + 1), title: heading };
    } else if (style === 'B' && index > 0 && at - lastEvent >= cadence && (!scene.asset || scene.anchor)) {
      item = { use: 'TiltLine', ...cue, until: Math.min(until, at + 1.45), text: short(scene.anchor || heading, 12), size: 70, y: 520 };
    }
    if (item) {
      overlays.push(item);
      lastEvent = item.at;
    }
    if (scene.source && item?.use !== 'LineDraw' && item?.use !== 'EvidenceCard') {
      overlays.push({ use: 'SourceTag', at: scene.a, until: scene.b, text: short(scene.source, 30),
        y: vertical ? 1750 : 935 });
    }
  }
  if ((style === 'D' || style === 'E') && !scenes[0].montage && scenes[0].b >= 3.6) {
    const previews = scenes.slice(1).filter(row => row.preview && row.displayAsset).slice(0, 3);
    if (previews.length) {
      const dur = .55;
      overlays.push({ use: 'TeaserColdOpen', at: 0, until: previews.length * dur,
        clips: previews.map(row => ({ src: row.displayAsset, img: image.test(row.displayAsset), dur, label: short(row.heading, 14) })) });
    }
  }
  return overlays;
}

export function linScene(scene, title, timeline) {
  const math = linMath(scene, timeline);
  if (math) return math;
  const time = { a: scene.a, b: scene.b };
  if (scene.figures?.length > 1) {
    return { ...time, type: 'bars', title: scene.heading, pip: 'rect-r',
      max: Math.max(1, ...scene.figures.map(row => row.value)) * 1.1,
      bars: scene.figures.map(row => [short(row.label, 16), row.value]),
      barsAt: scene.figures.map((_, index) => Math.min(scene.b, scene.a + index * .22)), unit: scene.unit || '' };
  }
  if (scene.asset) {
    return { ...time, type: 'broll', fit: 'contain', clip: scene.asset.split('/').at(-1).replace(/\.mp4$/, ''),
      clipLen: scene.b - scene.a, pip: scene.shot === 'pip' ? 'circle-bl' : 'none', card: [title, scene.heading], cardAt: scene.a + .15 };
  }
  if (scene.hasHeading || scene.bullets.length) {
    return { ...time, type: 'board', pip: scene.shot === 'pip' ? 'rect-r' : 'none', tag: title, title: scene.heading,
      items: scene.bullets, itemsAt: scene.bullets.map((_, index) => scene.a + index * .35) };
  }
  return { ...time, type: 'host' };
}
