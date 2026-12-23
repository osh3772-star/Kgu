import type { AiCheck } from "@kgu/shared/ai-check";
import { KOSAF_FIRST_NOTICE_URL } from "@kgu/shared/ics";
import type { TargetGpaScale, TargetNeedKey } from "@kgu/shared";

export type ScheduleKind =
  | "scholarship"
  | "extracurricular"
  | "national_scholarship"
  | "tax";

export type ScheduleStatus = "draft" | "verified" | "hidden";

export type ScheduleTarget = {
  grades?: number[];
  minSemester?: number;
  maxSemester?: number;
  majors?: string[];
  fields?: string[];
  requiresParttimeJob?: boolean;
  maxIncomeBand?: number;
  minGpa?: number;
  gpaScale?: TargetGpaScale;
  minCredits?: number;
  regions?: string[];
  needAny?: TargetNeedKey[];
  note?: string;
};

export type StudentProfile = {
  grade: number | null;
  semesterCount: number | null;
  major: string;
  field?: string;
  hasParttimeJob: boolean | null;
  incomeBand: number | null;
};

export type CalendarScheduleItem = {
  id: string;
  kind: ScheduleKind;
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  amount: string | null;
  summary: string;
  evidenceQuote: string;
  sourceUrl: string;
  sourceLabel: string;
  status: ScheduleStatus;
  target: ScheduleTarget;
  verifiedAt: string | null;
  confidenceNote?: string;
  recurringLabel?: string | null;
  /** 판정형 AI(Jev)가 원문과 다시 대조한 결과(관리자 검수 화면에만 보임) */
  aiCheck?: AiCheck | null;
  /** 대표 카탈로그 ID(예: nat1, mj1). 중복 카드 방지 매칭용 */
  catalogKey?: string | null;
  /** 공고에서 추출·검수한 제출 서류 목록 */
  requiredDocuments?: string[];
  /** 공고 자격 조건 요약 줄 */
  eligibility?: string[];
  /** 신청 방법 */
  howToApply?: string | null;
  rejectReason?: string | null;
  rejectedAt?: string | null;
  updatedAt?: string | null;
  verifiedBy?: string | null;
  updatedBy?: string | null;
};

export type MatchEligibility = "match" | "check" | "mismatch";
export type SchedulePhase = "open" | "upcoming" | "closed" | "recurring";

export type ScheduleEvaluation = {
  eligibility: MatchEligibility;
  reasons: string[];
  phase: SchedulePhase;
  phaseLabel: string;
  dDayLabel: string | null;
};

export type EvaluatedSchedule = {
  item: CalendarScheduleItem;
  evaluation: ScheduleEvaluation;
};

export const KIND_LABELS: Readonly<Record<ScheduleKind, string>> = {
  scholarship: "학교·재단 장학",
  extracurricular: "비교과·KGU+",
  national_scholarship: "국가장학금",
  tax: "세금·장려금",
};

export const DEMO_NOW_ISO = "2026-12-18T14:50:00+09:00";

