-- 학교 자료 표. 설계용 초안이라 아직 마이그레이션이 아니다.
-- 구현 1번 작업에서 supabase/migrations/로 옮긴다. 설명은 docs/school-data-build.md에 있다.
--
-- 먼저 있어야 하는 것: 20270101000000_wiki.sql(source_docs, wiki_docs, wiki_blocks)
--
-- 지키는 것
--   1. 학교는 이름(글자)으로 잇는다. 이미 있는 표가 모두 school text를 쓴다.
--   2. schedules.school이 비면 전국 공통이다(국가장학금, 세금).
--   3. 원문에서 본 값은 근거 문장과 원문이 꼭 있다.
--   4. 사람이 확인한 것만 학생에게 보인다.
--   5. 담당자는 자기 학교만 고친다. 전국 공통은 총괄만 고친다.
--   6. 막은 사이트와 로그인 사이트는 자동으로 볼 수 없다(표가 막는다).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. 학교
-- ─────────────────────────────────────────────────────────────────────────────

create table public.schools (
  -- 다른 표의 school과 같은 글자. 예: 경기대학교
  name text primary key,
  short_name text not null,
  -- university 4년제 · college 전문대
  kind text not null,
  -- 시도 이름. 교외 장학금의 "비수도권 대학만" 같은 조건을 판정한다
  region text not null,
  capital_area boolean not null generated always as (region in ('서울', '경기', '인천')) stored,
  campuses text[] not null default '{}',
  -- 평점 만점. 모르면 비운다
  gpa_max numeric(2, 1),
  -- 학교 주소. 바꾼 뒤 옛 주소가 남은 곳이 있다(충북대: cbnu.ac.kr, chungbuk.ac.kr)
  domains text[] not null default '{}',
  -- 대학알리미 학교 코드
  official_code text,
  -- hidden 목록에 없음 · base 고를 수 있지만 교내 자료는 아직 · open 교내 자료까지 열림
  stage text not null default 'hidden',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schools_name_check check (length(btrim(name)) between 2 and 60),
  constraint schools_short_name_check check (length(btrim(short_name)) between 2 and 20),
  constraint schools_kind_check check (kind in ('university', 'college')),
  constraint schools_region_check check (
    region in ('서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주')
  ),
  constraint schools_gpa_max_check check (gpa_max in (4.0, 4.3, 4.5)),
  constraint schools_stage_check check (stage in ('hidden', 'base', 'open'))
);

comment on table public.schools is '학교. name은 다른 표의 school과 같은 글자다.';

create trigger schools_set_updated_at
  before update on public.schools
  for each row execute function public.set_updated_at();

insert into public.schools (name, short_name, kind, region, campuses, gpa_max, domains, official_code, stage)
values ('경기대학교', '경기대', 'university', '경기', '{수원,서울}', 4.5, '{kyonggi.ac.kr,kgu.ac.kr}', '0000056', 'open');

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. 학교 지도: 사이트마다 무엇이 있고 어떻게 읽나
-- ─────────────────────────────────────────────────────────────────────────────

create table public.school_sites (
  id uuid primary key default gen_random_uuid(),
  school text not null references public.schools (name) on update cascade,
  role text not null,
  url text not null,
  -- fetch 그냥 읽기 · browser 브라우저로 그려야 읽힘 · lmx 규정관리시스템 · law 국가법령정보센터
  reader text not null default 'fetch',
  -- open 허용 · blocked robots.txt가 막음 · login 로그인해야 보임
  access text not null default 'open',
  check_every text not null default 'week',
  -- 게시판이면 공지가 쌓이는 수집 출처
  source_id uuid references public.sources (id) on delete set null,
  last_ok_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_sites_school_url_key unique (school, url),
  constraint school_sites_role_check check (role in (
    'main', 'scholarship', 'scholarship_board', 'notice_board', 'calendar', 'rules', 'admission', 'dorm', 'library',
    'career', 'intern', 'global', 'counsel', 'points', 'portal', 'other'
  )),
  constraint school_sites_url_check check (url ~* '^https?://[^[:space:]]+$'),
  constraint school_sites_reader_check check (reader in ('fetch', 'browser', 'lmx', 'law')),
  constraint school_sites_access_check check (access in ('open', 'blocked', 'login')),
  constraint school_sites_check_every_check check (check_every in ('day', 'week', 'month', 'year', 'never')),
  -- 막은 곳과 로그인하는 곳은 자동으로 보지 않는다
  constraint school_sites_auto_only_open check (access = 'open' or check_every = 'never')
);

