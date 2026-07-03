import { NextRequest, NextResponse } from 'next/server';
import { getProject, saveProject } from '../../../../lib/projectStore';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json(project);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const project = await req.json();
  if (project.id !== id) return NextResponse.json({ error: 'id mismatch' }, { status: 400 });
  await saveProject(project);
  return NextResponse.json({ ok: true });
}
