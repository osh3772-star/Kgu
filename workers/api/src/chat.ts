import {
  buildChatCopyPrompt,
  buildChatPickPrompt,
  buildChatSort,
  CHAT_COPY_JSON_SCHEMA,
  CHAT_PICK_JSON_SCHEMA,
  chatArticles,
  explainShortWords,
  maskPersonal,
  mayBeUrgent,
  rankTopicsByText,
  readChatCopy,
  readChatPick,
  readChatSort,
  soundsUrgent,
  type ChatReply,
  type ChatRequest,
  type WikiTopic,
} from "@kgu/shared";

import { buildGeminiModelPlan, requestGeminiJson, type GeminiConfig } from "./gemini.ts";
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

/** 줄을 찾을 안내 글 수. 글자로 견준 순서라 맞는 글이 앞에 없을 때도 있어 고를 때보다 넉넉히 보인다 */
const COPY_ARTICLES = 6;
const PICK_ARTICLES = 4;

const CLOSE_TEXT = "딱 맞는 답인지 확실하지 않아서, 가장 가까운 글을 보여 드려요.";
/** AI가 모두 멈췄을 때. 글자로 견줘 하나가 뚜렷하게 앞서면 그 글을 보여 준다. 질문 403개로 재니 이 선을 넘은 194개 중 엉뚱한 글은 2개였다 */
const CLOSE_MIN = 0.1;
const CLOSE_LEAD = 1.6;

/** 안 되면 한 번 더 묻는다. 끝내 쓸 답을 못 받으면 null */
async function askSolar<T>(ai: GeminiConfig, prompt: string, schema: unknown, read: (raw: unknown) => T | null, fetchFn: typeof fetch): Promise<T | null> {
  for (const model of buildGeminiModelPlan(ai)) {
    try {
      const answer = read(await requestGeminiJson(model, ai.apiKey, prompt, schema, 0, fetchFn, { timeoutMs: PICK_TIMEOUT_MS, reasoningEffort: "minimal" }));
      if (answer !== null) return answer;
    } catch {
      // 한 번 더 묻는다
    }
  }
  return null;
}

/**
 * 판정 AI가 답하지 않을 때. 글자로 안내 글을 추리고, 글 쓰는 AI에게 두 가지를 동시에 묻는다: 무엇으로 답할지와, 답이 적힌 줄.
 * 기능(날짜, 내 장학금)으로 답할 것이면 줄은 기다리지 않는다.
 */
async function pickWithoutJev(asked: string, choices: ChatRequest["choices"], topics: readonly WikiTopic[], ai: GeminiConfig, fetchFn: typeof fetch): Promise<ChatReply | null> {
  const bySlug = new Map(topics.map((topic) => [topic.slug, topic]));
  const ranked = rankTopicsByText(asked, topics, COPY_ARTICLES);
  const articles = chatArticles(asked, ranked.flatMap(({ slug }) => bySlug.get(slug) ?? []));
  const pieces = articles.slice(0, PICK_ARTICLES).flatMap((topic) => topic.pieces);
  const copying = articles.length > 0 ? askSolar(ai, buildChatCopyPrompt(asked, articles), CHAT_COPY_JSON_SCHEMA, (raw) => readChatCopy(raw, asked, articles), fetchFn) : Promise.resolve(null);
  const pick = await askSolar(ai, buildChatPickPrompt(asked, choices, pieces), CHAT_PICK_JSON_SCHEMA, (raw) => readChatPick(raw, choices.length, pieces.length), fetchFn);
  if (pick?.kind === "urgent") return { kind: "urgent" };
  if (pick?.kind === "none") return { kind: "none", near: [], worried: false };
  const choice = pick?.kind === "choice" ? choices[pick.at] : undefined;
  if (choice) return { kind: "choice", id: choice.id, worried: false };

  const wiki = { kind: "wiki", written: false, missing: null, choice: null, worried: false } as const;
  const copied = await copying;
  if (copied && copied.length > 0) return { ...wiki, text: FOUND_TEXT, pieces: copied.map(({ piece, lines }) => ({ ...piece, quotes: [], lines: [...lines] })) };
  const [best, second] = ranked;
  const clear = best && best.p >= CLOSE_MIN && best.p >= CLOSE_LEAD * (second?.p ?? 0) ? articles.find(({ slug }) => slug === best.slug)?.pieces[0] : undefined;
  const close = pick?.kind === "piece" ? pieces[pick.at] : clear;
  return close ? { ...wiki, text: CLOSE_TEXT, pieces: [{ ...close, quotes: [] }] } : null;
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
