/**
 * 기룡이 챗봇의 답. 순수 함수만 둔다(node --test로 검사).
 *
 *   질문 → 낱말로 알아듣기(giryongi-words.ts) → 답 만들기(answerOf)
 *          └ 못 알아들으면 AI가 choicesOf의 목록에서 하나를 고른다 → 답 만들기(answerOf)
 *
 * 날짜·금액·자격·학점은 다른 화면이 쓰는 데이터와 함수에서만 꺼낸다. 그래서 챗봇만 다른 말을 하지 않고,
 * AI는 무엇을 묻는지만 고르므로 숫자를 지어낼 자리가 없다. 설계와 시험 질문은 docs/giryongi.md에 있다.
 */
import { languageTestInfo } from "@kgu/scholarship-data/language-match";
import { CHAT_ANSWER_ID, type ChatChoice, type ChatFlagRequest } from "@kgu/shared";

import { easyExplanationFor } from "../content/easy-explanations.ts";
import { FIXED_DATES, GRADUATION_SOURCE_URL, HOMETAX_URL, type FixedDate } from "../content/zip.ts";
import type { CalendarScheduleItem } from "./calendar-engine.ts";
import {
  buildDates,
  CORE_TARGET,
  dayGap,
  FIT_GROUPS,
  graduationCredits,
  HOT_DAYS,
  infoHref,
  knowsCore,
  leftCredits,
  monthDay,
  myAmount,
  remainingRequiredCourses,
  shortTitle,
  untilText,
  withDate,
  type CampusDate,
} from "./campus.ts";
import { certificatesForAnyone, certificatesNamed, pickCertificates, type GuideCert } from "./cert-guide.ts";
import { CERTIFICATE_SOURCE_URL, findCertificate, kindOf } from "./certificates.ts";
import {
  analyze,
  daysUntil,
  ddayLabel,
  missingFields,
  needsInfo,
  nextCycleGuidance,
  placeOf,
  summarize,
  withoutReceived,
  type Evaluation,
  type ManagerProfile,
  type ManagerState,
  type Scholarship,
} from "./manager-engine.ts";
import { estimateLanguage, estimateType1, estimateType2, langGroupOptions, languageNeeds, man, type1WindowState, TYPE2_GUIDE, TYPE2_TIERS } from "./mirae-jobkki.ts";
import { formatDayTitle, kstDay, todayKst } from "./month-grid.ts";
import { withObject, withTopic } from "./particle.ts";
import { isIncoming } from "./profile-rules.ts";
import { splitSentences } from "./sentences.ts";

// ── 무엇을 묻나 ──────────────────────────────────────────────────────────────

/** 이 사이트의 화면. 주소와, AI가 고를 때 보는 설명 */
const PAGES = {
  timetable: { path: "/timetable", label: "시간표", says: "시간표는 캡처를 올리거나 직접 넣을 수 있어요.", about: "시간표를 넣거나 보는 화면" },
  info: { path: "/info", label: "내 정보", says: "학과, 학년, 평점, 소득분위는 내 정보에서 넣고 고쳐요.", about: "내 학과·학년·평점·소득분위를 넣거나 고치는 화면" },
  recommend: { path: "/recommend", label: "장학·지원금", says: "장학금과 청년정책은 여기에 모여 있어요.", about: "장학금과 청년정책, 지원금을 모두 모아 보는 화면" },
  prepare: { path: "/prepare", label: "신청 준비함", says: "담아 둔 장학금의 서류와 마감일을 여기서 챙겨요.", about: "내가 담아 둔 장학금의 서류를 모으는 신청 준비함 화면" },
  vault: { path: "/vault", label: "서류함", says: "서류는 한 번 올려 두고 여러 장학금에 다시 써요.", about: "성적증명서, 자격증 같은 서류를 올려 두는 서류함" },
  calendar: { path: "/calendar", label: "일정 캘린더", says: "마감일과 학사일정을 달력으로 보고, 구글 캘린더에도 넣을 수 있어요.", about: "달력 보기, 구글 캘린더에 넣기, 마감 알림 켜기" },
  jobs: { path: "/jobs", label: "인턴·취업", says: "내 학과와 조건에 맞는 공고를 여기서 골라 줘요.", about: "인턴과 채용 공고 추천" },
  my: { path: "/my", label: "내 대학생활", says: "남은 학점, 필수과목, 할 일을 한눈에 봐요.", about: "내 필수과목과 할 일을 한눈에 보는 화면" },
  login: { path: "/login", label: "로그인", says: "로그인, 로그아웃, 회원 탈퇴는 여기서 해요.", about: "대학생zip에 구글·카카오로 로그인하기, 로그아웃, 회원 탈퇴. 학교 시스템(KUTIS) 로그인이나 비밀번호는 아니다" },
  contact: { path: "/contact", label: "문의하기", says: "틀린 곳이나 바라는 점을 알려 주세요. 대학생zip을 만드는 사람이 읽어요.", about: "대학생zip 사이트의 오류를 알리거나 문의하기" },
  privacy: { path: "/privacy", label: "개인정보처리방침", says: "어떤 정보를 받고 언제 지우는지 적어 두었어요.", about: "이 사이트가 개인정보를 다루는 방법" },
} as const;
export type GrPage = keyof typeof PAGES;

type Plain = "hello" | "who" | "thanks" | "exam" | "deadlines" | "scholarships" | "credits" | "certs" | "academic" | "plus" | "mirae";
/**
 * 챗봇이 답할 수 있는 것 하나.
 * date 장학금 마감일 · card 장학금 설명 · day 학사일정(zip.ts의 id 앞부분) · tax 근로장려금 · cert 자격증 · lang 어학 시험 · score 어학 점수(시험:점수) · page 화면 안내
 */
export type GrId = Plain | "tax" | `${"date" | "card" | "day" | "cert" | "lang" | "score" | "page"}:${string}`;
/** 같은 장학금이라도 물은 것을 첫 문장에서 답한다 */
export type GrAsk = "when" | "amount" | "can" | "how" | "where" | "docs" | "what";

/** 첫 화면에 놓는 질문 다섯 개 */
export const FIRST_QUESTIONS = ["deadlines", "scholarships", "credits", "certs", "academic"] as const;
export const QUESTION_LABEL: Readonly<Partial<Record<GrId, string>>> = {
  deadlines: "곧 마감되는 것",
  exam: "시험 기간",
  scholarships: "나에게 맞는 장학금",
  credits: "남은 학점",
  certs: "자격증 장학금",
  academic: "학사일정",
  plus: "KGU+ 장학금",
  tax: "근로장려금",
  mirae: "미래잡끼 장학금",
};

// ── 답에 쓰는 자료 ───────────────────────────────────────────────────────────

export type GrContext = {
  readonly profile: ManagerProfile;
  /** 학과나 학년을 넣었는지. 아무것도 모르면 맞춤 결과를 말하지 않는다 */
  readonly known: boolean;
  /** 받은 장학금까지 든 목록 */
  readonly catalog: readonly Scholarship[];
  /** 장학금 화면과 같은 판정(받은 것은 빠진다) */
  readonly evaluations: readonly Evaluation[];
  /** 내 정보에 맞는 일정과 학사일정. 내 정보가 없으면 전체 */
  readonly dates: readonly CampusDate[];
  /** 근로장려금처럼 장학금 목록에는 없는 검수된 일정 */
  readonly taxes: readonly CalendarScheduleItem[];
  readonly nowMs: number;
};

