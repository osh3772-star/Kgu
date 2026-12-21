-- 2026-12-24 · 온통청년 청년정책API 캐시 테이블(youth_policies) 및 RLS 정책
--
-- 지키는 규칙(AGENTS.md 4~5장):
--   1. 학생에게 보이는 모든 행은 http(s) 원문 URL(source_url)을 반드시 가진다.
--   2. 공개 정부 API(온통청년) 원문 데이터를 크론·관리자 동기화(service_role)로만 적재한다.
--   3. 클라이언트는 읽기(SELECT)만 가능하고 INSERT/UPDATE/DELETE는 RLS·권한으로 차단한다.

create table public.youth_policies (
  plcy_no text primary key,
  title text not null,
  lclsf_nm text not null default '',
  mclsf_nm text not null default '',
  keywords jsonb not null default '[]'::jsonb,
  summary text not null default '',
  support text not null default '',
  min_age integer,
  max_age integer,
  age_limited boolean not null default false,
  school_cd text,
  major_cd text,
  job_cd text,
  earn_cnd_se_cd text,
  earn_min_amt integer,
  earn_max_amt integer,
  extra_qual text not null default '',
  regions jsonb not null default '[]'::jsonb,
  zip_codes jsonb not null default '[]'::jsonb,
  is_nationwide boolean not null default false,
  apply_period_raw text not null default '',
  start_date date,
  end_date date,
  date_source text not null default 'none',
  apply_method text not null default '',
  documents text not null default '',
  source_url text not null,
  ref_url text,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint youth_policies_plcy_no_check check (
    length(btrim(plcy_no)) between 1 and 60
  ),
  constraint youth_policies_title_not_blank check (
    length(btrim(title)) between 1 and 300
  ),
  constraint youth_policies_age_bounds_check check (
    (min_age is null or min_age between 1 and 99)
    and (max_age is null or max_age between 1 and 99)
    and (min_age is null or max_age is null or max_age >= min_age)
  ),
  constraint youth_policies_earn_bounds_check check (
    (earn_min_amt is null or earn_min_amt >= 0)
    and (earn_max_amt is null or earn_max_amt >= 0)
    and (earn_min_amt is null or earn_max_amt is null or earn_max_amt >= earn_min_amt)
  ),
  constraint youth_policies_date_range_check check (
    start_date is null or end_date is null or end_date >= start_date
  ),
  constraint youth_policies_date_source_check check (
    date_source in ('apply', 'business', 'none')
  ),
  constraint youth_policies_source_url_check check (
    source_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint youth_policies_ref_url_check check (
    ref_url is null or ref_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint youth_policies_arrays_check check (
    jsonb_typeof(keywords) = 'array'
    and jsonb_typeof(regions) = 'array'
    and jsonb_typeof(zip_codes) = 'array'
  )
);

comment on table public.youth_policies is
  '온통청년 청년정책API 동기화 테이블. 쓰기는 service_role 전용이며 학생·방문자는 공개 읽기만 허용한다.';

create index youth_policies_end_date_idx
  on public.youth_policies (end_date asc nulls last, synced_at desc);

create index youth_policies_category_end_idx
  on public.youth_policies (lclsf_nm, end_date asc nulls last);

create index youth_policies_nationwide_end_idx
  on public.youth_policies (is_nationwide, end_date asc nulls last);

create trigger youth_policies_set_updated_at
  before update on public.youth_policies
  for each row execute function public.set_updated_at();

alter table public.youth_policies enable row level security;

revoke all on table public.youth_policies from anon, authenticated;
grant all on table public.youth_policies to service_role;
grant select on table public.youth_policies to anon, authenticated;

create policy youth_policies_read_all
  on public.youth_policies
  for select
  to anon, authenticated
  using (true);
