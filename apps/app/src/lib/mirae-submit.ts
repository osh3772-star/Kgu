import type { InfoTarget } from "./campus.ts";
import type { ManagerProfile, VaultFileMeta } from "./manager-engine.ts";

/**
 * 미래잡끼 유형Ⅰ 제출 묶음 준비(신청 매뉴얼 붙임3, docs/sources.md 4절).
 * - 신청서는 KUTIS가 출력한 PDF를 그대로 쓴다(앱이 양식을 만들지 않는다).
 * - 제출 파일은 PDF 하나: 1) 신청서 2) 어학·자격증 사본 3) 통장사본.
 * - 메일 제목·첨부파일명: "이름_학번_미래잡끼 장학금 유형 I"
 * - 메일 본문: "캠퍼스/이름/학번/학과/연락처/학년,학기" — 하나라도 빠지면 접수 불가.
 */

export const SUBMIT_EMAIL = "job2@kgu.ac.kr";
const TITLE_SUFFIX = "미래잡끼 장학금 유형 I";

/** 한국 시간 기준 지금 학기: 3~8월은 1학기, 9~2월은 2학기 */
export function currentTermSemester(nowMs: number): 1 | 2 {
  const month = new Date(nowMs + 9 * 3_600_000).getUTCMonth() + 1;
  return month >= 3 && month <= 8 ? 1 : 2;
}

export type SubmitText = {
  readonly subject: string;
  readonly fileName: string;
  readonly body: string;
  /** 비어 있어 채워야 하는 항목 이름 */
  readonly missing: readonly string[];
  /** 처음으로 비어 있는 칸(내 정보의 어디인지). 다 찼으면 null */
  readonly field: InfoTarget | null;
};

export function submitText(profile: ManagerProfile, nowMs: number): SubmitText {
  const name = profile.realName.trim();
  const id = profile.studentId.trim();
  const major = profile.major.trim();
  const phone = profile.phone.trim();
  const year = profile.year.trim();
  const semester = currentTermSemester(nowMs);
  const empty = (
    [
      [profile.campus, "캠퍼스", "campus"],
      [name, "이름", "realName"],
      [id, "학번", "studentId"],
      [major, "학과·전공", "major"],
      [phone, "연락처", "phone"],
      [year, "현재 학년", "year"],
    ] as const
  ).filter(([value]) => !value);
  const field = empty[0] ? ({ tab: "academic", field: empty[0][2] } as const) : null;
  const blank = (value: string, label: string) => value || `[${label}]`;
  const subject = `${blank(name, "이름")}_${blank(id, "학번")}_${TITLE_SUFFIX}`;
  const body = [
    blank(profile.campus, "캠퍼스"),
    blank(name, "이름"),
    blank(id, "학번"),
    blank(major, "학과"),
    blank(phone, "연락처"),
    `${year ? `${year}학년` : "[학년]"},${semester}학기`,
  ].join("/");
  return { subject, fileName: `${subject}.pdf`, body, missing: empty.map(([, label]) => label), field };
}

/** 메일 앱을 여는 주소(첨부는 학생이 직접 붙인다) */
export function mailtoLink(text: SubmitText): string {
  return `mailto:${SUBMIT_EMAIL}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(text.body)}`;
}

export type SubmitPart = "form" | "copy" | "bank";

export const SUBMIT_PART_LABEL: Readonly<Record<SubmitPart, string>> = {
  form: "KUTIS 신청서",
  copy: "어학·자격증 사본",
  bank: "통장사본",
};

const PART_ORDER: readonly SubmitPart[] = ["form", "copy", "bank"];

/** 서류함 파일이 어느 칸에 들어갈지 기본값 */
export function defaultPart(file: VaultFileMeta): SubmitPart | null {
  if (file.cat === "cert" || file.cat === "lang") return "copy";
  if (file.cat === "bank") return "bank";
  if (/신청서/.test(file.docType) || /신청서/.test(file.name)) return "form";
  return null;
}

/** 매뉴얼 순서로 정렬(같은 칸은 고른 순서 유지) */
export function orderParts<T extends { readonly part: SubmitPart }>(items: readonly T[]): T[] {
  return PART_ORDER.flatMap((part) => items.filter((item) => item.part === part));
}

/** 합칠 수 있는 파일 형식 */
export function mergeable(type: string, name: string): "pdf" | "jpg" | "png" | null {
  const lower = name.toLowerCase();
  if (type === "application/pdf" || lower.endsWith(".pdf")) return "pdf";
  if (type === "image/jpeg" || /\.jpe?g$/.test(lower)) return "jpg";
  if (type === "image/png" || lower.endsWith(".png")) return "png";
  return null;
}

/** 빠진 칸(신청서·사본·통장사본은 모두 있어야 한다) */
export function missingParts(items: readonly { readonly part: SubmitPart }[]): SubmitPart[] {
  return PART_ORDER.filter((part) => !items.some((item) => item.part === part));
}
