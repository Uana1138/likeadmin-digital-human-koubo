import { join } from 'node:path';
import { optionalJson, projectDirectory, withLock, writeJson } from './production.mjs';

export const components = [
  'RetentionCaption', 'ZoomFocus', 'HandDraw', 'FreezeFrame', 'Highlight', 'LowerThird', 'SourceTag', 'Counter', 'Countdown', 'ChapterCard', 'SpecCard',
  'Danmaku', 'ReactionPop', 'ProgressChapters', 'TeaserColdOpen', 'CompareWipe', 'PaperCollage', 'MapRoute',
  'MemeWindow', 'ColdOpenFreeze', 'EvidenceCard', 'PollPop', 'GlitchInterstitial', 'NamePlate', 'HostFloaters', 'Aside', 'TiltLine',
  'DocFocus', 'TypedNameTag', 'PunchInHost', 'RecapBoard', 'SearchTyping', 'CalloutPill', 'LeaderLabel', 'LineDraw', 'BarCompare', 'GhostWord',
  'SlamText', 'TornStrip', 'ArchiveCards', 'NumberSpike', 'ProgressTracker', 'ReviewCards', 'WordStack',
  'KeywordStack', 'GlassPanel', 'Odometer', 'SourceDoc', 'TextBehind',
];

const timingKeys = new Set(['at', 'until', 'pinAt']);
const short = (text, max) => Array.from(text).slice(0, max).join('');
const starts = scene => scene.a;
const clipEnd = (scene, from, seconds) => Math.min(scene.b, from + seconds);

export function cueTime(reference, timeline) {
  if (typeof reference === 'number' && Number.isFinite(reference)) return reference;
  if (typeof reference !== 'string') throw new Error('包装卡点应使用秒数或「段号:词」。');
  const match = /^@?([A-Za-z0-9_-]+):(.*)$/u.exec(reference);
  if (!match) throw new Error(`无法识别包装卡点「${reference}」，请用秒数或「段号:词」。`);
  const [, id, phrase] = match;
  const segment = /^\d+$/.test(id) ? timeline.segs[Number(id) - 1] : timeline.segs.find(row => row.id === id);
  if (!segment) throw new Error(`包装卡点引用了不存在的段落「${id}」。`);
  if (!phrase) return segment.start;
  if (phrase === 'end') return segment.end;
  const occurrence = /^(.*)#([1-9]\d*)$/u.exec(phrase);
  const lower = char => char.toLowerCase();
  const letters = Array.from(segment.text, lower);
  const target = Array.from(occurrence?.[1] || phrase, lower);
  let remaining = Number(occurrence?.[2] ?? 1);
  let start = -1;
  for (let index = 0; index <= letters.length - target.length; index++) {
    if (!target.every((ch, offset) => ch === letters[index + offset])) continue;
    if (--remaining === 0) { start = index; break; }
    index += target.length - 1;
  }
  if (start < 0) throw new Error(`包装卡点「${reference}」在该段字幕中找不到。可改用实际字幕里的词。`);
  for (let index = start; index < start + target.length; index++) {
    const time = segment.chars?.[index];
    if (Number.isFinite(time)) return Math.max(segment.start, Math.min(segment.end, time));
  }
  throw new Error(`包装卡点「${reference}」缺少对齐时间，可改用秒数。`);
}

function resolveTiming(value, timeline, key = '') {
  if (key === 'stepAt' && Array.isArray(value)) return value.map(item => cueTime(item, timeline));
  if (Array.isArray(value)) return value.map(item => resolveTiming(item, timeline));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, resolveTiming(item, timeline, name)]));
  }
  return timingKeys.has(key) ? cueTime(value, timeline) : value;
}

