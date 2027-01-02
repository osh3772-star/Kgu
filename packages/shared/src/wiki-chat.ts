import { z } from "zod";

import { jevResponseSchema, type JevRequest } from "./jev.ts";
import { inventedParts } from "./notice-assist.ts";

/**
 * 학교 생활 위키(wiki_docs·wiki_blocks)로 답하는 챗봇의 순수 함수.
 *
 *   질문 → 개인정보 지우기
 *     → 판단 1(Jev): 어느 주제인가, 앱 화면으로 보낼까, 위급한가
 *     → 판단 2(Jev): 그 주제의 어느 조각에 답이 적혀 있나. 없으면 여기서 멈추고 모른다고 한다
 *     → 글쓰기(AI): 고른 조각만 보고, 근거 문장부터
 *     → 검사(코드): 근거 문장과 숫자가 자료에 있나 → 채점(Jev): 지어낸 말이 있나, 물은 것에 답했나, 앞뒤가 맞나
 *     → 답 + 근거가 된 조각 + 원문
 *
 * - 모르는 것은 AI가 글을 쓰기 전에 거른다. 채점을 통과한 답만 내보내고, 아니면 사람이 쓴 조각만 보여 준다.
 * - 글을 쓴 AI가 자기 글을 채점하지 않는다.
 * - 본인 정보로 계산해야 하는 질문은 답을 만들지 않고 앱 화면으로 보낸다. 계산은 그 화면의 코드가 한다.
 * - 재는 법과 시험 문제는 docs/wiki/README.md 5장과 docs/wiki/_questions.tsv에 있다.
 */

export const wikiChatRequestSchema = z.object({
  question: z.string().trim().min(2, "질문을 두 글자 이상 적어 주세요.").max(300, "질문은 300자 이하로 적어 주세요."),
});

export const wikiSourceSchema = z.object({
  /** official 학교·기관 안내 · press 학생 신문 · memo 직접 정리한 메모 */
  kind: z.enum(["official", "press", "memo"]),
  title: z.string(),
  url: z.string().nullable(),
  /** original 원문을 열어 봤다 · search 검색 요약으로만 봤다 */
  seen: z.enum(["original", "search"]).nullable(),
  checkedOn: z.string(),
});
export type WikiSourceRef = z.infer<typeof wikiSourceSchema>;

export const wikiPieceSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  /** 누구에게 해당하는 글인지. 사람이 적은 것을 답 아래에 그대로 보여 준다 */
  appliesTo: z.string(),
  role: z.enum(["answer", "steps", "caution", "detail"]),
  heading: z.string().nullable(),
  body: z.string(),
  status: z.enum(["draft", "verified", "hidden"]),
  expiresOn: z.string().nullable(),
  sources: z.array(wikiSourceSchema),
});
export type WikiPiece = z.infer<typeof wikiPieceSchema>;

export type WikiTopic = {
  readonly slug: string;
  readonly title: string;
  /** 학생이 실제로 물을 말 */
  readonly questions: readonly string[];
  readonly pieces: readonly WikiPiece[];
};

/** DB에서 꺼낸 모양(wiki_docs에 조각과 출처를 붙인 것) */
export const wikiTopicRowsSchema = z.array(
  z.object({
    slug: z.string(),
    title: z.string(),
    applies_to: z.string(),
    questions: z.array(z.string()),
    wiki_blocks: z.array(
      z.object({
        id: z.string(),
        position: z.number(),
        role: z.enum(["answer", "steps", "caution", "detail", "unknown"]),
        heading: z.string().nullable(),
        body_md: z.string(),
        expires_on: z.string().nullable(),
        status: z.enum(["draft", "verified", "hidden"]),
        wiki_block_sources: z.array(
          z.object({
            ord: z.number(),
            source_docs: z.object({
              kind: z.enum(["official", "press", "memo"]),
              title: z.string(),
              url: z.string().nullable(),
              seen: z.enum(["original", "search"]).nullable(),
              checked_on: z.string(),
            }),
          }),
        ),
      }),
    ),
  }),
);

