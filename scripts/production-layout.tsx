import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { PackLayer, type PackItem } from './kit/registry';
import data from './production.json';

export const fps = 30;
export const frameAt = (seconds: number) => Math.round(seconds * fps);
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const font = '"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",Arial,sans-serif';
export type Scene = {
  id: string; a: number; b: number; heading: string; bullets: string[]; host: string; label: string;
  language: string; translation: string; asset: string; demo: string; shot: string;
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

export const ProjectTimeline: React.FC<{ Stage: React.FC<SceneProps>; bilingual?: boolean; ink?: string }> = ({ Stage, bilingual = false, ink = '#fff' }) => {
  const frame = useCurrentFrame();
  const time = frame / fps;
  const active = timeline.scenes.find(({ a, b }) => a <= time && time < b);
  const cue = timeline.cues.find(({ a, b }) => a <= time && time < b);
  const translated = bilingual && active?.translation;
  return (
    <AbsoluteFill style={{ background: '#10131a', fontFamily: font, color: ink }}>
      <Audio src={staticFile('voice.wav')} />
      {timeline.scenes.map((scene, index, all) => (
        <Sequence key={scene.id} from={frameAt(scene.a)} durationInFrames={Math.max(1, frameAt(scene.b) - frameAt(scene.a))}>
          <Stage scene={scene} index={index} all={all} speakers={timeline.speakers} title={timeline.title} />
        </Sequence>
      ))}
      <PackLayer items={timeline.pack} />
      <div style={{ position: 'absolute', top: 34, right: 64, padding: '7px 14px', borderRadius: 6,
        background: '#10131ad9', color: '#f0f3f7', fontSize: 19 }}>{timeline.disclosure}</div>
      {(cue || translated) && (
        <div style={{ position: 'absolute', left: '7%', right: '7%', bottom: 35, textAlign: 'center',
          textShadow: '0 2px 6px #000', color: '#fff', fontWeight: 700 }}>
          {cue && <div style={{ fontSize: 42, overflowWrap: 'anywhere', lineHeight: 1.16 }}><span style={{
            background: '#0c111ce0', padding: '7px 16px', borderRadius: 8 }}>{cue.t}</span></div>}
          {translated && <div style={{ marginTop: 9, fontSize: 27, lineHeight: 1.2, overflowWrap: 'anywhere' }}><span style={{
            background: '#181b35e6', color: '#e4deff', padding: '5px 12px', borderRadius: 7 }}>{translated}</span></div>}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const reveal = (frame: number, delay = 0) => interpolate(frame, [delay, delay + 9], [0, 1], clamp);
