import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { DemoSequence, HostVideo, ProjectTimeline, SceneAsset, reveal, type SceneProps } from './production-layout';

const cyan = '#78e6eb';
const LaunchStage: React.FC<SceneProps> = ({ scene, index, title, all }) => {
  const frame = useCurrentFrame();
  const opening = index === 0;
  const closing = index === all.length - 1 && all.length > 1;
  const structuredDemo = Boolean(scene.demoSteps?.length);
  const feature = scene.asset || scene.demo || structuredDemo;
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 70% 38%,#223a4d, #0c141d 70%)' }}>
      <div style={{ position: 'absolute', top: 44, left: 72, color: cyan, fontSize: 25, fontWeight: 700 }}>{title}</div>
      <div style={{ position: 'absolute', top: 120, bottom: 162, left: 66, width: feature ? 510 : 647,
        borderRadius: 28, overflow: 'hidden', border: '1px solid #627788' }}>
        <HostVideo scene={scene} style={{ transform: `scale(${opening ? 1 : index % 2 ? 1.08 : 1.02})` }} />
      </div>
      <div style={{ position: 'absolute', top: 126, bottom: 160, left: feature ? 625 : 765, right: 68, display: 'flex',
        flexDirection: 'column', gap: 20, opacity: reveal(frame) }}>
        <div style={{ fontSize: 24, color: cyan, fontWeight: 700 }}>
          {scene.kind === 'evidence' ? '实测与证据' : (scene.kind === 'demo' || (structuredDemo && scene.kind !== 'recap')) ? '功能演示' :
            opening ? '发布要点' : closing || scene.kind === 'recap' ? '发布总结' : `功能解读 · ${String(index + 1).padStart(2, '0')}`}
        </div>
        <div style={{ fontSize: 62, lineHeight: 1.12, fontWeight: 800, overflowWrap: 'anywhere' }}>{scene.heading}</div>
        {structuredDemo ? <div style={{ flex: 1, minHeight: 0, position: 'relative' }}><DemoSequence scene={scene} accent={cyan} /></div> :
          scene.asset ? <div style={{ flex: 1, minHeight: 0, borderRadius: 20, overflow: 'hidden', background: '#111b28' }}>
          <SceneAsset path={scene.asset} />
        </div> : scene.demo ? <pre style={{ margin: 0, padding: 32, borderRadius: 18, background: '#0d1925', color: '#b4eff9',
          fontSize: 34, lineHeight: 1.36, overflow: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {Array.from(scene.demo).slice(0, Math.min(scene.demo.length, Math.max(0, frame - 2) * 4)).join('')}
        </pre> : <div style={{ display: 'grid', alignContent: 'start', gap: 15 }}>
          {scene.bullets.map((text, i) => <div key={i} style={{ borderLeft: `4px solid ${cyan}`, background: '#1a2938',
            padding: '16px 23px', fontSize: 34, opacity: reveal(frame, 5 + i * 7) }}>{text}</div>)}
        </div>}
      </div>
    </AbsoluteFill>
  );
};

export const AdvancedScene: React.FC = () => <ProjectTimeline Stage={LaunchStage} />;
