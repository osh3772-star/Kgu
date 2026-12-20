-- 2026-12-22 · 인턴·취업 공고 테이블(job_postings) 및 RLS 정책
--
-- 지키는 규칙(AGENTS.md 4~5장):
--   1. 학생에게 보이는 행에는 source_url(http/https)이 필수다.
--   2. AI 추출 결과는 status = 'draft'로만 저장하고, 관리자(is_admin)가 검수·승인한 verified만 학생에게 보인다.
--   3. RLS로 anon·일반 학생의 draft/hidden 조회 및 쓰기를 차단한다.
--   4. 날짜·시각은 timestamptz로 저장하고 KST(+09:00) 기준으로 해석·표시한다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. 열거형
-- ─────────────────────────────────────────────────────────────────────────────

create type public.job_employment_type as enum (
  'intern_exp',     -- 체험형 인턴
  'intern_hire',    -- 채용연계형 인턴
  'field_practice', -- 현장실습
  'entry_fulltime', -- 신입·정규직
  'contract'        -- 단기·계약직
);

create type public.job_posting_status as enum (
  'draft',    -- AI 추출 · 관리자 입력 초안. 학생에게 비공개
  'verified', -- 사람 검수 완료. 학생에게 공개
  'hidden'    -- 숨김·반려. 학생에게 비공개
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. 인턴·취업 공고 테이블
-- ─────────────────────────────────────────────────────────────────────────────

create table public.job_postings (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'curated_db',
  company text not null,
  title text not null,
  employment_type public.job_employment_type not null,
  job_categories jsonb not null default '[]'::jsonb,
  majors jsonb not null default '[]'::jsonb,
  fields jsonb not null default '[]'::jsonb,
  regions jsonb not null default '[]'::jsonb,
  target_grades jsonb not null default '[]'::jsonb,
  allowed_statuses jsonb not null default '[]'::jsonb,
  min_gpa numeric(3, 2),
  required_specs jsonb not null default '[]'::jsonb,
  preferred_skills jsonb not null default '[]'::jsonb,
  required_certs jsonb not null default '[]'::jsonb,
  required_lang text,
  starts_at timestamptz,
  ends_at timestamptz,
  deadline_type text not null default 'fixed',
  compensation text,
  summary text not null default '',
  requirements jsonb not null default '[]'::jsonb,
  preferred jsonb not null default '[]'::jsonb,
  evidence_quote text not null default '',
  source_url text not null,
  extract_hash text,
  status public.job_posting_status not null default 'draft',
  reject_reason text,
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_postings_source_check check (
    source in ('curated_db', 'job_alio', 'saramin')
  ),
  constraint job_postings_company_not_blank check (
    length(btrim(company)) between 1 and 120
  ),
  constraint job_postings_title_not_blank check (
    length(btrim(title)) between 1 and 200
  ),
  constraint job_postings_deadline_type_check check (
    deadline_type in ('fixed', 'rolling', 'until_filled')
  ),
  constraint job_postings_min_gpa_check check (
    min_gpa is null or (min_gpa >= 0 and min_gpa <= 4.5)
  ),
  constraint job_postings_range_check check (
    starts_at is null or ends_at is null or ends_at >= starts_at
  ),
  constraint job_postings_source_url_check check (
    source_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint job_postings_reject_reason_check check (
    reject_reason is null or length(btrim(reject_reason)) between 1 and 500
  ),
  constraint job_postings_arrays_check check (
    jsonb_typeof(job_categories) = 'array'
    and jsonb_typeof(majors) = 'array'
    and jsonb_typeof(fields) = 'array'
    and jsonb_typeof(regions) = 'array'
    and jsonb_typeof(target_grades) = 'array'
    and jsonb_typeof(allowed_statuses) = 'array'
    and jsonb_typeof(required_specs) = 'array'
    and jsonb_typeof(preferred_skills) = 'array'
    and jsonb_typeof(required_certs) = 'array'
    and jsonb_typeof(requirements) = 'array'
    and jsonb_typeof(preferred) = 'array'
  )
);

comment on table public.job_postings is
  '검수 기반 인턴·취업 공고. AI 추출 결과는 draft로 저장하며, 학생에게는 verified만 공개한다.';

create unique index job_postings_extract_hash_uidx
  on public.job_postings (extract_hash)
  where extract_hash is not null and status <> 'hidden';

create index job_postings_status_ends_idx
  on public.job_postings (status, ends_at);

create index job_postings_type_status_idx
  on public.job_postings (employment_type, status);

create trigger job_postings_set_updated_at
  before update on public.job_postings
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. 최소 권한 · RLS 정책
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.job_postings enable row level security;

revoke all on table public.job_postings from anon, authenticated;
grant all on table public.job_postings to service_role;
grant select on table public.job_postings to anon, authenticated;
grant insert, update, delete on table public.job_postings to authenticated;

create policy job_postings_read_verified_anon
  on public.job_postings
  for select
  to anon
  using (status = 'verified');

create policy job_postings_read_verified_or_admin
  on public.job_postings
  for select
  to authenticated
  using (status = 'verified' or public.is_admin());

create policy job_postings_admin_insert
  on public.job_postings
  for insert
  to authenticated
  with check (public.is_admin());

create policy job_postings_admin_update
  on public.job_postings
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy job_postings_admin_delete
  on public.job_postings
  for delete
  to authenticated
  using (public.is_admin());
