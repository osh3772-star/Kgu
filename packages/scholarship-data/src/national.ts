import type { NationalScholarship } from "./schema.ts";
import { nationalScholarshipType1Source } from "./sources.ts";

/** 교외: 한국장학재단 국가장학금 I유형 지원금액. */
export const nationalScholarshipType1: NationalScholarship = {
  title: "국가장학금 I유형(학생직접지원형) 지원금액",
  source: nationalScholarshipType1Source,
  basis: "사이트 안내: 2027년도 정부예산(안) 기준이며 확정 시 변경될 수 있음",
  bands: [
    { band: "기초/차상위", per_semester_max_krw: null, per_year_max_krw: null, raw_text: "전액(등록금 범위 내 필수경비)" },
    { band: "가 구간", per_semester_max_krw: 3_000_000, per_year_max_krw: 6_000_000, raw_text: "학기 300만원 / 연간 600만원" },
    { band: "나 구간", per_semester_max_krw: 2_200_000, per_year_max_krw: 4_400_000, raw_text: "학기 220만원 / 연간 440만원" },
    { band: "다 구간", per_semester_max_krw: 1_800_000, per_year_max_krw: 3_600_000, raw_text: "학기 180만원 / 연간 360만원" },
    { band: "라 구간", per_semester_max_krw: 500_000, per_year_max_krw: 1_000_000, raw_text: "학기 50만원 / 연간 100만원" },
  ],
  notes: [
    "신청 일정(2027년 1학기 1차): 2026-11-24 09:00 ~ 2027-01-07 18:00. docs/sources.md 1절 참고.",
    "다자녀 등 별도 기준은 이 페이지에서 확인하지 못했다.",
  ],
  needs_check: true,
  check_reason:
    "원본 페이지를 화면으로 직접 대조하지 못했다(저장본으로 읽음). 구간 이름이 기존 1~10구간이 아닌 가~라 구간으로 적혀 있어 학생에게 보여 주기 전에 원본 확인이 필요하다.",
};
