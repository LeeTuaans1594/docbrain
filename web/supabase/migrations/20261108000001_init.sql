-- DocBrain — initial schema (F02). Target: Supabase Postgres (pgvector + unaccent).
-- Conventions: every table carries user_id and has RLS `user_id = (select auth.uid())` (ARCHITECTURE §6).

create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create extension if not exists unaccent with schema extensions;

-- unaccent() is only STABLE; wrap it so it can be used in generated columns / indexes.
-- Lets students search without diacritics ("hoi quy" matches "hồi quy").
create or replace function public.immutable_unaccent(text)
returns text
language sql
immutable parallel safe strict
set search_path = ''
as $$ select extensions.unaccent('extensions.unaccent'::regdictionary, $1) $$;

-- ───────────────────────── documents ─────────────────────────
create table public.documents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  kind        text not null check (kind in ('pdf', 'docx')),
  size_bytes  integer not null check (size_bytes > 0),
  unit_count  integer not null check (unit_count between 1 and 600),
  status      text not null default 'uploaded'
              check (status in ('uploaded', 'parsing', 'embedding', 'ready', 'failed')),
  progress    jsonb not null default '{"unitsReceived":0,"chunksTotal":0,"chunksEmbedded":0}',
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index documents_user_created_idx on public.documents (user_id, created_at desc);

-- ───────────────────────── document_units (pages / sections) ─────────────────────────
create table public.document_units (
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  unit_index  integer not null check (unit_index >= 1),
  label       text not null,
  content     text not null,
  primary key (document_id, unit_index)
);

-- ───────────────────────── chunks (retrieval units) ─────────────────────────
create table public.chunks (
  id           bigint generated always as identity primary key,
  document_id  uuid not null references public.documents (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  chunk_index  integer not null,
  unit_start   integer not null,
  unit_end     integer not null check (unit_end >= unit_start),
  content      text not null,
  content_hash text not null,
  embedding    extensions.vector(768),
  fts          tsvector generated always as (to_tsvector('simple', public.immutable_unaccent(content))) stored,
  unique (document_id, chunk_index)
);
create index chunks_document_idx on public.chunks (document_id);
create index chunks_fts_idx on public.chunks using gin (fts);
create index chunks_embedding_idx on public.chunks using hnsw (embedding extensions.vector_cosine_ops);

-- ───────────────────────── RLS ─────────────────────────
alter table public.documents      enable row level security;
alter table public.document_units enable row level security;
alter table public.chunks         enable row level security;

create policy "own documents" on public.documents
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own units" on public.document_units
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own chunks" on public.chunks
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────────────────── functions ─────────────────────────
-- Hybrid search: full-text (unaccented, 'simple' config) + vector cosine, fused with
-- Reciprocal Rank Fusion. Based on Supabase's official hybrid-search guide (ADR 0003).
create or replace function public.hybrid_search(
  p_document_id   uuid,
  query_text      text,
  query_embedding extensions.vector(768),
  match_count     integer default 8,
  full_text_weight float default 1,
  semantic_weight  float default 1,
  rrf_k           integer default 50
)
returns table (chunk_index integer, unit_start integer, unit_end integer, content text, score float)
language sql stable
security invoker
set search_path = ''
as $$
  with full_text as (
    select c.id,
           row_number() over (
             order by ts_rank_cd(c.fts, websearch_to_tsquery('simple', public.immutable_unaccent(query_text))) desc
           ) as rank_ix
    from public.chunks c
    where c.document_id = p_document_id
      and c.user_id = (select auth.uid())
      and c.fts @@ websearch_to_tsquery('simple', public.immutable_unaccent(query_text))
    order by rank_ix
    limit least(match_count, 30) * 2
  ),
  semantic as (
    select c.id,
           row_number() over (order by c.embedding operator(extensions.<=>) query_embedding) as rank_ix
    from public.chunks c
    where c.document_id = p_document_id
      and c.user_id = (select auth.uid())
      and c.embedding is not null
    order by rank_ix
    limit least(match_count, 30) * 2
  )
  select c.chunk_index, c.unit_start, c.unit_end, c.content,
         (coalesce(1.0 / (rrf_k + ft.rank_ix), 0.0) * full_text_weight
        + coalesce(1.0 / (rrf_k + s.rank_ix), 0.0) * semantic_weight)::float as score
  from full_text ft
  full outer join semantic s on ft.id = s.id
  join public.chunks c on c.id = coalesce(ft.id, s.id)
  order by score desc
  limit least(match_count, 30)
$$;

-- Remove chunks overlapping the given units (idempotent re-ingestion with different batch grouping).
create or replace function public.delete_chunks_for_units(p_document_id uuid, p_units integer[])
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.chunks c
  where c.document_id = p_document_id
    and c.user_id = (select auth.uid())
    and exists (select 1 from unnest(p_units) u where u between c.unit_start and c.unit_end)
$$;

grant execute on function public.hybrid_search(uuid, text, extensions.vector, integer, float, float, integer) to authenticated;
grant execute on function public.delete_chunks_for_units(uuid, integer[]) to authenticated;