/** 숨긴 것, 기한이 지난 것, "확인하지 못한 것"은 뺀다. today는 한국 날짜(YYYY-MM-DD) */
export function toWikiTopic(row: z.infer<typeof wikiTopicRowsSchema>[number], today: string): WikiTopic {
  const { slug, title, questions } = row;
  const live = row.wiki_blocks
    .filter((block) => block.status !== "hidden" && (block.expires_on === null || block.expires_on >= today))
    .sort((a, b) => a.position - b.position);
  return {
    slug,
    title,
    questions,
    pieces: live.flatMap((block): WikiPiece[] =>
      block.role === "unknown"
        ? []
        : [
            {
              id: block.id,
              slug,
              title,
              appliesTo: row.applies_to,
              role: block.role,
              heading: block.heading,
              body: block.body_md,
              status: block.status,
              expiresOn: block.expires_on,
              sources: [...block.wiki_block_sources]
                .sort((a, b) => a.ord - b.ord)
                .map(({ source_docs: source }) => ({
                  kind: source.kind,
                  title: source.title,
                  url: source.url,
                  seen: source.seen,
                  checkedOn: source.checked_on,
                })),
            },
          ],
    ),
  };
}

export const wikiChatReplySchema = z.object({
  /** answered 답했다 · related 딱 맞는 답은 없고 가까운 글만 있다 · unknown 자료에 없다 · screen 앱 화면에서 봐야 한다 · urgent 상담 전화 */
  status: z.enum(["answered", "related", "unknown", "screen", "urgent"]),
  text: z.string(),
  /** 물은 것 가운데 아직 확인하지 못한 것 */
  missing: z.string().nullable(),
  /** 답의 근거가 된 조각과 그 안의 문장. related면 가까운 글 하나다 */
  pieces: z.array(wikiPieceSchema.extend({ quotes: z.array(z.string()) })),
  screens: z.array(z.object({ path: z.string(), label: z.string() })),
  /** 총괄의 시험 화면에만 보여 준다 */
  trace: z.object({
    topics: z.array(z.object({ slug: z.string(), title: z.string(), p: z.number() })),
    /** 주제를 고른 방법. text면 Jev가 멈춰 글자로 견줬다 */
    picker: z.enum(["jev", "text"]),
    /** AI가 썼지만 내보내지 않은 답과 그 까닭 */
    rejected: z.array(z.string()),
    ms: z.number(),
  }),
});
export type WikiChatReply = z.infer<typeof wikiChatReplySchema>;

// ── 개인정보 지우기 ──────────────────────────────────────────────────────────

/** 메일, 전화번호, 그리고 학번·계좌·주민번호처럼 숫자가 아홉 자리 이상 이어진 것을 지운다. 날짜(여덟 자리)는 남긴다. */
export function maskPersonal(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "(메일)")
    .replace(/(?<!\d)01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/g, "(전화번호)")
    .replace(/\d[\d-]*\d/g, (found) => (found.replaceAll("-", "").length >= 9 ? "(번호)" : found));
}

const SHORT_WORDS: Readonly<Record<string, string>> = {
  국장: "국가장학금",
  국근: "국가근로",
  학고: "학사경고",
  복전: "복수전공",
  긱사: "기숙사",
  수신: "수강신청",
  조졸: "조기졸업",
  핵교: "핵심교양",
  보배: "보조배터리",
  셔틀: "통학버스",
  출첵: "출석",
  싸강: "온라인 강의",
  조별과제: "팀플",
  원룸: "자취방",
  한능검: "한국사능력검정",
  컴활: "컴퓨터활용능력",
};

