import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { DemoSequence, HostVideo, ProjectTimeline, SceneAsset, reveal, type SceneProps } from './production-layout';

const TutorialStage: React.FC<SceneProps> = ({ scene, index, all, title }) => {
  const frame = useCurrentFrame();
  const structuredDemo = Boolean(scene.demoSteps?.length);
  const demonstration = scene.asset || scene.demo || structuredDemo;
  const wood = '#d79b53';
  const chapters = all.length <= 5 ? all : all.slice(Math.max(0, Math.min(index - 2, all.length - 5)), Math.max(0, Math.min(index - 2, all.length - 5)) + 5);
  return (
    <AbsoluteFill style={{ background: '#e9efe8', color: '#18231f' }}>
      <div style={{ position: 'absolute', left: 64, top: 33, fontSize: 31, fontWeight: 800, color: '#264037' }}>{title}</div>
      <div style={{ position: 'absolute', left: 65, right: 65, top: 131, display: 'flex', gap: 12 }}>
        {chapters.map(step => <div key={step.id} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
          whiteSpace: 'nowrap', padding: '10px 16px', borderRadius: 8, fontSize: 23, fontWeight: 700,
          background: step.id === scene.id ? '#355b4c' : '#dae4de', color: step.id === scene.id ? '#fff' : '#36564a' }}>
          {all.indexOf(step) + 1}. {step.heading}
        </div>)}
      </div>
      <div style={{ position: 'absolute', left: 62, right: 492, top: 207, bottom: 168, overflow: 'hidden', borderRadius: 26,
        boxShadow: '0 18px 34px #435e4922', border: '1px solid #bed0c4', background: '#f8fbf7' }}>
        <div style={{ background: '#dce8e0', padding: '15px 23px', fontSize: 26, fontWeight: 750, color: '#23463a' }}>
          {demonstration ? '操作演示' : '操作步骤'} · {index + 1} / {all.length}
        </div>
        {structuredDemo ? <div style={{ position: 'absolute', inset: '65px 12px 12px' }}><DemoSequence scene={scene} accent="#e7b367" /></div> :
          scene.asset ? <div style={{ position: 'absolute', inset: '60px 0 0', padding: 12 }}><SceneAsset path={scene.asset} /></div> :
          scene.demo ? <pre style={{ color: '#cfeedd', background: '#133229', margin: 26, padding: 35, fontSize: 33,
            lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', height: 465, overflow: 'hidden' }}>
            {Array.from(scene.demo).slice(0, Math.max(0, frame - 3) * 4).join('')}
          </pre> : <div style={{ padding: '42px 52px', opacity: reveal(frame) }}>
            <div style={{ fontSize: 61, fontWeight: 800, overflowWrap: 'anywhere' }}>{scene.heading}</div>
            {scene.bullets.map((point, i) => <div key={i} style={{ borderLeft: `5px solid ${wood}`, paddingLeft: 19,
              marginTop: 22, fontSize: 33, opacity: reveal(frame, 4 + i * 8) }}>{point}</div>)}
          </div>}
      </div>
      <div style={{ position: 'absolute', right: 65, top: 207, bottom: 168, width: 390, overflow: 'hidden',
        borderRadius: 25, border: '5px solid #f7fbf8' }}><HostVideo scene={scene} /></div>
    </AbsoluteFill>
  );
};

export const AdvancedScene: React.FC = () => <ProjectTimeline Stage={TutorialStage} />;