create index school_sites_due_idx on public.school_sites (check_every, last_ok_at) where check_every <> 'never';

comment on table public.school_sites is '학교 지도. 막은 사이트는 check_every가 never여야 한다.';

create trigger school_sites_set_updated_at
  before update on public.school_sites
  for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. 기준표: 모든 학교가 채우는 52칸
-- ─────────────────────────────────────────────────────────────────────────────

create table public.info_items (
  id text primary key,
  area text not null,
  name text not null,
  position integer not null unique,
  -- 학생이 실제로 물을 말
  questions jsonb not null,
  -- 글에서 찾을 낱말
  words text[] not null,
  check_every text not null default 'week',
  -- 이 칸이 채우는 위키 주제. 예: course/retake-and-warning
  wiki_slug text,
  constraint info_items_id_check check (id ~ '^[a-z][a-z_]{1,29}$'),
  constraint info_items_area_check check (area in ('학사', '장학', '생활', '취업', '기본')),
  constraint info_items_questions_check check (
    jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 10
  ),
  constraint info_items_words_check check (cardinality(words) between 1 and 20),
  constraint info_items_check_every_check check (check_every in ('day', 'week', 'month', 'year'))
);

comment on table public.info_items is '기준표. 한 줄을 더하면 모든 학교에서 그 칸이 비어 보인다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. 읽은 값
-- ─────────────────────────────────────────────────────────────────────────────

-- 원문 표에 학교와 보관함을 잇는다
alter table public.source_docs
  add column school text references public.schools (name) on update cascade,
  add column site_id uuid references public.school_sites (id) on delete set null,
  -- 쪽에 적힌 최종수정일
  add column modified_on date,
  -- 보관함 안의 파일 이름. 보관함은 저장소 밖에 있다
  add column archive_file text,
  add column last_seen_at timestamptz;

-- 장학금 하나가 한 줄이다. 조건과 금액은 아래 facts에 장학금마다 16칸씩 들어간다
alter table public.scholarship_rules
  -- 수집기가 같은 장학금을 다시 찾는 이름. 예: kw-merit
  add column slug text,
  -- enrolled 재학생 · freshman 신입생 · office 부서나 대상이 따로 있음
  add column audience text not null default 'enrolled',
  -- 모르면 비운다
  add column recurring text,
  add column once_per_student boolean not null default false,
  -- 조건이 맞아도 학교가 추천이나 석차로 뽑는다
  add column school_picks boolean not null default false,
  -- 앱이 판정하지 못해 학생이 확인할 것. 하나라도 있으면 "잘 맞아요"가 되지 않는다
  add column asks text[] not null default '{}',
  -- expected_windows의 title. 예: 교내장학금 1차 신청
  add column window_title text,
  add constraint scholarship_rules_slug_key unique (school, slug),
  add constraint scholarship_rules_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  add constraint scholarship_rules_audience_check check (audience in ('enrolled', 'freshman', 'office')),
  add constraint scholarship_rules_recurring_check check (recurring in ('semester', 'annual', 'once'));

comment on column public.scholarship_rules.conditions is
  '앱이 판정에 쓰는 조건. 모양은 packages/shared의 scholarshipConditionsSchema. 여기 있는 숫자는 모두 그 장학금의 facts에도 있어야 한다.';

-- 공지 하나가 장학금 여러 개를 받는다(경기대 1차 공지 하나에 열 가지가 들어 있다)
create table public.schedule_rules (
  schedule_id uuid not null references public.schedules (id) on delete cascade,
  rule_id uuid not null references public.scholarship_rules (id) on delete cascade,
  primary key (schedule_id, rule_id)
);

