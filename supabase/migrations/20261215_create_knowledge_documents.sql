-- Personal knowledge managed by the server-side CMS.
create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  chunks text[] not null check (cardinality(chunks) > 0),
  model text,
  vectors jsonb,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.knowledge_documents enable row level security;
revoke all on public.knowledge_documents from anon, authenticated, public;
grant select, insert, update, delete on public.knowledge_documents to service_role;