export function grContext(input: {
  readonly state: Pick<ManagerState, "profile" | "received">;
  readonly catalog: readonly Scholarship[];
  readonly schedules: readonly CalendarScheduleItem[];
  readonly nowMs: number;
}): GrContext {
  const { state, catalog, schedules, nowMs } = input;
  const { profile } = state;
  const known = profile.major.trim() !== "" || profile.year !== "";
  const evaluations = analyze(withoutReceived(catalog, state.received, nowMs), profile, nowMs);
  const taxes = schedules.filter((item) => item.kind === "tax" && item.status === "verified");
  return { profile, known, catalog, evaluations, taxes, dates: known ? buildDates(schedules, profile, evaluations, nowMs) : buildDates(schedules, null, null, nowMs), nowMs };
}

// ── 답 ───────────────────────────────────────────────────────────────────────

export type GrMood = "hello" | "found" | "great" | "none" | "sad" | "phone" | "rest";
export type GrLink = { readonly label: string; readonly href: string };
export type GrRow = {
  readonly id: string;
  readonly title: string;
  readonly sub: string;
  readonly right: string;
  /** 급한 것. 주황으로 표시한다 */
  readonly hot?: boolean;
  /** 원문이나 사이트 안 화면. 없으면 누를 수 없는 줄이다 */
  readonly href: string | null;
};
export type GrFact = { readonly label: string; readonly value: string };
/** 이어서 물어볼 것. 같은 장학금의 다른 물음("얼마 받아요?")은 단추에 적을 말을 같이 둔다 */
export type GrNext = GrId | { readonly id: GrId; readonly ask: GrAsk; readonly label: string };
/**
 * 답 하나. 첫 문장(text)은 물은 것에만 답한다. 그 밖의 것은 이어서 묻는 단추(next)로 미룬다.
 * 작은 창에서 긴 답은 읽히지 않는다(docs/giryongi.md의 "답을 짧게 하는 까닭").
 */
export type GrAnswer = {
  readonly mood: GrMood;
  /** 내 정보를 보고 달라진 답이면 true. 모두에게 같은 안내와 구별해 보여 준다 */
  readonly mine?: boolean;
  readonly text: string;
  readonly facts?: readonly GrFact[];
  /** 순서대로 할 일(steps)이나, 조건과 서류처럼 늘어놓는 것(items) */
  readonly list?: { readonly kind: "steps" | "items"; readonly items: readonly string[] };
  readonly rows?: readonly GrRow[];
  /** 진주조개 K가 짚어 주는 것. 모르면 손해를 보는 것만 둔다 */
  readonly check?: string;
  /** 늘 붙는 말(바뀔 수 있으니 원문 확인 등). 작게 보여 준다 */
  readonly note?: string;
  readonly links: readonly GrLink[];
  readonly next: readonly GrNext[];
};

/** "1월 7일(목)" */
const dayText = (date: string): string => formatDayTitle(date).replace(" (", "(");
const source = (url: string | null, label = "원문 보기"): GrLink[] => (url ? [{ label, href: url }] : []);
const WHO_DECIDES = "뽑는 것은 학교와 재단이에요. 신청하기 전에 원문을 확인하세요.";
const MAY_CHANGE = "학교 사정으로 바뀔 수 있어요. 원문을 한 번 더 확인하세요.";
const ROW_MAX = 5;

/** 내 정보가 비어 맞춤 결과를 말할 수 없을 때 가는 곳. 아무것도 없으면 질문 세 개로 시작하는 화면 */
const fillHref = (ctx: GrContext): string => (ctx.known ? "/info" : "/start");

function hello(): GrAnswer {
  return { mood: "hello", text: "안녕하세요, 기룡이예룡! 장학금, 마감일, 남은 학점과 학교생활을 알려 드려요.", links: [], next: FIRST_QUESTIONS };
}

function who(): GrAnswer {
  return {
    mood: "hello",
    text: "저는 대학생zip이 만든 안내 챗봇이에요. 사람이 아니고, 경기대학교가 운영하지도 않아요. 기룡이는 경기대학교의 캐릭터예요.",
    check: "학교의 공식 답이 필요하면 학과 사무실이나 담당 부서에 물어보세요.",
    links: [],
    next: ["deadlines", "scholarships"],
  };
}

const isOver = (date: CampusDate, ctx: GrContext): boolean =>
  date.endsAt ? ctx.nowMs > Date.parse(date.endsAt) : date.to < todayKst(ctx.nowMs);

/** 일정표에 없는 장학금의 마감(국가근로 등)까지 더한 것. 마감이 빠른 순서 */
function openDates(ctx: GrContext): CampusDate[] {
  const listed = new Set(ctx.dates.map(({ id }) => id));
  const covered = (card: Scholarship): boolean =>
    [...(card.scheduleIds ?? []), card.id.replace(/^sched_/, "")].some((id) => listed.has(id)) || (card.appliedWith !== undefined);
  const more = ctx.evaluations.flatMap((evaluation): CampusDate[] => {
    const card = evaluation.scholarship;
    if (!card.deadline || placeOf(evaluation, ctx.nowMs) !== "now" || covered(card)) return [];
    const endsAt = card.deadlineTime ? `${card.deadline}T${card.deadlineTime}:00+09:00` : null;
    return [{ id: card.id, title: shortTitle(card.name), from: card.deadline, to: card.deadline, ...(endsAt ? { endsAt } : {}), until: untilText(endsAt), kind: "deadline", sourceUrl: card.sourceUrl ?? `/recommend?open=${card.id}` }];
  });
  return [...ctx.dates, ...more].filter((date) => !isOver(date, ctx)).sort((a, b) => a.to.localeCompare(b.to));
}

function dateRow(date: CampusDate, today: string): GrRow {
  const left = dayGap(today, date.to);
  const starts = dayGap(today, date.from);
  const soon = left > HOT_DAYS && starts > 0;
  return {
    id: date.id,
    title: date.title,
    // 앱이 모르는 조건이 있는 공고(출신 고교, 모집 학과 등)는 급하다고만 말하지 않는다
    sub: `${soon ? `${dayText(date.from)}부터 ${dayText(date.to)}까지` : withDate(date.to, date.until)}${date.sureness === 2 ? ", 조건을 먼저 확인해요" : ""}`,
    right: soon ? `${starts}일 뒤 시작` : left === 0 ? "오늘까지" : `${left}일 남음`,
    hot: !soon && left <= 3,
    href: date.sourceUrl,
  };
}

function deadlines(ctx: GrContext): GrAnswer {
  const today = todayKst(ctx.nowMs);
  const open = openDates(ctx);
  const near = open.filter((date) => dayGap(today, date.to) <= HOT_DAYS || (date.from > today && dayGap(today, date.from) <= HOT_DAYS));
  const shown = (near.length > 0 ? near : open).slice(0, near.length > 0 ? ROW_MAX : 3);
  const ending = near.filter((date) => dayGap(today, date.to) <= HOT_DAYS).length;
  const starting = near.length - ending;
  const counts = [ending > 0 ? `끝나는 일이 ${ending}개` : "", starting > 0 ? `시작하는 일이 ${starting}개` : ""].filter(Boolean).join(", ");
  return {
    mood: near.length > 0 ? "found" : "great",
    mine: ctx.known,
    text:
      near.length > 0
        ? `7일 안에 ${counts} 있어요.${near.length > shown.length ? ` 빠른 것부터 ${shown.length}개예요.` : ""}`
        : shown.length > 0
          ? "7일 안에 챙길 일은 없어요. 다음은 이거예요."
          : "지금 남은 일정이 없어요.",
    rows: shown.map((date) => dateRow(date, today)),
    ...(ctx.known ? {} : { note: "내 정보를 몰라서 모두 보여 드렸어요. 학과와 학년을 넣으면 나에게 맞는 것만 남아요." }),
    links: [{ label: "달력으로 보기", href: "/calendar" }, ...(ctx.known ? [] : [{ label: "내 정보 넣기", href: fillHref(ctx) }])],
    next: ["scholarships", "academic"],
  };
}