function defaultOverlays(preset, scenes, timeline, title, style, chapters) {
  const first = scenes[0];
  const last = scenes.at(-1);
  const firstEnd = Math.min(first.b, 2.1);
  const titleText = short(title, 23);
  const headline = first.heading || titleText;
  const result = [];
  if (preset.intro === 'SlamText' && !first.math) {
    result.push({ use: preset.intro, at: 0, until: firstEnd, lines: [titleText] });
  } else if (preset.intro === 'TiltLine' && !first.saleBeats?.length) {
    result.push({ use: preset.intro, at: 0, until: firstEnd, text: short(headline, 13), size: 84, y: 520 });
  } else if (preset.intro === 'KeywordStack' && !first.demoSteps?.length) {
    const words = first.bullets.length ? first.bullets.slice(0, 3) : [headline];
    result.push({ use: preset.intro, items: words.map((t, index) => ({ t: short(t, 16), at: index * .24 })), until: firstEnd, x: 1020, y: 320 });
  } else if (preset.intro === 'SearchTyping' && !first.demoSteps?.length) {
    result.push({ use: preset.intro, at: 0, until: firstEnd, query: titleText, cps: 18 });
  } else if (preset.intro === 'WordStack' && scenes.length > 1) {
    const languages = [...new Set(scenes.map(scene => scene.language).filter(Boolean))].map(lang => lang.toUpperCase());
    const words = [short(headline, 12), ...languages.slice(0, 3)];
    result.push({ use: preset.intro, words: words.map((t, index) => ({ t, at: index * .23 })), until: Math.min(firstEnd, 1.05) });
  }

  if (preset.recurring === 'ProgressChapters' && scenes.length > 1) {
    const markers = chapters.length ? chapters.map(chapter => ({ at: chapter.at, t: short(chapter.title, 8) })) :
      scenes.map((scene, index) => ({ at: scene.a, t: short(scene.heading || String(index + 1), 9) }));
    result.push({ use: preset.recurring, chapters: markers, total: timeline.total, y: 35 });
  } else if (preset.recurring === 'ProgressTracker' && scenes.length > 1) {
    result.push({ use: preset.recurring, at: firstEnd, until: timeline.total, mode: 'steps', y: 72,
      steps: scenes.map((scene, index) => short(scene.heading || String(index + 1), 8)), stepAt: scenes.map(starts) });
  } else if (preset.recurring === 'TypedNameTag') {
    const firstHost = scenes.find(scene => scene.host)?.host;
    for (const [index, scene] of scenes.entries()) {
      if (!scene.host || (scene.host === scenes[index - 1]?.host && scene.language === scenes[index - 1]?.language)) continue;
      const at = index ? scene.a + .14 : firstEnd;
      if (at + .2 >= scene.b) continue;
      result.push({ use: preset.recurring, at, until: clipEnd(scene, at, 1.9), name: scene.label || scene.host,
        title: scene.language.toUpperCase(), x: scene.host === firstHost ? 116 : 760, y: 744, color: '#a89fff' });
    }
  }
  if (chapters.length && ['C', 'D', 'E'].includes(style)) {
    result.push({ use: 'ProgressChapters',
      chapters: chapters.map(chapter => ({ at: chapter.at, t: short(chapter.title, 8) })), total: timeline.total, y: 73 });
  }

  if (preset.accent === 'SpecCard') {
    for (const scene of scenes) {
      if (!scene.bullets.length || scene.demoSteps?.length) continue;
      const at = Math.max(scene.a + .2, scene === first ? firstEnd : 0);
      if (at + .45 >= scene.b) continue;
      result.push({ use: preset.accent, at, until: clipEnd(scene, at, 2.4), x: 1070, y: 490,
        rows: scene.bullets.slice(0, 3).map((text, index) => ({ k: String(index + 1).padStart(2, '0'), v: short(text, 28) })) });
    }
  } else if (preset.accent === 'CalloutPill') {
    for (const scene of scenes) {
      if ((!scene.asset && !scene.demo) || scene.demoSteps?.length || (scene.focus && scene.imageSize)) continue;
      const at = Math.max(scene.a + .13, scene.calloutAt ?? (scene.a + .35), scene === first ? firstEnd : 0);
      if (at + .35 >= scene.b) continue;
      result.push({ use: preset.accent, at, until: clipEnd(scene, at, 1.8), text: short(scene.callout || scene.heading, 14), x: 485, y: 813, color: '#b85d13' });
    }
  } else if (preset.accent === 'RetentionCaption' && last !== first && !last.saleBeats?.length) {
    const segment = timeline.segs.at(-1);
    const words = Array.from(short(segment.text, 6)).map((t, index) => ({ t, at: segment.chars?.[index] ?? segment.start, key: index % 2 === 0 }));
    result.push({ use: preset.accent, words, y: 1320, until: segment.end });
  }
  return result;
}

export function compilePackaging({ preset, timeline, title, scenes, edit, saved, editorial = [], style, chapters = [] }) {
  const base = saved?.mode === 'replace' || (!saved && Object.hasOwn(edit, 'pack'))
    ? [] : [...defaultOverlays(preset, scenes, timeline, title, style, chapters), ...editorial];
  const manual = saved?.components ?? [];
  const chosen = saved?.mode === 'replace' ? manual : [...(edit.pack ?? []), ...manual];
  const exclusions = new Set(saved?.remove ?? []);
  return [...base.filter(row => !exclusions.has(row.use)), ...chosen].map(row => {
    if (!components.includes(row.use)) throw new Error(`未知包装组件「${row.use}」。请查看包装图鉴。`);
    const resolved = resolveTiming(row, timeline);
    if (Number.isFinite(resolved.at) && resolved.until === undefined) {
      const scene = scenes.findLast(scene => resolved.at >= scene.a && resolved.at < scene.b);
      resolved.until = Math.min(scene?.b ?? timeline.total, resolved.at + 2.2);
    }
    if (Number.isFinite(resolved.at) && Number.isFinite(resolved.until) && resolved.at >= resolved.until) {
      throw new Error(`包装组件「${row.use}」的结束时间要晚于开始时间。`);
    }
    return resolved;
  });
}

export async function packagingPlan(workDir, { project, mode, entries, remove }) {
  const dir = projectDirectory(workDir, project);
  const file = join(dir, 'packaging.json');
  return withLock(dir, '.lock', async () => {
    const previous = await optionalJson(file, {});
    const result = { ...previous, mode };
    if (entries) {
      const next = entries.map(({ use, at, until, optionsJson }) => {
        let options;
        try { options = optionsJson === undefined ? {} : JSON.parse(optionsJson); } catch { throw new Error(`${use} 的 optionsJson 不是有效 JSON。`); }
        if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error(`${use} 的组件参数需要 JSON 对象。`);
        return { ...options, use, ...(at === undefined ? {} : { at }), ...(until === undefined ? {} : { until }) };
      });
      const prior = mode === 'merge' ? previous.components ?? [] : [];
      result.components = [...new Map([...prior, ...next].map(entry => [JSON.stringify(entry), entry])).values()];
    }
    if (remove) result.remove = remove;
    await writeJson(file, result);
    return { ...result, file };
  });
}
