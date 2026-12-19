-- 2026-12-19 · 서류 보관함 보안, AI 추출 검토 단계, 판정 규칙 버전 관리
--
-- 1. 서류 보관함(documents + Storage 'documents' 버킷)
--    - 학생은 구글로 로그인한 뒤 본인 서류만 읽고 쓴다. 관리자도 남의 서류는 못 본다.
--    - 파일은 비공개 버킷에 "<user_id>/..." 경로로 올린다. 공개 링크나 잠깐 열리는 링크는 쓰지 않고,
--      앱이 로그인 세션으로 직접 내려받는다. Storage 정책이 본인 폴더만 허용한다.
-- 2. AI 추출 검토(notice_extractions)
--    - AI가 공지에서 뽑은 조건은 'pending_review'(검토 대기)로만 들어가고, 원문 링크를 반드시 남긴다.
--    - 관리자가 approve_extraction()으로 승인해야 verified 일정이 생겨 학생에게 보인다.
--    - 학생은 검토 대기·반려 기록을 전혀 볼 수 없다.
-- 3. 판정 규칙 버전(fit_rule_sets)
--    - 장학금별 상·중·하 판정 조건을 JSON으로 저장하고 버전을 매긴다.
--    - 한 번 만든 버전의 내용은 고칠 수 없다. 바꾸려면 새 버전을 만들고 활성화한다.
--    - 학생은 활성 버전만 읽는다. 판정은 packages/shared의 judgeFit()이 스크립트로 한다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. 서류 보관함
-- ─────────────────────────────────────────────────────────────────────────────

create type public.document_category as enum (
  'self_intro',  -- 자기소개서
  'transcript',  -- 성적증명서
  'certificate', -- 자격증
  'language',    -- 어학 성적
  'other'        -- 기타
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category public.document_category not null,
  title text not null,
  storage_path text,
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_title_not_blank check (length(btrim(title)) > 0),
  constraint documents_title_length check (char_length(title) <= 100),
  constraint documents_memo_length check (memo is null or char_length(memo) <= 500),
  -- 파일 경로는 반드시 본인 폴더("<user_id>/파일")여야 하고, 상위 폴더로 빠지는 ".."는 막는다.
  constraint documents_storage_path_owner check (
    storage_path is null
    or (
      split_part(storage_path, '/', 1) = user_id::text
      and length(split_part(storage_path, '/', 2)) > 0
      and position('..' in storage_path) = 0
    )
  ),
  constraint documents_storage_path_unique unique (storage_path)
);

comment on table public.documents is
  '서류 보관함. 학생 본인만 읽고 쓴다. 대회 데모에는 가상의 서류만 넣는다.';
comment on column public.documents.storage_path is
  'Storage documents 버킷 안 경로. "<user_id>/파일이름" 형식이며, 파일 없이 메모만 둘 때는 NULL이다.';

create index documents_user_category_idx on public.documents (user_id, category);

create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

revoke all on table public.documents from anon, authenticated;
grant all on table public.documents to service_role;
grant select, insert, update, delete on table public.documents to authenticated;

alter table public.documents enable row level security;

create policy documents_own_select
  on public.documents
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy documents_own_insert
  on public.documents
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy documents_own_update
  on public.documents
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy documents_own_delete
  on public.documents
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Storage: 비공개 버킷. PDF·이미지만, 10MB까지.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- storage.objects 정책: documents 버킷에서는 첫 폴더 이름이 본인 user_id인 파일만 다룬다.
create policy documents_objects_select_own
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy documents_objects_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy documents_objects_update_own
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy documents_objects_delete_own
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. AI 추출 검토
-- ─────────────────────────────────────────────────────────────────────────────

create type public.extraction_status as enum (
  'pending_review', -- 검토 대기. 학생에게 비공개
  'approved',       -- 관리자 승인. verified 일정이 만들어짐
  'rejected'        -- 반려
);

