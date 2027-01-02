import { z } from "zod";

/**
 * 기룡이 챗봇의 "틀렸어요".
 * 어떤 안내였는지와 고른 까닭만 주고받는다. 질문, 답의 글, 누가 눌렀는지는 어디에도 넣지 않는다.
 */

/** date 날짜·시간 · amount 금액 · off 물은 것과 다름 · other 그 밖 */
export const CHAT_FLAG_REASONS = ["date", "amount", "off", "other"] as const;
export const chatFlagReasonSchema = z.enum(CHAT_FLAG_REASONS);
export type ChatFlagReason = z.infer<typeof chatFlagReasonSchema>;

/** 사이트 자료로 답한 것의 이름(예: day:transfer, card:nat1). DB의 chat_flags_answer_check와 같은 모양이다 */
export const CHAT_ANSWER_ID = /^[a-z]{2,20}(?::[가-힣A-Za-z0-9 _|()·.,+/-]{1,100})?$/;
const answerIdSchema = z.string().regex(CHAT_ANSWER_ID);
const askSchema = z.enum(["when", "amount", "can", "how", "where", "docs", "what"]);

/** 한 답에 붙은 글은 많아야 네 개다 */
const BLOCKS_MAX = 4;

export const chatFlagRequestSchema = z
  .object({
    /** 위키로 답했을 때 근거가 된 조각들 */
    blocks: z.array(z.uuid()).min(1).max(BLOCKS_MAX).optional(),
    /** 사이트 자료로 답했을 때 무엇에 답했는지 */
    answer: answerIdSchema.optional(),
    ask: askSchema.optional(),
    /** AI가 쓴 문장이었는지 */
    written: z.boolean().optional(),
    reason: chatFlagReasonSchema,
  })
  .strict()
  .refine(({ blocks, answer }) => (blocks === undefined) !== (answer === undefined), "무엇이 틀렸는지 하나만 적는다");
export type ChatFlagRequest = z.infer<typeof chatFlagRequestSchema>;

/** 총괄 화면의 한 줄. 같은 안내에 달린 것을 묶는다 */
export const chatFlagItemSchema = z.object({
  /** 조각의 id이거나 답의 이름 */
  target: z.string(),
  kind: z.enum(["block", "answer"]),
  /** 까닭마다 몇 번인지. 많은 것부터 */
  reasons: z.array(z.object({ reason: chatFlagReasonSchema, count: z.number() })),
  count: z.number(),
  /** 그중 AI가 쓴 문장이었던 것 */
  written: z.number(),
  asks: z.array(askSchema),
  lastAt: z.string(),
  block: z
    .object({
      title: z.string(),
      heading: z.string().nullable(),
      body: z.string(),
      status: z.enum(["draft", "verified", "hidden"]),
      sources: z.array(z.object({ title: z.string(), url: z.string().nullable() })),
    })
    .nullable(),
});
export type ChatFlagItem = z.infer<typeof chatFlagItemSchema>;
export const chatFlagListSchema = z.object({ flags: z.array(chatFlagItemSchema) });

/** close 확인했음 · hide 학생에게 숨김 · show 다시 보임. 글이 있는 것만 숨길 수 있다 */
export const chatFlagActionSchema = z
  .object({ target: z.union([z.uuid(), answerIdSchema]), action: z.enum(["close", "hide", "show"]) })
  .strict();
export type ChatFlagAction = z.infer<typeof chatFlagActionSchema>["action"];

/** DB에서 꺼낸 모양 */
export const chatFlagRowsSchema = z.array(
  z.object({
    block_id: z.string().nullable(),
    answer_id: z.string().nullable(),
    ask: askSchema.nullable(),
    reason: chatFlagReasonSchema,
    written: z.boolean(),
    created_at: z.string(),
    wiki_blocks: z
      .object({
        heading: z.string().nullable(),
        body_md: z.string(),
        status: z.enum(["draft", "verified", "hidden"]),
        wiki_docs: z.object({ title: z.string() }),
        wiki_block_sources: z.array(z.object({ ord: z.number(), source_docs: z.object({ title: z.string(), url: z.string().nullable() }) })),
      })
      .nullable(),
  }),
);

/** 같은 안내에 달린 것을 묶고, 많이 눌린 것부터 늘어놓는다 */
export function groupChatFlags(rows: z.infer<typeof chatFlagRowsSchema>): ChatFlagItem[] {
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const target = row.block_id ?? row.answer_id;
    if (target) groups.set(target, [...(groups.get(target) ?? []), row]);
  }
  return [...groups]
    .map(([target, group]): ChatFlagItem => {
      const block = group[0]?.wiki_blocks ?? null;
      const counts = CHAT_FLAG_REASONS.map((reason) => ({ reason, count: group.filter((row) => row.reason === reason).length }));
      return {
        target,
        kind: group[0]?.block_id ? "block" : "answer",
        reasons: counts.filter(({ count }) => count > 0).sort((a, b) => b.count - a.count),
        count: group.length,
        written: group.filter((row) => row.written).length,
        asks: [...new Set(group.flatMap((row) => row.ask ?? []))],
        lastAt: group.reduce((last, row) => (row.created_at > last ? row.created_at : last), ""),
        block: block && {
          title: block.wiki_docs.title,
          heading: block.heading,
          body: block.body_md,
          status: block.status,
          sources: [...block.wiki_block_sources].sort((a, b) => a.ord - b.ord).map(({ source_docs }) => source_docs),
        },
      };
    })
    .sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt));
}
