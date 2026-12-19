-- 2026-12-19 · 장학닷컴 매니저 저장소 (로그인한 학생 본인 전용)
--
-- 로그인한 학생의 내 정보·서류 카테고리·직접 추가한 장학금·신청 준비함(manager_states),
-- 서류함 파일 정보(vault_files), 파일 본문(Storage 버킷 vault)을 본인만 읽고 쓰게 둔다.
-- 로그인하지 않은 학생은 지금처럼 브라우저에만 저장한다(앱 쪽 처리).
--
-- 사용자 결정(2026-12-19): 저장 위치를 Supabase로 옮기고 로그인과 묶는다. 서류 파일(성적증명서 포함)도
-- 올린다("파일도 올려"). 졸업요건 확인용 성적표 처리(저장하지 않음)와는 다른 흐름이다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. 매니저 상태: 사용자당 한 줄
-- ─────────────────────────────────────────────────────────────────────────────

create table public.manager_states (
  user_id uuid default auth.uid() primary key references auth.users (id) on delete cascade,
  profile jsonb not null default '{}'::jsonb,
  categories jsonb not null default '[]'::jsonb,
  custom_scholarships jsonb not null default '[]'::jsonb,
  prepared jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint manager_states_profile_object check (jsonb_typeof(profile) = 'object'),
  constraint manager_states_categories_array check (jsonb_typeof(categories) = 'array'),
  constraint manager_states_custom_array check (jsonb_typeof(custom_scholarships) = 'array'),
  constraint manager_states_prepared_array check (jsonb_typeof(prepared) = 'array'),
  constraint manager_states_size check (
    octet_length(profile::text) + octet_length(categories::text)
      + octet_length(custom_scholarships::text) + octet_length(prepared::text) < 1000000
  )
);

comment on table public.manager_states is
  '장학닷컴 내 정보·카테고리·직접 추가 장학금·신청 준비함. 앱이 읽을 때 형식을 다시 검사한다. 학번·주민번호·실제 소득 금액은 받지 않는다.';

create trigger manager_states_set_updated_at
  before update on public.manager_states
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. 서류함 파일 정보 (본문은 Storage 버킷 vault의 {user_id}/{id})
-- ─────────────────────────────────────────────────────────────────────────────

create table public.vault_files (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  size bigint not null,
  mime_type text not null default '',
  category text not null default 'etc',
  doc_type text not null default '',
  issued_on date,
  cert_name text not null default '',
  sample boolean not null default false,
  added_at timestamptz not null default now(),
  storage_path text not null,
  primary key (user_id, id),
  constraint vault_files_id_check check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  constraint vault_files_name_check check (length(btrim(name)) between 1 and 255),
  constraint vault_files_size_check check (size between 0 and 31457280),
  constraint vault_files_path_check check (storage_path = user_id::text || '/' || id)
);

comment on table public.vault_files is
  '서류함 파일 정보. 파일 본문은 비공개 버킷 vault에 있고, 본인만 읽고 쓴다.';

create index vault_files_user_added_idx on public.vault_files (user_id, added_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. RLS: 본인 행만
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.manager_states enable row level security;
alter table public.vault_files enable row level security;

revoke all on public.manager_states from anon;
revoke all on public.vault_files from anon;

create policy manager_states_own_all
  on public.manager_states
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy vault_files_own_all
  on public.vault_files
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Storage: 비공개 버킷 vault, 첫 폴더 이름이 본인 id인 파일만
-- ─────────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit)
values ('vault', 'vault', false, 31457280)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;

create policy vault_objects_select_own
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy vault_objects_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy vault_objects_update_own
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy vault_objects_delete_own
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
