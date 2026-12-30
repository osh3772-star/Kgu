-- 2026-12-30 · 서류함 한 사람 몫 정하기
--
-- 저장소(무료 1GB)를 한 계정이 다 써서 다른 학생이 서류를 못 올리는 일을 막는다.
-- 한 사람당 파일 100개, 모두 합쳐 200MB. 앱(vault-store.ts)도 같은 수를 보고 올리기 전에 알려 준다.
-- 파일 하나의 크기(30MB)와 형식은 버킷 설정이 이미 막는다.

create or replace function public.vault_has_room()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < 100
     and coalesce(sum((item.metadata ->> 'size')::bigint), 0) < 209715200
    from storage.objects as item
   where item.bucket_id = 'vault'
     and (storage.foldername(item.name))[1] = (select auth.uid())::text;
$$;

comment on function public.vault_has_room() is
  '로그인한 본인의 서류함에 파일을 더 올릴 자리가 있는지. storage.objects 올리기 정책만 쓴다.';

revoke all on function public.vault_has_room() from public, anon;
grant execute on function public.vault_has_room() to authenticated;

drop policy if exists vault_objects_insert_own on storage.objects;

create policy vault_objects_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'vault'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.vault_has_room())
  );
