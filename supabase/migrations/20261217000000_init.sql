-- 2026-12-17 · 초기 스키마 (뼈대)
--
-- 경기대학교 학생 통합 앱의 테이블 10개(9개 + admins)와 RLS 정책.
-- 기준 문서: AGENTS (1).md 부록 A "Supabase 테이블 초안", "로그인과 보안".
--
-- 지키는 규칙
--   1. 학생에게 보이는 scholarship_rules / schedules / graduation_requirements에는 source_url이 필수다.
--   2. schedules는 기본값이 draft이고, RLS가 학생에게 verified만 보여 준다.
--   3. notices.content_hash가 바뀌면 연결된 schedules를 draft로 되돌린다.
--   4. 시각은 모두 timestamptz로 저장하고 Asia/Seoul(KST) 기준으로 해석·표시한다.
--   5. 추측하지 않는다. 모르는 날짜·금액·대상은 NULL로 둔다.
--   6. 성적표 원본과 과목 목록은 저장하지 않는다. graduation_checks.result 요약만 저장한다.
--   7. 쓰기가 서버(서비스 롤)뿐인 테이블에는 authenticated용 INSERT/UPDATE/DELETE 정책을 만들지 않는다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 0. 공통 함수
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. 열거형
-- ─────────────────────────────────────────────────────────────────────────────

create type public.source_kind as enum (
  'notice_board',  -- 공지 게시판
  'public_data',   -- 공공데이터 CSV (예: 한국장학재단)
  'tax_authority', -- 국세청
  'instagram'      -- 학생회 인스타그램 (Graph API)
);

create type public.schedule_kind as enum (
  'scholarship',          -- 장학
  'extracurricular',      -- 비교과 · KGU+ 포인트
  'national_scholarship', -- 국가장학금
  'tax'                   -- 근로장려금 · 종합소득세
);

create type public.schedule_status as enum (
  'draft',    -- AI 추출 · 관리자 입력 초안. 학생에게 비공개
  'verified', -- 사람 검수 완료. 학생에게 공개
  'hidden'    -- 숨김. 학생에게 비공개
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. 관리자
-- ─────────────────────────────────────────────────────────────────────────────

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.admins is
  '관리자(검수자) 목록. 추가·삭제는 서비스 롤(서버)만 한다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. 수집 출처 · 공지
-- ─────────────────────────────────────────────────────────────────────────────

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  school text not null,
  name text not null,
  list_url text,
  kind public.source_kind not null,
  crawl_enabled boolean not null default true,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sources_school_not_blank check (length(btrim(school)) > 0),
  constraint sources_name_not_blank check (length(btrim(name)) > 0),
  constraint sources_list_url_check check (
    list_url is null or list_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint sources_list_url_required check (kind = 'instagram' or list_url is not null)
);

comment on table public.sources is
  '공지 게시판·공공데이터·국세청·인스타그램 등 수집 출처.';

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id) on delete restrict,
  url text not null unique,
  title text not null,
  posted_at timestamptz,
  content_hash text not null,
  raw_markdown text,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notices_url_check check (url ~* '^https?://[^[:space:]]+$'),
  constraint notices_title_not_blank check (length(btrim(title)) > 0),
  constraint notices_content_hash_not_blank check (length(btrim(content_hash)) > 0)
);

comment on table public.notices is
  '수집한 공지 원문. url은 고유하며, content_hash가 바뀌면 연결된 일정을 다시 draft로 돌린다.';
comment on column public.notices.posted_at is
  '공지 게시 시각. KST 기준으로 해석하며, 알 수 없으면 NULL이다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. 장학금 규칙 · 일정
-- ─────────────────────────────────────────────────────────────────────────────

create table public.scholarship_rules (
  id uuid primary key default gen_random_uuid(),
  school text not null,
  program text not null,
  title text not null,
  body_md text not null,
  conditions jsonb not null default '{}'::jsonb,
  source_url text not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scholarship_rules_school_not_blank check (length(btrim(school)) > 0),
  constraint scholarship_rules_program_not_blank check (length(btrim(program)) > 0),
  constraint scholarship_rules_title_not_blank check (length(btrim(title)) > 0),
  constraint scholarship_rules_conditions_object check (jsonb_typeof(conditions) = 'object'),
  constraint scholarship_rules_source_url_check check (
    source_url ~* '^https?://[^[:space:]]+$'
  )
);

