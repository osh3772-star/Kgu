import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { shareLinkOf } from "../src/lib/share-link.ts";

const NOW = Date.parse("2026-12-31T12:00:00+09:00");
const nat1 = SCHOLARSHIP_CATALOG.find((item) => item.id === "nat1")!;

test("친구에게 보내는 글에는 이름과 마감만 있고, 주소는 그 장학금을 바로 연다", () => {
  const link = shareLinkOf(nat1, NOW);
  assert.equal(link?.text, `${link?.title}\n1월 7일 18시까지`);
  assert.equal(new URL(link?.url ?? "").searchParams.get("open"), "nat1");
  // 공고 번호에 어떤 글자가 있어도 그대로 돌아온다
  assert.equal(new URL(shareLinkOf({ ...nat1, id: "sched:a b&c=1#2" }, NOW)?.url ?? "").searchParams.get("open"), "sched:a b&c=1#2");
  assert.equal(shareLinkOf(nat1, Date.parse("2027-01-07T18:01:00+09:00"))?.text, link?.title, "끝난 마감일은 적지 않는다");
  assert.equal(shareLinkOf({ ...nat1, custom: true }, NOW), null, "직접 추가한 것은 친구 화면에 없다");
});
