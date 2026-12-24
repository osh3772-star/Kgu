/**
 * 일정을 다른 캘린더(구글 캘린더 등)로 보내는 순수 함수들.
 * - googleCalendarLink: 로그인·OAuth 없이 구글 캘린더의 "일정 만들기" 화면을 미리 채워 여는 주소
 * - buildIcs: iCalendar(.ics, RFC 5545) 문서. kgu-api의 구독 주소와 웹의 "일정 넣기"가 같이 쓴다.
 * - scheduleMarks: 신청 기간을 시작하는 날과 마감하는 날로 나눈다. 이름·링크·알림이 앱과 구독 파일에서 갈리지 않게 여기 한 곳에만 둔다.
 * 날짜는 한국 시간 기준 YYYY-MM-DD이고, 모두 종일 일정으로 만든다.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export const DEFAULT_REMINDER_DAYS = [7, 3, 1] as const;

export type ExportEvent = {
  /** 같은 일정을 다시 받아도 겹치지 않게 하는 고유 값 */
  readonly uid: string;
  readonly title: string;
  /** 시작일 YYYY-MM-DD */
  readonly start: string;
  /** 끝나는 날 YYYY-MM-DD(그날 포함). 하루짜리면 null 또는 start와 같게 */
  readonly end: string | null;
  readonly description: string;
  readonly url: string | null;
  /** 마감 며칠 전 알림(0~60). 생략하면 기본 [7, 3, 1], 빈 배열이면 알림 없음. */
  readonly reminderDays?: readonly number[];
  /** 마감 시각(KST HH:MM, 예: "18:00"). 설명에 함께 표기한다. */
  readonly endTimeKst?: string | null;
};

/** 알림 일수 목록을 0~60 정수로 정리(중복 제거·내림차순)한다. */
export function normalizeReminderDays(days: readonly number[] | undefined): number[] {
  const source = days === undefined ? DEFAULT_REMINDER_DAYS : days;
  const unique = new Set<number>();
  for (const day of source) {
    if (typeof day === "number" && Number.isInteger(day) && day >= 0 && day <= 60) {
      unique.add(day);
    }
  }
  return [...unique].sort((a, b) => b - a);
}

function buildDescription(event: Pick<ExportEvent, "description" | "url" | "endTimeKst">): string {
  const endTime = event.endTimeKst?.trim();
  const timeNote = endTime && /^\d{2}:\d{2}$/.test(endTime) ? `마감 시각: ${endTime} (한국 시간)` : "";
  return [timeNote, event.description.trim(), event.url ? `원문: ${event.url}` : ""]
    .filter(Boolean)
    .join("\n\n");
}