comment on table public.scholarship_rules is
  '장학금 규칙을 쉬운 말로 푼 원본. 학생에게 보이는 행에는 source_url이 반드시 있다.';

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid references public.notices (id) on delete set null,
  rule_id uuid references public.scholarship_rules (id) on delete set null,
  kind public.schedule_kind not null,
  title text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  target jsonb not null default '{}'::jsonb,
  source_url text not null,
  status public.schedule_status not null default 'draft',
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schedules_title_not_blank check (length(btrim(title)) > 0),
  constraint schedules_target_object check (jsonb_typeof(target) = 'object'),
  constraint schedules_source_url_check check (
    source_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint schedules_range_check check (
    starts_at is null or ends_at is null or ends_at >= starts_at
  )
);

comment on table public.schedules is
  '학생 캘린더에 보이는 일정. AI 추출 결과는 반드시 draft로 저장하고, RLS는 verified만 학생에게 공개한다.';
comment on column public.schedules.starts_at is
  '신청 시작 시각. KST 기준으로 해석한다. 공지에 없으면 NULL이다.';
comment on column public.schedules.ends_at is
  '신청 마감 시각. KST 기준으로 해석한다. 공지에 없으면 NULL이다.';
comment on column public.schedules.target is
  '대상 조건(예: 학년, 학기 수). 공지에 없으면 빈 객체로 두고 추측하지 않는다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. 사용자 프로필 · 관심 · 알림
-- ─────────────────────────────────────────────────────────────────────────────

create table public.profiles (
  user_id uuid default auth.uid() primary key references auth.users (id) on delete cascade,
  school text not null default '경기대학교',
  grade smallint,
  semester_count smallint,
  major text,
  has_parttime_job boolean,
  income_band smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_school_not_blank check (length(btrim(school)) > 0),
  constraint profiles_major_not_blank check (major is null or length(btrim(major)) > 0),
  constraint profiles_grade_check check (grade is null or grade between 1 and 6),
  constraint profiles_semester_count_check check (
    semester_count is null or semester_count between 0 and 20
  ),
  constraint profiles_income_band_check check (
    income_band is null or income_band between 1 and 10
  )
);

comment on table public.profiles is
  '학생 프로필. 학번·주민번호·실제 소득 금액은 저장하지 않는다.';
comment on column public.profiles.income_band is
  '선택 입력(1~10). 비워 두어도 앱이 동작해야 하며, 입력 목적을 설명하고 동의를 받는다.';

create table public.interests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind public.schedule_kind,
  rule_id uuid references public.scholarship_rules (id) on delete cascade,
  notify_days_before smallint not null default 3,
  created_at timestamptz not null default now(),
  constraint interests_target_check check ((kind is null) <> (rule_id is null)),
  constraint interests_notify_days_check check (notify_days_before between 0 and 60)
);

comment on table public.interests is
  '관심 일정 종류(kind) 또는 특정 장학금 규칙(rule_id) 하나를 등록한다.';

create unique index interests_user_kind_uidx
  on public.interests (user_id, kind)
  where rule_id is null;

create unique index interests_user_rule_uidx
  on public.interests (user_id, rule_id)
  where rule_id is not null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  schedule_id uuid not null references public.schedules (id) on delete cascade,
  send_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_unique_per_schedule unique (user_id, schedule_id, send_at)
);

comment on table public.notifications is
  '알림 발송 예약. 학생은 본인 행을 읽기만 하고, 쓰기는 서버만 한다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. 졸업요건 · 남은 학점 확인
-- ─────────────────────────────────────────────────────────────────────────────

create table public.graduation_requirements (
  id uuid primary key default gen_random_uuid(),
  school text not null,
  major text not null,
  admission_year smallint not null,
  area text not null,
  min_credits numeric(5, 1) not null,
  required_courses jsonb not null default '[]'::jsonb,
  source_url text not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint graduation_requirements_school_not_blank check (length(btrim(school)) > 0),
  constraint graduation_requirements_major_not_blank check (length(btrim(major)) > 0),
  constraint graduation_requirements_area_not_blank check (length(btrim(area)) > 0),
  constraint graduation_requirements_admission_year_check check (
    admission_year between 2000 and 2100
  ),
  constraint graduation_requirements_min_credits_check check (min_credits >= 0),
  constraint graduation_requirements_courses_array check (
    jsonb_typeof(required_courses) = 'array'
  ),
  constraint graduation_requirements_source_url_check check (
    source_url ~* '^https?://[^[:space:]]+$'
  ),
  constraint graduation_requirements_unique unique (school, major, admission_year, area)
);

