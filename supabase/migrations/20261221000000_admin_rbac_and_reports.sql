-- 2026-12-21 · 2단계 관리자 권한(owner/staff) · 카탈로그 연결 · 익명 학생 제보함(C안)
--
-- 목적:
--   1. 학교 장학팀(staff)은 공고·일정·익명 제보만 관리하고 학생 개인 DB 및 시스템/계정 관리에 접근하지 못한다.
--   2. 웹 총괄(owner)은 위 권한에 더해 장학팀 계정 관리·수집 출처(sources) 관리·운영 현황 조회가 가능하다.
--   3. schedules.catalog_key로 대표 카탈로그 항목과 연결해 /recommend 중복 카드 생성을 막는다.
--   4. schedule_reports는 service_role 전용으로 닫아 staff가 reporter_user_id를 직접 조회하지 못하게 한다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. public.admins 역할 분리 (owner vs staff)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.admins
  add column if not exists role text not null default 'staff',
  add column if not exists label text;

alter table public.admins
  drop constraint if exists admins_role_check;
alter table public.admins
  add constraint admins_role_check check (role in ('owner', 'staff'));

alter table public.admins
  drop constraint if exists admins_label_check;
alter table public.admins
  add constraint admins_label_check check (
    label is null or length(btrim(label)) between 1 and 80
  );

-- 마이그레이션 적용 시점의 기존 관리자는 시스템 총괄(owner)로 승격한다.
update public.admins
   set role = 'owner'
 where role = 'staff';

comment on column public.admins.role is
  'owner(웹 총괄 관리자) 또는 staff(학교 장학팀 공고 관리자).';
comment on column public.admins.label is
  '관리자 표시 이름(예: 웹 총괄, 경기대 장학팀).';

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.admins
     where user_id = (select auth.uid())
       and role = 'owner'
  );
$$;

revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- admins: staff는 본인 행만, owner는 전체 관리자 행을 조회한다. 쓰기는 여전히 서버 전용.
drop policy if exists admins_select_self_or_admin on public.admins;
drop policy if exists admins_select_self_or_owner on public.admins;
create policy admins_select_self_or_owner
  on public.admins
  for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_owner());

-- sources: 수집 출처 관리는 owner 전용.
drop policy if exists sources_admin_all on public.sources;
drop policy if exists sources_owner_all on public.sources;
create policy sources_owner_all
  on public.sources
  for all
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. public.schedules 카탈로그 연결 · 수정 감사 컬럼
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.schedules
  add column if not exists catalog_key text,
  add column if not exists updated_by uuid references auth.users (id) on delete set null;

alter table public.schedules
  drop constraint if exists schedules_catalog_key_check;
alter table public.schedules
  add constraint schedules_catalog_key_check check (
    catalog_key is null or catalog_key ~ '^[a-z0-9_-]{1,64}$'
  );

comment on column public.schedules.catalog_key is
  '대표 카탈로그 ID(예: nat1, natwork, mj1, mj2). 같은 ID가 있으면 중복 카드 대신 최신 일정으로 합친다.';
comment on column public.schedules.updated_by is
  '마지막으로 초안·일정 내용이나 상태를 바꾼 관리자 UUID.';

create index if not exists schedules_catalog_key_idx
  on public.schedules (catalog_key)
  where catalog_key is not null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. public.schedule_reports (익명 오류신고 · 빠진 공고 제보, service_role 전용)
-- ─────────────────────────────────────────────────────────────────────────────

create type public.report_kind as enum (
  'error_report',   -- 기존 공고 정보 오류 신고
  'missing_notice'  -- 빠진 장학금 공고 제보
);

create type public.report_status as enum (
  'pending',   -- 처리 대기
  'converted', -- AI 초안(draft)으로 전환됨
  'resolved',  -- 확인·반영 완료
  'dismissed'  -- 무시·종결
);

create table public.schedule_reports (
  id uuid primary key default gen_random_uuid(),
  kind public.report_kind not null,
  schedule_id uuid references public.schedules (id) on delete set null,
  catalog_key text,
  target_title text,
  reason_code text not null,
  source_url text,
  message text not null,
  reporter_user_id uuid not null references auth.users (id) on delete cascade,
  status public.report_status not null default 'pending',
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_note text,
  converted_schedule_id uuid references public.schedules (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schedule_reports_catalog_key_check check (
    catalog_key is null or catalog_key ~ '^[a-z0-9_-]{1,64}$'
  ),
  constraint schedule_reports_target_title_check check (
    target_title is null or length(btrim(target_title)) between 1 and 200
  ),
  constraint schedule_reports_reason_code_check check (
    reason_code in (
      'deadline_changed',
      'eligibility_wrong',
      'amount_wrong',
      'broken_link',
      'missing_notice',
      'other'
    )
  ),
  constraint schedule_reports_source_url_check check (
    source_url is null or source_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint schedule_reports_message_check check (
    length(btrim(message)) between 5 and 2000
  ),
  constraint schedule_reports_resolved_note_check check (
    resolved_note is null or length(btrim(resolved_note)) between 1 and 500
  )
);

comment on table public.schedule_reports is
  '익명 학생 오류신고·공고 제보. Workers API(service_role)만 읽고 쓰며, 관리자 응답에는 reporter_user_id를 넣지 않는다.';

create index schedule_reports_status_created_idx
  on public.schedule_reports (status, created_at desc);

create index schedule_reports_reporter_created_idx
  on public.schedule_reports (reporter_user_id, created_at desc);

create trigger schedule_reports_set_updated_at
  before update on public.schedule_reports
  for each row execute function public.set_updated_at();

alter table public.schedule_reports enable row level security;

revoke all on table public.schedule_reports from anon, authenticated;
grant all on table public.schedule_reports to service_role;
