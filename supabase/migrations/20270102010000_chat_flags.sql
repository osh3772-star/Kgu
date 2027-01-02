-- 2027-01-02 · 기룡이 챗봇의 "틀렸어요"
--
-- 위키 글은 AI가 쓰고 AI가 원문과 맞춰 봤다. 틀린 곳은 학생이 가장 먼저 알아챈다.
-- 어떤 안내였는지와 고른 까닭만 적는다. 질문, 답의 글, 누가 눌렀는지, 접속 주소는 적지 않는다.
-- 로그인하지 않아도 누를 수 있어서 Workers API(service_role)만 읽고 쓴다.

create table public.chat_flags (
  id uuid primary key default gen_random_uuid(),
  -- 위키로 답했으면 그 조각, 사이트 자료로 답했으면 무엇에 답했는지(예: day:transfer, card:nat1). 둘 중 하나만
  block_id uuid references public.wiki_blocks (id) on delete cascade,
  answer_id text,
  -- 사이트 자료로 답했을 때 무엇을 물었는지(날짜, 금액, 조건 등)
  ask text,
  -- date 날짜·시간 · amount 금액 · off 물은 것과 다름 · other 그 밖
  reason text not null,
  -- AI가 쓴 문장이었는지. 글은 맞는데 AI가 잘못 옮겼을 수 있다
  written boolean not null default false,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  constraint chat_flags_target_check check (num_nonnulls(block_id, answer_id) = 1),
  constraint chat_flags_answer_check check (
    answer_id ~ '^[a-z]{2,20}(:[가-힣A-Za-z0-9 _|()·.,+/-]{1,100})?$'
  ),
  constraint chat_flags_ask_check check (ask in ('when', 'amount', 'can', 'how', 'where', 'docs', 'what')),
  constraint chat_flags_reason_check check (reason in ('date', 'amount', 'off', 'other')),
  constraint chat_flags_status_check check (status in ('new', 'closed'))
);

comment on table public.chat_flags is
  '챗봇 답이 틀렸다는 표시. 질문과 누른 사람은 적지 않는다. Workers API(service_role)만 읽고 쓴다.';

create index chat_flags_status_created_idx on public.chat_flags (status, created_at desc);
create index chat_flags_block_idx on public.chat_flags (block_id) where block_id is not null;

alter table public.chat_flags enable row level security;

revoke all on table public.chat_flags from anon, authenticated;
grant all on table public.chat_flags to service_role;
