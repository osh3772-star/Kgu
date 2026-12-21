-- 사이트 문의(대학생zip 바닥의 "문의하기").
-- 로그인 없이도 보낼 수 있어서 Workers API(service_role)만 읽고 쓴다. 학생·관리자 화면이 직접 읽지 못한다.
-- 답장 받을 메일(reply_email)은 선택이고 문의에 답하는 데만 쓴다. 외부 AI 모델로 보내지 않는다.

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  message text not null,
  reply_email text,
  page text,
  status text not null default 'new',
  notified boolean not null default false,
  created_at timestamptz not null default now(),
  constraint inquiries_message_check check (length(btrim(message)) between 5 and 2000),
  constraint inquiries_reply_email_check check (
    reply_email is null or (length(reply_email) <= 200 and reply_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
  ),
  constraint inquiries_page_check check (page is null or length(page) <= 200),
  constraint inquiries_status_check check (status in ('new', 'answered', 'closed'))
);

comment on table public.inquiries is
  '사이트 문의. Workers API(service_role)만 읽고 쓴다. 탈퇴하면 user_id만 비운다.';

create index inquiries_status_created_idx on public.inquiries (status, created_at desc);

alter table public.inquiries enable row level security;

revoke all on table public.inquiries from anon, authenticated;
grant all on table public.inquiries to service_role;