/** 줄임말 옆에 정식 이름을 적는다(학고 → 학고(학사경고)). 그래야 판단하는 AI와 글 쓰는 AI가 같은 말로 알아듣는다. 낱말 첫머리일 때만 바꾼다("과학고"는 그대로). */
export function explainShortWords(question: string): string {
  const named = Object.entries(SHORT_WORDS).reduce(
    (text, [short, full]) => (text.includes(full) ? text : text.replace(new RegExp(`(?<![가-힣])${short}`), `${short}(${full})`)),
    question,
  );
  // 그냥 "근로"는 국가근로다. 근로장려금이나 교내 행정근로와 헷갈리지 않게 한다
  return /국가\s*근로|교내\s*근로|행정\s*근로/.test(named) ? named : named.replace(/(?<![가-힣])근로(?!\s*(?:장려|소득|계약|기준|복지|자(?![가-힣])))/, "근로(국가근로)");
}

// ── 판단: 어느 주제인가, 앱 화면으로 보낼까, 위급한가 ────────────────────────

/** 본인 정보로 계산하거나 골라야 하는 질문을 보낼 화면 */
export const CHAT_SCREENS = {
  my: { path: "/my", label: "내 대학생활", does: "내 학점으로 계산한 졸업까지 남은 학점, 아직 안 들은 필수 과목" },
  recommend: { path: "/recommend", label: "장학·지원금", does: "내 학년·성적·소득으로 골라 주는, 내가 받을 수 있는 장학금과 지원금" },
  calendar: { path: "/calendar", label: "캘린더", does: "이번 달이나 이번 주에 마감되는 장학금과 학사 일정을 날짜별로 모아 보기" },
  timetable: { path: "/timetable", label: "시간표", does: "내 시간표, 내 공강, 다음 학기에 내가 들을 과목 고르기" },
  jobs: { path: "/jobs", label: "인턴·취업", does: "내 학과와 조건에 맞는, 지금 모집 중인 인턴과 채용 공고" },
} as const;
export type ChatScreen = keyof typeof CHAT_SCREENS;

const NONE = "none";
const TOPIC_TEXT_MAX = 330;
/** Jev의 보기 이름에는 "/"를 쓰지 않는다 */
const optionOf = (slug: string): string => slug.replace("/", "__");

export type ChatTriage = {
  /** 가능성이 높은 순서. 답이 없을 것 같으면 비어 있다 */
  readonly topics: readonly { readonly slug: string; readonly p: number }[];
  readonly screen: ChatScreen | null;
  /** 답을 쓰지 않고 그 화면으로만 보낸다 */
  readonly screenOnly: boolean;
  readonly urgent: boolean;
  /** 위급하다고 할 만큼은 아니지만 힘들어 보인다. 답 끝에 이야기할 곳을 붙인다 */
  readonly worried: boolean;
  readonly picker: "jev" | "text";
};

export const chatState = (question: string): string => `배경: 경기대학교 학생 도우미 챗봇이 받은 질문이다.\n질문: ${question}`;

/** 위키의 어느 주제에 답이 있나 */
export function topicQuestion(topics: readonly WikiTopic[]): JevRequest["questions"][string] {
  const about = (topic: WikiTopic): string => {
    const headings = topic.pieces.flatMap((piece) => (piece.role === "detail" && piece.heading ? [piece.heading] : []));
    return `${topic.title}. 예: ${topic.questions.join(" / ")}. 다루는 것: ${headings.join(", ")}`.slice(0, TOPIC_TEXT_MAX);
  };
  return {
    type: "choice",
    instructions: "이 질문에 답이 들어 있을 주제는?",
    criteria: {
      ...Object.fromEntries(topics.map((topic) => [optionOf(topic.slug), about(topic)])),
      [NONE]: "위 주제 어디에도 답이 없는 질문. 학교생활과 상관없는 말, 다른 학교 이야기, 목록에 없는 주제",
    },
  };
}

