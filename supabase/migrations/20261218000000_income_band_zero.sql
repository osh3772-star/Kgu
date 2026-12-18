-- 2026-12-18 · 소득분위(학자금 지원구간) 0구간(기초·차상위) 허용
--
-- 한국장학재단 학자금 지원구간은 기초생활수급자·차상위계층(0구간)부터 10구간까지다.
-- 기존 1~10 제약을 0~10으로 넓혀 실제 장학금 대상자 매칭과 맞춘다.

alter table public.profiles
  drop constraint if exists profiles_income_band_check;

alter table public.profiles
  add constraint profiles_income_band_check check (
    income_band is null or income_band between 0 and 10
  );

comment on column public.profiles.income_band is
  '선택 입력(0~10, 0은 기초·차상위). 비워 두어도 앱이 동작해야 하며, 입력 목적을 설명하고 동의를 받는다.';
