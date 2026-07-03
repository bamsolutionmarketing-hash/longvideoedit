import React from 'react';
import { AbsoluteFill, Audio, Series } from 'remotion';
import { beatFrames, cueFrames, type Beat, type ProjectSettings } from '../lib/types';
import { resolveAsset } from './assets';
import { KenBurnsImage } from './KenBurnsImage';
import { Subtitle } from './Subtitle';

export type BeatVideoProps = {
  beats: Beat[];
  settings: ProjectSettings;
};

// Spec §6: Beat = one image + one Ken Burns spanning the whole beat;
// cues run back-to-back inside it, each with its subtitle + audio.
export const BeatVideo: React.FC<BeatVideoProps> = ({ beats, settings }) => {
  const fps = settings.fps;
  if (beats.length === 0) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: '#111',
          justifyContent: 'center',
          alignItems: 'center',
          color: '#666',
          fontFamily: 'Arial, sans-serif',
          fontSize: 48,
        }}
      >
        Chưa có beat nào
      </AbsoluteFill>
    );
  }

  return (
    <Series>
      {beats.map((beat) => {
        const duration = beatFrames(beat, fps);
        return (
          <Series.Sequence durationInFrames={duration} key={beat.id}>
            <AbsoluteFill style={{ backgroundColor: '#000' }}>
              {beat.image ? (
                <KenBurnsImage image={beat.image} kenBurns={beat.kenBurns} durationInFrames={duration} />
              ) : (
                <AbsoluteFill style={{ backgroundColor: '#1a1a2e' }} />
              )}
              <Series>
                {beat.cues.map((cue) => (
                  <Series.Sequence durationInFrames={cueFrames(cue, fps)} key={cue.id}>
                    <Subtitle text={cue.text} style={settings.subtitle} />
                    {cue.audioSrc ? <Audio src={resolveAsset(cue.audioSrc)} /> : null}
                  </Series.Sequence>
                ))}
              </Series>
            </AbsoluteFill>
          </Series.Sequence>
        );
      })}
    </Series>
  );
};