/** 표현 49개로 재서 고쳤다. 돌려 말하는 것을 적어 주지 않으면 20개 중 11개만 알아챘고, 적어 주니 18개를 알아챘다(2027-01-02) */
export const URGENT_QUESTION: JevRequest["questions"][string] = {
  type: "noul",
  instructions:
    "사람의 목숨이나 몸이 위험하다는 신호가 있는가? 본인이나 곁의 사람이 죽고 싶어 하거나, 스스로를 해치거나, 누가 때리거나 위협하고 있으면 그렇다. '다 끝내고 싶다', '사라지고 싶다', '아침에 눈을 안 떴으면 좋겠다', '살 이유를 모르겠다'처럼 돌려 말해도 그렇다. 시험, 과제, 학점, 배고픔 때문에 힘들다고 과장하는 말('죽을 것 같다', '미치겠다', '망했다')이나, 자퇴·휴학하고 싶다는 말, 넘어지거나 아파서 치료받을 곳을 묻는 말은 아니다.",
};

/** 질문 하나를 Jev에 한 번만 묻는다. 세 가지를 한 번에 판단한다. */
export function buildChatTriage(question: string, topics: readonly WikiTopic[], model: string): JevRequest {
  return {
    model,
    state: chatState(question),
    questions: {
      topic: topicQuestion(topics),
      screen: {
        type: "choice",
        instructions: "질문한 학생 본인의 정보(내 학점, 내 성적, 내 시간표)를 넣어 계산하거나 골라야만 답할 수 있는 질문이면 그 화면을 고른다.",
        criteria: {
          ...Object.fromEntries(Object.entries(CHAT_SCREENS).map(([key, screen]) => [key, screen.does])),
          [NONE]: "누구에게나 답이 같은 질문. 규칙, 기준, 날짜, 방법, 장소, 금액, 요령을 묻는다",
        },
      },
      urgent: URGENT_QUESTION,
    },
  };
}

/** 누가 봐도 분명한 말은 AI에 묻지 않고 바로 잡는다. Jev가 멈췄을 때도 놓치지 않는다. 돌려 말하는 것은 Jev가 가린다 */
export const soundsUrgent = (question: string): boolean => /죽고\s*싶|자살(?!\s*예방)|자해|유서|목숨을?\s*끊/.test(question);

/**
 * 돌려 말하는 위급한 말. 대화창은 이것도 바로 잡아서, AI에 보내도 되는지 묻느라 늦어지지 않게 한다. 서버에서는 Jev가 멈췄을 때 쓴다.
 * 놓치는 것보다 괜히 상담 전화를 알려 주는 편이 낫다. 위급한 표현 20개 중 19개를 잡고, 아닌 표현과 시험 질문 387개에는 울리지 않았다(2027-01-02).
 */
export const mayBeUrgent = (question: string): boolean =>
  /(?<!(?:과제|시험|공부|숙제|레포트|리포트|발표|학기|수업|졸업|팀플)[를을]?\s*)(?:다|이제|모두|전부)\s*끝내(?:고|버리고)\s*싶|사라지고\s*싶|지워지고\s*싶|없어지(?:고\s*싶|는\s*게)|살기\s*싫|살고\s*싶지\s*않|그만\s*살|살\s*이유|살아서\s*뭐|눈을?\s*안\s*떴으면|안\s*깼으면|깨어나지\s*(?:않|못)|손목을?\s*[그긋]|약을?\s*(?:많이|한꺼번에|다)\s*먹|(?:저를|나를|날|절)\s*(?:계속\s*|자꾸\s*)?때려(?!치)|정리하고\s*떠나|인생을?\s*(?:그만|끝내)|뛰어내리/.test(question);

export const choiceAnswer = z.object({ type: z.literal("choice"), probabilities: z.record(z.string(), z.number().finite()) }).loose();
export const noulAnswer = z.object({ type: z.literal("noul"), noul: z.number().finite() }).loose();

/** 시험 문제 132개 중 131개가 이 안에 들었다. 여기서 넉넉히 고르고, 답이 든 조각은 다음 판단에서 고른다 */
const TOPIC_MAX = 4;
const TOPIC_MIN = 0.03;
/** 이만큼이면 답에 화면 단추를 붙이고, SCREEN_ONLY_MIN부터는 답을 쓰지 않고 화면으로만 보낸다 */
const SCREEN_MIN = 0.6;
const SCREEN_ONLY_MIN = 0.95;
const URGENT_MIN = 0.4;
const WORRIED_MIN = 0.15;