create index schedule_rules_rule_idx on public.schedule_rules (rule_id);

comment on table public.schedule_rules is '이 공지로 신청하는 장학금. schedules.rule_id는 하나만 담을 수 있어 쓰지 않는다.';

create table public.facts (
  id uuid primary key default gen_random_uuid(),
  school text not null references public.schools (name) on update cascade,
  item_id text not null references public.info_items (id),
  -- 장학금의 값이면 어느 장학금의 어느 칸인지. 둘 다 있거나 둘 다 없다
  rule_id uuid references public.scholarship_rules (id) on delete cascade,
  rule_field text,
  -- 무엇의 값인지. 예: 재수강할 수 있는 성적
  label text not null,
  value text,
  -- 원문에서 글자 그대로 옮긴 근거
  quote text,
  source_id uuid references public.source_docs (id) on delete restrict,
  -- 학번, 학과, 캠퍼스마다 다를 때. 모두에게 같으면 빈 글자
  applies_to text not null default '',
  -- seen 원문에서 봄 · search 검색으로만 봄 · conflict 출처가 서로 다름 · stated_none 없다고 적혀 있음
  -- not_stated 적혀 있지 않음 · not_applicable 해당 없음 · not_found 못 찾음
  state text not null,
  -- 출처가 여럿일 때 고른 것
  chosen boolean not null default false,
  -- mini · deepseek · claude · code · person
  reader text not null,
  -- {"quote":true,"numbers":true,"weekday":null,"same":0.93,"complete":0.81,"second":"agree"}
  checks jsonb not null default '{}'::jsonb,
  -- 사람이 먼저 볼 까닭. 예: {date,number_not_in_quote,second_reader_differs}
  flags text[] not null default '{}',
  expires_on date,
  status text not null default 'draft',
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint facts_rule_pair_check check ((rule_id is null) = (rule_field is null)),
  constraint facts_rule_field_check check (rule_field in (
    'office', 'target', 'gpa', 'credits', 'income', 'special', 'amount', 'pay', 'duration', 'keep', 'overlap', 'apply',
    'where', 'when', 'docs', 'contact'
  )),
  constraint facts_label_check check (length(btrim(label)) between 1 and 120),
  constraint facts_value_check check (value is null or length(btrim(value)) between 1 and 2000),
  constraint facts_quote_check check (quote is null or length(btrim(quote)) between 1 and 2000),
  constraint facts_state_check check (
    state in ('seen', 'search', 'conflict', 'stated_none', 'not_stated', 'not_applicable', 'not_found')
  ),
  constraint facts_reader_check check (reader in ('mini', 'deepseek', 'claude', 'code', 'person')),
  constraint facts_checks_check check (jsonb_typeof(checks) = 'object'),
  constraint facts_status_check check (status in ('draft', 'verified', 'hidden')),
  -- 원문에서 봤다고 하려면 값, 근거, 원문이 모두 있어야 한다
  constraint facts_seen_needs_proof check (
    state not in ('seen', 'stated_none') or (quote is not null and source_id is not null and (state = 'stated_none' or value is not null))
  ),
  -- 검색으로만 본 값은 확인된 값이 될 수 없다
  constraint facts_verified_check check (
    status <> 'verified' or (chosen and verified_at is not null and state in ('seen', 'stated_none', 'not_applicable'))
  )
);

-- 장학금이 다르면 "금액"이 여러 줄일 수 있다. 장학금이 아닌 값은 빈 id로 묶는다
create unique index facts_one_chosen on public.facts
  (school, item_id, coalesce(rule_id, '00000000-0000-0000-0000-000000000000'::uuid), label, applies_to) where chosen;
create unique index facts_one_per_source on public.facts
  (school, item_id, coalesce(rule_id, '00000000-0000-0000-0000-000000000000'::uuid), label, applies_to, source_id)
  where source_id is not null;
