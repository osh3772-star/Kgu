import { hasWord, type InfoItem } from "./items.ts";
import type { AskAi } from "./decision.ts";

/** 메뉴와 꼬리말을 뺀 글 */
export type Body = { readonly url: string; readonly title: string; readonly lines: readonly string[] };
/** 이만큼 확실하면 찼다고 본다. 직접 읽은 80칸으로 맞춘 값이다(설계 12장) */
export const FILLED = 0.6;
const EXCERPT_MAX = 2000;
const EXCERPTS = 2;

/** 메뉴를 빼고 나니 글이 거의 없는 쪽. 물어볼 것이 없다 */
export const isBlank = (lines: readonly string[]): boolean => lines.join("").replace(/\s/g, "").length < 40;

/** 낱말이 몰려 있고 숫자가 많은 곳을 둘까지 잘라 낸다. 글이 짧으면 통째로 쓴다 */
export function excerptsOf(item: InfoItem, lines: readonly string[]): string[] {
  const whole = lines.join("\n");
  if (whole.length <= EXCERPT_MAX * 1.3) return [whole];
  const places = lines.flatMap((line, at) => (hasWord(item, line) ? [Math.max(0, at - 2)] : []));
  if (places.length === 0) return [whole.slice(0, EXCERPT_MAX)];
  const cut = (from: number): { from: number; to: number; text: string; score: number } => {
    let text = "";
    let score = 0;
    let at = from;
    for (; at < lines.length && text.length < EXCERPT_MAX; at += 1) {
      const line = lines[at] ?? "";
      text += `${line}\n`;
      score += (hasWord(item, line) ? 1 : 0) + (/\d/.test(line) && line.length > 8 ? 0.5 : 0);
    }
    return { from, to: at, text: text.slice(0, EXCERPT_MAX), score };
  };
  const chosen: { from: number; to: number; text: string }[] = [];
  for (const part of [...new Set(places)].map(cut).sort((a, b) => b.score - a.score)) {
    if (chosen.length >= EXCERPTS) break;
    if (!chosen.some((other) => part.from >= other.from && part.from < other.to)) chosen.push(part);
  }
  return chosen.map((part) => part.text);
}

const ONLY_SOME = "교환학생·교류학생·외국인·대학원생·교직원만의 이야기이거나, 특정 인증 과정이나 하루짜리 행사, 한 단과대나 한 학과만의 이야기이거나, 그 낱말이 다른 주제를 설명하다 지나가듯 나온 것이면 아니다.";
/**
 * 본디 일부 학생의 이야기인 칸은 묻는 말이 달라야 한다. 모두에게 같은 말로 물었더니
 * "교환학생만의 이야기면 아니다" 때문에 교환학생 칸이 어느 학교에서도 찰 수 없었다(2027-01-02).
 */
const SCOPE: Readonly<Record<string, string>> = {
  exchange: "이 글에 나온 교환학생 내용은 이 대학 학부생이 외국 대학으로 나가는 이야기인가? 외국에서 이 대학으로 오는 학생이나 대학원생만의 이야기이면 아니다.",
  disabled: "이 글에 나온 장애학생 지원은 이 대학의 장애학생 누구나 받을 수 있는 것인가? 교직원만의 이야기이거나, 그 낱말이 다른 주제를 설명하다 지나가듯 나온 것이면 아니다.",
  reserve: "이 글에 나온 예비군 내용은 예비군에 속한 이 대학 학생 누구에게나 해당하는가? 그 낱말이 다른 주제를 설명하다 지나가듯 나온 것이면 아니다.",
  sch_fresh: "이 글에 나온 장학금은 이 대학이 학부 신입생에게 주는 것인가? 외국인·대학원생·편입생만의 이야기이거나, 학교 밖 재단의 장학금이거나, 지나가듯 나온 것이면 아니다.",
  dorm_apply: "이 글에 나온 기숙사는 이 대학 학부생이 사는 기숙사인가? 외국인·대학원생·교직원만 사는 곳이거나, 지자체나 재단이 학교 밖에서 운영하는 장학관이면 아니다.",
  dorm_life: "이 글에 나온 기숙사는 이 대학 학부생이 사는 기숙사인가? 외국인·대학원생·교직원만 사는 곳이거나, 지자체나 재단이 학교 밖에서 운영하는 장학관이면 아니다.",
};
const scopeOf = (item: InfoItem): string => SCOPE[item.id] ?? `이 글에 나온 "${item.name}" 내용은 일반 학부 재학생 누구에게나 해당하는가? ${ONLY_SOME}`;

/**
 * 이 글이 그 칸을 채우나. 두 가지를 함께 묻는다: 답이 적혀 있나, 그리고 일반 재학생 누구에게나 해당하나.
 * 답이 있나만 물었더니 교환학생 규정을 "수강신청 방법"으로 세는 식으로 절반이 틀렸다.
 * AI가 답하지 않으면 null이다. "비었다"와 다르다.
 */
export async function judge(ask: AskAi, item: InfoItem, { title, lines }: Pick<Body, "title" | "lines">): Promise<number | null> {
  const questions = {
    ...Object.fromEntries(
      item.questions.map((question, at) => [`q${at}`, { type: "noul" as const, instructions: `일반 학부 재학생이 "${question}"라고 물으면, 이 글에 그 답이 적혀 있는가?` }]),
    ),
    scope: { type: "noul" as const, instructions: scopeOf(item) },
  };
  const answers = await Promise.all(excerptsOf(item, lines).map((text) => ask(`${title ? `글 제목: ${title}\n` : ""}학교의 글:\n${text}`, questions)));
  if (answers.every((answer) => answer === null)) return null;
  return Math.max(
    0,
    ...answers.map((answer) => (answer === null ? 0 : Math.min(answer["scope"]?.noul ?? 0, Math.max(...item.questions.map((_question, at) => answer[`q${at}`]?.noul ?? 0))))),
  );
}

/** 낱말이 많이 나온 글부터. 낱말이 하나도 없는 글은 보지 않는다 */
export function likelyBodies(item: InfoItem, bodies: readonly Body[], most: number): Body[] {
  return bodies
    .map((body) => {
      const hits = body.lines.filter((line) => hasWord(item, line));
      return { body, score: hits.length + hits.filter((line) => /\d/.test(line)).length + (hasWord(item, body.title) ? 12 : 0) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ body }) => body);
}