comment on table public.graduation_requirements is
  '학과·입학연도별 졸업요건. 관리자가 직접 넣고 검수한다.';

create table public.graduation_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  major text not null,
  admission_year smallint not null,
  requirement_version text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  constraint graduation_checks_major_not_blank check (length(btrim(major)) > 0),
  constraint graduation_checks_admission_year_check check (
    admission_year between 2000 and 2100
  ),
  constraint graduation_checks_requirement_version_not_blank check (
    length(btrim(requirement_version)) > 0
  ),
  constraint graduation_checks_result_object check (jsonb_typeof(result) = 'object')
);

comment on table public.graduation_checks is
  '영역별 이수·남은 학점과 빠진 과목 이름만 저장한다. 성적표 원본과 과목 목록은 저장하지 않는다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. 인덱스
-- ─────────────────────────────────────────────────────────────────────────────

create index sources_school_kind_idx on public.sources (school, kind);
create index notices_source_fetched_idx on public.notices (source_id, fetched_at desc);
create index scholarship_rules_school_idx on public.scholarship_rules (school);
create index schedules_status_starts_idx on public.schedules (status, starts_at);
create index schedules_kind_starts_idx on public.schedules (kind, starts_at);
create index schedules_notice_idx on public.schedules (notice_id);
create index schedules_rule_idx on public.schedules (rule_id);
create index interests_user_idx on public.interests (user_id);
create index interests_rule_idx on public.interests (rule_id);
create index notifications_schedule_idx on public.notifications (schedule_id);
create index graduation_requirements_lookup_idx
  on public.graduation_requirements (school, major, admission_year);