create index facts_rule_idx on public.facts (rule_id) where rule_id is not null;
create index facts_source_idx on public.facts (source_id);
create index facts_review_idx on public.facts (school, status) where chosen;

comment on table public.facts is
  '읽은 값 한 줄. 같은 값에 출처가 여럿이면 줄도 여럿이고 고른 것에 chosen을 표시한다. 빈칸도 까닭(state)과 함께 적는다.';

-- 확인된 값을 고치면 다시 확인해야 한다
create or replace function public.recheck_fact()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  if (new.value, new.quote, new.source_id, new.applies_to, new.state, new.expires_on)
     is distinct from (old.value, old.quote, old.source_id, old.applies_to, old.state, old.expires_on)
     and new.status = 'verified' and new.verified_at is not distinct from old.verified_at then
    new.status = 'draft';
    new.verified_by = null;
    new.verified_at = null;
  end if;
  return new;
end;
$$;

revoke all on function public.recheck_fact() from public, anon, authenticated;

create trigger facts_recheck
  before update on public.facts
  for each row execute function public.recheck_fact();

-- 원문이 바뀌면 그 원문을 쓰는 값만 확인 전으로 돌린다(위키 조각과 같은 규칙)
create or replace function public.redraft_facts_on_source_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.facts
     set status = 'draft', verified_by = null, verified_at = null,
         flags = case when 'source_changed' = any (flags) then flags else flags || 'source_changed'::text end
   where source_id = new.id and status = 'verified';
  return new;
end;
$$;

revoke all on function public.redraft_facts_on_source_change() from public, anon, authenticated;

create trigger source_docs_redraft_facts
  after update of content_hash on public.source_docs
  for each row
  when (old.content_hash is not null and old.content_hash is distinct from new.content_hash)
  execute function public.redraft_facts_on_source_change();

-- 판정에 쓰는 값이 바뀌거나 확인 전으로 돌아가면 그 장학금도 확인 전으로 돌린다.
-- 문의처나 주는 방법만 바뀌었으면 장학금은 그대로 둔다
create or replace function public.redraft_rule_on_fact_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.scholarship_rules set verified_at = null where id = old.rule_id and verified_at is not null;
  return null;
end;
$$;

revoke all on function public.redraft_rule_on_fact_change() from public, anon, authenticated;

create trigger facts_redraft_rule
  after update on public.facts
  for each row
  when (
    old.rule_field in ('target', 'gpa', 'credits', 'income', 'special', 'amount', 'apply')
    and old.status = 'verified'
    and (new.status <> 'verified' or new.value is distinct from old.value)
  )
  execute function public.redraft_rule_on_fact_change();

create trigger facts_redraft_rule_on_delete
  after delete on public.facts
  for each row
  when (old.rule_field in ('target', 'gpa', 'credits', 'income', 'special', 'amount', 'apply') and old.status = 'verified')
  execute function public.redraft_rule_on_fact_change();

-- 장학금의 값은 같은 학교 장학금에만 붙는다
create or replace function public.check_fact_rule_school()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.scholarship_rules r where r.id = new.rule_id and r.school = new.school) then
    raise exception '다른 학교의 장학금에는 값을 붙일 수 없습니다.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.check_fact_rule_school() from public, anon, authenticated;

create trigger facts_check_rule_school_insert
  before insert on public.facts
  for each row when (new.rule_id is not null)
  execute function public.check_fact_rule_school();

create trigger facts_check_rule_school_update
  before update of rule_id on public.facts
  for each row when (new.rule_id is not null and new.rule_id is distinct from old.rule_id)
  execute function public.check_fact_rule_school();

