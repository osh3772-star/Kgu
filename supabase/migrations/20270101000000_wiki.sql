-- 2027-01-01 · 학교 생활 위키
--
--   source_docs        원문. 주소 하나에 한 줄. 언제, 어떻게 봤는지와 지문을 적는다
--   wiki_notes         재료. 모은 메모, 챗봇이 답 못 한 질문, 공식 확인을 기다리는 것
--   wiki_docs          주제. 제목과 학생이 물을 말
--   wiki_blocks        조각. 글의 가장 작은 단위. 검수, 유효기간, 출처가 모두 조각마다 있다
--   wiki_block_sources 조각과 그 근거가 되는 원문
--   wiki_ready         창구. 바로 써도 되는 조각만 나온다. 챗봇, 꿀팁 화면, 공지는 이것만 읽는다
--
-- 종류가 정해진 자료는 여기 넣지 않는다: 날짜는 schedules, 장학금 조건은 scholarship_rules, 졸업요건은 graduation_requirements.
--
-- 지키는 규칙(AGENTS.md 4~5장):
--   1. 원문 링크: 출처가 없는 조각은 wiki_ready에 나오지 않는다. 학교·기관 안내와 신문은 주소가 있어야 한다.
--   2. AI가 쓴 것은 draft다. 사람이 원문과 맞춰 verified로 바꾼 것만 보인다.
--   3. 변경 감지: 원문의 지문이 바뀌면 그 원문을 쓰는 조각만 다시 draft가 된다. 글을 고쳐도 그 조각은 draft가 된다.
--   4. 유효기간은 한국 날짜로 본다.
--   5. 재료(wiki_notes)는 총괄(owner)만 본다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. 표
-- ─────────────────────────────────────────────────────────────────────────────

create table public.source_docs (
  id uuid primary key default gen_random_uuid(),
  -- official 학교·기관 안내 · press 학생 신문 · memo 직접 겪거나 읽고 정리한 메모
  kind text not null,
  title text not null,
  url text,
  -- original 원문을 열어 봤다 · search 검색 요약으로만 봤다. 메모는 비운다
  seen text,
  checked_on date not null,
  posted_on date,
  note text,
  -- 원문의 지문. 처음 적을 때는 아무 일도 없고, 바뀌면 이 원문을 쓰는 조각이 draft가 된다
  content_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint source_docs_url_key unique (url),
  constraint source_docs_kind_check check (kind in ('official', 'press', 'memo')),
  constraint source_docs_title_check check (length(btrim(title)) between 1 and 200),
  constraint source_docs_url_check check (url is null or url ~* '^https?://[^[:space:]]+$'),
  constraint source_docs_seen_check check (seen in ('original', 'search')),
  constraint source_docs_memo_check check (
    (kind = 'memo') = (url is null) and (kind = 'memo') = (seen is null)
  )
);

create unique index source_docs_memo_title_key on public.source_docs (title) where url is null;

comment on table public.source_docs is
  '위키 조각의 근거가 되는 원문. 주소 하나에 한 줄이라, 원문을 한 번 확인하면 그 원문을 쓰는 조각 모두에 적용된다.';

create table public.wiki_docs (
  id uuid primary key default gen_random_uuid(),
  -- 비우면 모든 학교에 똑같은 내용이다(국가장학금, 근로장려금)
  school text,
  -- 폴더/파일 이름. 예: course/retake-and-warning
  slug text not null,
  category text not null,
  title text not null,
  applies_to text not null,
  -- 학생이 실제로 물을 말. 챗봇이 주제를 찾는 열쇠다
  questions jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wiki_docs_school_slug_key unique nulls not distinct (school, slug),
  constraint wiki_docs_school_check check (length(btrim(school)) between 1 and 60),
  constraint wiki_docs_slug_check check (slug ~ '^[a-z]+/[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint wiki_docs_category_check check (
    category in ('freshman', 'course', 'scholarship', 'graduation', 'record', 'campus', 'career')
    and split_part(slug, '/', 1) = category
  ),
  constraint wiki_docs_title_check check (length(btrim(title)) between 1 and 120),
  constraint wiki_docs_applies_to_check check (length(btrim(applies_to)) between 1 and 200),
  constraint wiki_docs_questions_check check (
    jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 20
  )
);

comment on table public.wiki_docs is '위키 주제. 글은 wiki_blocks에 조각으로 있다. 보이는 조각이 하나라도 있어야 학생에게 보인다.';

