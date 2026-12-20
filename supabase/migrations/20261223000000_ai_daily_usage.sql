-- 2026-12-23 · DB 기반 AI 일일 예산 상한 (ai_daily_usage + consume_ai_daily_budget)
--
-- 목적:
--   Cloudflare Workers 인스턴스가 여러 개여도 일일 AI 사용 횟수(유저별·전체)를
--   Supabase Postgres 단일 원장에서 원자적으로 계산·제한한다.
--
-- 보안 규칙:
--   - public.ai_daily_usage는 service_role 전용 테이블(RLS 켬, 정책 0개).
--   - anon·authenticated는 테이블과 RPC 함수를 직접 읽거나 호출할 수 없다.

create table if not exists public.ai_daily_usage (
  usage_date date not null,
  scope text not null,
  bucket_key text not null,
  count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (usage_date, scope, bucket_key),
  constraint ai_daily_usage_scope_check check (
    scope in ('user:explain', 'user:jobs_recommend', 'global')
  ),
  constraint ai_daily_usage_bucket_key_check check (
    length(btrim(bucket_key)) between 1 and 128
  ),
  constraint ai_daily_usage_count_check check (count >= 0)
);

comment on table public.ai_daily_usage is
  'KST 날짜별 AI 호출 횟수(유저별·전체). Workers API(service_role) 전용이며 RLS 정책을 두지 않는다.';

alter table public.ai_daily_usage enable row level security;

revoke all on table public.ai_daily_usage from public, anon, authenticated;
grant all on table public.ai_daily_usage to service_role;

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
  v_user_key text;
  v_global_count integer;
  v_user_count integer;
begin
  if p_usage_date is null then
    raise exception 'usage_date is required';
  end if;
  if p_feature not in ('explain', 'jobs_recommend') then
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

  insert into public.ai_daily_usage (usage_date, scope, bucket_key, count)
  values
    (p_usage_date, 'global', 'all', 0),
    (p_usage_date, v_user_scope, v_user_key, 0)
  on conflict (usage_date, scope, bucket_key) do nothing;

  -- 데드락 방지를 위해 항상 global -> user 고정 순서로 행을 잠근다.
  select u.count
    into v_global_count
    from public.ai_daily_usage u
   where u.usage_date = p_usage_date
     and u.scope = 'global'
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
     and u.scope = 'global'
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
