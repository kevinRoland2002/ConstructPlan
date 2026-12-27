-- ConstructPlan: esquema inicial (proyectos y elementos) + bucket de archivos.
--
-- ADVERTENCIA DE SEGURIDAD (PROTOTIPO):
-- Las políticas RLS de abajo dan lectura y ESCRITURA PÚBLICA al rol `anon`
-- (sin Supabase Auth) para poder prototipar rápido. Cualquiera con la anon
-- key puede leer, crear y modificar proyectos, elementos y archivos.
-- NO usar así en producción.
-- Para endurecerlo:
--   1. Activar Supabase Auth y exigir sesión en el front.
--   2. Añadir `owner_id uuid references auth.users (id)` a public.projects.
--   3. Reemplazar las políticas `anon` por políticas `authenticated` que
--      filtren por `owner_id = auth.uid()` (en elements, vía join/exists
--      contra su proyecto).
--   4. Hacer privado el bucket y servir archivos con URLs firmadas,
--      con políticas de Storage por carpeta de usuario.
-- Nota: no se concede DELETE a anon ni siquiera en el prototipo.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- 'plan': plano 2D procesado por IA; 'model': modelo 3D subido (.glb/.obj).
  kind text check (kind in ('plan', 'model')),
  -- Ruta del archivo original dentro del bucket 'constructplan-files'.
  source_path text,
  -- Relación ancho/alto de la imagen del plano (si se conoce).
  aspect_ratio numeric check (
    aspect_ratio is null or (aspect_ratio >= 0.2 and aspect_ratio <= 5)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.elements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete cascade,
  -- Id estable dentro del proyecto (p. ej. 'pared_1' del análisis del plano,
  -- o el nombre de la parte en un modelo 3D).
  element_key text not null,
  type text check (type in ('wall', 'door', 'window', 'pipe', 'part')),
  label text not null,
  status text check (status in ('Pending', 'In Progress', 'Completed'))
    default 'Pending',
  -- Segmento en coordenadas de plano normalizadas 0-100 (origen arriba a la
  -- izquierda). Nulos para partes de modelo 3D, que no tienen segmento 2D.
  coord_inicio_x numeric check (coord_inicio_x >= 0 and coord_inicio_x <= 100),
  coord_inicio_y numeric check (coord_inicio_y >= 0 and coord_inicio_y <= 100),
  coord_fin_x numeric check (coord_fin_x >= 0 and coord_fin_x <= 100),
  coord_fin_y numeric check (coord_fin_y >= 0 and coord_fin_y <= 100),
  sort_order int default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, element_key)
);

create index if not exists elements_project_id_idx
  on public.elements (project_id, sort_order);

-- ---------------------------------------------------------------------------
-- Trigger updated_at
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

drop trigger if exists elements_set_updated_at on public.elements;
create trigger elements_set_updated_at
  before update on public.elements
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: políticas PROTOTIPO para anon (ver advertencia al inicio del archivo)
-- select/insert/update públicos, sin delete.
-- ---------------------------------------------------------------------------

alter table public.projects enable row level security;
alter table public.elements enable row level security;

drop policy if exists "prototipo anon select projects" on public.projects;
create policy "prototipo anon select projects"
  on public.projects for select
  to anon
  using (true);

drop policy if exists "prototipo anon insert projects" on public.projects;
create policy "prototipo anon insert projects"
  on public.projects for insert
  to anon
  with check (true);

drop policy if exists "prototipo anon update projects" on public.projects;
create policy "prototipo anon update projects"
  on public.projects for update
  to anon
  using (true)
  with check (true);

drop policy if exists "prototipo anon select elements" on public.elements;
create policy "prototipo anon select elements"
  on public.elements for select
  to anon
  using (true);

drop policy if exists "prototipo anon insert elements" on public.elements;
create policy "prototipo anon insert elements"
  on public.elements for insert
  to anon
  with check (true);

drop policy if exists "prototipo anon update elements" on public.elements;
create policy "prototipo anon update elements"
  on public.elements for update
  to anon
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- Storage: bucket público de archivos (planos y modelos)
-- Misma advertencia: escritura pública para anon solo por prototipo.
-- En producción: bucket privado + URLs firmadas + políticas por usuario.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'constructplan-files',
  'constructplan-files',
  true,
  52428800, -- 50 MB
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'model/gltf-binary',   -- .glb
    'model/gltf+json',     -- .gltf
    'application/octet-stream' -- .obj (sin MIME propio fiable)
  ]
)
on conflict (id) do nothing;

drop policy if exists "prototipo anon select constructplan-files" on storage.objects;
create policy "prototipo anon select constructplan-files"
  on storage.objects for select
  to anon
  using (bucket_id = 'constructplan-files');

drop policy if exists "prototipo anon insert constructplan-files" on storage.objects;
create policy "prototipo anon insert constructplan-files"
  on storage.objects for insert
  to anon
  with check (bucket_id = 'constructplan-files');

drop policy if exists "prototipo anon update constructplan-files" on storage.objects;
create policy "prototipo anon update constructplan-files"
  on storage.objects for update
  to anon
  using (bucket_id = 'constructplan-files')
  with check (bucket_id = 'constructplan-files');