/** 적합도를 화면과 같은 말로. 판정은 manager-engine이 한다 */
function fitText(evaluation: Evaluation, ctx: GrContext): string {
  const place = placeOf(evaluation, ctx.nowMs);
  const list = (texts: readonly string[]): string => texts.slice(0, 3).map((text) => text.replace(/[.\s]+$/, "")).join(", ");
  if (place === "no") return `지금 넣은 정보로는 조건이 안 맞아요: ${list(evaluation.gaps.filter((gap) => gap.tone === "fail").map((gap) => gap.text))}`;
  if (evaluation.scholarship.varies) return "재단이나 지역마다 조건이 달라서 공고를 하나씩 봐야 해요";
  if (!evaluation.eligible) return `아직 못 채운 조건이 있어요: ${list(evaluation.gaps.map((gap) => gap.text))}`;
  const fit = FIT_GROUPS.find(({ key }) => key === evaluation.fit);
  if (evaluation.gaps.length === 0) return `적합도 상, ${fit?.text ?? "조건이 다 맞아요"}`;
  const grade = evaluation.fit ?? "하";
  return `${needsInfo(evaluation) ? "내 정보를 더 넣어야 정해져요" : `적합도 ${grade}${grade === "하" ? "예요" : "이에요"}`}. 확인할 것: ${list(evaluation.gaps.map((gap) => gap.text))}`;
}

function scholarships(ctx: GrContext): GrAnswer {
  if (!ctx.known) {
    return {
      mood: "none",
      text: "학과와 학년을 알려 주면 조건에 맞는 것부터 골라 드려요. 질문 세 개면 돼요.",
      links: [
        { label: "내 정보 넣기", href: fillHref(ctx) },
        { label: "장학금 전체 보기", href: "/recommend" },
      ],
      next: ["deadlines", "certs"],
    };
  }
  const count = summarize(ctx.evaluations, ctx.nowMs);
  const fitting = (fit: "상" | "중") => ctx.evaluations.filter((one) => one.fit === fit && placeOf(one, ctx.nowMs) !== "next" && !needsInfo(one)).slice(0, 3);
  const sure = fitting("상");
  // 조건이 다 맞는 것이 없으면, 하나만 더 확인하면 되는 것과 그 확인할 것을 보여 준다
  const best = sure.length > 0 ? sure : fitting("중");
  const missing = missingFields(ctx.profile);
  const parts = [
    count.상 > 0 ? `조건이 다 맞는 장학금이 ${count.상}개` : "",
    count.중 > 0 ? `하나만 더 확인할 것이 ${count.중}개` : "",
  ].filter(Boolean);
  return {
    mood: count.상 > 0 ? "great" : "found",
    mine: true,
    text: parts.length > 0 ? `${parts.join(", ")} 있어요.` : "지금 넣은 정보만으로는 조건이 다 맞는 장학금을 찾지 못했어요.",
    rows: best.map(({ scholarship: card, fit, gaps }) => ({
      id: card.id,
      title: shortTitle(card.name),
      sub: fit === "중" && gaps[0] ? gaps[0].text : (myAmount(card.id, ctx.profile)?.amount ?? card.amount.split(" · ")[0] ?? card.amount),
      right: ddayLabel(card.deadline, ctx.nowMs, card.deadlineTime) ?? "",
      hot: (daysUntil(card.deadline, ctx.nowMs, card.deadlineTime) ?? 99) <= 3,
      href: `/recommend?open=${card.id}`,
    })),
    note: count.정보 > 0 && missing.length > 0 ? `${missing.join(", ")}까지 넣으면 ${count.정보}개가 더 정해져요.` : WHO_DECIDES,
    links: [
      { label: "장학금 모두 보기", href: "/recommend" },
      ...(missing.length > 0 ? [{ label: "내 정보 더 넣기", href: fillHref(ctx) }] : []),
    ],
    next: ["deadlines", "certs"],
  };
}

function credits(ctx: GrContext): GrAnswer {
  const { profile } = ctx;
  const links = (label: string, href: string): GrLink[] => [{ label, href }, ...source(GRADUATION_SOURCE_URL, "졸업요건 원문")];
  const next: readonly GrId[] = ["academic", "scholarships"];
  if (!knowsCore(profile, "major")) {
    return { mood: "none", text: "학과마다 졸업 학점이 달라요. 학과와 들은 학점을 넣으면 바로 계산해 드려요.", links: links("내 정보 넣기", ctx.known ? infoHref(CORE_TARGET.major) : "/start"), next };
  }
  const total = graduationCredits(profile.major, profile.admissionYear);
  if (!knowsCore(profile, "earned")) {
    return { mood: "none", mine: true, text: `${withTopic(profile.major)} 졸업까지 ${total}학점이 필요해요. 지금까지 들은 학점을 넣으면 남은 학점을 계산해 드려요.`, links: links("들은 학점 넣기", infoHref(CORE_TARGET.earned)), next };
  }
  const left = leftCredits(profile);
  const required = remainingRequiredCourses(profile).length;
  return {
    mood: left === 0 ? "great" : "found",
    mine: true,
    text:
      left === 0
        ? `졸업에 필요한 ${total}학점을 채웠어요.`
        : `졸업까지 ${left}학점 남았어요. ${total}학점 가운데 ${total - left}학점을 들었어요.${required > 0 ? ` 꼭 들어야 하는 과목은 ${required}개 남았어요.` : ""}`,
    check: "학점만 채운다고 졸업하는 것은 아니에요. 졸업인증과 학과 요건도 봐야 하고, 마지막 확인은 학교가 해요.",
    links: links("자세히 보기", "/my"),
    next,
  };
}

const typeOneNote = (ctx: GrContext): string =>
  ({
    open: "지금 미래잡끼 유형Ⅰ 신청을 받고 있어요. 마감일을 확인하세요.",
    before: "미래잡끼 유형Ⅰ 신청이 곧 시작돼요. 날짜를 확인하세요.",
    closed: "이번 미래잡끼 유형Ⅰ 신청은 끝났어요. 금액은 2026학년도 2학기 표 기준이라, 다음 공고에서 다시 확인하세요.",
  })[type1WindowState(ctx.nowMs)];

const certRow = (cert: GuideCert): GrRow => ({
  id: cert.label,
  title: cert.label,
  sub: `KGU+ ${cert.points}점${cert.graduation ? `, ${cert.graduation}` : ""}${cert.owned ? ", 내 정보에 있어요" : ""}`,
  right: man(cert.amount),
  href: null,
});

function certs(ctx: GrContext): GrAnswer {
  const mine = knowsCore(ctx.profile, "major");
  const rows = (mine ? pickCertificates(ctx.profile, 4) : certificatesForAnyone(ctx.profile)).map(certRow);
  return {
    mood: "found",
    mine,
    text: `자격증을 따면 등급에 따라 장학금(미래잡끼 유형Ⅰ)을 줘요.${mine ? ` ${ctx.profile.major} 학생이 많이 보는 것부터 골랐어요.` : ""} 이름을 정확히 적으면 금액을 바로 찾아요. 예: 컴활 1급`,
    rows,
    check: typeOneNote(ctx),
    links: [{ label: "받는 방법 보기", href: "/recommend?open=mj1" }, ...source(CERTIFICATE_SOURCE_URL, "자격증 표 원문")],
    next: ["plus", "scholarships"],
  };
}

/** 재학 중에 최종 합격하면 수업료 100%를 4년 받는 시험(교내장학금 안내의 고시 장학금). 미래잡끼 금액만 말하면 더 큰 것을 놓친다 */
const EXAM_AWARD = new Set(["공인회계사", "세무사", "공인노무사", "관세사", "감정평가사"]);

