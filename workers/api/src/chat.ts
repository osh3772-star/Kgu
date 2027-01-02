import {
  buildChatPickPrompt,
  buildChatSort,
  CHAT_PICK_JSON_SCHEMA,
  explainShortWords,
  maskPersonal,
  mayBeUrgent,
  rankTopicsByText,
  readChatPick,
  readChatSort,
  soundsUrgent,
  type ChatReply,
  type ChatRequest,
  type WikiTopic,
} from "@kgu/shared";

import { buildGeminiModelPlan, requestGeminiJson } from "./gemini.ts";
import { answerFromTopics, askJev, FOUND_TEXT, type WikiChatTools } from "./wiki-chat.ts";

/**
 * 기룡이 챗봇의 서버 쪽. 순서와 까닭은 packages/shared/src/chat.ts와 docs/giryongi.md에 있다.
 * 질문과 답은 저장하지 않고 로그에도 남기지 않는다.
 */

/** 장학금 설명은 검수한 위키에 더 꼭 맞는 글이 있으면 그것을 먼저 쓴다 */
const isCard = (id: string): boolean => id.startsWith("card:");
/** 날짜와 화면 안내. 확실하지 않으면 위키에서 먼저 찾는다. 내 정보로 계산하는 것(맞는 장학금, 남은 학점 등)은 늘 데이터가 답한다 */
const isDateOrPage = (id: string): boolean => /^(?:date|day|page):|^(?:academic|mirae)$/.test(id);
/** 주제도 이만큼은 맞아야 위키를 먼저 본다 */
const TOPIC_SURE = 0.4;

/** Jev는 보통 0.2초면 답한다. 가끔 혼자 늦는 것이 있어 일찍 끊고 한 번 더 묻는다. 브라우저는 8초까지 기다린다 */
const SORT_WAITS = [2_000, 4_000];

/** 주제를 모두 보내면 질문 하나에 1만 토큰이 든다. 글자로 먼저 추린다. 시험 질문 265개 중 263개는 넷 안에 맞는 주제가 있었다 */
const SORT_TOPICS = 10;

/** 브라우저가 20초를 기다린다. Jev를 기다린 시간(최대 6초)까지 그 안에 끝나야 한다 */
const PICK_TIMEOUT_MS = 6_000;

/** Jev가 답하지 않을 때. 글자로 네 주제를 추리고(맞는 주제가 269개 중 263개에서 이 안에 들었다), 글 쓰는 AI가 하나를 고르기만 한다 */
async function pickWithoutJev(asked: string, choices: ChatRequest["choices"], topics: readonly WikiTopic[], ai: NonNullable<WikiChatTools["ai"]>, fetchFn: typeof fetch): Promise<ChatReply | null> {
  const bySlug = new Map(topics.map((topic) => [topic.slug, topic]));
  const pieces = rankTopicsByText(asked, topics).flatMap(({ slug }) => bySlug.get(slug)?.pieces ?? []);
  const prompt = buildChatPickPrompt(asked, choices, pieces);
  for (const model of buildGeminiModelPlan(ai)) {
    try {
      const pick = readChatPick(await requestGeminiJson(model, ai.apiKey, prompt, CHAT_PICK_JSON_SCHEMA, 0, fetchFn, { timeoutMs: PICK_TIMEOUT_MS, reasoningEffort: "minimal" }), choices.length, pieces.length);
      if (pick?.kind === "urgent") return { kind: "urgent" };
      if (pick?.kind === "none") return { kind: "none", near: [], worried: false };
      const choice = pick?.kind === "choice" ? choices[pick.at] : undefined;
      if (choice) return { kind: "choice", id: choice.id, worried: false };
      const piece = pick?.kind === "piece" ? pieces[pick.at] : undefined;
      if (piece) return { kind: "wiki", written: false, text: FOUND_TEXT, missing: null, pieces: [{ ...piece, quotes: [] }], choice: null, worried: false };
    } catch {
      // 한 번 더 묻는다
    }
  }
  return null;
}

/** 질문 하나에 답한다. AI가 모두 멈췄으면 null */
export async function answerChat(
  { question, choices }: Pick<ChatRequest, "question" | "choices">,
  topics: readonly WikiTopic[],
  tools: WikiChatTools,
  fetchFn: typeof fetch = fetch,
): Promise<ChatReply | null> {
  const startedAt = Date.now();
  const asked = explainShortWords(maskPersonal(question));
  if (soundsUrgent(asked)) return { kind: "urgent" };
  const { jev, ai } = tools;
  const bySlug = new Map(topics.map((topic) => [topic.slug, topic]));
  const likely = jev ? rankTopicsByText(asked, topics, SORT_TOPICS).flatMap(({ slug }) => bySlug.get(slug) ?? []) : [];
  const sorted = jev ? readChatSort(await askJev(buildChatSort(asked, choices, likely, jev.model), jev, fetchFn, SORT_WAITS), choices, likely) : null;
  if (!sorted) return mayBeUrgent(asked) ? { kind: "urgent" } : ai ? pickWithoutJev(asked, choices, topics, ai, fetchFn) : null;
  const { choice, sure, near, urgent, worried } = sorted;
  if (urgent) return { kind: "urgent" };
  const readFirst = choice === null || isCard(choice) || (!sure && isDateOrPage(choice) && (sorted.topics[0]?.p ?? 0) >= TOPIC_SURE);
  if (choice && (!readFirst || sorted.topics.length === 0)) return { kind: "choice", id: choice, worried };

  if (sorted.topics.length > 0) {
    const plan = { topics: sorted.topics, screen: null, screenOnly: false, urgent: false, worried: false, picker: "jev" } as const;
    const found = await answerFromTopics({ asked, plan, judged: true, startedAt }, topics, tools, fetchFn);
    const wiki = { kind: "wiki", text: found.text, missing: found.missing, pieces: found.pieces, choice, worried } as const;
    if (found.status === "answered") return { ...wiki, written: true };
    if (!choice && found.status === "related" && found.pieces.length > 0) return { ...wiki, written: false };
  }
  return choice ? { kind: "choice", id: choice, worried } : { kind: "none", near: [...near], worried };
}