create table public.wiki_blocks (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.wiki_docs (id) on delete cascade,
  position integer not null,
  -- answer 짧은 답 · steps 할 일 · caution 놓치기 쉬운 것 · detail 그 밖의 설명 · unknown 확인하지 못한 것
  role text not null,
  -- 소제목. 짧은 답만 비운다. 한 주제 안에서 겹치지 않는다
  heading text,
  body_md text not null,
  expires_on date,
  status text not null default 'draft',
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  -- DB에서 직접 고친 때. 적혀 있으면 파일이 덮어쓰지 않는다
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wiki_blocks_doc_heading_key unique nulls not distinct (doc_id, heading),
  constraint wiki_blocks_position_check check (position between 0 and 99),
  constraint wiki_blocks_role_check check (role in ('answer', 'steps', 'caution', 'detail', 'unknown')),
  constraint wiki_blocks_heading_check check (
    (role = 'answer') = (heading is null) and length(btrim(heading)) between 1 and 120
  ),
  constraint wiki_blocks_body_check check (length(btrim(body_md)) between 1 and 8000),
  constraint wiki_blocks_status_check check (status in ('draft', 'verified', 'hidden')),
  constraint wiki_blocks_verified_at_check check (status <> 'verified' or verified_at is not null)
);

comment on table public.wiki_blocks is
  '위키 조각. 하나씩 따로 검수하고, 따로 꺼내 챗봇 답, 꿀팁 카드, 공지 설명에 쓴다. unknown은 학생에게 안 보인다.';

create table public.wiki_block_sources (
  block_id uuid not null references public.wiki_blocks (id) on delete cascade,
  source_id uuid not null references public.source_docs (id) on delete restrict,
  ord integer not null,
  primary key (block_id, source_id),
  constraint wiki_block_sources_ord_check check (ord between 1 and 20)
);

create index wiki_block_sources_source_idx on public.wiki_block_sources (source_id);

comment on table public.wiki_block_sources is '이 조각의 근거가 되는 원문만 잇는다. 주제 전체의 출처를 다 달지 않는다.';

create table public.wiki_notes (
  id uuid primary key default gen_random_uuid(),
  school text not null,
  -- 같은 재료를 두 번 넣어도 한 줄만 남게 하는 이름. 예: 2026-12-31-student-tips/1-1
  note_key text not null,
  -- fact 모은 내용 · question 챗봇이 답 못 한 질문 · to_check 공식 확인을 기다리는 것
  kind text not null,
  origin text not null,
  topic text not null,
  content text not null,
  -- 언제, 어디 이야기이고 몇 개를 보고 적었는지
  scope text,
  evidence text,
  certainty text,
  source_id uuid references public.source_docs (id) on delete set null,
  -- 이 재료를 정리해 넣은 주제
  doc_id uuid references public.wiki_docs (id) on delete set null,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  constraint wiki_notes_school_key_key unique (school, note_key),
  constraint wiki_notes_school_check check (length(btrim(school)) between 1 and 60),
  constraint wiki_notes_key_check check (length(btrim(note_key)) between 1 and 120),
  constraint wiki_notes_kind_check check (kind in ('fact', 'question', 'to_check')),
  constraint wiki_notes_origin_check check (origin in ('owner_memo', 'student', 'chatbot', 'press', 'official')),
  constraint wiki_notes_topic_check check (length(btrim(topic)) between 1 and 120),
  constraint wiki_notes_content_check check (length(btrim(content)) between 1 and 4000),
  constraint wiki_notes_status_check check (status in ('new', 'used', 'rejected'))
);

create index wiki_notes_doc_idx on public.wiki_notes (doc_id);

comment on table public.wiki_notes is
  '위키에 쓸 재료. 본인 말로 정리한 것만 넣는다(글 원문, 닉네임, 이름, 연락처, 게시물 주소 금지). 총괄(owner)만 본다.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. 바뀌면 다시 검수
-- ─────────────────────────────────────────────────────────────────────────────

create trigger source_docs_set_updated_at
  before update on public.source_docs
  for each row execute function public.set_updated_at();

create trigger wiki_docs_set_updated_at
  before update on public.wiki_docs
  for each row execute function public.set_updated_at();

