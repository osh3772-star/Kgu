import type { NoticeCopy, NoticeItemKey } from "@kgu/shared/notice-assist";

import { DEFAULT_PROFILE, type ManagerProfile } from "../lib/manager-engine.ts";

/**
 * 로그인 없이 장학팀 화면을 체험할 때 쓰는 가상 공지와 가상 학생.
 * 실제 장학금·담당 부서·전화번호가 아니다. 일부러 다섯 가지를 빠뜨려 두었다.
 */
export const DEMO_NOTICE_TITLE = "[가상 공지] 2027학년도 1학기 도약 장학금 신청 안내";

type Fix = {
  readonly key: NoticeItemKey;
  /** 고칠 문장. 없으면 글 끝에 덧붙인다 */
  readonly from?: string;
  readonly to: string;
};

const BASE = `신청 기간: 2027. 1. 11.(월) ~ 1. 22.(금)
신청 대상: 2~4학년 재학생 중 학자금 지원구간 8구간 이하
성적 기준: 직전 학기 평점 3.0 이상
지원 금액: 1인당 100만 원
신청 방법: 학과 사무실에 신청서 제출
제출 서류: 신청서, 성적증명서, 학자금 지원구간 통지서`;

export const DEMO_FIXES: readonly Fix[] = [
  { key: "closeTime", from: "~ 1. 22.(금)", to: "~ 1. 22.(금) 17:00" },
  { key: "grade", from: "평점 3.0 이상", to: "평점 3.0/4.5 이상" },
  { key: "overlap", to: "중복 수혜: 국가장학금과 등록금 범위 안에서 함께 받을 수 있음" },
  { key: "result", to: "결과 발표: 2027. 2. 5.(금) 문자로 안내" },
  { key: "contact", to: "문의: 장학팀 000-0000-0000 (가상 번호)" },
];

/** 고른 문장을 채운 공지. 누른 순서와 상관없이 같은 글이 나온다. */
export function demoNotice(fixed: ReadonlySet<NoticeItemKey>): string {
  return DEMO_FIXES.filter((fix) => fixed.has(fix.key)).reduce((text, fix) => applyDemoFix(text, fix.key), BASE);
}

/** 손으로 고친 글에도 예시 문장을 넣는다. 바꿀 문장을 못 찾으면 끝에 덧붙인다. */
export function applyDemoFix(text: string, key: NoticeItemKey): string {
  const fix = DEMO_FIXES.find((entry) => entry.key === key);
  if (!fix) return text;
  if (fix.from && text.includes(fix.from) && !text.includes(fix.to)) return text.replace(fix.from, fix.to);
  const line = fix.key === "closeTime" ? "마감 시각: 17:00까지" : fix.key === "grade" ? `성적 기준: 직전 학기 ${fix.to}` : fix.to;
  return `${text.trimEnd()}\n${line}`;
}

export type SampleStudent = { readonly name: string; readonly about: string; readonly profile: ManagerProfile };

const base = { ...DEFAULT_PROFILE, status: "재학" as const, gpaMax: "4.5" as const, credits: "18", region: "경기" };

/** 공지가 학생에게 어떻게 판정되는지 보여 줄 가상 학생 세 명 */
export const SAMPLE_STUDENTS: readonly SampleStudent[] = [
  { name: "가상 학생 1", about: "3학년, 평점 3.85, 소득 5구간", profile: { ...base, year: "3", semesters: "5", gpa: "3.85", bracket: "5" } },
  { name: "가상 학생 2", about: "2학년, 평점 2.6, 소득 3구간", profile: { ...base, year: "2", semesters: "3", gpa: "2.6", bracket: "3" } },
  { name: "가상 학생 3", about: "4학년, 평점 3.4, 소득구간 모름", profile: { ...base, year: "4", semesters: "7", gpa: "3.4", bracket: "" } },
];

/** 가상 공지로 미리 받아 둔 AI 글. 체험 화면은 AI를 부르지 않는다. */
export type DemoNoticeAi = {
  readonly model: string;
  readonly generatedAt: string;
  readonly copies: readonly { readonly text: string; readonly copy: NoticeCopy }[];
};