export const SEED_SCHEDULES: readonly CalendarScheduleItem[] = [
  {
    id: "kosaf-national-2027-1",
    kind: "national_scholarship",
    title: "국가장학금 1차 신청 (2027년 1학기)",
    startsAt: "2026-11-24T09:00:00+09:00",
    endsAt: "2027-01-07T18:00:00+09:00",
    amount: "소득구간별 등록금 지원 (기초·차상위~9구간)",
    summary:
      "재학생은 원칙적으로 1차 신청이 필수예요. 1차를 놓치면 재학 중 구제신청을 최대 2회까지만 쓸 수 있어 미리 신청하는 편이 안전해요.",
    evidenceQuote:
      "2027년 1학기 국가장학금 1차 신청기간: 2026. 11. 24.(화) 09:00 ~ 2027. 1. 7.(목) 18:00",
    sourceUrl: KOSAF_FIRST_NOTICE_URL,
    sourceLabel: "한국장학재단 공지",
    status: "verified",
    target: { maxIncomeBand: 9, note: "기초·차상위(0구간)~9구간 재학생" },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "kosaf-work-2027-1",
    kind: "national_scholarship",
    title: "국가근로장학금 1차 신청 (2027년 1학기)",
    startsAt: "2026-11-24T09:00:00+09:00",
    endsAt: "2027-01-07T18:00:00+09:00",
    amount: "교내·교외 근로 시급 지급",
    summary:
      "방학 집중근로와 학기 중 교내·교외 근로에 참여하려면 1차 통합 신청 기간 안에 먼저 신청해 두어야 해요.",
    evidenceQuote:
      "2027년 1학기 국가근로장학금 1차 학생 신청: 2026. 11. 24. 09:00 ~ 2027. 1. 7. 18:00",
    sourceUrl: "https://www.kosaf.go.kr",
    sourceLabel: "한국장학재단",
    status: "verified",
    target: { maxIncomeBand: 9, note: "학자금 지원구간 9구간 이하 재학생" },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "nts-eitc-half-2027",
    kind: "tax",
    title: "근로장려금 반기신청 (2026년 하반기 소득)",
    startsAt: "2027-03-01T09:00:00+09:00",
    endsAt: "2027-03-15T23:59:00+09:00",
    amount: "단독가구 기준 소득 구간별 차등 지급",
    summary:
      "아르바이트 등 근로소득이 있는 학생도 단독가구 요건을 충족하면 홈택스·손택스에서 간편하게 신청할 수 있어요.",
    evidenceQuote: "하반기분 근로장려금 반기신청 기간: 매년 3월 1일 ~ 3월 15일",
    sourceUrl:
      "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=40397&cntntsId=238977",
    sourceLabel: "국세청 근로·자녀장려금",
    status: "verified",
    target: { requiresParttimeJob: true, note: "근로소득이 있는 학생 대상" },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "nts-income-tax-2027",
    kind: "tax",
    title: "종합소득세 정기신고 (알바 3.3% 환급 확인)",
    startsAt: "2027-05-01T09:00:00+09:00",
    endsAt: "2027-05-31T23:59:00+09:00",
    amount: "원천징수 3.3% 기납부세액 환급 가능",
    summary:
      "아르바이트·과외·프리랜서 급여에서 3.3%를 떼었다면, 5월 정기신고 기간에 돌려받을 세금이 있는지 홈택스에서 확인하세요.",
    evidenceQuote: "종합소득세 확정신고·납부 법정 기한: 매년 5월 1일 ~ 5월 31일",
    sourceUrl: "https://www.hometax.go.kr",
    sourceLabel: "국세청 홈택스",
    status: "verified",
    target: {
      requiresParttimeJob: true,
      note: "3.3% 사업·기타소득 원천징수 이력이 있는 학생",
    },
    verifiedAt: "2026-12-18T09:00:00+09:00",
    recurringLabel: "매년 5월",
  },
  {
    id: "kgu-miraejobkki-2-2026-2",
    kind: "extracurricular",
    title: "경기대 미래잡끼 장학금 유형Ⅱ (2026년 2학기)",
    startsAt: "2026-12-09T10:00:00+09:00",
    endsAt: "2026-12-11T23:59:00+09:00",
    amount: "KGU+ 비교과 포인트 구간별 지급",
    summary:
      "신청 기간이 단 3일뿐이라 가장 많이 놓치는 교내 비교과 장학금이에요. 이번 학기는 마감되었으니 다음 학기 포인트를 미리 모아 두세요.",
    evidenceQuote:
      "2026학년도 2학기 미래잡끼 장학금 유형Ⅱ 신청: 2026. 12. 9.(수) 10:00 ~ 12. 11.(금) 23:59",
    sourceUrl: "https://www.kyonggi.ac.kr/CEP/index.do",
    sourceLabel: "경기대 KGU+ · 미래잡끼",
    status: "verified",
    target: { grades: [1, 2, 3, 4], note: "KGU+ 비교과 포인트 보유 재학생" },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
  {
    id: "kgu-miraejobkki-1-2026-2",
    kind: "scholarship",
    title: "경기대 미래잡끼 장학금 유형Ⅰ (2026년 2학기)",
    startsAt: "2026-11-30T00:00:00+09:00",
    endsAt: "2026-12-04T23:59:00+09:00",
    amount: "어학·자격증 취득 등급별 장학금",
    summary:
      "어학 성적이나 국가·공인 자격증을 취득한 재학생이 신청하는 장학금이에요. 서류는 인재개발처 이메일로 제출해요.",
    evidenceQuote:
      "2026-2 미래잡끼 유형Ⅰ 신청 기간: 2026. 11. 30. ~ 12. 4. (서류 제출: job2@kgu.ac.kr)",
    sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice",
    sourceLabel: "경기대 인재개발처 공지",
    status: "verified",
    target: { grades: [1, 2, 3, 4], note: "어학·자격증 취득 재학생" },
    verifiedAt: "2026-12-18T09:00:00+09:00",
  },
];

export type SampleNoticePreset = {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly sourceUrl: string;
  readonly rawText: string;
};

export const SAMPLE_NOTICE_PRESETS: readonly SampleNoticePreset[] = [
  {
    id: "sample-kgu-scholarship",
    label: "샘플 1 · 경기대 교내 장학 공지",
    title: "2027학년도 1학기 경기대 성적향상·미래역량 장학금 신청 안내",
    sourceUrl: "https://www.kyonggi.ac.kr/scholarship/index.do",
    rawText:
      "[경기대학교 장학지원팀]\n2027학년도 1학기 성적향상·미래역량 장학금 신청을 아래와 같이 안내합니다.\n1. 신청 기간: 2026.12.22 09:00 ~ 2027.01.05 17:00\n2. 지원 대상: 2학년, 3학년, 4학년 재학생 중 소득분위 8구간 이하 학생\n3. 지원 금액: 최대 100만원 지급 (등록금 범위 내)\n4. 신청 방법: 경기대 장학지원팀 공지 확인 후 KGU+ 신청서 제출",
  },
  {
    id: "sample-tax-parttime",
    label: "샘플 2 · 알바 대학생 근로장려금 공지",
    title: "2027년 상반기 아르바이트 대학생 근로장려금 신청 안내",
    sourceUrl:
      "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?mi=40397&cntntsId=238977",
    rawText:
      "[국세청 안내]\n아르바이트 및 단기 근로소득이 있는 대학생을 위한 근로장려금 반기신청을 안내합니다.\n신청 기간: 2027-03-01 09:00 ~ 2027-03-15 23:59\n지원 금액: 단독가구 최대 165만원 지급\n신청 대상: 2026년 하반기 아르바이트 등 근로소득이 있는 단독가구",
  },
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toKstDateStartMs(iso: string): number {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return Number.NaN;
  }
  const shifted = new Date(parsed + 9 * 60 * 60 * 1000);
  return Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
}

export function formatKstPeriod(
  startsAt: string | null,
  endsAt: string | null,
  recurringLabel?: string | null,
): string {
  if (!startsAt && !endsAt) {
    return recurringLabel ?? "공지 원문에서 날짜 확인 필요";
  }
  const fmt = (iso: string): string => {
    const datePart = iso.slice(0, 10);
    const timePart = iso.slice(11, 16);
    return timePart ? `${datePart} ${timePart}` : datePart;
  };
  if (startsAt && endsAt) {
    return `${fmt(startsAt)} ~ ${fmt(endsAt)}`;
  }
  return startsAt ? `${fmt(startsAt)}부터` : `${fmt(endsAt ?? "")}까지`;
}

export function evaluateSchedule(
  item: CalendarScheduleItem,
  profile: StudentProfile,
  nowIso = DEMO_NOW_ISO,
): ScheduleEvaluation {
  const nowMs = Date.parse(nowIso);
  const startMs = item.startsAt ? Date.parse(item.startsAt) : Number.NaN;
  const endMs = item.endsAt ? Date.parse(item.endsAt) : Number.NaN;
  const nowDay = toKstDateStartMs(nowIso);

  let phase: SchedulePhase = "open";
  let phaseLabel = "진행 중";
  let dDayLabel: string | null = null;

  if (Number.isNaN(startMs) && Number.isNaN(endMs)) {
    phase = "recurring";
    phaseLabel = item.recurringLabel ?? "매년 반복";
  } else if (!Number.isNaN(endMs) && nowMs > endMs) {
    phase = "closed";
    phaseLabel = "마감";
    dDayLabel = "마감됨";
  } else if (!Number.isNaN(startMs) && nowMs < startMs) {
    phase = "upcoming";
    phaseLabel = "예정";
    const startDay = toKstDateStartMs(item.startsAt ?? nowIso);
    const diff = Math.max(0, Math.round((startDay - nowDay) / MS_PER_DAY));
    dDayLabel = diff === 0 ? "오늘 시작" : `${diff}일 뒤 시작`;
  } else if (!Number.isNaN(endMs)) {
    phase = "open";
    phaseLabel = "신청 중";
    const endDay = toKstDateStartMs(item.endsAt ?? nowIso);
    const diff = Math.max(0, Math.round((endDay - nowDay) / MS_PER_DAY));
    dDayLabel = diff === 0 ? "오늘 마감" : `${diff}일 남음`;
  }

  const reasons: string[] = [];
  let hasMismatch = false;
  let needsCheck = false;
  const { target } = item;

  if (target.grades && target.grades.length > 0) {
    if (profile.grade === null) {
      needsCheck = true;
      reasons.push(`대상 학년(${target.grades.join("·")}학년) 확인 필요`);
    } else if (target.grades.includes(profile.grade)) {
      reasons.push(`${profile.grade}학년 대상 일치`);
    } else {
      hasMismatch = true;
      reasons.push(`대상 학년(${target.grades.join("·")}학년)과 다름`);
    }
  }

  if (target.minSemester !== undefined || target.maxSemester !== undefined) {
    if (profile.semesterCount === null) {
      needsCheck = true;
      reasons.push("이수 학기 수 조건 확인 필요");
    } else {
      const aboveMin =
        target.minSemester === undefined || profile.semesterCount >= target.minSemester;
      const belowMax =
        target.maxSemester === undefined || profile.semesterCount <= target.maxSemester;
      if (aboveMin && belowMax) {
        reasons.push(`${profile.semesterCount}학기 기준 충족`);
      } else {
        hasMismatch = true;
        reasons.push("이수 학기 수 조건과 다름");
      }
    }
  }

  if (target.majors && target.majors.length > 0) {
    const major = profile.major.trim();
    if (!major) {
      needsCheck = true;
      reasons.push(`대상 학과(${target.majors.join("·")}) 확인 필요`);
    } else if (
      target.majors.some((item) => {
        const needle = item.trim().toLowerCase();
        const actual = major.toLowerCase();
        return needle.length > 0 && (actual.includes(needle) || needle.includes(actual));
      })
    ) {
      reasons.push(`학과(${major}) 대상 일치`);
    } else {
      hasMismatch = true;
      reasons.push(`대상 학과(${target.majors.join("·")})와 다름`);
    }
  }

  if (target.fields && target.fields.length > 0) {
    const field = profile.field?.trim() ?? "";
    if (!field) {
      needsCheck = true;
      reasons.push(`대상 계열(${target.fields.join("·")}) 확인 필요`);
    } else if (target.fields.includes(field)) {
      reasons.push(`계열(${field}) 대상 일치`);
    } else {
      hasMismatch = true;
      reasons.push(`대상 계열(${target.fields.join("·")})과 다름`);
    }
  }

  if (target.requiresParttimeJob === true) {
    if (profile.hasParttimeJob === null) {
      needsCheck = true;
      reasons.push("아르바이트·근로 여부 확인 필요");
    } else if (profile.hasParttimeJob) {
      reasons.push("아르바이트·근로 학생 대상 일치");
    } else {
      hasMismatch = true;
      reasons.push("근로·아르바이트 소득자 대상");
    }
  }

  if (target.maxIncomeBand !== undefined) {
    if (profile.incomeBand === null) {
      needsCheck = true;
      reasons.push(`소득분위 ${target.maxIncomeBand}구간 이하(미입력 시 확인 필요)`);
    } else if (profile.incomeBand <= target.maxIncomeBand) {
      const bandLabel =
        profile.incomeBand === 0 ? "기초·차상위" : `${profile.incomeBand}구간`;
      reasons.push(`소득분위 ${bandLabel} 조건 충족`);
    } else {
      hasMismatch = true;
      reasons.push(`소득분위 ${target.maxIncomeBand}구간 이하 대상`);
    }
  }

  if (reasons.length === 0) {
    reasons.push(target.note ?? "경기대 재학생 확인 권장");
  }

  const eligibility: MatchEligibility = hasMismatch
    ? "mismatch"
    : needsCheck
      ? "check"
      : "match";

  return { eligibility, reasons, phase, phaseLabel, dDayLabel };
}

const PHASE_WEIGHT: Record<SchedulePhase, number> = {
  open: 0,
  upcoming: 1,
  recurring: 2,
  closed: 3,
};

const ELIG_WEIGHT: Record<MatchEligibility, number> = {
  match: 0,
  check: 1,
  mismatch: 2,
};

/** verdictOf를 주면 그 판정으로 바꿔 쓴다(화면은 장학금 목록과 같은 판정을 넘긴다). 기간·남은 날은 여기서 계산한다. */
export function sortSchedules(
  items: readonly CalendarScheduleItem[],
  profile: StudentProfile,
  nowIso = DEMO_NOW_ISO,
  verdictOf?: (item: CalendarScheduleItem) => Pick<ScheduleEvaluation, "eligibility" | "reasons">,
): EvaluatedSchedule[] {
  return items
    .map((item) => ({
      item,
      evaluation: { ...evaluateSchedule(item, profile, nowIso), ...verdictOf?.(item) },
    }))
    .sort((a, b) => {
      const pDiff =
        PHASE_WEIGHT[a.evaluation.phase] - PHASE_WEIGHT[b.evaluation.phase];
      if (pDiff !== 0) {
        return pDiff;
      }
      const eDiff =
        ELIG_WEIGHT[a.evaluation.eligibility] -
        ELIG_WEIGHT[b.evaluation.eligibility];
      if (eDiff !== 0) {
        return eDiff;
      }
      const aEnd = a.item.endsAt
        ? Date.parse(a.item.endsAt)
        : Number.MAX_SAFE_INTEGER;
      const bEnd = b.item.endsAt
        ? Date.parse(b.item.endsAt)
        : Number.MAX_SAFE_INTEGER;
      return aEnd - bEnd;
    });
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function buildKstIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const iso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00+09:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/**
 * 공지 문장에서 대상 학년을 읽는다.
 * - 범위: "1~4학년", "1학년~4학년", "2-3학년" → [1,2,3,4] 등
 * - 나열: "1·2학년", "1, 2, 3학년" → [1,2] 등
 * - 이상: "3학년 이상" → [3,4] (4년제 기준)
 * - "2024학년도"처럼 연도로 쓴 숫자는 학년으로 보지 않는다.
 */
export function parseTargetGrades(text: string): number[] | undefined {
  const grades = new Set<number>();
  const addRange = (from: number, to: number): void => {
    const low = Math.min(from, to);
    const high = Math.max(from, to);
    for (let grade = low; grade <= high; grade += 1) {
      grades.add(grade);
    }
  };

  for (const match of text.matchAll(
    /(?<!\d)([1-6])\s*(?:학년\s*)?[~～\-–]\s*([1-6])\s*학년(?!도)/g,
  )) {
    addRange(Number(match[1]), Number(match[2]));
  }
  for (const match of text.matchAll(
    /(?<!\d)([1-6](?:\s*(?:학년\s*)?[·ㆍ,，、/]\s*[1-6])+)\s*학년(?!도)/g,
  )) {
    for (const digit of match[1]?.match(/[1-6]/g) ?? []) {
      grades.add(Number(digit));
    }
  }
  for (const match of text.matchAll(/(?<!\d)([1-6])\s*학년\s*이상/g)) {
    const from = Number(match[1]);
    addRange(from, Math.max(4, from));
  }
  for (const match of text.matchAll(/(?<!\d)([1-6])\s*학년(?!도)/g)) {
    grades.add(Number(match[1]));
  }

  return grades.size > 0 ? [...grades].sort((a, b) => a - b) : undefined;
}

export function extractNoticeDraftLocally(input: {
  title: string;
  sourceUrl: string;
  rawText: string;
}): CalendarScheduleItem {
  const combined = `${input.title}\n${input.rawText}`;

  let kind: ScheduleKind = "scholarship";
  if (/근로장려금|자녀장려금|종합소득세|국세청|홈택스/.test(combined)) {
    kind = "tax";
  } else if (/국가장학금|국가근로|한국장학재단/.test(combined)) {
    kind = "national_scholarship";
  } else if (/비교과|마일리지|포인트|유형Ⅱ/.test(combined)) {
    kind = "extracurricular";
  }

  let startsAt: string | null = null;
  let endsAt: string | null = null;
  const range = combined.match(
    /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?(?:\s*\([월화수목금토일]\))?(?:\s*(\d{1,2})\s*[:시]\s*(\d{1,2})?)?\s*[~～\-]\s*(?:(20\d{2})\s*[.\-/년]\s*)?(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?(?:\s*\([월화수목금토일]\))?(?:\s*(\d{1,2})\s*[:시]\s*(\d{1,2})?)?/,
  );
  if (range) {
    const sy = Number(range[1]);
    const sm = Number(range[2]);
    const sd = Number(range[3]);
    const sh = range[4] ? Number(range[4]) : 9;
    const smin = range[5] ? Number(range[5]) : 0;
    const ey = range[6] ? Number(range[6]) : Number(range[7]) < sm ? sy + 1 : sy;
    const em = Number(range[7]);
    const ed = Number(range[8]);
    const eh = range[9] ? Number(range[9]) : 18;
    const emin = range[10] ? Number(range[10]) : 0;
    startsAt = buildKstIso(sy, sm, sd, sh, smin);
    endsAt = buildKstIso(ey, em, ed, eh, emin);
  }

  const amountMatch = combined.match(
    /(?:최대\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)\s*(?:만\s*원|원)(?:\s*(?:이내|지급|지원))?/,
  );
  const amount = amountMatch ? amountMatch[0].trim() : null;

  const target: ScheduleTarget = {};
  const grades = parseTargetGrades(combined);
  if (grades) {
    target.grades = grades;
  }
  const incomeMatch = combined.match(
    /(?:소득분위|학자금\s*지원구간)\s*(\d{1,2})\s*구간\s*이하/,
  );
  if (incomeMatch) {
    const band = Number(incomeMatch[1]);
    if (band >= 0 && band <= 10) {
      target.maxIncomeBand = band;
    }
  }
  if (/아르바이트|근로소득|알바|근로장려금|종합소득세/.test(combined)) {
    target.requiresParttimeJob = true;
  }

  const lines = input.rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 8);
  const evidenceQuote =
    lines.find((line) =>
      /신청\s*기간|접수\s*기간|마감|지급|지원\s*대상|20\d{2}/.test(line),
    ) ??
    lines[0] ??
    input.rawText.slice(0, 120);

  const fallbackTitle =
    input.title.trim() ||
    (lines[0] ? lines[0].slice(0, 60) : "AI 추출 공지 초안");

  const summary =
    startsAt && endsAt
      ? `원문에서 신청 기간(${startsAt.slice(0, 10)} ~ ${endsAt.slice(0, 10)})을 추출했어요.${amount ? ` 지원 금액은 ${amount}입니다.` : ""} 원문과 대조 후 승인하면 학생 캘린더에 공개돼요.`
      : "원문에서 신청 기간을 찾지 못했어요. 관리자가 원문을 확인해 날짜를 보완한 뒤 승인해 주세요.";

  return {
    id: `draft-${Date.now().toString(36)}`,
    kind,
    title: fallbackTitle,
    startsAt,
    endsAt,
    amount,
    summary,
    evidenceQuote:
      evidenceQuote.length > 160
        ? `${evidenceQuote.slice(0, 157)}...`
        : evidenceQuote,
    sourceUrl: input.sourceUrl.trim(),
    sourceLabel: "AI 초안 (검수 대기)",
    status: "draft",
    target,
    verifiedAt: null,
    confidenceNote:
      startsAt && endsAt
        ? "원문 날짜·대상 키워드 추출 완료 — 관리자 확인 후 승인 가능"
        : "날짜 패턴 미검출 — 원문 대조 필요",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Workers API(EXPO_PUBLIC_API_URL)가 설정되어 있으면 POST /api/extract(Gemini API)를 호출하고,
 * 미설정·오프라인 정적 웹 환경에서는 내장 추출 엔진으로 매끄럽게 폴백한다.
 */
export async function requestNoticeExtraction(
  input: {
    title: string;
    sourceUrl: string;
    rawText: string;
    catalogKey?: string | null;
  },
  adminToken?: string,
): Promise<{
  /** duplicate: 같은 원문으로 이미 만든 초안이 있어 AI를 다시 부르지 않았다. */
  engine: "gemini" | "demo-fallback" | "needs_review" | "duplicate";
  draft: CalendarScheduleItem;
  /** true면 서버(DB)에 초안이 저장됐다. 학생에게 공개(승인)하려면 true여야 한다. */
  stored: boolean;
  /** stored일 때 서버가 돌려준 초안 원본. 모양 검사는 쓰는 쪽(live-data의 parseScheduleRow)에서 한다. */
  serverDraft?: unknown;
  serverError?: "unauthorized" | "forbidden" | "not_configured";
}> {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (apiBase) {
    try {
      // 관리자 키는 앱 번들(EXPO_PUBLIC_*)에 넣지 않는다. 관리자가 화면에서 직접 입력한 값만 보낸다.
      const token = adminToken?.trim();
      const response = await fetch(`${apiBase.replace(/\/$/, "")}/api/extract`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(input),
      });
      if (response.status === 401 || response.status === 403 || response.status === 503) {
        return {
          engine: "demo-fallback",
          draft: extractNoticeDraftLocally(input),
          stored: false,
          serverError:
            response.status === 401
              ? "unauthorized"
              : response.status === 403
                ? "forbidden"
                : "not_configured",
        };
      }
      if (response.ok) {
        const data: unknown = await response.json();
        if (isRecord(data) && isRecord(data["draft"])) {
          const engine =
            data["engine"] === "gemini"
              ? "gemini"
              : data["engine"] === "needs_review"
                ? "needs_review"
                : data["engine"] === "duplicate"
                  ? "duplicate"
                  : "demo-fallback";
          const rawDraft = data["draft"];
          const local = extractNoticeDraftLocally(input);
          const draft: CalendarScheduleItem = {
            ...local,
            id:
              typeof rawDraft["id"] === "string" ? rawDraft["id"] : local.id,
            title:
              typeof rawDraft["title"] === "string"
                ? rawDraft["title"]
                : local.title,
            startsAt:
              typeof rawDraft["startsAt"] === "string"
                ? rawDraft["startsAt"]
                : null,
            endsAt:
              typeof rawDraft["endsAt"] === "string"
                ? rawDraft["endsAt"]
                : null,
            amount:
              typeof rawDraft["amount"] === "string"
                ? rawDraft["amount"]
                : local.amount,
            summary:
              typeof rawDraft["summary"] === "string"
                ? rawDraft["summary"]
                : local.summary,
            evidenceQuote:
              typeof rawDraft["evidenceQuote"] === "string"
                ? rawDraft["evidenceQuote"]
                : local.evidenceQuote,
            confidenceNote:
              typeof rawDraft["confidenceNote"] === "string"
                ? rawDraft["confidenceNote"]
                : local.confidenceNote,
            status: "draft",
          };
          return { engine, draft, stored: true, serverDraft: rawDraft };
        }
      }
    } catch {
      // Workers 서버 미실행 시 내장 폴백으로 계속 진행한다.
    }
  }

  return {
    engine: "demo-fallback",
    draft: extractNoticeDraftLocally(input),
    stored: false,
  };
}
