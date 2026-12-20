-- 2026-12-20 · 매니저 상태 크기 제약 보완 및 서류함 안전 MIME 화이트리스트
--
-- 1. manager_states_size 제약에 후속 마이그레이션으로 추가된 received · calendar_entries 크기를 포함한다.
-- 2. storage.buckets(vault)에 안전한 문서·이미지 MIME만 허용하고 SVG·HTML·JS·실행파일을 차단한다.
-- 3. public.vault_files.mime_type에도 스크립트 실행 가능 MIME 차단 CHECK 제약을 둔다.

alter table public.manager_states
  drop constraint if exists manager_states_size;

alter table public.manager_states
  add constraint manager_states_size check (
    octet_length(profile::text)
      + octet_length(categories::text)
      + octet_length(custom_scholarships::text)
      + octet_length(prepared::text)
      + octet_length(received::text)
      + octet_length(calendar_entries::text) < 1500000
  );

update storage.buckets
   set allowed_mime_types = array[
     'application/pdf',
     'image/png',
     'image/jpeg',
     'image/webp',
     'text/plain',
     'application/msword',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'application/haansofthwp',
     'application/x-hwp',
     'application/octet-stream'
   ]
 where id = 'vault';

alter table public.vault_files
  drop constraint if exists vault_files_safe_mime_check;

alter table public.vault_files
  add constraint vault_files_safe_mime_check check (
    mime_type = ''
    or lower(btrim(mime_type)) not in (
      'image/svg+xml',
      'text/html',
      'application/xhtml+xml',
      'text/javascript',
      'application/javascript',
      'application/x-msdownload'
    )
  );
