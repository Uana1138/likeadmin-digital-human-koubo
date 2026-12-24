import React from 'react';
import { Composition } from 'remotion';
import { AdvancedScene } from './ProjectScene';
import data from './production.json';

export const Root: React.FC = () => (
  <Composition id={data.composition} component={AdvancedScene}
    durationInFrames={Math.max(1, Math.round(data.total * 30))} fps={30} width={1920} height={1080} />
);
