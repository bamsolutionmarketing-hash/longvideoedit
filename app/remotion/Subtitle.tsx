import React from 'react';
import { AbsoluteFill } from 'remotion';
import type { SubtitleStyle } from '../lib/types';

export const Subtitle: React.FC<{ text: string; style: SubtitleStyle }> = ({ text, style }) => {
  if (!style.show || !text.trim()) return null;
  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: style.bottomOffset,
        paddingLeft: 80,
        paddingRight: 80,
      }}
    >
      <div
        style={{
          fontFamily: 'Arial, Helvetica, sans-serif',
          fontSize: style.fontSize,
          fontWeight: 700,
          lineHeight: 1.3,
          color: '#fff',
          textAlign: 'center',
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
          borderRadius: 12,
          padding: '12px 28px',
          maxWidth: '85%',
          textShadow: '0 2px 8px rgba(0,0,0,0.8)',
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
