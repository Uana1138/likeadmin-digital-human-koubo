import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { HostVideo, ProjectTimeline, SceneAsset, coverFit, reveal, type SceneProps } from './production-layout';

const labels: Record<string, string> = { zh: '中文', en: 'English', ja: '日本語', ko: '한국어', es: 'Español', fr: 'Français', ar: 'العربية' };
const RelayStage: React.FC<SceneProps> = ({ scene, index, speakers, title }) => {
  const frame = useCurrentFrame();
  const others = speakers.filter(speaker => speaker.id !== scene.host);
  const full = scene.presentation === 'full' || (!scene.presentation && scene.roleKind === 'animal' && scene.kind !== 'recap');
  const cutaway = !full && scene.asset && scene.kind !== 'recap';
  const partners = full ? [] : scene.kind === 'recap' ? others : others.slice(0, 1);
  const language = labels[scene.language] || scene.language.toUpperCase();
  const reverse = speakers.length > 1 && speakers[0].id !== scene.host;
  return (
    <AbsoluteFill style={{ background: reverse ? 'radial-gradient(ellipse at 78% 29%,#393163,#101732 75%)' :
        'radial-gradient(ellipse at 16% 22%,#4b405d,#11152e 75%)', color: '#f7f5ff' }}>
      <div style={{ position: 'absolute', top: 44, left: 69, fontSize: 30, fontWeight: 800, color: '#ded4ff' }}>{title}</div>
      <div style={{ position: 'absolute', inset: '122px 66px 199px', display: 'flex', flexDirection: reverse ? 'row-reverse' : 'row',
        gap: 32, opacity: .86 + reveal(frame) * .14 }}>
        <div style={{ flex: cutaway && scene.presentation === 'scene' ? '1' : partners.length || cutaway ? '1.86' : '1', minWidth: 0, position: 'relative',
          overflow: 'hidden', borderRadius: 29, background: '#232746', border: '2px solid #c6b8ff' }}>
          <HostVideo scene={scene} style={full ? { objectFit: 'contain' } : undefined} />
          <div style={{ position: 'absolute', top: 20, left: 23, background: '#e4dbff', borderRadius: 7,
            color: '#25223f', padding: '8px 15px', fontSize: 23, fontWeight: 800 }}>{language || '口播'}</div>
          <div style={{ position: 'absolute', right: 19, bottom: 20, background: '#12132cdd', padding: '10px 16px', borderRadius: 9,
            fontSize: 25, fontWeight: 700 }}>{scene.label || '主播'}</div>
        </div>
        {(partners.length > 0 || cutaway) && <div style={{ flex: cutaway && scene.presentation === 'scene' ? '2.25' : '1', minWidth: 0, borderRadius: 28, overflow: 'hidden', background: '#222744',
          display: 'flex', flexDirection: 'column', border: '1px solid #71659b' }}>
          {cutaway ? <>
            <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}><SceneAsset path={scene.asset} /></div>
            <div style={{ padding: '17px 26px', color: '#e2dafa', fontSize: 25, fontWeight: 700 }}>{scene.place || '场景展示'}</div>
          </> : <div style={{ display: 'grid', flex: 1, minHeight: 0, gridTemplateColumns: partners.length > 2 ? '1fr 1fr' : '1fr',
            gridAutoRows: 'minmax(0, 1fr)', gap: 6 }}>
            {partners.map(partner => <div key={partner.id} style={{ position: 'relative', overflow: 'hidden' }}>
              <Img src={staticFile(partner.picture)} style={{ ...coverFit, opacity: .84 }} />
              <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: '#12132cdd',
                color: '#e2dafa', padding: '14px 22px', fontSize: 25, fontWeight: 700 }}>{partner.name}</div>
            </div>)}
          </div>}
        </div>}
      </div>
      <div style={{ position: 'absolute', left: 70, right: 70, top: 891, color: '#e1daff',
        fontSize: 24, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {String(index + 1).padStart(2, '0')} · {scene.place ? `${scene.place} · ` : ''}{scene.heading}
      </div>
    </AbsoluteFill>
  );
};

export const AdvancedScene: React.FC = () => <ProjectTimeline Stage={RelayStage} bilingual />;
