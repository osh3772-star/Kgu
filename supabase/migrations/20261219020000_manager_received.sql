-- 이미 받은 장학금 제외(2026-12-19 사용자 요청: "이미 받은 장학금은 제외하는것도 만들어").
-- 학생이 "이미 받았어요"로 표시한 장학금 id 목록을 manager_states에 칸으로 더한다.
-- 추천·보고서에서 이 장학금을 뺀다. 행 단위 RLS(본인 줄만)는 그대로다.

alter table public.manager_states
  add column if not exists received jsonb not null default '[]'::jsonb;

alter table public.manager_states
  drop constraint if exists manager_states_received_array;
alter table public.manager_states
  add constraint manager_states_received_array check (
    case when jsonb_typeof(received) = 'array' then jsonb_array_length(received) <= 200 else false end
  );

comment on column public.manager_states.received is
  '학생이 이미 받았다고 표시한 장학금 id 목록(최대 200개). 추천·보고서에서 뺀다.';

-- 20261219000000_manager_storage.sql은 Supabase 기본 grant에 기대고 있었다. 처음 마이그레이션처럼
-- 최소 권한을 글로 남긴다(실제 Supabase에는 이미 있는 권한이라 바뀌는 것은 없다). 행 접근은 RLS가 막는다.
grant select, insert, update, delete on table public.manager_states to authenticated;
grant select, insert, update, delete on table public.vault_files to authenticated;
grant all on table public.manager_states, public.vault_files to service_role;
