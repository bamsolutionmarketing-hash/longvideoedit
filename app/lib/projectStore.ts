// Server-side project persistence (Node only — used by API routes and the
// CLI build script). MVP stores JSON on disk; the Supabase migrations in
// /supabase mirror this shape for when persistence moves there.

import { promises as fs } from 'fs';
import path from 'path';
import { DEFAULT_SETTINGS, type Project } from './types';

const DATA_DIR = path.join(process.cwd(), 'data', 'projects');

export async function listProjects(): Promise<Project[]> {
  try {
    const files = await fs.readdir(DATA_DIR);
    const projects: Project[] = [];
    for (const f of files.filter((f) => f.endsWith('.json'))) {
      projects.push(JSON.parse(await fs.readFile(path.join(DATA_DIR, f), 'utf8')));
    }
    return projects;
  } catch {
    return [];
  }
}

export async function getProject(id: string): Promise<Project | null> {
  try {
    return JSON.parse(await fs.readFile(projectPath(id), 'utf8'));
  } catch {
    return null;
  }
}

export async function saveProject(project: Project): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(projectPath(project.id), JSON.stringify(project, null, 2));
}

export function newProject(id: string, title: string): Project {
  return {
    id,
    title,
    script: '',
    voiceProfileId: null,
    seed: 42,
    speed: 1.0,
    settings: DEFAULT_SETTINGS,
    beats: [],
  };
}

function projectPath(id: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error(`bad project id: ${id}`);
  return path.join(DATA_DIR, `${id}.json`);
}
