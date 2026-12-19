-- 시스템 설계 문서(2026-12-19) 2장 "AI 추출 결과 검토 단계" 반영.
--   1. 반려(사유 필수): 관리자가 초안을 반려하면 status = 'hidden'이 되고 reject_reason에 사유가 남는다.
--      학생에게는 원래대로 verified만 보인다(기존 RLS 그대로).
--   2. 같은 공고 재추출 방지: /api/extract가 원문 해시(extract_hash)를 같이 저장하고,
--      같은 해시의 초안·공개 일정이 있으면 AI를 다시 부르지 않고 그 행을 돌려준다.
-- 테이블을 새로 만들지 않고 기존 schedules(draft·verified·hidden)에 칸만 더한다.

alter table public.schedules
  add column if not exists reject_reason text,
  add column if not exists rejected_at timestamptz,
  add column if not exists extract_hash text;

alter table public.schedules
  drop constraint if exists schedules_reject_reason_check;
alter table public.schedules
  add constraint schedules_reject_reason_check check (
    reject_reason is null
    or (length(btrim(reject_reason)) between 1 and 500)
  );

alter table public.schedules
  drop constraint if exists schedules_extract_hash_check;
alter table public.schedules
  add constraint schedules_extract_hash_check check (
    extract_hash is null or extract_hash ~ '^[0-9a-f]{64}$'
  );

comment on column public.schedules.reject_reason is
  '관리자가 반려한 사유(필수, 500자 이하). 반려된 행은 status = hidden.';
comment on column public.schedules.extract_hash is
  '추출 원문(주소 + 본문)의 sha256. 같은 값이 있으면 AI를 다시 부르지 않는다.';

create index if not exists schedules_extract_hash_idx
  on public.schedules (extract_hash)
  where extract_hash is not null;
