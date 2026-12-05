-- StudyPlanet: esquema inicial de Supabase
-- Ejecuta este script en Supabase > SQL Editor.
-- Las políticas RLS hacen que cada usuario solo acceda a sus propios datos.

create extension if not exists pgcrypto;

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  exam_date date,
  grade numeric(3,1) check (grade is null or (grade >= 0 and grade <= 10)),
  notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  file_name text not null,
  file_path text not null,
  file_size bigint,
  mime_type text,
  created_at timestamptz not null default now()
);

alter table public.subjects enable row level security;
alter table public.units enable row level security;
alter table public.exams enable row level security;
alter table public.documents enable row level security;

drop policy if exists "Users manage own subjects" on public.subjects;
create policy "Users manage own subjects" on public.subjects
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own units" on public.units;
create policy "Users manage own units" on public.units
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own exams" on public.exams;
create policy "Users manage own exams" on public.exams
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own documents" on public.documents;
create policy "Users manage own documents" on public.documents
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Bucket privado para los apuntes. Los archivos se guardan bajo la carpeta del usuario.
insert into storage.buckets (id, name, public)
values ('studyplanet-files', 'studyplanet-files', false)
on conflict (id) do nothing;

drop policy if exists "Users upload own StudyPlanet files" on storage.objects;
create policy "Users upload own StudyPlanet files" on storage.objects
for insert to authenticated
with check (bucket_id = 'studyplanet-files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users read own StudyPlanet files" on storage.objects;
create policy "Users read own StudyPlanet files" on storage.objects
for select to authenticated
using (bucket_id = 'studyplanet-files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own StudyPlanet files" on storage.objects;
create policy "Users delete own StudyPlanet files" on storage.objects
for delete to authenticated
using (bucket_id = 'studyplanet-files' and (storage.foldername(name))[1] = auth.uid()::text);