function isDate(value: string | null): value is string {
  if (!value || !DATE.test(value)) return false;
  return !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function compact(date: string): string {
  return date.replaceAll("-", "");
}

/** 종일 일정의 DTEND는 끝나는 날 다음 날이다. */
function dayAfter(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

/** 시작·끝을 검사해 [시작, 끝(포함)]으로 돌려준다. 읽을 수 없으면 null. 끝이 시작보다 앞이면 하루짜리로 본다. */
export function eventRange(start: string, end: string | null): { readonly start: string; readonly end: string } | null {
  if (!isDate(start)) return null;
  const last = isDate(end) && end >= start ? end : start;
  return { start, end: last };
}

/**
 * 달력에 넣는 짧은 이름. 앞에 붙은 연도·학기와 맨 뒤 괄호·"신청/모집/선발/마감"을 뺀다.
 * "마감"이나 "시작"은 따로 적으므로 이름은 어느 장학금인지만 알려 주면 된다.
 */
export function cellTitle(title: string): string {
  const short = title
    .replace(/\s+마감$/, "")
    .replace(/\s*\([^()]*\)\s*$/, "")
    .replace(/^20\d\d(?:년도|학년도|년)?\s+(?:[12]학기\s+)?/, "")
    .replace(/\s+(?:신청|모집|선발|접수)$/, "")
    .trim();
  return short || title.trim();
}

const KOSAF_NOTICE_LIST_URL = "https://www.kosaf.go.kr/ko/notice.do";
/** 한국장학재단 "2027년 1학기 국가장학금 1차 신청 일정 및 신청매뉴얼 안내"(신청 1/7 18시, 서류·가구원 동의 1/14 18시) */
export const KOSAF_FIRST_NOTICE_URL = `${KOSAF_NOTICE_LIST_URL}?mode=view&seqNo=21508`;

/** 국가장학금 1차 일정이 공지 목록을 가리키면 실제 공지로 보낸다 */
export function scheduleSourceUrl(title: string, url: string): string {
  return url === KOSAF_NOTICE_LIST_URL && title.startsWith("국가장학금 1차 신청 (2027년 1학기)") ? KOSAF_FIRST_NOTICE_URL : url;
}

/**
 * 공식 일정 하나를 캘린더에 넣을 일정으로 바꾼다. 시작하는 날과 마감하는 날을 하루짜리로 나누고, 날짜가 없으면 빈 목록이다.
 * 신청 기간을 그대로 넣으면 몇 주짜리 막대가 매일 보여서 마감이 묻힌다.
 */
export function scheduleMarks(schedule: {
  readonly id: string;
  readonly title: string;
  readonly start: string | null;
  readonly end: string | null;
  readonly endTimeKst?: string | null;
  /** 공고가 아니라 학사일정처럼 정해진 날. 이름을 줄이지 않고("전과 신청"이 "전과"가 된다) "신청 기간" 대신 "기간"으로 적는다 */
  readonly fixed?: boolean;
  readonly note: string;
  readonly url: string | null;
}): ExportEvent[] {
  const { id, title, start, end, endTimeKst, fixed, note, url } = schedule;
  const name = fixed ? title : cellTitle(title);
  const period = start && end && start !== end ? `${fixed ? "기간" : "신청 기간"}: ${start} ~ ${end}` : "";
  const day = { end: null, url, description: [title, period, note].filter(Boolean).join("\n") };
  const marks: ExportEvent[] = [];
  if (start && start !== end) marks.push({ ...day, uid: `${id}-start@jangak`, title: `${name} 시작`, start, reminderDays: [0] });
  if (end) marks.push({ ...day, uid: `${id}@jangak`, title: `${name} 마감`, start: end, ...(endTimeKst ? { endTimeKst } : {}) });
  return marks;
}

/** 구글 캘린더 "일정 만들기" 화면 주소. 날짜가 틀리면 null. */
export function googleCalendarLink(event: Omit<ExportEvent, "uid">): string | null {
  const range = eventRange(event.start, event.end);
  if (!range) return null;
  const details = buildDescription(event);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${compact(range.start)}/${compact(dayAfter(range.end))}`,
    details,
    ctz: "Asia/Seoul",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** 애플 기기에서 누르면 캘린더 앱의 구독 창이 열리는 주소(webcal://) */
export function appleSubscribeLink(icsUrl: string): string {
  return icsUrl.replace(/^https?:\/\//i, "webcal://");
}

/** 구글 캘린더에서 .ics 주소를 구독하는 화면 주소. 구글 캘린더 앱에서는 안 되고 컴퓨터 웹에서만 된다. */
export function googleSubscribeLink(icsUrl: string): string {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(appleSubscribeLink(icsUrl))}`;
}

/** TEXT 값 이스케이프(RFC 5545 3.3.11) */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();

/** 한 줄이 75바이트를 넘으면 접는다(RFC 5545 3.1). 한글이 중간에 잘리지 않게 글자 단위로 센다. */
export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  let limit = 75;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
      limit = 74; // 이어지는 줄은 맨 앞 공백 1바이트를 뺀다
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/**
 * "마감 며칠 전" 알림 시각. 하루짜리는 그날을 기준으로 건다. 기간 일정에 같은 값을 쓰면 시작일 기준이 되어
 * 마감 전에 울리지 않으므로, 마감일에서 그만큼 앞선 날의 한국 시간 오전 9시(UTC 0시)로 정해 준다.
 */
function alarmTrigger(range: { readonly start: string; readonly end: string }, days: number): string {
  if (range.start === range.end) return days === 0 ? "TRIGGER:PT9H" : `TRIGGER:-P${days}D`;
  const day = new Date(Date.parse(`${range.end}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);
  return `TRIGGER;VALUE=DATE-TIME:${compact(day)}T000000Z`;
}

/** 알림 문구. 하루짜리는 제목에 "마감"이나 "시작"이 이미 있으니 며칠 전인지만 적는다(시작하는 날에 "오늘 마감"이라고 뜨지 않게) */
function alarmLabel(range: { readonly start: string; readonly end: string }, days: number): string {
  if (range.start === range.end) return days === 0 ? "오늘" : `${days}일 전`;
  return days === 0 ? "오늘 마감" : `마감 ${days}일 전`;
}

function stamp(nowMs: number): string {
  return `${new Date(nowMs).toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
}

/** iCalendar 문서. 날짜가 틀린 일정은 뺀다. */
export function buildIcs(options: {
  readonly name: string;
  readonly events: readonly ExportEvent[];
  readonly nowMs: number;
}): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//jangak//calendar//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(options.name)}`,
    "X-WR-TIMEZONE:Asia/Seoul",
  ];
  const dtstamp = stamp(options.nowMs);
  for (const event of options.events) {
    const range = eventRange(event.start, event.end);
    if (!range) continue;
    const description = buildDescription(event);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escapeIcsText(event.uid)}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compact(range.start)}`,
      `DTEND;VALUE=DATE:${compact(dayAfter(range.end))}`,
      `SUMMARY:${escapeIcsText(event.title)}`,
    );
    if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
    if (event.url && /^https?:\/\/\S+$/i.test(event.url)) lines.push(`URL:${event.url}`);
    lines.push("TRANSP:TRANSPARENT");
    for (const days of normalizeReminderDays(event.reminderDays)) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        alarmTrigger(range, days),
        `DESCRIPTION:${escapeIcsText(`${event.title} (${alarmLabel(range, days)})`)}`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}
