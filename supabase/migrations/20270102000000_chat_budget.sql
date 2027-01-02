-- 2027-01-02 · 기룡이 챗봇의 하루 횟수를 따로 센다
--
-- 지금까지 AI 횟수는 사이트 전체가 하루 300번을 같이 썼다(20261223000000_ai_daily_usage.sql).
-- 챗봇을 여기에 그대로 붙이면 학생 몇십 명이 몇 마디만 물어도 장학금 설명과 시간표 읽기까지 그날 멈춘다.
-- 그래서 챗봇(chat)은 사람별 횟수뿐 아니라 전체 횟수도 다른 줄(global:chat)에 센다. 나머지 기능이 세는 방법은 그대로다.

alter table public.ai_daily_usage drop constraint ai_daily_usage_scope_check;
alter table public.ai_daily_usage add constraint ai_daily_usage_scope_check check (
  scope in ('user:explain', 'user:jobs_recommend', 'user:chat', 'global', 'global:chat')
);

create or replace function public.consume_ai_daily_budget(
  p_usage_date date,
  p_user_id text,
  p_feature text,
  p_user_limit integer,
  p_global_limit integer
)
returns table (
  allowed boolean,
  reason text,
  user_count integer,
  global_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_scope text;
  v_global_scope text;
  v_user_key text;
  v_global_count integer;
  v_user_count integer;
begin
  if p_usage_date is null then
    raise exception 'usage_date is required';
  end if;
  if p_feature not in ('explain', 'jobs_recommend', 'chat') then
    raise exception 'invalid feature: %', p_feature;
  end if;
  v_user_key := btrim(coalesce(p_user_id, ''));
  if length(v_user_key) < 1 or length(v_user_key) > 128 then
    raise exception 'invalid user_id';
  end if;
  if p_user_limit is null or p_user_limit < 1 then
    raise exception 'invalid user_limit';
  end if;
  if p_global_limit is null or p_global_limit < 1 then
    raise exception 'invalid global_limit';
  end if;

  v_user_scope := 'user:' || p_feature;
  v_global_scope := case when p_feature = 'chat' then 'global:chat' else 'global' end;

  insert into public.ai_daily_usage (usage_date, scope, bucket_key, count)
  values
    (p_usage_date, v_global_scope, 'all', 0),
    (p_usage_date, v_user_scope, v_user_key, 0)
  on conflict (usage_date, scope, bucket_key) do nothing;

  -- 데드락 방지를 위해 항상 global -> user 고정 순서로 행을 잠근다.
  select u.count
    into v_global_count
    from public.ai_daily_usage u
   where u.usage_date = p_usage_date
     and u.scope = v_global_scope
     and u.bucket_key = 'all'
     for update;

  select u.count
    into v_user_count
    from public.ai_daily_usage u
   where u.usage_date = p_usage_date
     and u.scope = v_user_scope
     and u.bucket_key = v_user_key
     for update;

  if v_user_count >= p_user_limit then
    return query select false, 'user_limit_exceeded'::text, v_user_count, v_global_count;
    return;
  end if;

  if v_global_count >= p_global_limit then
    return query select false, 'global_limit_exceeded'::text, v_user_count, v_global_count;
    return;
  end if;

  update public.ai_daily_usage u
     set count = u.count + 1,
         updated_at = now()
   where u.usage_date = p_usage_date
     and u.scope = v_global_scope
     and u.bucket_key = 'all';

  update public.ai_daily_usage u
     set count = u.count + 1,
         updated_at = now()
   where u.usage_date = p_usage_date
     and u.scope = v_user_scope
     and u.bucket_key = v_user_key;

  return query select true, 'ok'::text, v_user_count + 1, v_global_count + 1;
end;
$$;

revoke all on function public.consume_ai_daily_budget(date, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_ai_daily_budget(date, text, text, integer, integer)
  to service_role;
