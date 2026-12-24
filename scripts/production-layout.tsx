import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { PackLayer, type PackItem } from './kit/registry';
import { TeaserColdOpen } from './kit/Overlay';
import data from './production.json';

export const fps = 30;
export const frameAt = (seconds: number) => Math.round(seconds * fps);
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const font = '"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",Arial,sans-serif';
type DemoStep = {
  at: number; until: number; label: string; mode: 'asset' | 'code' | 'diagram';
  asset?: string; text?: string; nodes?: string[]; aspect?: number;
  focus?: { x: number; y: number; w: number; h: number };
};
export type Scene = {
  id: string; a: number; b: number; heading: string; bullets: string[]; host: string; label: string;
  language: string; translation: string; asset: string; demo: string; shot: string; kind?: string; place?: string;
  demoSteps?: DemoStep[]; roleKind?: string; presentation?: 'relay' | 'full' | 'scene';
  montage?: { from: number; frames: number; badge: string; clips: { src: string; offset: number; dur: number; label?: string }[] };
};
export type Speaker = { id: string; name: string; picture: string };
export type SceneProps = { scene: Scene; index: number; all: Scene[]; speakers: Speaker[]; title: string };
const timeline = data as {
  title: string; total: number; scenes: Scene[]; speakers: Speaker[];
  cues: { a: number; b: number; t: string }[]; pack: PackItem[]; disclosure: string;
};
export const coverFit: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover' };
const containFit: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'contain' };

export const HostVideo: React.FC<{ scene: Scene; style?: React.CSSProperties }> = ({ scene, style }) =>
  <OffthreadVideo src={staticFile('main.mp4')} muted startFrom={frameAt(scene.a)} style={{ ...coverFit, ...style }} />;

export const SceneAsset: React.FC<{ path: string }> = ({ path }) =>
  /\.mp4$/i.test(path) ? <OffthreadVideo src={staticFile(path)} muted style={containFit} /> :
    <Img src={staticFile(path)} style={containFit} />;

