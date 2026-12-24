import type { VisitShare } from "@kgu/shared";

import { SCREENS } from "../content/screens.ts";

/** 구글 애널리틱스가 주는 이름을 화면에 쓸 한국어로 바꾼다. 모르는 이름은 받은 그대로 보여 준다. */

const PAGE_NAMES: Readonly<Record<string, string>> = {
  "/": "첫 화면",
  "/start": "빠른 시작",
  "/my": "내 대학생활",
  "/jobs": "인턴·취업",
  "/timetable": "시간표",
  "/contact": "문의하기",
  "/making": "만든 과정",
  "/privacy": "개인정보처리방침",
  "/terms": "이용약관",
  ...Object.fromEntries(Object.values(SCREENS).map((screen) => [screen.path, screen.navLabel])),
};

const REGION_NAMES: Readonly<Record<string, string>> = {
  Seoul: "서울",
  "Gyeonggi-do": "경기",
  Incheon: "인천",
  Busan: "부산",
  Daegu: "대구",
  Gwangju: "광주",
  Daejeon: "대전",
  Ulsan: "울산",
  "Sejong-si": "세종",
  "Gangwon-do": "강원",
  "Chungcheongbuk-do": "충북",
  "Chungcheongnam-do": "충남",
  "Jeollabuk-do": "전북",
  "Jeollanam-do": "전남",
  "Gyeongsangbuk-do": "경북",
  "Gyeongsangnam-do": "경남",
  "Jeju-do": "제주",
};

const DEVICE_NAMES: Readonly<Record<string, string>> = { mobile: "휴대폰", desktop: "컴퓨터", tablet: "태블릿" };
/** 들어온 곳. 구글은 검색이면 이름만, 링크면 도메인을 준다 */
const SOURCE_NAMES: readonly (readonly [RegExp, string])[] = [
  [/^\(direct\)$/, "주소로 바로"],
  [/(^|\.)google(\.|$)/, "구글"],
  [/(^|\.)naver(\.|$)/, "네이버"],
  [/(^|\.)instagram(\.|$)/, "인스타그램"],
  [/(^|\.)everytime(\.|$)/, "에브리타임"],
  [/(^|\.)kakao(talk)?(\.|$)/, "카카오톡"],
];
const GENDER_NAMES: Readonly<Record<string, string>> = { female: "여성", male: "남성" };

export const pageName = (path: string): string => PAGE_NAMES[path] ?? path;
export const regionName = (name: string): string => REGION_NAMES[name] ?? name;
export const deviceName = (name: string): string => DEVICE_NAMES[name] ?? name;
export const sourceName = (name: string): string => SOURCE_NAMES.find(([pattern]) => pattern.test(name))?.[1] ?? name;
export const genderName = (name: string): string => GENDER_NAMES[name] ?? name;
/** 18-24 → 18~24세, 65+ → 65세 이상 */
export const ageName = (name: string): string =>
  name.endsWith("+") ? `${name.slice(0, -1)}세 이상` : `${name.replace("-", "~")}세`;

/** 이름을 바꾼 뒤 같아진 줄(예: instagram.com과 l.instagram.com)을 합치고 많은 순서로 둔다. */
export function namedShares(shares: readonly VisitShare[], label: (name: string) => string): VisitShare[] {
  const totals = new Map<string, number>();
  for (const share of shares) {
    const name = label(share.name);
    totals.set(name, (totals.get(name) ?? 0) + share.people);
  }
  return [...totals].map(([name, count]) => ({ name, people: count })).sort((a, b) => b.people - a.people);
}

export function people(count: number): string {
  return `${count.toLocaleString("ko-KR")}명`;
}

/** 95 → 1분 35초 */
export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest}초`;
  return rest === 0 ? `${minutes}분` : `${minutes}분 ${rest}초`;
}

/** 2026-12-09 → 12월 9일 */
export function monthDay(date: string): string {
  const [, month = "", day = ""] = date.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}
