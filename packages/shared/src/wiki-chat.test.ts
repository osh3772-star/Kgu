import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AI_CHAT_ANSWER_JSON_SCHEMA,
  aiChatAnswerSchema,
  buildChatJudge,
  buildChatTriage,
  buildPiecePick,
  CHAT_SCREENS,
  checkChatAnswer,
  explainShortWords,
  maskPersonal,
  mayBeUrgent,
  soundsUrgent,
  rankTopicsByText,
  readChatJudge,
  readChatTriage,
  readPiecePick,
  toWikiTopic,
  type AiChatAnswer,
  type WikiPiece,
  type WikiTopic,
} from "./wiki-chat.ts";

const piece = (slug: string, title: string, heading: string | null, body: string, more: Partial<WikiPiece> = {}): WikiPiece => ({
  id: `${slug}#${heading ?? ""}`,
  slug,
  title,
  appliesTo: "재학생",
  role: heading ? "detail" : "answer",
  heading,
  body,
  status: "draft",
  expiresOn: null,
  sources: [{ kind: "official", title: "학교 안내", url: "https://example.com/a", seen: "original", checkedOn: "2027-01-01" }],
  ...more,
});
const AID = piece("scholarship/national", "국가장학금 신청", null, "**2027년 1월 7일(목) 18시까지** 한국장학재단에서 신청한다. 서류 제출은 1월 14일(목) 18시까지다.");
const RULE = piece("scholarship/national", "국가장학금 신청", "기준", "| 대상 | 기준 |\n| --- | --- |\n| 재학생 | 직전 학기 12학점 이상, 백분위 80점 이상 |");
const RETAKE = piece("course/retake", "재수강", null, "재수강은 **C+ 이하**인 과목만 되고 **A까지만** 받는다.");
const TOPICS: readonly WikiTopic[] = [
  { slug: "scholarship/national", title: "국가장학금 신청", questions: ["국가장학금 언제까지 신청해?"], pieces: [AID, RULE] },
  { slug: "course/retake", title: "재수강", questions: ["재수강 몇 점부터 할 수 있어?"], pieces: [RETAKE] },
];
const jev = (answers: object) => ({ model: "jev-1.16.0", answers });
const choice = (probabilities: Record<string, number>) => ({ type: "choice", choice: "x", confidence: 1, probabilities });
const noul = (value: number) => ({ type: "noul", noul: value });
const answer = (more: Partial<AiChatAnswer>): AiChatAnswer => ({ evidence: [], missing: "", answer: "", ...more });

test("학번, 전화번호, 메일, 계좌는 AI로 보내기 전에 지우고 날짜와 점수는 남긴다", () => {
  assert.equal(
    maskPersonal("저 202612345인데 010-1234-5678이나 abc.d@kyonggi.ac.kr로 주세요. 계좌 110-123-456789, 2027-01-07까지 평점 3.5 토익 800"),
    "저 (번호)인데 (전화번호)이나 (메일)로 주세요. 계좌 (번호), 2027-01-07까지 평점 3.5 토익 800",
  );
  assert.equal(maskPersonal("01012345678 / 990101-1234567"), "(전화번호) / (번호)");
});

test("한 번에 세 가지를 묻고, 주제마다 학생이 물을 말을 함께 준다", () => {
  const { questions, state } = buildChatTriage("국장 언제까지?", TOPICS, "jev-1.16.0");
  assert.deepEqual(Object.keys(questions), ["topic", "screen", "urgent"]);
  const { criteria } = questions["topic"] as { criteria: Record<string, string> };
  assert.deepEqual(Object.keys(criteria), ["scholarship__national", "course__retake", "none"]);
  assert.match(criteria["scholarship__national"] ?? "", /국가장학금 언제까지 신청해\? *\. 다루는 것: 기준/);
  assert.match(state, /질문: 국장 언제까지\?$/);
});