-- 글을 고치면서 검수한 때를 새로 적지 않았으면 draft로 돌린다. 파일에서 넣을 때만 wiki.importing을 켠다.
create or replace function public.recheck_wiki_block()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  importing constant boolean := coalesce(current_setting('wiki.importing', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not importing then
      new.edited_at = now();
    end if;
    return new;
  end if;

  new.updated_at = now();
  if (new.role, new.heading, new.body_md, new.expires_on)
     is distinct from (old.role, old.heading, old.body_md, old.expires_on) then
    if not importing then
      new.edited_at = now();
    end if;
    if new.status = 'verified' and new.verified_at is not distinct from old.verified_at then
      new.status = 'draft';
      new.verified_by = null;
      new.verified_at = null;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.recheck_wiki_block() from public, anon, authenticated;

create trigger wiki_blocks_recheck
  before insert or update on public.wiki_blocks
  for each row execute function public.recheck_wiki_block();

create or replace function public.redraft_wiki_on_source_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.wiki_blocks b
     set status = 'draft', verified_by = null, verified_at = null
    from public.wiki_block_sources bs
   where bs.source_id = new.id
     and b.id = bs.block_id
     and b.status = 'verified';
  return new;
end;
$$;

revoke all on function public.redraft_wiki_on_source_change() from public, anon, authenticated;

create trigger source_docs_redraft_on_hash_change
  after update of content_hash on public.source_docs
  for each row
  when (old.content_hash is not null and old.content_hash is distinct from new.content_hash)
  execute function public.redraft_wiki_on_source_change();

-- 공지 수집(notices)이 같은 주소의 원문을 다시 읽었으면 그 지문을 따라간다.
create or replace function public.sync_source_hash_from_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.source_docs
     set content_hash = new.content_hash
   where url = new.url
     and content_hash is distinct from new.content_hash;
  return new;
end;
$$;

revoke all on function public.sync_source_hash_from_notice() from public, anon, authenticated;

create trigger notices_sync_source_hash
  after insert or update of content_hash on public.notices
  for each row execute function public.sync_source_hash_from_notice();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. 접근 규칙
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.source_docs enable row level security;
alter table public.wiki_docs enable row level security;
alter table public.wiki_blocks enable row level security;
alter table public.wiki_block_sources enable row level security;
alter table public.wiki_notes enable row level security;

revoke all on table public.source_docs, public.wiki_docs, public.wiki_blocks, public.wiki_block_sources,
  public.wiki_notes from anon, authenticated;
grant select on table public.source_docs, public.wiki_docs, public.wiki_blocks, public.wiki_block_sources
  to anon, authenticated;
grant insert, update, delete on table public.source_docs, public.wiki_docs, public.wiki_blocks,
  public.wiki_block_sources to authenticated;
grant select, insert, update, delete on table public.wiki_notes to authenticated;
grant all on table public.source_docs, public.wiki_docs, public.wiki_blocks, public.wiki_block_sources,
  public.wiki_notes to service_role;

-- 학생에게 보이는지는 조각이 정한다. 나머지 셋은 "보이는 조각과 이어졌나"만 본다(하위 조회에도 조각의 규칙이 걸린다).
create policy wiki_blocks_read_ready
  on public.wiki_blocks
  for select
  to anon, authenticated
  using (
    status = 'verified'
    and role <> 'unknown'
    and (expires_on is null or expires_on >= (now() at time zone 'Asia/Seoul')::date)
  );

create policy wiki_docs_read_ready
  on public.wiki_docs
  for select
  to anon, authenticated
  using (exists (select 1 from public.wiki_blocks b where b.doc_id = wiki_docs.id));

create policy wiki_block_sources_read_ready
  on public.wiki_block_sources
  for select
  to anon, authenticated
  using (exists (select 1 from public.wiki_blocks b where b.id = wiki_block_sources.block_id));

create policy source_docs_read_ready
  on public.source_docs
  for select
  to anon, authenticated
  using (exists (select 1 from public.wiki_block_sources bs where bs.source_id = source_docs.id));

create policy source_docs_admin_all on public.source_docs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy wiki_docs_admin_all on public.wiki_docs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy wiki_blocks_admin_all on public.wiki_blocks
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy wiki_block_sources_admin_all on public.wiki_block_sources
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy wiki_notes_owner_all on public.wiki_notes
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. 창구
-- ─────────────────────────────────────────────────────────────────────────────

-- 서버 키로 읽는 챗봇은 RLS를 건너뛰므로 표를 직접 읽지 않고 반드시 이것을 읽는다.
-- kind: 출처가 모두 학교·기관 안내면 official("학교 안내"), 아니면 tip("학생 팁").
create view public.wiki_ready with (security_invoker = true) as
select b.id, d.school, d.slug, d.category, d.title, d.applies_to, d.questions,
       b.position, b.role, b.heading, b.body_md, b.expires_on, b.verified_at,
       s.kind, s.sources
  from public.wiki_blocks b
  join public.wiki_docs d on d.id = b.doc_id
  join lateral (
    select case when bool_and(sd.kind = 'official') then 'official' else 'tip' end as kind,
           jsonb_agg(
             jsonb_build_object(
               'kind', sd.kind, 'title', sd.title, 'url', sd.url,
               'checked_on', sd.checked_on, 'posted_on', sd.posted_on
             ) order by bs.ord
           ) as sources
      from public.wiki_block_sources bs
      join public.source_docs sd on sd.id = bs.source_id
     where bs.block_id = b.id
    having count(*) > 0
  ) s on true
 where b.status = 'verified'
   and b.role <> 'unknown'
   and (b.expires_on is null or b.expires_on >= (now() at time zone 'Asia/Seoul')::date);

comment on view public.wiki_ready is
  '검수됐고, 기한이 안 지났고, 출처가 있는 위키 조각. 챗봇, 꿀팁 화면, 공지는 이것만 읽는다.';

revoke all on table public.wiki_ready from anon, authenticated;
grant select on table public.wiki_ready to anon, authenticated, service_role;