/** "컴활은 돈 줘?". 급수를 안 적었으면 그 이름의 급수를 모두 보여 주고, 목록표에 없는 급수를 물었으면 없다는 말부터 한다 */
function certificate(name: string, ctx: GrContext): GrAnswer | null {
  const asked = name.split("|");
  const found = certificatesNamed(asked.flatMap((one) => findCertificate(one) ?? []), ctx.profile);
  const [first] = found;
  if (!first) return null;
  const missing = asked.find((one) => !findCertificate(one));
  const kinds = new Set(found.map(({ label }) => kindOf(label)));
  const sameKind = found.length > 1 && kinds.size === 1;
  const notes = [
    found.some(({ label }) => EXAM_AWARD.has(label)) ? "재학 중에 최종 합격하면 고시 장학금(수업료 100%, 4년)도 신청할 수 있어요." : "",
    first.needsCheck ? "표의 글자가 흐려서 등급을 원문에서 꼭 확인해야 해요." : "",
    first.condition ? `조건이 있어요: ${first.condition}.` : "",
    sameKind ? "급수를 올려서 또 따면 차액만 받아요." : "",
    "입학한 뒤에 딴 것만 인정해요.",
    typeOneNote(ctx),
  ];
  const shared = {
    mood: "found",
    check: notes.filter(Boolean).join(" "),
    links: [{ label: "받는 방법 보기", href: "/recommend?open=mj1" }, ...source(CERTIFICATE_SOURCE_URL, "자격증 표 원문")],
    next: ["certs", "plus"],
  } as const;
  const rows = found.slice(0, ROW_MAX).map(certRow);

  if (missing) return { ...shared, text: `${withTopic(missing)} 장학금 목록표에 없어요. 목록표에 있는 것만 보여 드려요.`, rows };
  if (found.length > 1) {
    const text = !sameKind
      ? "비슷한 이름이 여러 개예요. 딴 것의 금액을 확인하세요."
      : new Set(found.map(({ amount }) => amount)).size === 1
        ? `${withObject(kindOf(first.label))} 따면 급수와 상관없이 장학금 ${man(first.amount)}을 줘요(미래잡끼 유형Ⅰ).`
        : `${withObject(kindOf(first.label))} 따면 장학금을 줘요(미래잡끼 유형Ⅰ). 급수마다 금액이 달라요.`;
    return { ...shared, text, rows };
  }
  // 같은 자격증으로는 한 번만 받는다. 낮은 급수로 이미 받았으면 차액만 남는다
  if (ctx.profile.type1Used.includes(first.label)) {
    return { ...shared, mine: true, text: `${withTopic(first.label)} 이미 받았다고 내 정보에 적혀 있어요. 같은 자격증으로는 다시 받을 수 없어요.`, check: "" };
  }
  const pay = estimateType1({ ...ctx.profile, hasCert: true, certs: [first.label], hasLang: false }).certs[0]?.pay ?? first.amount;
  const text = `${withObject(first.label)} 따면 장학금 ${man(first.amount)}을 줘요(미래잡끼 유형Ⅰ ${first.grade}등급). KGU+ 포인트도 ${first.points}점이에요.`;
  if (pay === first.amount) return { ...shared, text };
  return { ...shared, mine: true, text: `${text} 같은 자격증으로 이미 받은 것이 있어서 ${pay > 0 ? `차액 ${man(pay)}만 더 받아요` : "더 받을 금액은 없어요"}.` };
}

/** "토익 820이면 얼마야?". 표는 입학년도와 계열마다 달라서 내 정보가 있어야 계산한다 */
function languageScore(rest: string, ctx: GrContext): GrAnswer | null {
  const [test = "", score = ""] = rest.split(":");
  const { label, result } = estimateLanguage(ctx.profile, { test, score });
  const links = [{ label: "받는 방법 보기", href: "/recommend?open=mj1" }, ...source(CERTIFICATE_SOURCE_URL, "어학 표 원문")];
  const next: readonly GrId[] = ["certs", "scholarships"];
  const what = `${label} ${score}`;
  switch (result.status) {
    case "ok":
      return { mood: "great", mine: true, text: `${what}이면 ${result.grade}등급이라 미래잡끼 유형Ⅰ로 ${man(result.amount)}이에요. ${result.cohortLabel} 표 기준이에요.`, check: `${result.needsCheck ? "표의 이 칸은 글자가 흐려서 원문을 꼭 확인해야 해요. " : ""}${typeOneNote(ctx)}`, links, next };
    case "below":
      return { mood: "found", mine: true, text: `${what}은 ${result.cohortLabel} 표의 C등급 기준에 못 미쳐요.`, check: typeOneNote(ctx), links, next };
    case "no_table":
    case "no_group":
      // 이미 넣은 것을 또 넣으라고 하지 않는다
      if (ctx.profile.admissionYear && ctx.profile.major.trim()) {
        return result.status === "no_table"
          ? { mood: "none", mine: true, text: `${ctx.profile.admissionYear}학번의 어학 점수표가 제 자료에 없어요. 새 공고가 나오면 원문에서 확인하세요.`, links, next }
          : { mood: "none", mine: true, text: `${withTopic(ctx.profile.major)} 어학 점수표의 계열을 직접 골라야 해요. 내 정보에서 계열을 고르면 내 점수로 계산해 드려요.`, check: typeOneNote(ctx), links: [{ label: "계열 고르기", href: infoHref({ tab: "grades", field: "certs" }) }, ...links], next };
      }
      return {
        mood: "none",
        text: "어학 장학금은 입학년도와 계열마다 기준 점수가 달라요. 학과와 입학년도를 넣으면 내 점수로 바로 계산해 드려요.",
        check: typeOneNote(ctx),
        links: [{ label: "내 정보 넣기", href: ctx.known ? infoHref(CORE_TARGET.major) : "/start" }, ...links],
        next,
      };
    default:
      return null;
  }
}

/** 학생이 부르는 이름과, 점수를 같이 적는 보기 */
const LANGUAGES: Readonly<Record<string, { readonly name: string; readonly example?: string }>> = {
  toeic: { name: "토익", example: "토익 820" },
  toeic_speaking_after_2022_06_04: { name: "토익스피킹", example: "토스 IH" },
  opic: { name: "오픽", example: "오픽 IH" },
  toefl_ibt: { name: "토플", example: "토플 100" },
  new_teps: { name: "텝스", example: "텝스 426" },
  hsk: { name: "HSK", example: "HSK 5급" },
  jpt: { name: "JPT" },
  jlpt: { name: "JLPT" },
  hanja: { name: "한자 급수" },
};