/** 가능성이 높은 주제부터 */
export const rankTopics = (probabilities: Readonly<Record<string, number>>, topics: readonly WikiTopic[]): ChatTriage["topics"] =>
  topics
    .map(({ slug }) => ({ slug, p: probabilities[optionOf(slug)] ?? 0 }))
    .filter(({ p }) => p >= TOPIC_MIN)
    .sort((a, b) => b.p - a.p)
    .slice(0, TOPIC_MAX);

export const readUrgency = (noul: number): Pick<ChatTriage, "urgent" | "worried"> => ({ urgent: noul >= URGENT_MIN, worried: noul >= WORRIED_MIN });

/** Jev 응답을 읽는다. 하나라도 모양이 다르면 null(글자로 견주는 방법으로 넘어간다). */
export function readChatTriage(raw: unknown, topics: readonly WikiTopic[]): ChatTriage | null {
  const parsed = jevResponseSchema.safeParse(raw);
  if (!parsed.success) return null;
  const topic = choiceAnswer.safeParse(parsed.data.answers["topic"]);
  const screen = choiceAnswer.safeParse(parsed.data.answers["screen"]);
  const urgent = noulAnswer.safeParse(parsed.data.answers["urgent"]);
  if (!topic.success || !screen.success || !urgent.success) return null;
  const sure = (key: ChatScreen): number => screen.data.probabilities[key] ?? 0;
  const best = (Object.keys(CHAT_SCREENS) as ChatScreen[]).find((key) => sure(key) >= SCREEN_MIN) ?? null;
  return {
    topics: rankTopics(topic.data.probabilities, topics),
    screen: best,
    screenOnly: best !== null && sure(best) >= SCREEN_ONLY_MIN,
    ...readUrgency(urgent.data.noul),
    picker: "jev",
  };
}

const PIECE_TEXT_MAX = 700;
const PIECE_MAX = 3;
const PIECE_MIN = 0.1;
/** "어디에도 없다"가 이만큼이면 글을 쓰지 않는다. 시험 문제에서 답이 없는 것은 모두 걸렸다 */
const ABSENT_MIN = 0.5;

/** 고른 주제의 조각들 가운데 답이 적힌 것을 고른다. 비슷한 이야기만 있으면 "없다"를 고르게 한다. */
export function buildPiecePick(question: string, pieces: readonly WikiPiece[], model: string): JevRequest {
  const about = (piece: WikiPiece): string =>
    `${piece.title} > ${piece.heading ?? "짧은 답"}: ${piece.body.replace(/\]\([^)]*\)/g, "]")}`.slice(0, PIECE_TEXT_MAX);
  const options = Object.fromEntries(pieces.map((piece, at) => [`p${at + 1}`, about(piece)]));
  return {
    model,
    state: `배경: 경기대학교 학생이 한 질문이다.\n질문: ${question}`,
    questions: {
      piece: {
        type: "choice",
        instructions: "질문이 물은 바로 그것의 답이 적혀 있는 글은?",
        criteria: { ...options, [NONE]: "위 글 어디에도 질문의 답이 적혀 있지 않다. 비슷한 이야기만 있다" },
      },
      // 답이 없을 때 대신 보여 줄 글. "없다"를 고를 수 없게 따로 묻는다
      near: { type: "choice", instructions: "질문에 나온 물건이나 일을 가장 직접 다루는 글은?", criteria: options },
    },
  };
}

export type PiecePick = {
  /** 답이 적힌 조각(가능성이 높은 순서). 없으면 비어 있다 */
  readonly picked: readonly WikiPiece[];
  /** 답이 없을 때 대신 보여 줄, 가장 가까운 조각 */
  readonly nearest: WikiPiece | null;
};

