import assert from "node:assert/strict";
import { test } from "node:test";

import { chatFlagRequestSchema, chatFlagRowsSchema, groupChatFlags } from "./chat-flag.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("무엇이 틀렸는지와 까닭만 받는다. 질문이나 글을 끼워 넣으면 받지 않는다", () => {
  const ok = (input: unknown) => chatFlagRequestSchema.safeParse(input).success;
  assert.ok(ok({ blocks: [A, B], written: true, reason: "date" }));
  assert.ok(ok({ answer: "day:transfer", ask: "when", reason: "date" }));
  assert.ok(ok({ answer: "cert:컴퓨터활용능력 1급|컴퓨터활용능력 2급", reason: "amount" }));
  for (const wrong of [
    { reason: "date" },
    { blocks: [A], answer: "credits", reason: "date" },
    { blocks: [], reason: "date" },
    { blocks: [A, A, A, A, A], reason: "date" },
    { blocks: ["아무거나"], reason: "date" },
    { answer: "credits", reason: "이 답 때문에 신청을 놓쳤어요" },
    { answer: "제 학번은 202012345인데요", reason: "other" },
    { answer: "credits", reason: "other", question: "나 기초수급자인데" },
  ]) {
    assert.ok(!ok(wrong), JSON.stringify(wrong));
  }
});

test("같은 안내에 달린 것을 묶고, 많이 눌린 것과 까닭부터 보여 준다", () => {
  const block = (id: string, heading: string | null) => ({
    block_id: id,
    answer_id: null,
    ask: null,
    wiki_blocks: {
      heading,
      body_md: "글",
      status: "verified" as const,
      wiki_docs: { title: "기숙사 생활" },
      wiki_block_sources: [
        { ord: 2, source_docs: { title: "둘째", url: null } },
        { ord: 1, source_docs: { title: "첫째", url: "https://dorm.example/a" } },
      ],
    },
  });
  const answer = { block_id: null, answer_id: "day:transfer", wiki_blocks: null, written: false };
  const rows = chatFlagRowsSchema.parse([
    { ...answer, ask: "when", reason: "date", created_at: "2027-01-02T09:00:00Z" },
    { ...block(A, "빨래"), reason: "amount", written: true, created_at: "2027-01-02T05:00:00Z" },
    { ...block(A, "빨래"), reason: "date", written: true, created_at: "2027-01-02T07:00:00Z" },
    { ...block(A, "빨래"), reason: "date", written: false, created_at: "2027-01-02T06:00:00Z" },
    { ...block(B, null), reason: "off", written: false, created_at: "2027-01-02T08:00:00Z" },
  ]);
  const flags = groupChatFlags(rows);
  assert.deepEqual(flags.map(({ target, count }) => [target, count]), [[A, 3], ["day:transfer", 1], [B, 1]]);
  const [first, second] = flags;
  assert.deepEqual(first?.reasons, [{ reason: "date", count: 2 }, { reason: "amount", count: 1 }]);
  assert.deepEqual([first?.kind, first?.written, first?.lastAt, first?.block?.sources.map((one) => one.title)], ["block", 2, "2027-01-02T07:00:00Z", ["첫째", "둘째"]]);
  assert.deepEqual([second?.kind, second?.asks, second?.block], ["answer", ["when"], null]);
});