/** "토익은 돈 줘?". 점수를 안 적었으면 내 학번과 계열에서 몇 점부터 얼마인지 보여 준다 */
function language(test: string, ctx: GrContext): GrAnswer | null {
  const [info, called] = [languageTestInfo(test), LANGUAGES[test]];
  if (!info || !called) return null;
  const { admissionYear, major, langGroup } = ctx.profile;
  const needs = languageNeeds(ctx.profile, test);
  const pays = `${withTopic(called.name)} 등급에 따라 장학금(미래잡끼 유형Ⅰ)을 줘요. A등급 60만원, B등급 40만원, C등급 20만원이에요.`;
  const give = called.example ? ` 점수를 같이 적으면 금액을 바로 찾아요. 예: ${called.example}` : "";
  const shared = {
    mood: "found",
    // 졸업인증에 쓰는 점수는 이 표와 다르다
    check: `${needs.some((need) => need.needsCheck) ? "표의 글자가 흐린 칸이 있어 원문을 꼭 확인해야 해요. " : ""}졸업인증에 쓰는 점수는 기준이 따로예요. ${typeOneNote(ctx)}`,
    next: ["certs", "scholarships"],
  } as const;
  const links: readonly GrLink[] = [{ label: "받는 방법 보기", href: "/recommend?open=mj1" }, ...source(CERTIFICATE_SOURCE_URL, "어학 표 원문")];
  if (needs.length > 0) {
    const cell = (text: string): string => (info.kind === "number" ? `${text}점 이상` : info.kind === "level" ? `${text} 이상` : text);
    return {
      ...shared,
      mine: true,
      text: `${withTopic(called.name)} 등급에 따라 장학금(미래잡끼 유형Ⅰ)을 줘요. ${admissionYear}학번 ${major} 기준이에요.`,
      rows: needs.map((need) => ({ id: need.grade, title: cell(need.cell), sub: `${need.grade}등급`, right: man(need.amount), href: null })),
      links,
    };
  }
  if (!admissionYear || !major.trim()) {
    return { ...shared, text: `${pays} 필요한 점수는 입학년도와 계열마다 달라요. 학과와 입학년도를 넣으면 내 기준을 보여 드려요.`, links: [{ label: "내 정보 넣기", href: ctx.known ? infoHref(CORE_TARGET.major) : "/start" }, ...links] };
  }
  const why = !langGroupOptions(admissionYear)
    ? ` ${admissionYear}학번의 점수표는 제 자료에 없어요.`
    : langGroup === ""
      ? " 필요한 점수는 계열마다 달라요. 내 정보에서 계열을 고르면 내 기준을 보여 드려요."
      : ` ${admissionYear}학번 표에는 이 시험의 기준이 없어요. 원문에서 확인하세요.`;
  const choose: GrLink[] = langGroupOptions(admissionYear) && langGroup === "" ? [{ label: "계열 고르기", href: infoHref({ tab: "grades", field: "certs" }) }] : [];
  return { ...shared, mine: true, text: `${pays}${why}${langGroup !== "" ? give : ""}`, links: [...choose, ...links] };
}

const GRADUATION_POINTS = "졸업인증에 쓰는 기준은 따로예요. 140점(편입생 70점)이에요.";

function plus(ctx: GrContext): GrAnswer {
  const { points, next: goal, payout, reached } = estimateType2(ctx.profile);
  const mine =
    points === null
      ? ""
      : payout > 0 && reached
        ? ` 내 포인트는 ${points}점이라 ${reached.grade}등급 ${man(payout)}이에요.`
        : goal
          ? ` 내 포인트는 ${points}점이라 ${goal.need}점을 더 모으면 ${man(goal.tier.amount)}이에요.`
          : "";
  // 점수가 되어도 학기 수나 학적이 안 맞으면 받지 못한다
  const block = ctx.known ? ctx.evaluations.find((one) => one.scholarship.id === "mj2")?.gaps.find((gap) => gap.tone === "fail" || /지금 \d+학기/.test(gap.text)) : undefined;
  return {
    mood: "found",
    mine: mine !== "" || block !== undefined,
    text: `KGU+ 포인트 장학금(미래잡끼 유형Ⅱ)은 300점부터예요.${mine}`,
    rows: TYPE2_TIERS.map((tier) => ({ id: tier.grade, title: `${tier.minPoints}점 이상`, sub: `${tier.grade}등급`, right: man(tier.amount), href: null })),
    check: `${block ? `내 정보로는 아직 신청할 수 없어요: ${block.text.replace(" · 미리 준비 가능", "")}.` : "정규학기 7학기 이상 다닌 재학생만 신청해요."} ${GRADUATION_POINTS}`,
    links: [{ label: "받는 방법 보기", href: "/recommend?open=mj2" }, ...source(TYPE2_GUIDE.source.url)],
    next: ["certs", "scholarships"],
  };
}

/** 장학금의 마감을 한 문장으로 */
function deadlineText(card: Scholarship, ctx: GrContext): string {
  const days = daysUntil(card.deadline, ctx.nowMs, card.deadlineTime);
  if (!card.deadline || days === null) return card.period;
  if (days < 0) return `${dayText(card.deadline)}에 끝났어요`;
  const until = untilText(card.deadlineTime ? `${card.deadline}T${card.deadlineTime}:00+09:00` : null);
  return `${dayText(card.deadline)}${until === "까지" ? "" : " "}${until} (${days === 0 ? "오늘" : `${days}일 남음`})`;
}

function mirae(ctx: GrContext): GrAnswer {
  const cards = ["mj1", "mj2"].flatMap((id) => ctx.catalog.find((card) => card.id === id) ?? []);
  const over = cards.filter((card) => (daysUntil(card.deadline, ctx.nowMs, card.deadlineTime) ?? 0) < 0);
  const hint = over[0] ? nextCycleGuidance(over[0], ctx.nowMs)?.summary : undefined;
  return {
    mood: "found",
    text:
      over.length === cards.length
        ? "미래잡끼는 두 가지예요. 2026학년도 2학기 신청은 둘 다 끝났어요."
        : "미래잡끼는 두 가지예요. 유형Ⅰ은 어학·자격증, 유형Ⅱ는 KGU+ 포인트로 받아요.",
    rows: cards.map((card) => ({
      id: card.id,
      title: shortTitle(card.name),
      sub: card.id === "mj1" ? "어학 성적과 자격증으로 받아요" : "KGU+ 포인트로 받아요",
      right: ddayLabel(card.deadline, ctx.nowMs, card.deadlineTime) ?? "",
      href: `/recommend?open=${card.id}`,
    })),
    ...(hint ? { check: hint } : {}),
    links: cards[0] ? source(cards[0].sourceUrl) : [],
    next: ["certs", "plus"],
  };
}

/** 이것을 본 학생이 이어서 물을 것. 앞에 둔 것부터 세 개를 보여 준다 */
const NEXT_ASKS: Readonly<Record<GrAsk, readonly GrAsk[]>> = {
  what: ["how", "docs", "can"],
  when: ["how", "amount", "can"],
  amount: ["can", "when", "how"],
  can: ["when", "how", "docs"],
  how: ["docs", "when", "amount"],
  where: ["docs", "when", "amount"],
  docs: ["how", "when", "amount"],
};

/** 장학금 화면에서 읽는 글("아래 '지금 모집 중인 공고'에서")을 대화창에서 읽어도 맞게 고친다 */
const fromScreen = (step: string): string => step.replace(/\(아래 [^)]*\)/, "").replace(/^아래 /, "장학·지원금 화면의 ");

/** 이 장학금을 내 정보로 보면. 내 정보가 없으면 둘 다 null */
function mineOn(id: string, ctx: GrContext): { readonly fit: string | null; readonly amount: string | null } {
  if (!ctx.known) return { fit: null, amount: null };
  const evaluation = ctx.evaluations.find((one) => one.scholarship.id === id);
  const money = myAmount(id, ctx.profile);
  return {
    fit: evaluation ? fitText(evaluation, ctx) : "이미 받았다고 표시해 두었어요",
    // "연 440만원(내 5구간 금액)". 괄호를 떼면 더 모아야 받는 돈을 지금 받는 것처럼 읽는다
    amount: money ? `${money.amount}(${money.note.replace(/이에요$|예요$/, "")})` : null,
  };
}

/** 모두에게 같은 안내(위키)로 답한 장학금에 덧붙일 내 조건과 내 금액. 장학금이 아니거나 내 정보가 없으면 빈 목록 */
export function factsForMe(id: GrId, ctx: GrContext): readonly GrFact[] {
  const card = /^(?:card|date):(.+)$/.exec(id)?.[1];
  if (!card || !ctx.catalog.some((one) => one.id === card)) return [];
  const { fit, amount } = mineOn(card, ctx);
  return [...(fit ? [{ label: "내 조건", value: fit }] : []), ...(amount ? [{ label: "내 금액", value: amount }] : [])];
}

