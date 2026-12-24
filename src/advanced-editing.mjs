import { cueTime } from './packaging.mjs';

const short = (text, length) => [...text].slice(0, length).join('');

export function editorialTime(scene, timeline, cue, fallback) {
  if (!cue?.word) return fallback;
  const suffix = cue.occurrence > 1 ? '#' + cue.occurrence : '';
  const shown = Object.entries(scene.substitutions ?? {}).reduce((word, [spoken, text]) => spoken ? word.replaceAll(spoken, text) : word, cue.word);
  for (const word of new Set([shown, cue.word])) {
    if (!word) continue;
    try { return cueTime(scene.id + ':' + word + suffix, timeline); }
    catch { /* A changed caption or omitted word can remove a usable cue. */ }
  }
  return fallback;
}

// Keep ordered reveals inside a short take even when Whisper assigns two words
// the same timestamp. Unmarked steps are distributed across the segment.
function orderedTimes(rows, scene, timeline, start, end, hold) {
  const gap = Math.min(hold, Math.max(0, end - start) / rows.length);
  let next = start;
  return rows.map((row, index) => {
    const fallback = start + (end - start) * index / rows.length;
    const cap = end - gap * (rows.length - index);
    const at = Math.max(next, Math.min(cap, editorialTime(scene, timeline, row.cue, fallback)));
    next = at + gap;
    return at;
  });
}

export function linMath(scene, timeline) {
  const { math, a, b } = scene;
  if (!math) return null;
  const shared = { a, b, pip: 'rect-r' };
  if (math.mode === 'formula') {
    const times = orderedTimes(math.terms, scene, timeline, a, b, .32);
    return { ...shared, type: 'formula2', title: scene.heading, terms: math.terms.map(({ text, label, op }, i) =>
      ({ t: text, label, op, at: times[i] })) };
  }
  const moments = [...math.parts, math.result, ...(math.note ? [math.note] : [])];
  const times = orderedTimes(moments, scene, timeline, a, b, .36);
  return { ...shared, type: 'calc', tag: scene.heading, row: math.parts.map(part => part.text), partAt: times.slice(0, math.parts.length),
    res: math.result.text, resAt: times[math.parts.length], extra: math.note?.text, extraAt: math.note ? times.at(-1) : undefined };
}

export function timedDemo(scene, steps, timeline) {
  if (!steps?.length) return [];
  const times = orderedTimes(steps, scene, timeline, scene.a, scene.b, .55);
  return steps.map(({ cue, ...step }, index) => ({ ...step, at: times[index], until: times[index + 1] ?? scene.b }));
}

export function salesOverlays(scene, timeline, start, strength) {
  const beats = scene.saleBeats;
  const times = orderedTimes(beats, scene, timeline, start, scene.b, .45);
  const priceY = strength === '克制' ? .30 : .28;
  return beats.map((beat, index) => {
    const at = times[index];
    const until = Math.min(times[index + 1] ?? scene.b, at + 2.25);
    const cue = { at, until };
    const text = short(beat.text, 22);
    switch (beat.kind) {
      case 'offer':
        if (scene.cutout && at >= scene.a + (scene.cutoutOffset ?? 0)) {
          const currency = /^([¥￥$€£]?)(\d{1,3}(?:,\d{3})+|\d+)(元?)$/u;
          const before = beat.original?.match(currency);
          const after = text.match(currency);
          const count = before && after && before[1] === after[1] && before[3] === after[3] ? {
            from: Number(before[2].replaceAll(',', '')), to: Number(after[2].replaceAll(',', '')),
            prefix: after[1], unit: after[3], dur: Math.min(.95, (until - at) * .72),
          } : undefined;
          return { ...cue, use: 'TextBehind', src: 'main.mp4', cutout: scene.cutout, cutoutFrom: scene.a + (scene.cutoutOffset ?? 0),
            mode: count ? 'count' : 'rise', count, lines: [{ t: short(text, 14) }] };
        }
        return { ...cue, use: 'NumberSpike', text: short(text, 14), y: priceY, size: strength === '克制' ? .064 : .075,
          ...(beat.original ? { label: '原价 ' + short(beat.original, 12) } : {}) };
      case 'compare':
        return { ...cue, use: 'CompareWipe', a: scene.displayAsset, b: scene.compareAsset };
      case 'question':
        if (strength !== '克制') return { ...cue, use: 'Danmaku', items: [{ t: text, at, hot: true }], top: 350, width: 1080, lanes: 1 };
        break;
      case 'action':
        if (strength === '热闹') return { ...cue, use: 'GlitchInterstitial', dur: Math.min(.62, until - at), text: short(text, 12) };
        break;
      case 'benefit':
        return { ...cue, use: 'KeywordStack', x: 82, y: 340, gap: 88, items: [{ t: short(text, 14), at }] };
    }
    return { ...cue, use: 'TiltLine', text: short(text, 14), size: 72, y: 550 };
  });
}
