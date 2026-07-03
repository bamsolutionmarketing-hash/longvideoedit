import { NextRequest, NextResponse } from 'next/server';
import { listProjects, newProject, saveProject } from '../../../lib/projectStore';

export async function GET() {
  const projects = await listProjects();
  return NextResponse.json(projects.map((p) => ({ id: p.id, title: p.title })));
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const id = String(body.id ?? `p${Date.now().toString(36)}`);
  const project = newProject(id, String(body.title ?? 'Video mới'));
  await saveProject(project);
  return NextResponse.json(project);
}
