/**
 * 학기 계산. 모두 한국 날짜 기준이고 학기는 "2027-1"처럼 적는다.
 * 넣어 둔 평점·학년이 지난 학기 것인지, 이번 신청이 지난번과 다른 회차인지 알아내는 데 쓴다.
 */

function kstParts(nowMs: number): { readonly year: number; readonly month: number; readonly monthDay: string } {
  const day = new Date(nowMs + 9 * 3_600_000).toISOString().slice(0, 10);
  return { year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)), monthDay: day.slice(5) };
}

/** 다니는 학기: 3~8월은 1학기, 9~2월은 2학기. 1·2월은 지난해 2학기다 */
export function currentTerm(nowMs: number): string {
  const { year, month } = kstParts(nowMs);
  if (month <= 2) return `${year - 1}-2`;
  return month <= 8 ? `${year}-1` : `${year}-2`;
}

/** 성적이 나온 가장 최근 학기. 2학기 성적은 12월 29일(2026-2 공시일), 1학기 성적은 7월 초에 나온다 */
export function gradedTerm(nowMs: number): string {
  const { year, monthDay } = kstParts(nowMs);
  if (monthDay >= "12-29") return `${year}-2`;
  return monthDay < "07-01" ? `${year - 1}-2` : `${year}-1`;
}

/** 그날 마감하는 신청이 어느 학기 장학금인지. 10~3월 마감은 1학기, 4~9월 마감은 2학기 것이다 */
export function applyTerm(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  if (month >= 10) return `${year + 1}-1`;
  return month <= 3 ? `${year}-1` : `${year}-2`;
}

/** "2026-2" → "2026년 2학기" */
export function termName(term: string): string {
  const [year = "", half = ""] = term.split("-");
  return `${year}년 ${half}학기`;
}

/** 12~2월이면 곧 시작하는 1학기의 해, 아니면 null. 합격했지만 아직 입학하지 않은 학생을 알아볼 때 쓴다 */
export function comingYear(nowMs: number): number | null {
  const { year, month } = kstParts(nowMs);
  return month === 12 ? year + 1 : month <= 2 ? year : null;
}

/** 고를 수 있는 입학년도(최근 것부터). 12월에 합격한 새내기도 고를 수 있게 이듬해까지 넣는다 */
export function admissionYears(nowMs: number, count: number): string[] {
  const { year, month } = kstParts(nowMs);
  const latest = month >= 12 ? year + 1 : year;
  return Array.from({ length: count }, (_, index) => String(latest - index));
}