function scholarship(id: string, ask: GrAsk, ctx: GrContext): GrAnswer | null {
  const card = ctx.catalog.find((one) => one.id === id);
  if (!card) return null;
  const evaluation = ctx.evaluations.find((one) => one.scholarship.id === id);
  const name = shortTitle(card.name);
  const easy = easyExplanationFor(id);
  const days = daysUntil(card.deadline, ctx.nowMs, card.deadlineTime);
  const over = days !== null && days < 0;
  const { fit, amount: mine } = mineOn(id, ctx);
  const when: GrFact = { label: card.deadline ? "마감" : "기간", value: deadlineText(card, ctx) };
  // " · "로 이어 적은 금액은 한 줄에 하나씩 읽게 한다
  const money: GrFact = { label: "금액", value: mine ?? card.amount.replaceAll(" · ", "\n") };
  const docs = card.docs.map((doc) => doc.name);
  // 낼 서류가 없거나 모르는 장학금은 방법을 알려 준다
  const asked: GrAsk = ask === "where" || (ask === "docs" && docs.length === 0) ? "how" : ask;
  const steps = (easy?.steps ?? (card.howToApply ? [card.howToApply] : [])).map(fromScreen);
  const body: Record<Exclude<GrAsk, "where">, Pick<GrAnswer, "text" | "facts" | "list">> = {
    when: {
      text: over
        ? `${name} 이번 신청은 ${dayText(card.deadline ?? "")}에 끝났어요.`
        : days === null
          ? `${withTopic(name)} 정해진 마감일이 제 자료에 없어요.`
          : `${withTopic(name)} ${deadlineText(card, ctx)} 신청해요.`.replace(/ \((\d+일 남음|오늘)\) 신청해요\.$/, (_, left: string) => ` 신청해요. ${left === "오늘" ? "오늘이 마지막이에요." : `${left.replace(" 남음", "")} 남았어요.`}`),
      ...(days === null ? { facts: [when] } : {}),
    },
    amount: mine ? { text: `${withTopic(name)} 내 정보로 보면 ${mine}이에요.` } : { text: `${name} 금액이에요.`, facts: [money] },
    can: fit ? { text: `${withTopic(name)} ${fit}.` } : { text: `${name}의 조건이에요.`, list: { kind: "items", items: card.eligibilityLines ?? splitSentences(card.desc) } },
    how: steps.length > 0 ? { text: `${withTopic(name)} 이렇게 ${card.deadline ? "신청해요" : "받아요"}.`, list: { kind: easy ? "steps" : "items", items: steps } } : { text: `${name} 신청 방법은 제 자료에 없어요. 공고 원문에서 확인하세요.` },
    docs: { text: `${withTopic(name)} 이런 서류를 준비해요.`, list: { kind: "items", items: docs } },
    what: { text: easy?.summary ?? card.desc, facts: [when, money, ...(fit ? [{ label: "내 조건", value: fit }] : [])] },
  };
  // 이번 신청이 끝났으면 다음을, 날짜와 방법을 물었으면 놓치기 쉬운 것을 짚는다
  const check = over || (asked === "when" && days === null) ? nextCycleGuidance(card, ctx.nowMs)?.summary : asked === "when" || asked === "how" ? easy?.caution : undefined;
  const ready: Readonly<Record<GrAsk, string | null>> = {
    when: days !== null && !over ? "언제까지 신청해요?" : null,
    amount: "얼마 받아요?",
    can: ctx.known ? "내 조건에 맞아요?" : "조건이 뭐예요?",
    how: steps.length > 0 ? (card.deadline ? "어떻게 신청해요?" : "어떻게 받아요?") : null,
    docs: docs.length > 0 ? "서류는 뭐가 필요해요?" : null,
    where: null,
    what: null,
  };
  const next = NEXT_ASKS[asked].flatMap((one): GrNext[] => {
    const label = ready[one];
    // 내 조건은 이름만 물었을 때 이미 보여 줬다
    return label && !(asked === "what" && one === "can" && fit) ? [{ id: `${one === "when" ? "date" : "card"}:${id}`, ask: one, label }] : [];
  });
  return {
    mood: "found",
    mine: (asked === "amount" && mine !== null) || ((asked === "can" || asked === "what") && fit !== null),
    ...body[asked as keyof typeof body],
    ...(check ? { check } : { note: WHO_DECIDES }),
    links: [
      ...source(card.sourceUrl),
      asked === "can" && (!ctx.known || (evaluation && needsInfo(evaluation))) ? { label: "내 정보 넣기", href: fillHref(ctx) } : { label: ctx.known ? "내 조건 보기" : "자세히 보기", href: `/recommend?open=${id}` },
    ],
    next: next.length > 0 ? next : ["deadlines", "scholarships"],
  };
}

function tax(ctx: GrContext): GrAnswer | null {
  const open = ctx.taxes.filter((item) => item.endsAt && Date.parse(item.endsAt) >= ctx.nowMs);
  const [item] = open.length > 0 ? open : ctx.taxes;
  const [from, to] = [kstDay(item?.startsAt ?? null), kstDay(item?.endsAt ?? null)];
  if (!item || !to) return null;
  const name = withTopic(shortTitle(item.title));
  const { partTime } = ctx.profile;
  return {
    mood: "found",
    mine: partTime !== "",
    text: open.length === 0 ? `${name} ${dayText(to)}에 끝났어요.` : `${name} ${from ? `${dayText(from)}부터 ` : ""}${dayText(to)}까지예요. 일하지만 버는 돈이 적은 사람에게 나라가 주는 돈이에요.`,
    check: `${partTime === "no" ? "일해서 번 돈이 있어야 신청해요. 내 정보에는 알바를 안 한다고 적혀 있어요. " : partTime === "yes" ? "알바를 한다고 적혀 있으니 확인해 볼 만해요. " : ""}받을 수 있는지는 소득과 재산에 따라 달라요. 홈택스에서 확인하세요.`,
    links: [...source(item.sourceUrl), { label: "홈택스 열기", href: HOMETAX_URL }],
    next: ["deadlines", "scholarships"],
  };
}

const forMe = (item: FixedDate, ctx: GrContext): boolean =>
  !ctx.known || !item.only || item.only.includes(isIncoming(ctx.profile, ctx.nowMs) ? "신입" : ctx.profile.status);

function oneDay(item: FixedDate, ctx: GrContext): string {
  const today = todayKst(ctx.nowMs);
  const name = withTopic(item.title);
  if (item.endsAt ? ctx.nowMs > Date.parse(item.endsAt) : item.to < today) return `${name} ${dayText(item.to)}에 끝났어요.`;
  if (item.from === item.to) return `${name} ${dayText(item.to)}이에요.`;
  // "까지", "23시까지"는 그대로 잇고, "까지 등록금을 내요"처럼 할 일이 붙은 것은 문장을 나눈다
  const plain = /까지$/.test(item.until);
  const end = `${dayText(item.to)}${item.until.startsWith("까지") ? "" : " "}${item.until}`;
  if (item.from <= today) return plain ? `${name} 지금 하고 있어요. ${end}예요.` : `${name} 지금 하고 있어요. ${end}.`;
  return plain ? `${name} ${dayText(item.from)}부터 ${end}예요.` : `${name} ${dayText(item.from)}부터예요. ${end}.`;
}

const STANDING_NAME = { 재학: "재학생", 휴학: "휴학생", 졸업예정: "졸업예정자", 신입: "신입생" } as const;
const NEW_ENROLL = "신입생이 등록금을 내는 날은 합격자 안내에서 확인하세요.";
/** 내 정보와 다른 사람의 일정이면 누구 것인지 밝힌다. 신입생이 재학생 등록일을 자기 날로 알면 안 된다 */
function whoseDay(item: FixedDate, ctx: GrContext): string | null {
  if (item.only === undefined || forMe(item, ctx)) return null;
  const me = STANDING_NAME[isIncoming(ctx.profile, ctx.nowMs) ? "신입" : ctx.profile.status];
  const whose = item.only.map((one) => STANDING_NAME[one]).join(", ");
  const mine =
    me === "신입생" && item.id.startsWith("enroll-")
      ? NEW_ENROLL
      : me === "신입생" && item.label === "기숙사"
        ? "신입생은 따로 뽑아요."
        : `내 정보에는 ${me}${me === "졸업예정자" ? "라고" : "이라고"} 적혀 있어요.`;
  return `이 날짜는 ${whose} 일정이에요. ${mine}`;
}

