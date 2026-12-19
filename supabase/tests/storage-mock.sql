-- 테스트 전용: Supabase Storage 흉내(PGlite에는 storage 스키마가 없다).
-- 버킷·객체 테이블과 storage.foldername()만 최소로 만든다. 실제 Supabase처럼 objects에 RLS를 켜 둔다.
-- auth.uid()와 anon·authenticated·service_role 역할이 먼저 있어야 한다.
create schema storage;

create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets (id),
  name text not null,
  owner uuid default auth.uid(),
  unique (bucket_id, name)
);

create function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

alter table storage.objects enable row level security;

grant usage on schema storage to anon, authenticated, service_role;
-- 실제 Supabase처럼 anon에도 테이블 권한을 주고, 막는 일은 RLS 정책에 맡긴다.
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;
