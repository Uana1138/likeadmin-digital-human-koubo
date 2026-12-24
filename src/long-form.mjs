export function groupChapters(chapters, script) {
  if (!chapters?.length) return [];
  const indices = new Map(script.map(({ id }, index) => [id, index]));
  const starts = chapters.map(chapter => indices.get(chapter.start));
  if (starts[0] !== 0 || starts.some((index, number) => index === undefined || (number && index <= starts[number - 1]))) {
    throw new Error('章节点须从成片第一段开始，并按播出顺序登记不同的起始段落。');
  }
  return chapters.map((chapter, number) => ({
    ...chapter,
    ids: script.slice(starts[number], starts[number + 1]).map(row => row.id),
  }));
}

export function chapterBatches(chapters) {
  return chapters.flatMap(({ title, ids }) =>
    Array.from({ length: Math.ceil(ids.length / 10) }, (_, index) =>
      ({ title, ids: ids.slice(index * 10, (index + 1) * 10) })));
}

export function timelineChapters(chapters, scenes) {
  const byId = new Map(scenes.map(scene => [scene.id, scene]));
  return chapters.map(({ title, ids }) => ({
    title, first: ids[0], last: ids.at(-1), at: byId.get(ids[0]).a, until: byId.get(ids.at(-1)).b,
  }));
}

export function timelineMontage(scene, montage, sourceTimes, anchor) {
  if (!montage?.length) return undefined;
  // Cut at frame boundaries so a short flash never takes a frame from the next cue.
  const fps = 30;
  const from = Math.max(Math.round(scene.a * fps), Math.round(anchor * fps));
  let remaining = Math.max(0, Math.round(scene.b * fps) - from);
  const clips = [];
  for (const item of montage) {
    const source = sourceTimes.get(item.segment);
    if (!source) continue;
    const offset = Math.max(0, Math.round((item.offset ?? 0) * fps));
    const start = Math.round(source.start * fps) + offset;
    const length = Math.min(remaining, Math.round(item.seconds * fps), Math.round(source.end * fps) - start);
    if (length < 1) continue;
    clips.push({ src: 'main.mp4', offset: start / fps, dur: length / fps, label: item.label });
    remaining -= length;
  }
  if (!clips.length) return undefined;
  return { from, frames: Math.round(scene.b * fps) - from - remaining,
    badge: scene.kind === 'recap' ? '回顾' : '接下来', clips };
}