function academicDay(prefix: string, ctx: GrContext): GrAnswer | null {
  const all = FIXED_DATES.filter((item) => item.id.startsWith(`${prefix}-`));
  const mine = all.filter((item) => forMe(item, ctx));
  const items = mine.length > 0 ? mine : all;
  const [first] = items;
  if (!first) return null;
  const dorm = first.label === "기숙사";
  const later = first.from <= todayKst(ctx.nowMs) ? splitSentences(first.before ?? "")[1] : undefined;
  // 내 정보를 안 넣은 신입생이 재학생 등록일을 자기 날로 알면 안 된다
  const newcomer = !ctx.known && first.id.startsWith("enroll-") ? `이 날짜는 재학생과 복학생 것이에요. ${NEW_ENROLL}` : null;
  const check = whoseDay(first, ctx) ?? newcomer ?? (dorm ? `재학생과 복학할 학생의 신청이에요. 신입생은 따로 뽑아요.${ctx.profile.campus === "서울" ? " 서울이 아니라 수원캠퍼스에 있는 기숙사예요." : ""}` : later ? `${later.replace(/\.$/, "")}.` : null);
  return {
    mood: "found",
    mine: ctx.known && first.only !== undefined,
    text: items.map((item) => oneDay(item, ctx)).join(" "),
    ...(check ? { check } : { note: MAY_CHANGE }),
    links: [...source(first.sourceUrl), { label: "달력으로 보기", href: "/calendar" }],
    next: [...(DAY_NEXT[prefix] ?? []), "academic"],
  };
}

function academic(ctx: GrContext): GrAnswer {
  const today = todayKst(ctx.nowMs);
  const coming = ctx.dates.filter((date) => date.kind === "academic" && !isOver(date, ctx)).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return {
    mood: coming.length > 0 ? "found" : "none",
    mine: ctx.known,
    text: coming.length > 0 ? "다가오는 학사일정이에요." : "지금 가진 학사일정이 모두 지났어요.",
    rows: coming.slice(0, ROW_MAX).map((date) => {
      const starts = dayGap(today, date.from);
      return {
        id: date.id,
        title: date.title,
        sub: date.from === date.to ? dayText(date.to) : `${monthDay(date.from)}부터 ${monthDay(date.to)}까지`,
        right: starts > 0 ? `${starts}일 뒤 시작` : dayGap(today, date.to) === 0 ? "오늘까지" : `${dayGap(today, date.to)}일 남음`,
        hot: starts <= 0 && dayGap(today, date.to) <= 3,
        href: date.sourceUrl,
      };
    }),
    note: MAY_CHANGE,
    links: [{ label: "달력으로 보기", href: "/calendar" }],
    next: ["day:register", "deadlines"],
  };
}

/** 학사일정 하나를 본 학생이 이어서 찾을 만한 것 */
const DAY_NEXT: Readonly<Record<string, readonly GrId[]>> = {
  wish: ["day:register", "day:adjust"],
  register: ["day:wish", "day:adjust"],
  adjust: ["day:register"],
  consent: ["date:nat1"],
  enroll: ["scholarships"],
  return: ["day:register", "day:enroll"],
  leave: ["day:return"],
  grade: ["credits"],
  ceremony: ["credits"],
};

/** 고른 것에 답한다. 자료에 없는 것이면 null */
export function answerOf(id: GrId, ctx: GrContext, ask: GrAsk = "what"): GrAnswer | null {
  switch (id) {
    case "hello":
      return hello();
    case "exam":
      return { mood: "none", text: "중간고사와 기말고사 날짜는 제 자료에 없어요. 강의계획서나 과목 공지에서 확인하세요.", links: [], next: ["academic", "deadlines"] };
    case "who":
      return who();
    case "thanks":
      return { mood: "great", text: "도움이 됐다니 기쁘룡! 더 궁금한 게 있으면 물어보세요.", links: [], next: ["deadlines", "scholarships"] };
    case "deadlines":
      return deadlines(ctx);
    case "scholarships":
      return scholarships(ctx);
    case "credits":
      return credits(ctx);
    case "certs":
      return certs(ctx);
    case "academic":
      return academic(ctx);
    case "plus":
      return plus(ctx);
    case "mirae":
      return mirae(ctx);
    case "tax":
      return tax(ctx);
  }
  const at = id.indexOf(":");
  const [kind, rest] = [id.slice(0, at), id.slice(at + 1)];
  if (kind === "date") return scholarship(rest, "when", ctx);
  if (kind === "card") return scholarship(rest, ask === "when" ? "what" : ask, ctx);
  if (kind === "day") return academicDay(rest, ctx);
  if (kind === "cert") return certificate(rest, ctx);
  if (kind === "lang") return language(rest, ctx);
  if (kind === "score") return languageScore(rest, ctx);
  const page = kind === "page" ? PAGES[rest as GrPage] : undefined;
  return page ? { mood: "found", text: page.says, links: [{ label: `${page.label} 열기`, href: page.path }], next: ["deadlines", "scholarships"] } : null;
}

/** AI가 "자격증 장학금"까지만 골랐어도 자격증 이름이 적혀 있었으면 그 자격증으로 답한다 */
export const sharpen = (id: GrId, near: readonly GrId[]): GrId => (id === "certs" || id === "mirae" || id === "card:mj1" ? (near.find((one) => /^(?:cert|lang):/.test(one)) ?? id) : id);

/** 질문 단추에 붙이는 이름 */
export function labelOf(id: GrId, ctx: GrContext): string {
  const known = QUESTION_LABEL[id];
  if (known) return known;
  const at = id.indexOf(":");
  const [kind, rest] = [id.slice(0, at), id.slice(at + 1)];
  if (kind === "date" || kind === "card") {
    const name = shortTitle(ctx.catalog.find((card) => card.id === rest)?.name ?? "장학금");
    return kind === "date" ? `${name} 마감일` : name;
  }
  if (kind === "day") return FIXED_DATES.find((item) => item.id.startsWith(`${rest}-`) && forMe(item, ctx))?.title ?? "학사일정";
  if (kind === "page") return PAGES[rest as GrPage]?.label ?? "화면 안내";
  if (kind === "score") return "어학 점수 장학금";
  if (kind === "lang") return `${LANGUAGES[rest]?.name ?? "어학"} 장학금`;
  return rest.split("|")[0] ?? "자격증";
}

/**
 * "틀렸어요"를 눌렀을 때 보낼 이름. 학생이 적은 것(어학 점수, 직접 더한 장학금)은 빼고, 인사처럼 틀릴 것이 없는 답은 null이다.
 */
export function flagTarget(id: GrId, ask: GrAsk, ctx: GrContext): Pick<ChatFlagRequest, "answer" | "ask"> | null {
  if (id === "hello" || id === "who" || id === "thanks") return null;
  const [kind = "", rest = ""] = id.split(/:(.*)/s);
  if (kind === "card" || kind === "date") return ctx.catalog.some((card) => card.id === rest && !card.custom) ? { answer: id, ask: kind === "date" ? "when" : ask } : null;
  if (kind === "score") return { answer: `score:${rest.split(":")[0]}` };
  return CHAT_ANSWER_ID.test(id) ? { answer: id } : kind === "cert" ? { answer: "certs" } : null;
}

