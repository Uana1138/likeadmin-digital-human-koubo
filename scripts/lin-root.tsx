import React from 'react';
import { Composition } from 'remotion';
import { Lin } from './Lin';
import { PackLayer } from './kit/registry';
import type { PackItem } from './kit/registry';
import plan from './scenes.json';
import pack from './pack.json';

const PackagedLin: React.FC = () => <Lin packaging={<PackLayer items={pack as PackItem[]} />} />;
export const Root: React.FC = () => (
  <Composition id="Lin" component={PackagedLin} durationInFrames={Math.max(1, Math.round(plan.total * 30))} fps={30} width={1920} height={1080} />
);
