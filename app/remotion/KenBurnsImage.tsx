import React from 'react';
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from 'remotion';
import type { Beat } from '../lib/types';
import { resolveAsset } from './assets';

// Pan distance (% of frame) when a direction is set
const PAN_PCT = 4;

export const KenBurnsImage: React.FC<{
  image: NonNullable<Beat['image']>;
  kenBurns: Beat['kenBurns'];
  durationInFrames: number;
}> = ({ image, kenBurns, durationInFrames }) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const scale = interpolate(progress, [0, 1], [kenBurns.from / 100, kenBurns.to / 100]);

  let tx = 0;
  let ty = 0;
  if (kenBurns.direction === 'left') tx = interpolate(progress, [0, 1], [PAN_PCT, -PAN_PCT]);
  if (kenBurns.direction === 'right') tx = interpolate(progress, [0, 1], [-PAN_PCT, PAN_PCT]);
  if (kenBurns.direction === 'up') ty = interpolate(progress, [0, 1], [PAN_PCT, -PAN_PCT]);
  if (kenBurns.direction === 'down') ty = interpolate(progress, [0, 1], [-PAN_PCT, PAN_PCT]);

  const origin = `${image.focalPoint.x * 100}% ${image.focalPoint.y * 100}%`;

  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
      <Img
        src={resolveAsset(image.src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale}) translate(${tx}%, ${ty}%)`,
          transformOrigin: origin,
        }}
      />
    </AbsoluteFill>
  );
};
