import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';

// POST { projectId } — kicks off the headless build (synth -> render) as a
// child process. Sequential by design (spec §4: don't synth and render at
// the same time on 16GB). GET ?project=id — poll status.

export async function POST(req: NextRequest) {
  const { projectId } = await req.json();
  if (!/^[a-zA-Z0-9_-]+$/.test(String(projectId))) {
    return NextResponse.json({ error: 'bad project id' }, { status: 400 });
  }

  const statusFile = path.join(process.cwd(), 'data', 'renders', `${projectId}.json`);
  await fs.mkdir(path.dirname(statusFile), { recursive: true });
  await fs.writeFile(statusFile, JSON.stringify({ state: 'synth', progress: 0 }));

  const child = spawn('npx', ['tsx', 'scripts/build-video.ts', '--project', projectId], {
    cwd: process.cwd(),
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  return NextResponse.json({ started: true });
}

export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get('project');
  if (!projectId || !/^[a-zA-Z0-9_-]+$/.test(projectId)) {
    return NextResponse.json({ error: 'bad project id' }, { status: 400 });
  }
  try {
    const raw = await fs.readFile(
      path.join(process.cwd(), 'data', 'renders', `${projectId}.json`),
      'utf8',
    );
    return NextResponse.json(JSON.parse(raw));
  } catch {
    return NextResponse.json({ state: 'idle', progress: 0 });
  }
}
