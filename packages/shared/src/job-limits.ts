import type { JobPosting } from "./jobs.ts";
import type { TargetNeedKey } from "./matching.ts";

/**
 * 공고 글에서 "누가 지원할 수 있는지"를 읽는다. 앱과 Workers가 같은 기준을 쓴다.
 * 공공기관 공고(잡알리오)에는 대상을 적는 칸이 따로 없어 제목과 응시자격 글에서 찾는다.
 * 지원할 수 있는 공고를 숨기는 쪽이 더 나쁘므로, 분명히 적힌 것만 고르고 애매하면 그대로 둔다.
 */

/** 정해진 사람만 뽑는 공고의 대상. 내 정보의 같은 이름 칸과 맞춘다 */
export type JobLimitGroup = Extract<TargetNeedKey, "disabled" | "veteran" | "basic" | "singleParent">;

export type JobLimit = {
  /** 하나라도 해당하면 지원할 수 있다. 내 정보로 알 수 없는 대상뿐이면 비어 있다 */
  readonly groups: readonly JobLimitGroup[];
  /** 학생에게 보여 줄 까닭 */
  readonly reason: string;
};

const LIMIT_WORDS: readonly { readonly label: string; readonly group: JobLimitGroup | null; readonly word: string }[] = [
  { label: "장애인", group: "disabled", word: "(?:중증\\s*)?장애인?" },
  { label: "취업지원대상자(국가보훈)", group: "veteran", word: "취업지원\\s*대상자?|(?:국가\\s*)?보훈(?:\\s*대상자)?|국가유공자" },
  { label: "기초생활수급자", group: "basic", word: "기초생활\\s*수급자|저소득층" },
  { label: "한부모가족", group: "singleParent", word: "한부모(?:\\s*가족)?" },
  { label: "북한이탈주민", group: null, word: "북한이탈주민" },
  { label: "자립준비청년", group: null, word: "자립준비\\s*청년" },
];

/** 제목에서 대상을 가리키는 세 가지 꼴: "장애인 제한경쟁", "(장애)", "근로자-장애인". 보훈병원·장애인고용공단 같은 이름은 걸리지 않는다 */
const TITLE_LIMITS = LIMIT_WORDS.map((item) => ({
  ...item,
  inTitle: new RegExp(
    `(?:${item.word})\\s*(?:제한|전형|특별\\s*채용|구분\\s*모집|(?:체험형\\s*)?(?:청년\\s*)?인턴|체육\\s*선수)` +
      `|[(\\[]\\s*(?:${item.word})\\s*[)\\]]|-\\s*(?:${item.word})(?![가-힣])`,
  ),
  inText: new RegExp(item.word),
}));

/** "사회형평적 인재 채용"은 제목에 대상을 적지 않고 응시자격에 여럿을 늘어놓는다 */
const SOCIAL_HIRE = /사회\s*형평(?:적|성)?\s*(?:인재|채용)/;
/** "(일반, 장애인 제한경쟁)"처럼 일반 전형도 같이 뽑으면 누구나 볼 수 있어야 한다 */
const WITH_OPEN_HIRE = /일반(?:직|전형|경쟁|채용|모집|\s)*[,·/및]|[,·/및]\s*일반(?:직|전형|경쟁|채용|모집)?(?=[\s,·/)\]]|$)/;

type PostingText = Pick<JobPosting, "title" | "requirements" | "evidenceQuote">;

const bodyOf = (job: PostingText): string => `${job.requirements.join(" / ")} / ${job.evidenceQuote}`.replace(/\s+/g, " ");

/** 장애인·취업지원대상자처럼 정해진 사람만 지원할 수 있는 공고면 그 대상, 아니면 null */
export function jobLimit(job: PostingText): JobLimit | null {
  if (WITH_OPEN_HIRE.test(job.title)) return null;
  const named = TITLE_LIMITS.filter((item) => item.inTitle.test(job.title));
  const social = named.length === 0 && SOCIAL_HIRE.test(job.title);
  if (named.length === 0 && !social) return null;
  const body = social ? bodyOf(job) : "";
  const found = social ? TITLE_LIMITS.filter((item) => item.inText.test(body)) : named;
  const labels = found.slice(0, 2).map((item) => item.label).join("·");
  return {
    groups: found.flatMap((item) => item.group ?? []),
    reason: social ? `${labels ? `${labels} 등 ` : ""}정해진 사람만 지원할 수 있는 공고예요` : `${labels}만 지원할 수 있는 공고예요`,
  };
}

/** 재학생·휴학생·졸업예정자를 받지 않는다고 적은 공고 */
export type StudentLimit = { readonly enrolled: boolean; readonly onLeave: boolean; readonly graduating: boolean };

/** 대학원·박사과정 학생만 빼는 말은 학부생과 상관없다 */
const GRADUATE_SCHOOL = /(?:대학원생?|[석박]사|과정)\s*(?:재학생?|휴학생?)/g;
/** 앞말과 "제외·지원 불가" 사이에 "지원 가능"이나 단서가 끼면 다른 이야기다 */
const REFUSED = "(?:(?!가능|단,|다만)[^.※ㅇ○□■/]){0,40}?(?:제외|(?:지원|응시)\\s*불가)";
const NO_ENROLLED = new RegExp(`재(?:학생|\\s*[·,]\\s*휴학생)${REFUSED}`, "g");
const NO_ON_LEAVE = new RegExp(`휴학생${REFUSED}`, "g");

/** 빼는 문장. "재학생(휴학생 제외)"의 제외는 괄호 안의 휴학생에게만 걸린다. "재학생(지원 불가)"는 재학생 이야기다 */
function refusal(pattern: RegExp, body: string): string {
  const found = [...body.matchAll(pattern)].map(([text]) => text).find((text) => {
    const opened = text.lastIndexOf("(");
    return opened <= text.lastIndexOf(")") || /^\(\s*(?:제외|지원|응시)/.test(text.slice(opened));
  });
  return found ?? "";
}

export function studentLimit(job: PostingText): StudentLimit {
  const body = bodyOf(job).replace(GRADUATE_SCHOOL, "");
  const refused = refusal(NO_ENROLLED, body);
  // "학사 학위 소지자(졸업예정자 포함)"처럼 받아 준다는 말과 섞이지 않게, 빼는 문장 안에 있을 때만 센다
  return { enrolled: refused !== "", onLeave: refusal(NO_ON_LEAVE, body) !== "", graduating: /졸업\s*예정자?\s*포함/.test(refused) };
}