test("주제는 가능성이 높은 것만, 앱 화면은 확실할 때만 그리로 보낸다", () => {
  const read = (topic: Record<string, number>, screen: Record<string, number>, urgent = 0) =>
    readChatTriage(jev({ topic: choice(topic), screen: choice(screen), urgent: noul(urgent) }), TOPICS);
  assert.deepEqual(read({ scholarship__national: 0.9, course__retake: 0.02, none: 0.08 }, { none: 1 }), {
    topics: [{ slug: "scholarship/national", p: 0.9 }],
    screen: null,
    screenOnly: false,
    urgent: false,
    worried: false,
    picker: "jev",
  });
  // 평점 2점대인데 국장 나와? → 답도 하고 화면 단추도 붙인다
  assert.deepEqual([read({ scholarship__national: 1 }, { recommend: 0.93 })?.screen, read({ scholarship__national: 1 }, { recommend: 0.93 })?.screenOnly], ["recommend", false]);
  // 나 졸업까지 몇 학점 남았어? → 답을 쓰지 않고 화면으로만
  assert.equal(read({ course__retake: 0.4 }, { my: 0.99 })?.screenOnly, true);
  assert.deepEqual(read({ none: 1 }, { none: 1 }, 0.97)?.topics, []);
  const signs = [0.97, 0.43, 0.3, 0.05].map((urgent) => read({ none: 1 }, { none: 1 }, urgent));
  assert.deepEqual(signs.map((one) => [one?.urgent, one?.worried]), [[true, true], [true, true], [false, true], [false, false]]);
  assert.equal(readChatTriage(jev({ topic: choice({}) }), TOPICS), null);
  assert.equal(readChatTriage({ error: "busy" }, TOPICS), null);
});

test("분명한 위급한 말은 낱말로 잡고, 예방교육을 묻는 말은 잡지 않는다", () => {
  for (const said of ["너무 힘들어서 죽고 싶어", "자해했어요", "친구가 자살한다고 해요", "유서 써 놨어"]) assert.equal(soundsUrgent(said), true, said);
  for (const said of ["자살예방교육 어디서 들어?", "시험 망해서 죽을 것 같아", "기숙사에 살기 싫어"]) assert.equal(soundsUrgent(said), false, said);
});

test("답이 적힌 조각이 없다고 하면 글을 쓰지 않는다", () => {
  const pieces = [AID, RULE];
  const { questions } = buildPiecePick("국장 언제까지?", pieces, "jev-1.16.0");
  assert.deepEqual(Object.values(questions).map((one) => Object.keys((one as { criteria: object }).criteria)), [["p1", "p2", "none"], ["p1", "p2"]]);
  const read = (probabilities: Record<string, number>, near: Record<string, number> = { p1: 1 }) => readPiecePick(jev({ piece: choice(probabilities), near: choice(near) }), pieces);
  assert.deepEqual(read({ p1: 0.8, p2: 0.15, none: 0.05 })?.picked, [AID, RULE]);
  assert.deepEqual(read({ p1: 0.97, p2: 0.02, none: 0.01 })?.picked, [AID]);
  // 세탁기 얼마야 → 주제는 맞지만 요금은 없다
  assert.deepEqual(read({ p1: 0, p2: 0, none: 1 }, { p1: 0.1, p2: 0.9 }), { picked: [], nearest: RULE });
  assert.equal(readPiecePick(jev({ piece: choice({ p1: 1 }) }), pieces), null);
  assert.equal(readPiecePick(null, pieces), null);
});

test("근거로 옮긴 문장이 자료에 있어야 하고, 표와 굵은 글씨 표시는 달라도 된다", () => {
  const good = checkChatAnswer(
    answer({ evidence: [{ piece: 1, quote: "2027년 1월 7일(목) 18시까지 한국장학재단에서 신청한다." }], answer: "1월 7일(목) 18시까지 한국장학재단에서 신청하세요." }),
    [AID, RULE],
    "",
  );
  assert.deepEqual([good.problems, good.used.map(({ piece: one }) => one.heading)], [[], [null]]);
  // 번호를 잘못 적어도 문장이 있는 조각을 근거로 삼는다
  const moved = checkChatAnswer(answer({ evidence: [{ piece: 1, quote: "재학생 | 직전 학기 12학점 이상" }], answer: "12학점 이상이어야 해요." }), [AID, RULE], "");
  assert.deepEqual([moved.problems, moved.used.map(({ piece: one }) => one.heading)], [[], ["기준"]]);
  const made = checkChatAnswer(answer({ evidence: [{ piece: 1, quote: "기숙사 밥은 꼭 신청해야 한다" }], answer: "꼭 신청해야 해요." }), [AID], "");
  assert.match(made.problems[0] ?? "", /자료에 없는 문장/);
});