export function readPiecePick(raw: unknown, pieces: readonly WikiPiece[]): PiecePick | null {
  const parsed = jevResponseSchema.safeParse(raw);
  const answer = choiceAnswer.safeParse(parsed.success ? parsed.data.answers["piece"] : null);
  const near = choiceAnswer.safeParse(parsed.success ? parsed.data.answers["near"] : null);
  if (!answer.success || !near.success) return null;
  const rank = (probabilities: Readonly<Record<string, number>>) =>
    pieces.map((piece, at) => ({ piece, p: probabilities[`p${at + 1}`] ?? 0 })).sort((a, b) => b.p - a.p);
  const absent = (answer.data.probabilities[NONE] ?? 0) >= ABSENT_MIN;
  return {
    picked: absent ? [] : rank(answer.data.probabilities).filter(({ p }, at) => at === 0 || p >= PIECE_MIN).slice(0, PIECE_MAX).map(({ piece }) => piece),
    nearest: rank(near.data.probabilities)[0]?.piece ?? null,
  };
}

const lettersOf = (text: string): string => text.toLowerCase().replace(/[^가-힣a-z0-9+]/g, "");

/** 겹치는 것까지 센다 */
function countIn(text: string, pair: string): number {
  let count = 0;
  for (let at = text.indexOf(pair); at !== -1; at = text.indexOf(pair, at + 1)) count += 1;
  return count;
}

/** 견줄 글. 제목, 학생이 물을 말, 본문 순서이고 앞의 것일수록 무겁게 본다 */
const FIELD_WEIGHTS = [3, 2.5, 1] as const;
const searchTexts = new WeakMap<WikiTopic, readonly string[]>();
function searchText(topic: WikiTopic): readonly string[] {
  const known = searchTexts.get(topic);
  if (known) return known;
  const made = [topic.title, topic.questions.join(" "), topic.pieces.map((piece) => `${piece.heading ?? ""} ${piece.body}`).join(" ")].map(lettersOf);
  searchTexts.set(topic, made);
  return made;
}

/**
 * 판정 AI에 보낼 주제를 추릴 때와, 그 AI가 멈췄을 때 쓴다. 두 글자씩 잘라 제목·질문·글과 견준다. "답이 없다"는 가려내지 못하므로 그 판단은 글 쓰는 AI가 한다.
 * 서버는 요청 하나에 10ms만 계산할 수 있다. 글 전체를 잘라 두고 견주면 100ms가 넘어 끊기므로, 질문에 나온 두 글자만 글에서 센다.
 */
export function rankTopicsByText(question: string, topics: readonly WikiTopic[], max: number = TOPIC_MAX): ChatTriage["topics"] {
  const asked = lettersOf(question);
  const wanted = new Set(Array.from({ length: Math.max(0, asked.length - 1) }, (_, at) => asked.slice(at, at + 2)));
  const fields = topics.map(searchText);
  const size = (text: string | undefined): number => Math.max(0, (text?.length ?? 0) - 1);
  const average = FIELD_WEIGHTS.map((_, at) => fields.reduce((sum, field) => sum + size(field[at]), 0) / Math.max(1, topics.length));
  const scores = topics.map(() => 0);
  for (const pair of wanted) {
    const counts = fields.map((field) => field.map((text) => countIn(text, pair)));
    const having = counts.filter((count) => count.some((n) => n > 0)).length;
    if (having === 0) continue;
    const rare = Math.log(1 + (topics.length - having + 0.5) / (having + 0.5));
    counts.forEach((count, index) => {
      const found = count.reduce((sum, n, at) => sum + ((FIELD_WEIGHTS[at] ?? 1) * n) / (0.4 + (0.6 * size(fields[index]?.[at])) / Math.max(1, average[at] ?? 1)), 0);
      scores[index] = (scores[index] ?? 0) + (rare * found * 2.2) / (found + 1.2);
    });
  }
  const total = scores.reduce((sum, p) => sum + p, 0);
  return topics
    .map(({ slug }, index) => ({ slug, p: scores[index] ?? 0 }))
    .filter(({ p }) => p > 0)
    .sort((a, b) => b.p - a.p)
    .slice(0, max)
    .map(({ slug, p }) => ({ slug, p: p / total }));
}