/** 첫 화면의 질문 옆에 미리 보여 주는 값. 모르면 빈칸 */
export function peekOf(id: GrId, ctx: GrContext): string {
  const today = todayKst(ctx.nowMs);
  if (id === "deadlines") {
    const count = openDates(ctx).filter((date) => dayGap(today, date.to) <= HOT_DAYS).length;
    return count > 0 ? `7일 안에 ${count}개` : "";
  }
  if (id === "scholarships" && ctx.known) {
    const { 상 } = summarize(ctx.evaluations, ctx.nowMs);
    return 상 > 0 ? `조건 맞는 것 ${상}개` : "";
  }
  if (id === "credits" && knowsCore(ctx.profile, "major") && knowsCore(ctx.profile, "earned")) return `${leftCredits(ctx.profile)}학점`;
  if (id === "academic") {
    const [next] = ctx.dates.filter((date) => date.kind === "academic" && date.from >= today).sort((a, b) => a.from.localeCompare(b.from));
    return next ? `${monthDay(next.from)} ${next.title}` : "";
  }
  return "";
}

// ── 답이 없을 때 ─────────────────────────────────────────────────────────────

const noAnswer = (mood: GrMood, text: string, next: readonly GrId[], links: readonly GrLink[] = []): GrAnswer => ({ mood, text, links, next });

/** near는 비슷한 말이 나온 것. 있으면 먼저 권한다 */
export const notFound = (near: readonly GrId[] = []): GrAnswer =>
  near.length > 0
    ? noAnswer("none", "딱 맞는 답을 찾지 못했어요. 혹시 이걸 물어보신 건가요?", near)
    : noAnswer("none", "그건 제가 가진 자료에 없어요. 학교 담당 부서에 물어보는 게 정확해요.", FIRST_QUESTIONS, [{ label: "빠진 내용 알려 주기", href: "/contact" }]);
/** "얼마야?"처럼 무엇인지 없이 물었다. AI도 알 수 없으니 묻지 않는다 */
export const askBack = (): GrAnswer => noAnswer("none", "무엇을 물어보는지 같이 적어 주세요. 예: 국가장학금 얼마야?", FIRST_QUESTIONS);
export const failed = (): GrAnswer => noAnswer("sad", "지금 답을 가져오지 못했어요. 아래에서 골라 주세요.", FIRST_QUESTIONS);
export const limited = (message: string): GrAnswer => noAnswer("rest", `${message} 아래 질문은 계속 볼 수 있어요.`, FIRST_QUESTIONS);
export const sensitive = (health: boolean): GrAnswer =>
  health
    ? noAnswer(
        "hello",
        "건강 이야기는 AI로 보내지 않아요. 아프거나 다쳤으면 건강증진센터로 가세요. 수원은 5강의동 2층, 서울은 본관 2층이에요. 수업을 빠진 일이면 \"공결은 어떻게 신청해요?\"라고 물어봐 주세요.",
        [],
        [
          { label: "수원 센터 전화", href: "tel:031-249-8941" },
          { label: "서울 센터 전화", href: "tel:02-390-5215" },
        ],
      )
    : noAnswer("hello", "그 정보는 AI로 보내지 않아요. 내 정보에서 고르면 여기서 바로 맞춰 봐요.", ["scholarships"], [{ label: "내 정보에서 고르기", href: infoHref({ tab: "family", field: "bracket" }) }]);

// ── AI가 고를 목록 ───────────────────────────────────────────────────────────

/** 학사일정마다 학생이 부르는 말. 제목("재학생 등록")만 보여 주면 "학비 언제 내"를 못 알아듣는다 */
const DAY_ABOUT: Readonly<Record<string, string>> = {
  consent: "국가장학금 서류 제출과 부모님 같은 가구원의 동의를 언제까지 하는지",
  grade: "성적이 나오는 날, 성적이나 학점이 이상할 때 언제까지 말해야 하는지(성적 정정 기간). 석차나 수강정정은 아니다",
  return: "복학 신청 기간. 쉬다가 학교로 돌아올 때 언제 신청하는지",
  transfer: "전과 신청 기간. 학과를 옮기려면 언제 신청하는지",
  leave: "일반휴학 신청 기간. 학교를 쉬려면 언제 신청하는지. 군대 휴학과 졸업유예는 아니다",
  wish: "소망가방(예비수강신청) 기간. 듣고 싶은 과목을 미리 담아 두는 날",
  register: "수강신청 날짜",
  adjust: "개강 전 수강정정 기간. 신청한 수업을 빼고 넣는 날. 개강 뒤의 최종 정정은 아니다",
  enroll: "등록금(학비)을 언제까지 내는지",
  ceremony: "졸업식(학위수여식) 날짜",
  dorm: "수원 기숙사(경기드림타워) 방 신청 기간",
};
const firstSentence = (text: string): string => /^.+?요\./.exec(text)?.[0] ?? text;

/**
 * 낱말로 못 알아들은 질문을 AI가 고를 보기. 공개된 이름만 보내고 내 정보는 넣지 않는다.
 * 학생이 직접 더한 장학금은 학생이 적은 글이라 뺀다.
 */
export function choicesOf(ctx: GrContext): ChatChoice[] {
  const lastDay = monthDay(FIXED_DATES.reduce((last, item) => (item.to > last ? item.to : last), ""));
  const list: [GrId, string][] = [
    ["deadlines", "곧 마감되는 장학금과 일정. 이번 주나 다음 주까지 내야 하거나 해야 할 일, 놓치면 안 되는 것"],
    ["scholarships", "내 학년·성적·소득 조건에 맞는 장학금이나 지원금을 골라 달라는 질문. 나에게 나올 돈이 있는지"],
    ["credits", "내가 졸업까지 몇 학점 남았는지"],
    ["certs", "자격증마다 받는 장학금 금액, 장학금을 받으려면 어떤 자격증을 따면 좋은지(토익 같은 어학 점수나 회계사·세무사 합격 장학금은 아니다)"],
    ["plus", "KGU+ 포인트로 받는 장학금의 기준 점수와 금액"],
    ["mirae", "미래잡끼 장학금 두 가지의 차이와 지금 신청 기간인지"],
    ["academic", `수강신청·등록·휴학 같은 학사일정 날짜를 한꺼번에 모아 보기. ${lastDay}까지만 있다(개강·종강일, 시험 기간, 석차 나오는 날, 다음 학기 일정은 없다)`],
    ...(ctx.taxes.length > 0 ? ([["tax", "근로장려금 신청 기간. 알바나 일을 하는 사람에게 나라가 주는 장려금"]] as [GrId, string][]) : []),
    ["exam", "중간고사, 기말고사 같은 학교 시험이 언제인지"],
    ["who", "이 챗봇이 누구인지, 사람인지, 학교가 운영하는지"],
  ];
  for (const card of ctx.catalog) {
    if (card.custom) continue;
    const easy = easyExplanationFor(card.id);
    list.push([`date:${card.id}`, `${card.name}을 언제까지 신청하는지, 신청이 끝났는지`], [`card:${card.id}`, `${card.name}의 금액과 대상과 신청 방법. ${firstSentence(easy?.summary ?? card.desc)}`]);
  }
  // 어느 학기 것인지 적는다. "2학기 수강신청"을 물었는데 1학기 날짜를 답하지 않게 한다
  const days = new Map(
    FIXED_DATES.map((item) => {
      const [prefix = item.id, ...term] = item.id.split("-");
      const [year, half] = term.filter((part) => /^\d+$/.test(part));
      const about = DAY_ABOUT[prefix] ?? `${item.title} 날짜`;
      return [prefix, /^(?:register|wish|adjust|enroll|grade)$/.test(prefix) ? `${year}학년도 ${half}학기만: ${about}` : about];
    }),
  );
  for (const [prefix, about] of days) list.push([`day:${prefix}`, about]);
  for (const [key, page] of Object.entries(PAGES)) list.push([`page:${key}`, `이 사이트에서 ${page.about}`]);
  return list.map(([id, about]) => ({ id, about: about.slice(0, 160) }));
}
