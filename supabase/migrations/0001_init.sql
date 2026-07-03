-- Data model (spec §5). durationFrames is DERIVED (= ceil(duration_sec * fps),
-- beat duration = sum of cues) and intentionally not stored.

create extension if not exists pgcrypto;

create table voice_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  reference_audio_src text not null,      -- storage path of the reference audio
  embedding jsonb,                        -- extracted ONCE at enroll
  seed integer not null default 42,
  speed real not null default 1.0,
  created_at timestamptz not null default now()
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Video mới',
  script text not null default '',
  voice_profile_id uuid references voice_profiles(id), -- REQUIRED before synth (clone-only)
  settings jsonb not null default '{}',   -- { resolution, fps, subtitle, defaultZoom }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table beats (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  "order" integer not null,
  image jsonb,                            -- { src, focalPoint: {x, y} }
  ken_burns jsonb not null default '{"from":100,"to":112,"direction":"none"}'
);

create table cues (
  id uuid primary key default gen_random_uuid(),
  beat_id uuid not null references beats(id) on delete cascade,
  "order" integer not null,
  text text not null default '',
  audio_src text,                         -- cache wav path/URL from voice service
  duration_sec real not null default 0    -- from voice clone; 0 = not synthesized
);

create index beats_project_order on beats(project_id, "order");
create index cues_beat_order on cues(beat_id, "order");