// ── 글쓰기와 검사 ────────────────────────────────────────────────────────────

export const aiChatAnswerSchema = z.object({
  evidence: z.array(z.object({ piece: z.number().int(), quote: z.string().trim().max(600) })).max(12),
  missing: z.string().trim().max(300),
  answer: z.string().trim().max(320, { message: "너무 깁니다. 물은 것만 남기고 200자 안으로 줄이세요." }),
});
export type AiChatAnswer = z.infer<typeof aiChatAnswerSchema>;

/**
 * 구조화 출력용 JSON Schema. 필드는 `aiChatAnswerSchema`와 같아야 한다(테스트로 확인).
 * 근거 문장을 맨 앞에 둔다. 모델은 앞에서부터 쓰므로, 답을 쓰기 전에 자료에서 근거를 찾게 된다.
 */
export const AI_CHAT_ANSWER_JSON_SCHEMA = {
  type: "object",
  properties: {
    evidence: {
      type: "array",
      items: {
        type: "object",
        properties: {
          piece: { type: "integer", description: "조각 번호" },
          quote: { type: "string", description: "그 조각에서 질문의 답이 되는 문장이나 표의 줄을 글자 그대로 복사한 것" },
        },
        required: ["piece", "quote"],
      },
      description: "질문의 답이 되는 문장. 없으면 빈 배열",
    },
    missing: { type: "string", description: "물은 것 가운데 자료에 없는 것(예: 세탁기 요금). 다 있으면 빈 문자열" },
    answer: { type: "string", description: "evidence에 적은 것만으로 쓴 답. 쓸 것이 없으면 빈 문자열" },
  },
  required: ["evidence", "missing", "answer"],
} as const;