create table public.notice_extractions (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid references public.notices (id) on delete set null,
  source_url text not null,
  engine text not null,
  model_id text,
  extracted jsonb not null,
  evidence_quote text,
  status public.extraction_status not null default 'pending_review',
  schedule_id uuid references public.schedules (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notice_extractions_source_url_check check (
    source_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint notice_extractions_engine_not_blank check (length(btrim(engine)) > 0),
  constraint notice_extractions_extracted_object check (jsonb_typeof(extracted) = 'object'),
  -- 검토 대기면 검토 기록이 없고, 승인·반려면 검토 시각이 있다.
  constraint notice_extractions_review_state check (
    (status = 'pending_review') = (reviewed_at is null)
  ),
  constraint notice_extractions_reject_note check (
    status <> 'rejected' or (review_note is not null and length(btrim(review_note)) > 0)
  )
);

comment on table public.notice_extractions is
  'AI가 공지에서 뽑은 조건 초안. pending_review로만 들어가고, 관리자가 승인해야 일정이 공개된다. 학생은 읽을 수 없다.';
comment on column public.notice_extractions.extracted is
  'AI 출력(정해진 형식만). kind, title, startsAt, endsAt, amount, summary, target, requiredDocuments 등. 원문에 없는 값은 null.';

create index notice_extractions_status_created_idx
  on public.notice_extractions (status, created_at desc);
create index notice_extractions_notice_idx on public.notice_extractions (notice_id);
create index notice_extractions_schedule_idx on public.notice_extractions (schedule_id);

create trigger notice_extractions_set_updated_at
  before update on public.notice_extractions
  for each row execute function public.set_updated_at();

-- 일정이 어느 추출 결과에서 왔는지 남긴다(손으로 넣은 일정은 NULL).
alter table public.schedules
  add column extraction_id uuid unique
    references public.notice_extractions (id) on delete set null;

comment on column public.schedules.extraction_id is
  '이 일정을 만든 AI 추출 기록. 관리자가 직접 넣은 일정은 NULL이다.';

revoke all on table public.notice_extractions from anon, authenticated;
grant all on table public.notice_extractions to service_role;
-- 관리자는 검토 목록을 읽고, 초안을 넣거나 지울 수 있다. 상태 변경은 함수로만 한다.
grant select, insert, delete on table public.notice_extractions to authenticated;

alter table public.notice_extractions enable row level security;

create policy notice_extractions_admin_select
  on public.notice_extractions
  for select
  to authenticated
  using (public.is_admin());

-- 관리자가 직접 넣는 초안도 반드시 검토 대기 상태로 시작한다.
create policy notice_extractions_admin_insert_pending
  on public.notice_extractions
  for insert
  to authenticated
  with check (
    public.is_admin()
    and status = 'pending_review'
    and schedule_id is null
    and reviewed_by is null
  );

create policy notice_extractions_admin_delete
  on public.notice_extractions
  for delete
  to authenticated
  using (public.is_admin());

-- 승인: 추출 결과(필요하면 관리자가 고친 값)로 verified 일정을 만들고, 원문 링크를 그대로 붙인다.
-- p_edits에 kind, title, startsAt, endsAt, target 중 고칠 값만 넣는다.
create or replace function public.approve_extraction(
  p_extraction_id uuid,
  p_edits jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_extraction public.notice_extractions%rowtype;
  v_data jsonb;
  v_schedule_id uuid;
begin
  if not public.is_admin() then
    raise exception '관리자만 승인할 수 있어요.' using errcode = '42501';
  end if;

  if p_edits is null or jsonb_typeof(p_edits) <> 'object' then
    raise exception '고칠 값은 JSON 객체여야 해요.' using errcode = '22023';
  end if;

  select *
    into v_extraction
    from public.notice_extractions
   where id = p_extraction_id
   for update;

  if not found then
    raise exception '추출 기록을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_extraction.status <> 'pending_review' then
    raise exception '이미 검토가 끝난 기록이에요.' using errcode = '55000';
  end if;

  v_data := v_extraction.extracted || p_edits;

  if v_data ? 'target' and jsonb_typeof(v_data -> 'target') <> 'object' then
    raise exception 'target은 JSON 객체여야 해요.' using errcode = '22023';
  end if;

  insert into public.schedules (
    notice_id,
    kind,
    title,
    starts_at,
    ends_at,
    target,
    source_url,
    status,
    verified_by,
    verified_at,
    extraction_id
  )
  values (
    v_extraction.notice_id,
    (v_data ->> 'kind')::public.schedule_kind,
    v_data ->> 'title',
    nullif(v_data ->> 'startsAt', '')::timestamptz,
    nullif(v_data ->> 'endsAt', '')::timestamptz,
    coalesce(v_data -> 'target', '{}'::jsonb),
    v_extraction.source_url,
    'verified',
    (select auth.uid()),
    now(),
    v_extraction.id
  )
  returning id into v_schedule_id;

  update public.notice_extractions
     set status = 'approved',
         schedule_id = v_schedule_id,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = case when p_edits = '{}'::jsonb then null else '관리자가 값을 고쳐 승인' end
   where id = v_extraction.id;

  return v_schedule_id;
end;
$$;

-- 반려: 사유를 꼭 남긴다. 일정은 만들지 않는다.
create or replace function public.reject_extraction(
  p_extraction_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 반려할 수 있어요.' using errcode = '42501';
  end if;

  if p_note is null or length(btrim(p_note)) = 0 then
    raise exception '반려 사유를 적어 주세요.' using errcode = '22023';
  end if;

  update public.notice_extractions
     set status = 'rejected',
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = btrim(p_note)
   where id = p_extraction_id
     and status = 'pending_review';

  if not found then
    raise exception '검토 대기 중인 기록을 찾을 수 없어요.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.approve_extraction(uuid, jsonb) from public, anon;
revoke all on function public.reject_extraction(uuid, text) from public, anon;
grant execute on function public.approve_extraction(uuid, jsonb) to authenticated;
grant execute on function public.reject_extraction(uuid, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. 판정 규칙 버전
-- ─────────────────────────────────────────────────────────────────────────────

create table public.fit_rule_sets (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.scholarship_rules (id) on delete cascade,
  version integer not null,
  rules jsonb not null,
  is_active boolean not null default false,
  source_url text not null,
  change_note text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fit_rule_sets_version_check check (version >= 1),
  constraint fit_rule_sets_rules_shape check (
    jsonb_typeof(rules) = 'object'
    and jsonb_typeof(rules -> 'required') = 'array'
    and jsonb_typeof(rules -> 'preferred') = 'array'
    and jsonb_typeof(rules -> 'levels') = 'object'
  ),
  constraint fit_rule_sets_source_url_check check (
    source_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint fit_rule_sets_rule_version_unique unique (rule_id, version)
);

comment on table public.fit_rule_sets is
  '장학금별 상·중·하 판정 규칙(JSON)과 버전. 버전 내용은 고칠 수 없고, 장학금마다 활성 버전은 하나다.';
comment on column public.fit_rule_sets.rules is
  '{"required":[조건...],"preferred":[조건...],"levels":{"high":n,"mid":n}}. 모양은 packages/shared fitRuleSetSchema가 검증한다.';

create unique index fit_rule_sets_one_active_uidx
  on public.fit_rule_sets (rule_id)
  where is_active;

-- 버전을 비워 두면 다음 번호를 붙인다.
create or replace function public.assign_fit_rule_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.version is null then
    select coalesce(max(version), 0) + 1
      into new.version
      from public.fit_rule_sets
     where rule_id = new.rule_id;
  end if;
  return new;
end;
$$;

-- 만든 버전은 내용을 못 바꾼다. 활성 여부만 바꿀 수 있다.
create or replace function public.protect_fit_rule_set()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.rules is distinct from old.rules
     or new.version is distinct from old.version
     or new.rule_id is distinct from old.rule_id
     or new.source_url is distinct from old.source_url
     or new.change_note is distinct from old.change_note
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception '판정 규칙 버전은 고칠 수 없어요. 새 버전을 만들어 주세요.'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function public.assign_fit_rule_version() from public, anon, authenticated;
revoke all on function public.protect_fit_rule_set() from public, anon, authenticated;

create trigger fit_rule_sets_assign_version
  before insert on public.fit_rule_sets
  for each row execute function public.assign_fit_rule_version();

create trigger fit_rule_sets_protect
  before update on public.fit_rule_sets
  for each row execute function public.protect_fit_rule_set();

-- 활성화: 같은 장학금의 다른 버전을 끄고 이 버전을 켠다.
create or replace function public.activate_fit_rule_set(p_rule_set_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule_id uuid;
begin
  if not public.is_admin() then
    raise exception '관리자만 규칙을 바꿀 수 있어요.' using errcode = '42501';
  end if;

  select rule_id into v_rule_id
    from public.fit_rule_sets
   where id = p_rule_set_id
   for update;

  if not found then
    raise exception '규칙 버전을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  update public.fit_rule_sets
     set is_active = false
   where rule_id = v_rule_id
     and is_active
     and id <> p_rule_set_id;

  update public.fit_rule_sets
     set is_active = true
   where id = p_rule_set_id;
end;
$$;

revoke all on function public.activate_fit_rule_set(uuid) from public, anon;
grant execute on function public.activate_fit_rule_set(uuid) to authenticated;

revoke all on table public.fit_rule_sets from anon, authenticated;
grant all on table public.fit_rule_sets to service_role;
grant select on table public.fit_rule_sets to anon, authenticated;
grant insert, update on table public.fit_rule_sets to authenticated;

alter table public.fit_rule_sets enable row level security;

create policy fit_rule_sets_read_active_anon
  on public.fit_rule_sets
  for select
  to anon
  using (is_active);

create policy fit_rule_sets_read_active_or_admin
  on public.fit_rule_sets
  for select
  to authenticated
  using (is_active or public.is_admin());

-- 새 버전은 꺼진 상태로 만들고, activate_fit_rule_set()으로 켠다.
create policy fit_rule_sets_admin_insert
  on public.fit_rule_sets
  for insert
  to authenticated
  with check (public.is_admin() and not is_active);

create policy fit_rule_sets_admin_update
  on public.fit_rule_sets
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 지우기 정책은 없다. 지난 버전도 판정 근거로 남긴다.
