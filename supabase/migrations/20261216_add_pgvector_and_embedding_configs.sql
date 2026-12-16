-- ============================================
-- Personal Knowledge Base: pgvector (1024-dim) & CMS Embedding Config
-- ============================================

-- 1. Enable pgvector in extensions schema
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- 2. CMS Embedding configuration (single active config, service_role only)
create table if not exists public.embedding_configs (
  id text primary key default 'default' check (id = 'default'),
  provider varchar(30) not null,
  base_url text not null,
  api_key text not null,
  api_secret text,
  model text not null,
  min_score real not null default 0.4 check (min_score >= 0 and min_score <= 1),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.embedding_configs enable row level security;
revoke all on public.embedding_configs from anon, authenticated, public;
grant select, insert, update, delete on public.embedding_configs to service_role;

drop policy if exists "Service role can do everything on embedding_configs" on public.embedding_configs;
create policy "Service role can do everything on embedding_configs" on public.embedding_configs
  for all to service_role using (true) with check (true);

-- 3. Document chunks with 1024-dim pgvector & metadata for future PDF page/section info
create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.knowledge_documents(id) on delete cascade,
  chunk_index integer not null check (chunk_index >= 1),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  embedding extensions.vector(1024),
  embedding_model text,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);

alter table public.knowledge_chunks enable row level security;
revoke all on public.knowledge_chunks from anon, authenticated, public;
grant select, insert, update, delete on public.knowledge_chunks to service_role;

drop policy if exists "Service role can do everything on knowledge_chunks" on public.knowledge_chunks;
create policy "Service role can do everything on knowledge_chunks" on public.knowledge_chunks
  for all to service_role using (true) with check (true);

create index if not exists idx_knowledge_chunks_embedding_hnsw
  on public.knowledge_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- Backfill existing document chunks and drop legacy jsonb vectors
insert into public.knowledge_chunks (document_id, chunk_index, content)
select d.id, c.ord::integer, c.chunk
from public.knowledge_documents d
cross join lateral unnest(d.chunks) with ordinality as c(chunk, ord)
on conflict (document_id, chunk_index) do nothing;

alter table public.knowledge_documents drop column if exists vectors;
drop policy if exists "Service role can do everything on knowledge_documents" on public.knowledge_documents;
create policy "Service role can do everything on knowledge_documents" on public.knowledge_documents
  for all to service_role using (true) with check (true);
update public.knowledge_documents set model = null
where not exists (
  select 1 from public.knowledge_chunks c
  where c.document_id = public.knowledge_documents.id and c.embedding is not null
);

-- 4. Vector similarity RPC (SECURITY INVOKER, locked to service_role)
create or replace function public.match_knowledge_chunks(
  query_embedding extensions.vector(1024),
  target_model text,
  match_threshold float default 0.4,
  match_count int default 3
)
returns table (
  document_id uuid,
  title text,
  chunk_index int,
  content text,
  similarity float
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    d.id as document_id,
    d.title,
    c.chunk_index,
    c.content,
    1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.knowledge_chunks c
  join public.knowledge_documents d on d.id = c.document_id
  where d.published = true
    and c.embedding is not null
    and c.embedding_model = target_model
    and 1 - (c.embedding operator(extensions.<=>) query_embedding) >= match_threshold
  order by c.embedding operator(extensions.<=>) query_embedding asc
  limit least(greatest(match_count, 1), 20);
$$;

revoke all on function public.match_knowledge_chunks(extensions.vector(1024), text, float, int)
  from public, anon, authenticated;
grant execute on function public.match_knowledge_chunks(extensions.vector(1024), text, float, int)
  to service_role;
