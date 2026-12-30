-- 2026-12-31 · 마감 알림(웹 알림)
--
-- push_devices: 알림을 켠 브라우저. endpoint·p256dh·auth는 브라우저가 만들어 준 값이고, 이것으로 이름이나 전화번호를 알 수는 없다.
-- push_reminders: 언제 무엇을 알릴지. 학생 화면이 "마감 임박"과 같은 계산으로 적는다. 알림을 켠 사람만 줄이 있다.
-- 보내기는 Workers 크론(service_role)이 push_due로 오늘 것을 골라 한다.

create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  -- 오늘 이미 보냈으면 다시 보내지 않는다. 서버만 적는다
  last_sent_on date,
  constraint push_devices_endpoint_check check (endpoint ~ '^https://[^[:space:]]+$' and length(endpoint) <= 1000),
  constraint push_devices_keys_check check (p256dh ~ '^[A-Za-z0-9_-]{87}$' and auth ~ '^[A-Za-z0-9_-]{22}$')
);

comment on table public.push_devices is '마감 알림을 켠 브라우저. 알림을 끄거나 로그아웃하면 지우고, 탈퇴하면 같이 지워진다.';

create index push_devices_user_idx on public.push_devices (user_id);

create table public.push_reminders (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  constraint push_reminders_items_check check (
    jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 200 and octet_length(items::text) <= 60000
  )
);

comment on table public.push_reminders is '마감 알림 목록 [{day, end, title}]. 학생 화면이 적고 서버가 그날 것을 보낸다.';

alter table public.push_devices enable row level security;
alter table public.push_reminders enable row level security;

revoke all on table public.push_devices, public.push_reminders from anon, authenticated;
grant select, delete on table public.push_devices to authenticated;
grant insert (endpoint, p256dh, auth) on table public.push_devices to authenticated;
grant select, insert, update, delete on table public.push_reminders to authenticated;
grant all on table public.push_devices, public.push_reminders to service_role;

-- 한 사람이 기기를 끝없이 올려 다른 학생의 알림을 밀어내지 못하게 한다
create function public.push_has_room()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < 5 from public.push_devices where user_id = (select auth.uid());
$$;

revoke all on function public.push_has_room() from public, anon;
grant execute on function public.push_has_room() to authenticated;

create policy push_devices_select_own on public.push_devices
  for select to authenticated using (user_id = (select auth.uid()));
create policy push_devices_insert_own on public.push_devices
  for insert to authenticated with check (user_id = (select auth.uid()) and (select public.push_has_room()));
create policy push_devices_delete_own on public.push_devices
  for delete to authenticated using (user_id = (select auth.uid()));
create policy push_reminders_own_all on public.push_reminders
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 오늘 알릴 것이 있고 아직 보내지 않은 기기와 그 내용
create function public.push_due(p_day date, p_limit integer)
returns table (device_id uuid, endpoint text, p256dh text, auth text, items jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select device.id, device.endpoint, device.p256dh, device.auth,
         (select jsonb_agg(item) from jsonb_array_elements(reminder.items) as item
           where item ->> 'day' = to_char(p_day, 'YYYY-MM-DD'))
    from public.push_devices as device
    join public.push_reminders as reminder on reminder.user_id = device.user_id
   where (device.last_sent_on is null or device.last_sent_on < p_day)
     and reminder.items @> jsonb_build_array(jsonb_build_object('day', to_char(p_day, 'YYYY-MM-DD')))
   order by device.created_at, device.id
   limit p_limit;
$$;

comment on function public.push_due(date, integer) is '그날 마감 알림을 보낼 기기. Workers 크론(service_role)만 부른다.';

revoke all on function public.push_due(date, integer) from public, anon, authenticated;
grant execute on function public.push_due(date, integer) to service_role;