create index graduation_checks_user_created_idx
  on public.graduation_checks (user_id, created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. 트리거
-- ─────────────────────────────────────────────────────────────────────────────

create trigger sources_set_updated_at
  before update on public.sources
  for each row execute function public.set_updated_at();

create trigger notices_set_updated_at
  before update on public.notices
  for each row execute function public.set_updated_at();

create trigger scholarship_rules_set_updated_at
  before update on public.scholarship_rules
  for each row execute function public.set_updated_at();

create trigger schedules_set_updated_at
  before update on public.schedules
  for each row execute function public.set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger graduation_requirements_set_updated_at
  before update on public.graduation_requirements
  for each row execute function public.set_updated_at();

-- 변경 감지: notices.content_hash가 바뀌면 연결된 일정을 다시 draft로 돌린다.
create or replace function public.reset_schedules_on_notice_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.schedules
     set status = 'draft',
         verified_by = null,
         verified_at = null
   where notice_id = new.id
     and (
       status <> 'draft'
       or verified_by is not null
       or verified_at is not null
     );

  return new;
end;
$$;

revoke all on function public.reset_schedules_on_notice_change()
  from public, anon, authenticated;

create trigger notices_reset_schedules_on_hash_change
  after update of content_hash on public.notices
  for each row
  when (old.content_hash is distinct from new.content_hash)
  execute function public.reset_schedules_on_notice_change();

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. 관리자 판별 함수 · 권한
-- ─────────────────────────────────────────────────────────────────────────────

-- admins 테이블 정책이 자기 자신을 조회하면 RLS가 재귀하므로 security definer 함수로 분리한다.
create or replace function public.is_admin()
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
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Supabase 기본 grant에 맡기지 않고 테이블별로 최소 권한만 준다. service_role은 RLS를 우회하는 서버 역할이다.
revoke all on table
  public.admins,
  public.sources,
  public.notices,
  public.scholarship_rules,
  public.schedules,
  public.profiles,
  public.interests,
  public.notifications,
  public.graduation_requirements,
  public.graduation_checks
from anon, authenticated;

grant all on table
  public.admins,
  public.sources,
  public.notices,
  public.scholarship_rules,
  public.schedules,
  public.profiles,
  public.interests,
  public.notifications,
  public.graduation_requirements,
  public.graduation_checks
to service_role;

-- 관리자 테이블: 본인 여부만 읽기(비관리자도 자기 행이 없는지 확인 가능). 쓰기 권한 없음.
grant select on table public.admins to authenticated;

-- 수집 테이블: 관리자만 읽고 쓴다. 크론은 service_role로 쓴다.
grant select, insert, update, delete on table public.sources to authenticated;
grant select, insert, update, delete on table public.notices to authenticated;

-- 공개 정보: 읽기는 누구나, 쓰기는 관리자만.
grant select on table public.scholarship_rules to anon, authenticated;
grant insert, update, delete on table public.scholarship_rules to authenticated;

grant select on table public.schedules to anon, authenticated;
grant insert, update, delete on table public.schedules to authenticated;

grant select on table public.graduation_requirements to anon, authenticated;
grant insert, update, delete on table public.graduation_requirements to authenticated;

-- 개인 정보: 본인 행만. 알림·졸업확인 결과 쓰기는 서버만.
grant select, insert, update, delete on table public.profiles to authenticated;
grant select, insert, update, delete on table public.interests to authenticated;
grant select on table public.notifications to authenticated;
grant select, delete on table public.graduation_checks to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. RLS (10개 테이블 모두 켬)
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.admins enable row level security;
alter table public.sources enable row level security;
alter table public.notices enable row level security;
alter table public.scholarship_rules enable row level security;
alter table public.schedules enable row level security;
alter table public.profiles enable row level security;
alter table public.interests enable row level security;
alter table public.notifications enable row level security;
alter table public.graduation_requirements enable row level security;
alter table public.graduation_checks enable row level security;

-- admins: 본인 또는 관리자만 읽는다. INSERT/UPDATE/DELETE 정책은 없다(서버 전용).
create policy admins_select_self_or_admin
  on public.admins
  for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- sources · notices: 관리자 전체 조작
create policy sources_admin_all
  on public.sources
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy notices_admin_all
  on public.notices
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- scholarship_rules: 모두 읽기, 관리자만 쓰기
create policy scholarship_rules_read_all
  on public.scholarship_rules
  for select
  to anon, authenticated
  using (true);

create policy scholarship_rules_admin_insert
  on public.scholarship_rules
  for insert
  to authenticated
  with check (public.is_admin());

create policy scholarship_rules_admin_update
  on public.scholarship_rules
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy scholarship_rules_admin_delete
  on public.scholarship_rules
  for delete
  to authenticated
  using (public.is_admin());

-- schedules: 학생은 verified만, 관리자는 전체. 쓰기는 관리자만.
create policy schedules_read_verified_anon
  on public.schedules
  for select
  to anon
  using (status = 'verified');

create policy schedules_read_verified_or_admin
  on public.schedules
  for select
  to authenticated
  using (status = 'verified' or public.is_admin());

create policy schedules_admin_insert
  on public.schedules
  for insert
  to authenticated
  with check (public.is_admin());

create policy schedules_admin_update
  on public.schedules
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy schedules_admin_delete
  on public.schedules
  for delete
  to authenticated
  using (public.is_admin());

-- profiles: 본인 행만 읽고 쓰기
create policy profiles_own_all
  on public.profiles
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- interests: 본인 행만 읽고 쓰기
create policy interests_own_all
  on public.interests
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- notifications: 본인 행 읽기만. INSERT/UPDATE/DELETE 정책은 없다(서버 전용).
create policy notifications_select_own
  on public.notifications
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- graduation_requirements: 모두 읽기, 관리자만 쓰기
create policy graduation_requirements_read_all
  on public.graduation_requirements
  for select
  to anon, authenticated
  using (true);

create policy graduation_requirements_admin_insert
  on public.graduation_requirements
  for insert
  to authenticated
  with check (public.is_admin());

create policy graduation_requirements_admin_update
  on public.graduation_requirements
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy graduation_requirements_admin_delete
  on public.graduation_requirements
  for delete
  to authenticated
  using (public.is_admin());

-- graduation_checks: 본인이 읽고 지우기만. INSERT/UPDATE 정책은 없다(서버 전용).
create policy graduation_checks_select_own
  on public.graduation_checks
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy graduation_checks_delete_own
  on public.graduation_checks
  for delete
  to authenticated
  using (user_id = (select auth.uid()));
