import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';

// Streams a finished render (out/<id>.mp4) to the browser.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: 'bad id' }, { status: 400 });
  }
  const file = path.join(process.cwd(), 'out', `${id}.mp4`);
  try {
    const data = await fs.readFile(file);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(data.length),
      },
    });
  } catch {
    return NextResponse.json({ error: 'not rendered yet' }, { status: 404 });
  }
}
