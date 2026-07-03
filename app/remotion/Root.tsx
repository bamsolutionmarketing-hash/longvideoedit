import React from 'react';
import { Composition } from 'remotion';
import { DEFAULT_SETTINGS, totalFrames } from '../lib/types';
import { BeatVideo, type BeatVideoProps } from './BeatVideo';

// Duration is voice-driven: computed from cue durations in inputProps.
export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="BeatVideo"
      component={BeatVideo}
      width={DEFAULT_SETTINGS.width}
      height={DEFAULT_SETTINGS.height}
      fps={DEFAULT_SETTINGS.fps}
      durationInFrames={DEFAULT_SETTINGS.fps * 3}
      defaultProps={{ beats: [], settings: DEFAULT_SETTINGS } satisfies BeatVideoProps}
      calculateMetadata={({ props }) => ({
        durationInFrames: totalFrames(props.beats, props.settings.fps),
        fps: props.settings.fps,
        width: props.settings.width,
        height: props.settings.height,
      })}
    />
  );
};