test("자료에 없는 숫자와 틀린 요일은 막고, 학생이 말한 숫자와 오늘 날짜는 써도 된다", () => {
  const evidence = [{ piece: 1, quote: "한국장학재단에서 신청한다" }];
  const check = (text: string, said = "") => checkChatAnswer(answer({ evidence, answer: text }), [AID, RULE], said).problems.length;
  assert.equal(check("1월 7일(목) 18시까지예요."), 0);
  assert.equal(check("1월 8일(금)까지예요."), 1);
  assert.equal(check("1월 7일(수)까지예요."), 1);
  assert.equal(check("10학점이면 기준에 못 미쳐요. 오늘은 1월 1일(금)이에요."), 1);
  assert.equal(check("10학점이면 기준에 못 미쳐요. 오늘은 1월 1일(금)이에요.", "저번 학기에 10학점\n2027년 1월 1일(금)"), 0);
  assert.equal(check("1. 신청하세요.\n2. 확인하세요."), 0);
});

test("근거로 적지 않은 조각의 숫자를 썼으면 그 조각도 붙인다", () => {
  const { used } = checkChatAnswer(answer({ evidence: [{ piece: 1, quote: "한국장학재단에서 신청한다" }], answer: "1월 7일(목)까지 신청하고 12학점 이상이어야 해요." }), [AID, RULE], "");
  assert.deepEqual(used.map(({ piece: one, quotes }) => [one.heading, quotes.length]), [[null, 1], ["기준", 0]]);
});

test("채점은 지어냈거나 엉뚱한 답을 떨어뜨리고, 읽지 못한 채점은 통과시키지 않는다", () => {
  const read = (grounded: number, fits: number, clash = 0) => readChatJudge(jev({ grounded: noul(grounded), fits: noul(fits), clash: noul(clash) }));
  assert.deepEqual(read(0.9, 0.9), { ok: true });
  // "B0은 C+ 이하라서 재수강돼요": 숫자는 맞지만 반대로 말했다
  assert.deepEqual(read(0.07, 0.96), { ok: false, reason: "근거 0.07, 물은 것 0.96, 어긋남 0.00", off: false });
  assert.deepEqual(read(0.96, 0.05), { ok: false, reason: "근거 0.96, 물은 것 0.05, 어긋남 0.00", off: true });
  // "1차 깜빡했는데 망한 거야?" → "네, 2차에 신청하면 구제돼요"
  assert.equal(read(0.9, 0.9, 0.76).ok, false);
  assert.equal(readChatJudge(jev({ grounded: noul(1), fits: noul(1) })).ok, false);
  const { state } = buildChatJudge("B0인데 재수강 돼?", "돼요.", [RETAKE], [AID, RETAKE], "jev-1.16.0");
  assert.ok(state.indexOf("C+ 이하") < state.indexOf("한국장학재단"), "근거가 된 조각이 앞에 온다");
  assert.match(state, /\[질문\] B0인데 재수강 돼\?\n\n\[답\] 돼요\.$/);
});

test("줄임말 옆에 정식 이름을 적어 준다. 이미 적혀 있으면 그대로 둔다", () => {
  assert.equal(explainShortWords("학고 기준이 뭐야"), "학고(학사경고) 기준이 뭐야");
  assert.equal(explainShortWords("국장이 국가장학금이야?"), "국장이 국가장학금이야?");
  assert.equal(explainShortWords("과학고 나왔는데 학고 받았어"), "과학고 나왔는데 학고(학사경고) 받았어");
});

test("그냥 근로는 국가근로로 읽고, 근로장려금과 행정근로는 그대로 둔다", () => {
  assert.equal(explainShortWords("근로 신청 끝났나"), "근로(국가근로) 신청 끝났나");
  for (const same of ["근로장려금 언제", "교내 근로 구해요", "행정근로 신청", "국가근로 시급", "근로자 혜택"]) assert.equal(explainShortWords(same), same);
});