-- 읽은 값이 확인 전이면 장학금을 확인됨으로 할 수 없고, 판정 조건을 고치면 다시 확인해야 한다
create or replace function public.guard_rule_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.verified_at is not distinct from old.verified_at
     and (new.conditions, new.asks, new.school_picks) is distinct from (old.conditions, old.asks, old.school_picks) then
    new.verified_at = null;
  end if;
  if new.verified_at is not null and (tg_op = 'INSERT' or new.verified_at is distinct from old.verified_at) and exists (
    select 1 from public.facts f
     where f.rule_id = new.id and f.chosen and f.status = 'draft'
       and f.rule_field in ('target', 'gpa', 'credits', 'income', 'special', 'amount', 'apply')
       and f.state in ('seen', 'search', 'conflict', 'stated_none')
  ) then
    raise exception '대상, 조건, 금액을 먼저 확인해야 합니다.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_rule_verified() from public, anon, authenticated;

create trigger scholarship_rules_guard_verified
  before insert or update on public.scholarship_rules
  for each row execute function public.guard_rule_verified();

-- 수집기가 읽은 값 하나를 저장한다. 처음 읽을 때도, 날마다 다시 읽을 때도 이것만 쓴다.
--   new      처음 본 값. 고른 것이 없으면 이 값을 고른다
--   same     전과 똑같다. 아무것도 안 바꾼다(확인된 값은 확인된 채로 남는다)
--   changed  같은 원문인데 값이나 근거가 달라졌다. 확인 전으로 돌린다
--   conflict 다른 원문의 값과 다르다. 고른 값은 그대로 두고 사람이 보게 표시한다
-- 무엇을 보내든 확인됨으로 저장하지 않는다
create or replace function public.save_fact(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  n public.facts%rowtype;
  o public.facts%rowtype;
  c public.facts%rowtype;
  v_flags text[];
begin
  n := jsonb_populate_record(null::public.facts, p);
  n.applies_to := coalesce(n.applies_to, '');
  n.checks := coalesce(n.checks, '{}'::jsonb);
  v_flags := coalesce(n.flags, '{}');

  -- 같은 값을 두 번 동시에 저장하지 않는다
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', n.school, n.item_id, n.rule_id::text, n.label, n.applies_to), 0));

  select * into o from public.facts f
   where f.school = n.school and f.item_id = n.item_id and f.rule_id is not distinct from n.rule_id
     and f.label = n.label and f.applies_to = n.applies_to and f.source_id is not distinct from n.source_id;
  if found then
    if (o.value, o.quote, o.state, o.expires_on) is not distinct from (n.value, n.quote, n.state, n.expires_on) then
      return 'same';
    end if;
    update public.facts
       set value = n.value, quote = n.quote, state = n.state, expires_on = n.expires_on, reader = n.reader,
           checks = n.checks, flags = array(select distinct unnest(v_flags || 'changed'::text)),
           status = 'draft', verified_by = null, verified_at = null
     where id = o.id;
    return 'changed';
  end if;

  select * into c from public.facts f
   where f.chosen and f.school = n.school and f.item_id = n.item_id and f.rule_id is not distinct from n.rule_id
     and f.label = n.label and f.applies_to = n.applies_to;
  n.chosen := not found;
  -- 빈칸이던 자리에 값이 나오면 그 값을 고른다
  if not n.chosen and c.state in ('not_found', 'not_stated', 'search') and n.state in ('seen', 'stated_none') then
    update public.facts set chosen = false where id = c.id;
    n.chosen := true;
  elsif not n.chosen and n.state in ('seen', 'stated_none') and c.value is distinct from n.value then
    v_flags := array(select distinct unnest(v_flags || 'conflict'::text));
    update public.facts set flags = array(select distinct unnest(flags || 'conflict'::text)) where id = c.id;
  end if;

  insert into public.facts (school, item_id, rule_id, rule_field, label, value, quote, source_id, applies_to, state, chosen, reader, checks, flags, expires_on)
  values (n.school, n.item_id, n.rule_id, n.rule_field, n.label, n.value, n.quote, n.source_id, n.applies_to, n.state, n.chosen, n.reader, n.checks, v_flags, n.expires_on);
  return case when 'conflict' = any (v_flags) then 'conflict' else 'new' end;
end;
$$;

revoke all on function public.save_fact(jsonb) from public, anon, authenticated;
grant execute on function public.save_fact(jsonb) to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. 보통 언제 올라오나, 수집이 언제 돌았나
-- ─────────────────────────────────────────────────────────────────────────────

create table public.expected_windows (
  id uuid primary key default gen_random_uuid(),
  school text not null references public.schools (name) on update cascade,
  -- 예: 교내장학금 1차 신청
  title text not null,
  term text not null,
  -- 공지가 올라오는 때. 해를 넘기면 opens_from이 opens_to보다 뒤다(12-20 ~ 01-10)
  opens_from text not null,
  opens_to text not null,
  -- 본 해. 많을수록 믿을 만하다
  years integer[] not null,
  -- 올해 글을 찾은 날
  found_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expected_windows_key unique (school, title, term),
  constraint expected_windows_term_check check (term in ('1', '2', 'any')),
  constraint expected_windows_from_check check (opens_from ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  constraint expected_windows_to_check check (opens_to ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  constraint expected_windows_years_check check (cardinality(years) >= 1)
);

comment on table public.expected_windows is '지난 공지로 쌓은 "보통 언제". 기간이 지났는데 found_on이 없으면 놓친 것이다.';

create trigger expected_windows_set_updated_at
  before update on public.expected_windows
  for each row execute function public.set_updated_at();

create table public.collector_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  school text references public.schools (name) on update cascade,
  started_at timestamptz not null,
  finished_at timestamptz,
  pages_read integer not null default 0,
  pages_changed integer not null default 0,
  facts_saved integer not null default 0,
  failed integer not null default 0,
  ai_tokens jsonb not null default '{}'::jsonb,
  note text,
  created_at timestamptz not null default now(),
  constraint collector_runs_kind_check check (kind in ('fill', 'day', 'week', 'month', 'year')),
  constraint collector_runs_counts_check check (least(pages_read, pages_changed, facts_saved, failed) >= 0)
);

create index collector_runs_recent_idx on public.collector_runs (started_at desc);

comment on table public.collector_runs is '수집기가 돈 기록. 서버가 마지막 기록을 보고 36시간 넘게 없으면 알린다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. 이미 있는 표에 학교를 더한다
-- ─────────────────────────────────────────────────────────────────────────────

-- 비면 전국 공통. 지금 서버 코드는 학교를 안 적고 넣으므로, 코드가 바뀔 때까지 기본값을 경기대로 둔다.
-- 두 번째 학교를 열기 전에 기본값을 뺀다(구현 명세 9장 7번)
alter table public.schedules
  add column school text default '경기대학교' references public.schools (name) on update cascade;

-- 지금 있는 일정은 경기대 것과 전국 것뿐이다. 적용하기 전에 눈으로 한 번 본다
update public.schedules set school = null where kind in ('national_scholarship', 'tax');

create index schedules_school_idx on public.schedules (school, status, ends_at);

comment on column public.schedules.school is '어느 학교 일정인지. 비면 전국 공통이다.';

alter table public.schedule_reports
  add column school text default '경기대학교' references public.schools (name) on update cascade;

-- 담당자는 학교 하나에 묶인다. 총괄에게 적힌 학교는 쓰지 않는다
alter table public.admins
  add column school text default '경기대학교' references public.schools (name) on update cascade;

alter table public.admins
  add constraint admins_staff_needs_school check (role = 'owner' or school is not null);

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. 권한
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.can_edit_school(p_school text)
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
       and (role = 'owner' or (p_school is not null and school = p_school))
  );
$$;

revoke all on function public.can_edit_school(text) from public, anon;
grant execute on function public.can_edit_school(text) to authenticated;

comment on function public.can_edit_school(text) is '총괄이거나 그 학교 담당자인가. 학교가 비면(전국 공통) 총괄만 된다.';

-- 위키는 주제의 권한이 조각을 보고, 조각의 권한이 주제를 본다. 규칙에서 서로를 바로 읽으면 끝없이 돌아
-- 오류가 나므로(시험으로 확인) 권한 검사를 거치지 않는 함수로 학교만 꺼낸다
create or replace function public.can_edit_wiki_doc(p_doc uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_edit_school((select school from public.wiki_docs where id = p_doc));
$$;

create or replace function public.can_edit_wiki_block(p_block uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_edit_wiki_doc((select doc_id from public.wiki_blocks where id = p_block));
$$;

revoke all on function public.can_edit_wiki_doc(uuid), public.can_edit_wiki_block(uuid) from public, anon;
grant execute on function public.can_edit_wiki_doc(uuid), public.can_edit_wiki_block(uuid) to authenticated;

alter table public.schools enable row level security;
alter table public.school_sites enable row level security;
alter table public.info_items enable row level security;
alter table public.facts enable row level security;
alter table public.expected_windows enable row level security;
alter table public.collector_runs enable row level security;
alter table public.schedule_rules enable row level security;

revoke all on table public.schools, public.school_sites, public.info_items, public.facts, public.expected_windows,
  public.collector_runs, public.schedule_rules from anon, authenticated;
grant all on table public.schools, public.school_sites, public.info_items, public.facts, public.expected_windows,
  public.collector_runs, public.schedule_rules to service_role;
grant select on table public.schools, public.info_items, public.facts, public.schedule_rules to anon, authenticated;
grant insert, delete on table public.schedule_rules to authenticated;
grant select on table public.school_sites, public.expected_windows, public.collector_runs to authenticated;
grant insert, update, delete on table public.facts, public.expected_windows to authenticated;
grant insert, update, delete on table public.schools, public.school_sites, public.info_items to authenticated;

create policy schools_read on public.schools
  for select to anon, authenticated using (stage <> 'hidden');
create policy schools_owner_all on public.schools
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy info_items_read on public.info_items for select to anon, authenticated using (true);
create policy info_items_owner_all on public.info_items
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- 학생은 확인됐고 기한이 안 지난 값만, 열린 학교의 것만 본다
create policy facts_read_ready on public.facts
  for select to anon, authenticated
  using (
    status = 'verified'
    and (expires_on is null or expires_on >= (now() at time zone 'Asia/Seoul')::date)
    and exists (select 1 from public.schools s where s.name = facts.school and s.stage = 'open')
  );
create policy facts_staff_all on public.facts
  for all to authenticated using (public.can_edit_school(school)) with check (public.can_edit_school(school));

-- 학생은 확인된 일정과 확인된 장학금의 짝만 본다. 담당자는 둘 다 자기 학교 것일 때만 잇는다
create policy schedule_rules_read_verified on public.schedule_rules
  for select to anon, authenticated
  using (
    exists (select 1 from public.schedules s where s.id = schedule_rules.schedule_id and s.status = 'verified')
    and exists (select 1 from public.scholarship_rules r where r.id = schedule_rules.rule_id and r.verified_at is not null)
  );
create policy schedule_rules_staff_all on public.schedule_rules
  for all to authenticated
  using (
    exists (select 1 from public.schedules s where s.id = schedule_rules.schedule_id and public.can_edit_school(s.school))
    and exists (select 1 from public.scholarship_rules r where r.id = schedule_rules.rule_id and public.can_edit_school(r.school))
  )
  with check (
    exists (
      select 1 from public.schedules s join public.scholarship_rules r on r.school = s.school
       where s.id = schedule_rules.schedule_id and r.id = schedule_rules.rule_id and public.can_edit_school(s.school)
    )
  );

create policy school_sites_staff_read on public.school_sites
  for select to authenticated using (public.can_edit_school(school));
create policy school_sites_owner_all on public.school_sites
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy expected_windows_staff_all on public.expected_windows
  for all to authenticated using (public.can_edit_school(school)) with check (public.can_edit_school(school));

create policy collector_runs_owner_read on public.collector_runs
  for select to authenticated using (public.is_owner());

-- 값의 근거가 되는 원문도 보여야 "원문 보기"를 누를 수 있다
create policy source_docs_read_fact on public.source_docs
  for select to anon, authenticated
  using (exists (select 1 from public.facts f where f.source_id = source_docs.id and f.status = 'verified'));

-- 지금은 담당자면 누구나 모든 학교를 고칠 수 있다. 자기 학교만 되게 바꾼다
drop policy schedules_read_verified_or_admin on public.schedules;
create policy schedules_read_verified_or_staff on public.schedules
  for select to authenticated using (status = 'verified' or public.can_edit_school(school));
drop policy schedules_admin_insert on public.schedules;
create policy schedules_staff_insert on public.schedules
  for insert to authenticated with check (public.can_edit_school(school));
drop policy schedules_admin_update on public.schedules;
create policy schedules_staff_update on public.schedules
  for update to authenticated using (public.can_edit_school(school)) with check (public.can_edit_school(school));
drop policy schedules_admin_delete on public.schedules;
create policy schedules_staff_delete on public.schedules
  for delete to authenticated using (public.can_edit_school(school));

-- 장학금 규칙은 지금 확인 전 것도 모두에게 보인다. 다른 학교 초안을 넣기 전에 막는다
drop policy scholarship_rules_read_all on public.scholarship_rules;
create policy scholarship_rules_read_verified on public.scholarship_rules
  for select to anon, authenticated
  using (
    verified_at is not null
    and exists (select 1 from public.schools s where s.name = scholarship_rules.school and s.stage = 'open')
  );
drop policy scholarship_rules_admin_insert on public.scholarship_rules;
drop policy scholarship_rules_admin_update on public.scholarship_rules;
drop policy scholarship_rules_admin_delete on public.scholarship_rules;
create policy scholarship_rules_staff_all on public.scholarship_rules
  for all to authenticated using (public.can_edit_school(school)) with check (public.can_edit_school(school));

-- 담당자가 자기 학교 공지를 읽으려면 그 출처도 읽을 수 있어야 한다
create policy sources_staff_read on public.sources
  for select to authenticated using (public.can_edit_school(school));

drop policy notices_admin_all on public.notices;
create policy notices_staff_all on public.notices
  for all to authenticated
  using (exists (select 1 from public.sources s where s.id = notices.source_id and public.can_edit_school(s.school)))
  with check (exists (select 1 from public.sources s where s.id = notices.source_id and public.can_edit_school(s.school)));

drop policy wiki_docs_admin_all on public.wiki_docs;
create policy wiki_docs_staff_all on public.wiki_docs
  for all to authenticated using (public.can_edit_school(school)) with check (public.can_edit_school(school));
drop policy wiki_blocks_admin_all on public.wiki_blocks;
create policy wiki_blocks_staff_all on public.wiki_blocks
  for all to authenticated using (public.can_edit_wiki_doc(doc_id)) with check (public.can_edit_wiki_doc(doc_id));

drop policy wiki_block_sources_admin_all on public.wiki_block_sources;
create policy wiki_block_sources_staff_all on public.wiki_block_sources
  for all to authenticated using (public.can_edit_wiki_block(block_id)) with check (public.can_edit_wiki_block(block_id));

-- 지금 있는 원문 가운데 경기대 글이 쓰는 것에 학교를 적는다. 나머지는 전국 공통이다
update public.source_docs sd
   set school = '경기대학교'
 where exists (
   select 1 from public.wiki_block_sources bs
     join public.wiki_blocks b on b.id = bs.block_id
     join public.wiki_docs d on d.id = b.doc_id
    where bs.source_id = sd.id and d.school = '경기대학교'
 );

drop policy source_docs_admin_all on public.source_docs;
create policy source_docs_staff_all on public.source_docs
  for all to authenticated using (public.can_edit_school(school)) with check (public.can_edit_school(school));

drop policy graduation_requirements_admin_insert on public.graduation_requirements;
drop policy graduation_requirements_admin_update on public.graduation_requirements;
drop policy graduation_requirements_admin_delete on public.graduation_requirements;
create policy graduation_requirements_staff_all on public.graduation_requirements
  for all to authenticated using (public.can_edit_school(school)) with check (public.can_edit_school(school));
