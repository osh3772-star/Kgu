/**
 * 일정을 다른 캘린더(구글 캘린더 등)로 보내는 순수 함수들.
 * - googleCalendarLink: 로그인·OAuth 없이 구글 캘린더의 "일정 만들기" 화면을 미리 채워 여는 주소
 * - buildIcs: iCalendar(.ics, RFC 5545) 문서. kgu-api의 구독 주소와 웹의 "파일로 받기"가 같이 쓴다.
 * 날짜는 한국 시간 기준 YYYY-MM-DD이고, 모두 종일 일정으로 만든다.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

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
};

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

/** 구글 캘린더 "일정 만들기" 화면 주소. 날짜가 틀리면 null. */
export function googleCalendarLink(event: Omit<ExportEvent, "uid">): string | null {
  const range = eventRange(event.start, event.end);
  if (!range) return null;
  const details = [event.description.trim(), event.url ? `원문: ${event.url}` : ""].filter(Boolean).join("\n\n");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${compact(range.start)}/${compact(dayAfter(range.end))}`,
    details,
    ctz: "Asia/Seoul",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** 구글 캘린더에서 .ics 주소를 구독하는 화면 주소 */
export function googleSubscribeLink(icsUrl: string): string {
  const webcal = icsUrl.replace(/^https?:\/\//i, "webcal://");
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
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
    const description = [event.description.trim(), event.url ? `원문: ${event.url}` : ""].filter(Boolean).join("\n\n");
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
    lines.push("TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}