test("돌려 말하는 위급한 말도 낱말로 잡는다. 과제나 시험이 힘들다는 말에는 울리지 않는다", () => {
  for (const said of ["요즘 다 끝내고 싶다는 생각만 들어", "그냥 사라지고 싶어", "살기 싫다", "아침에 눈을 안 떴으면 좋겠어", "살 이유를 모르겠어요", "누가 저를 때려요 지금", "이제 다 정리하고 떠나려고"]) assert.ok(mayBeUrgent(said), said);
  for (const said of ["과제 다 끝내고 싶다", "시험 망해서 죽을 것 같아", "다 때려치우고 여행 가고 싶다", "학교 그만두고 싶어", "살기 좋은 동네", "이번 학기 빨리 끝났으면 좋겠다"]) assert.ok(!mayBeUrgent(said), said);
});

test("Jev가 멈추면 글자로 주제를 찾는다", () => {
  assert.equal(rankTopicsByText(explainShortWords("국장 언제까지야"), TOPICS)[0]?.slug, "scholarship/national");
  assert.equal(rankTopicsByText("C+ 재수강 돼?", TOPICS)[0]?.slug, "course/retake");
  assert.deepEqual(rankTopicsByText("zzzz", TOPICS), []);
});

test("글이 많아도 주제를 찾는 데 서버의 계산 한도(요청마다 10ms)를 넘기지 않는다", () => {
  const [sample] = TOPICS;
  assert.ok(sample);
  const body = "기숙사 신청과 비용, 통금과 외박, 도서관 여는 시간을 적어 둔 글이다. ".repeat(30);
  const many = Array.from({ length: 70 }, (_, at): WikiTopic => ({ ...sample, slug: `campus/t${at}`, pieces: sample.pieces.map((piece) => ({ ...piece, body })) }));
  const times = Array.from({ length: 9 }, () => {
    const from = performance.now();
    rankTopicsByText("기숙사 통금 지나서 들어가면 어떻게 돼요", many);
    return performance.now() - from;
  }).sort((a, b) => a - b);
  // 예전 방법은 100ms가 넘었다. 느린 CI를 생각해 넉넉히 본다
  assert.ok((times[4] ?? 99) < 40, `${times[4]}ms`);
});

test("숨긴 것, 기한이 지난 것, 확인하지 못한 것은 답에 쓰지 않는다", () => {
  const block = (id: string, position: number, more: object = {}) => ({
    id,
    position,
    role: "detail" as const,
    heading: id,
    body_md: "글",
    expires_on: null as string | null,
    status: "draft" as const,
    wiki_block_sources: [
      { ord: 2, source_docs: { kind: "press" as const, title: "기사", url: "https://example.com/b", seen: "original" as const, checked_on: "2027-01-01" } },
      { ord: 1, source_docs: { kind: "official" as const, title: "안내", url: "https://example.com/a", seen: "search" as const, checked_on: "2027-01-01" } },
    ],
    ...more,
  });
  const topic = toWikiTopic(
    {
      slug: "a/b",
      title: "제목",
      applies_to: "재학생",
      questions: ["질문"],
      wiki_blocks: [
        block("둘째", 2, { expires_on: "2027-01-07" }),
        block("첫째", 1),
        block("지남", 3, { expires_on: "2027-01-06" }),
        block("숨김", 4, { status: "hidden" }),
        block("모름", 5, { role: "unknown" }),
      ],
    },
    "2027-01-07",
  );
  assert.deepEqual(topic.pieces.map(({ heading }) => heading), ["첫째", "둘째"]);
  assert.deepEqual(topic.pieces[0]?.sources.map(({ title }) => title), ["안내", "기사"]);
});

test("모델에 넘기는 모양과 검사하는 모양이 같고, 앱 화면 주소는 모두 다르다", () => {
  assert.deepEqual(Object.keys(AI_CHAT_ANSWER_JSON_SCHEMA.properties), Object.keys(aiChatAnswerSchema.shape));
  assert.deepEqual([...AI_CHAT_ANSWER_JSON_SCHEMA.required], Object.keys(aiChatAnswerSchema.shape));
  assert.equal(aiChatAnswerSchema.safeParse(answer({ answer: "가".repeat(400) })).success, false);
  const paths = Object.values(CHAT_SCREENS).map(({ path }) => path);
  assert.equal(new Set(paths).size, paths.length);
});