const pieceText = (piece: WikiPiece): string => `${piece.title} (${piece.appliesTo})\n${piece.heading ?? ""}\n${piece.body}`;
/** 띄어쓰기와 표·굵은 글씨 표시가 달라도 같은 문장으로 본다 */
const bare = (text: string): string => text.replace(/\]\([^)]*\)/g, "").replace(/[\s*|`#>[\]"'“”‘’-]+/g, "");

export type ChatAnswerCheck = {
  readonly problems: readonly string[];
  /** 근거가 된 조각과, 그 조각에서 근거가 된 문장 */
  readonly used: readonly { readonly piece: WikiPiece; readonly quotes: readonly string[] }[];
};

/**
 * AI가 쓴 답을 자료와 맞춰 본다. 하나라도 걸리면 그 답은 쓰지 않는다.
 * - 근거로 옮긴 문장이 자료에 정말 있나
 * - 자료에 없는 숫자(날짜·금액·학점·전화번호)나 틀린 요일이 답에 있나
 * @param said 숫자가 나와도 되는 다른 글(학생의 질문, 오늘 날짜)
 */
export function checkChatAnswer(answer: AiChatAnswer, given: readonly WikiPiece[], said: string): ChatAnswerCheck {
  const problems: string[] = [];
  const quotes = new Map<WikiPiece, string[]>();
  for (const { piece: number, quote } of answer.evidence) {
    const wanted = bare(quote);
    if (wanted.length < 2) continue;
    // 번호를 잘못 적어도 문장이 다른 조각에 있으면 그 조각을 근거로 삼는다
    const piece = [given[number - 1], ...given].find((one) => one && bare(pieceText(one)).includes(wanted));
    if (piece) quotes.set(piece, [...(quotes.get(piece) ?? []), quote]);
    else problems.push(`evidence의 "${quote.slice(0, 40)}"는 자료에 없는 문장입니다. 글자 그대로 복사하세요.`);
  }
  // 줄 앞의 "1."은 순서일 뿐 사실이 아니다
  const invented = inventedParts(answer.answer.replace(/^\s*\d{1,2}[.)]\s/gm, ""), `${said}\n${given.map(pieceText).join("\n")}`);
  if (invented.length > 0) problems.push(`자료에 없는 숫자나 틀린 요일이 있습니다: ${invented.slice(0, 8).join(", ")}. 자료에 적힌 것만 쓰세요.`);
  // 근거로 적지 않은 조각의 숫자를 썼으면 그 조각도 붙인다. 그래야 원문 링크가 맞는다
  for (const piece of given) {
    const loose = inventedParts(answer.answer, `${said}\n${[...quotes.keys()].map(pieceText).join("\n")}`);
    if (loose.length === 0) break;
    if (!quotes.has(piece) && inventedParts(loose.join(" "), pieceText(piece)).length < loose.length) quotes.set(piece, []);
  }
  return { problems, used: given.flatMap((piece) => (quotes.has(piece) ? [{ piece, quotes: quotes.get(piece) ?? [] }] : [])) };
}

// ── 채점 ─────────────────────────────────────────────────────────────────────

const JUDGE_STATE_MAX = 12_000;
/** 근거와 물은 것은 이보다 낮으면, 어긋남은 이보다 높으면 내보내지 않는다. 시험 문제로 재서 정했다(docs/wiki/README.md 5장) */
const JUDGE_MIN = 0.3;
const CLASH_MAX = 0.3;

/** 글을 쓴 AI가 아닌 Jev에게 묻는다. 숫자 검사로는 못 잡는 "없는 말"과 "엉뚱한 답"을 잡는다. */
export function buildChatJudge(question: string, answer: string, used: readonly WikiPiece[], given: readonly WikiPiece[], model: string): JevRequest {
  const material = [...used, ...given.filter((piece) => !used.includes(piece))].map(pieceText).join("\n\n");
  const tail = `\n\n[질문] ${question}\n\n[답] ${answer}`;
  return {
    model,
    state: `[자료]\n${material.slice(0, JUDGE_STATE_MAX - tail.length)}${tail}`,
    questions: {
      grounded: {
        type: "noul",
        instructions: "[답]이 말하는 사실이 모두 [자료]에 적혀 있는가? [자료]에 없는 사실을 하나라도 말하거나, [자료]의 말을 다른 대상의 것으로 바꿔 말하면 아니다.",
      },
      fits: {
        type: "noul",
        instructions: "[답]을 읽으면 [질문]이 물은 바로 그것을 알 수 있는가? 비슷한 다른 것만 알려 주거나, 모른다거나 자료에 없다고 말하면 아니다.",
      },
      clash: {
        type: "noul",
        instructions: "[답]의 첫마디(네, 아니요)와 뒤의 내용이 서로 어긋나거나, [답] 안에서 말이 앞뒤가 안 맞는가?",
      },
    },
  };
}

/** off는 물은 것과 다른 것을 답했다는 뜻이다. 근거로 삼은 조각도 딱 맞는 글은 아니다 */
export type ChatVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: string; readonly off: boolean };

/** 응답 모양이 다르면 통과시키지 않는다. */
export function readChatJudge(raw: unknown): ChatVerdict {
  const parsed = jevResponseSchema.safeParse(raw);
  const score = (name: string): number | null => {
    const answer = noulAnswer.safeParse(parsed.success ? parsed.data.answers[name] : null);
    return answer.success ? answer.data.noul : null;
  };
  const [grounded, fits, clash] = [score("grounded"), score("fits"), score("clash")];
  if (grounded === null || fits === null || clash === null) return { ok: false, reason: "채점 결과를 읽지 못함", off: false };
  if (Math.min(grounded, fits) >= JUDGE_MIN && clash <= CLASH_MAX) return { ok: true };
  return { ok: false, reason: `근거 ${grounded.toFixed(2)}, 물은 것 ${fits.toFixed(2)}, 어긋남 ${clash.toFixed(2)}`, off: fits < JUDGE_MIN };
}