const DemoVisual: React.FC<{ step: DemoStep; accent: string; delay: number }> = ({ step, accent, delay }) => {
  const frame = useCurrentFrame() - delay;
  if (step.mode === 'asset' && step.asset) {
    const box = step.focus;
    const progress = reveal(frame, 3);
    const zoom = box ? 1 + progress * Math.max(0, Math.min(.85, .65 / Math.max(box.w, box.h) - 1)) : 1;
    const position = box ? `${(box.x + box.w / 2) * 100}% ${(box.y + box.h / 2) * 100}%` : 'center';
    return <AbsoluteFill style={{ display: 'grid', placeItems: 'center', overflow: 'hidden', containerType: 'size' }}>
      <div style={{ position: 'relative', width: step.aspect ? `min(100%, ${step.aspect * 100}cqh)` : '100%',
        height: step.aspect ? 'auto' : '100%', aspectRatio: step.aspect, transform: `scale(${zoom})`, transformOrigin: position }}>
        <AbsoluteFill><SceneAsset path={step.asset} /></AbsoluteFill>
        {box && <div style={{ position: 'absolute', left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`,
          height: `${box.h * 100}%`, boxSizing: 'border-box', border: `4px solid ${accent}`, borderRadius: 9,
          boxShadow: '0 0 0 2400px #0a12203d', opacity: progress }} />}
      </div>
    </AbsoluteFill>;
  }
  if (step.mode === 'diagram') {
    const nodes = step.nodes ?? [];
    return <AbsoluteFill style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 15, padding: 28 }}>
      {nodes.map((node, index) => <React.Fragment key={index}>
        {index > 0 && <span style={{ color: accent, opacity: reveal(frame, index * 6), fontSize: 36 }}>→</span>}
        <div style={{ flex: 1, minWidth: 0, opacity: reveal(frame, index * 6), fontSize: 31, fontWeight: 800, lineHeight: 1.18,
          overflowWrap: 'anywhere', border: `1px solid ${accent}`, color: '#fff', background: '#24354a',
          borderRadius: 15, padding: '18px 10px', textAlign: 'center' }}>{node}</div>
      </React.Fragment>)}
    </AbsoluteFill>;
  }
  const glyphs = Array.from(step.text ?? '');
  const durationFrames = Math.max(1, frameAt(step.until - step.at));
  const visible = Math.ceil(glyphs.length * clampProgress(frame, durationFrames));
  const shown = glyphs.slice(0, visible).join('');
  const rows = shown.split('\n');
  const fontSize = glyphs.length > 300 ? 22 : 27;
  return <pre style={{ color: '#d6f4fe', padding: '12px 28px', margin: 0, fontSize, lineHeight: 1.35, maxHeight: '100%',
    whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', overflow: 'hidden' }}>{rows.slice(-11).join('\n')}</pre>;
};

const clampProgress = (frame: number, duration: number) => Math.min(1, Math.max(0, (frame + 1) / Math.max(1, duration * .64)));

export const DemoSequence: React.FC<{ scene: Scene; accent: string }> = ({ scene, accent }) => {
  const steps = scene.demoSteps ?? [];
  return <AbsoluteFill style={{ background: '#112034', borderRadius: 16, overflow: 'hidden' }}>
    {steps.map((step, index) => {
      const from = index === 0 ? 0 : frameAt(step.at) - frameAt(scene.a);
      const durationInFrames = Math.max(1, frameAt(step.until) - frameAt(scene.a) - from);
      return <Sequence key={index} from={from} durationInFrames={durationInFrames} layout="none">
        <AbsoluteFill style={{ top: 54, height: 'calc(100% - 54px)' }}>
          <DemoVisual step={step} accent={accent} delay={frameAt(step.at) - frameAt(scene.a) - from} />
        </AbsoluteFill>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, background: '#25374d', color: '#f4f9ff',
          height: 54, padding: '10px 20px', fontSize: 24, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {index + 1}/{steps.length} · {step.label}
        </div>
      </Sequence>;
    })}
  </AbsoluteFill>;
};

export const ProjectTimeline: React.FC<{ Stage: React.FC<SceneProps>; bilingual?: boolean; ink?: string }> = ({ Stage, bilingual = false, ink = '#fff' }) => {
  const frame = useCurrentFrame();
  const time = frame / fps;
  const active = timeline.scenes.find(({ a, b }) => a <= time && time < b);
  const cue = timeline.cues.find(({ a, b }) => a <= time && time < b);
  const translated = bilingual && active?.translation;
  const direction = ['ar', 'fa', 'he', 'ur'].includes(active?.language ?? '') ? 'rtl' : 'auto';
  return (
    <AbsoluteFill style={{ background: '#10131a', fontFamily: font, color: ink }}>
      <Audio src={staticFile('voice.wav')} />
      {timeline.scenes.map((scene, index, all) => (
        <Sequence key={scene.id} from={frameAt(scene.a)} durationInFrames={Math.max(1, frameAt(scene.b) - frameAt(scene.a))}>
          <Stage scene={scene} index={index} all={all} speakers={timeline.speakers} title={timeline.title} />
        </Sequence>
      ))}
      <PackLayer items={timeline.pack} />
      {timeline.scenes.map(({ id, montage }) => montage &&
        <Sequence key={'montage-' + id} from={montage.from} durationInFrames={montage.frames} layout="none">
          <TeaserColdOpen clips={montage.clips} badge={montage.badge} />
        </Sequence>)}
      <div style={{ position: 'absolute', top: 34, right: 64, padding: '7px 14px', borderRadius: 6,
        background: '#10131ad9', color: '#f0f3f7', fontSize: 19 }}>{timeline.disclosure}</div>
      {(cue || translated) && (
        <div style={{ position: 'absolute', left: '7%', right: '7%', bottom: 35, textAlign: 'center',
          textShadow: '0 2px 6px #000', color: '#fff', fontWeight: 700 }}>
          {cue && <div dir={direction} style={{ fontSize: 42, overflowWrap: 'anywhere', lineHeight: 1.16 }}><span style={{
            background: '#0c111ce0', padding: '7px 16px', borderRadius: 8 }}>{cue.t}</span></div>}
          {translated && <div dir="auto" style={{ marginTop: 9, fontSize: 27, lineHeight: 1.2, overflowWrap: 'anywhere' }}><span style={{
            background: '#181b35e6', color: '#e4deff', padding: '5px 12px', borderRadius: 7 }}>{translated}</span></div>}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const reveal = (frame: number, delay = 0) => interpolate(frame, [delay, delay + 9], [0, 1], clamp);
