-- 내 캘린더 일정·메모(2026-12-19 사용자 요청: "메모도 추가 가능하게 만들어 일정캘린더에 장학금 같은거 버튼클릭으로 추가 가능하게 해").
-- 학생이 캘린더에 직접 넣은 일정(장학금 마감 등)과 날짜 메모를 manager_states에 칸으로 더한다.
-- 행 단위 RLS(본인 줄만)는 그대로다. 앱이 읽을 때 형식을 다시 검사한다(apps/app parseEntries).

alter table public.manager_states
  add column if not exists calendar_entries jsonb not null default '[]'::jsonb;

alter table public.manager_states
  drop constraint if exists manager_states_calendar_entries_array;
alter table public.manager_states
  add constraint manager_states_calendar_entries_array check (
    case when jsonb_typeof(calendar_entries) = 'array' then jsonb_array_length(calendar_entries) <= 300 else false end
  );

comment on column public.manager_states.calendar_entries is
  '학생이 캘린더에 직접 넣은 일정·메모 목록(최대 300개). 본인만 읽고 쓴다.';
