import React from 'react';
import './globals.css';

export const metadata = {
  title: 'Long Video Edit — voice-clone storyteller',
  description: 'Script → beats/cues → voice clone → Ken Burns → MP4',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
