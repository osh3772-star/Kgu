import assert from "node:assert/strict";
import { test } from "node:test";

import { normalizeYouthPolicyRaw } from "@kgu/shared";

import { youthPolicyToEntryDraft } from "../src/lib/calendar-mine.ts";
import { ageFromBirthYear, ageRangeFromBirthYear, parseProfile } from "../src/lib/manager-engine.ts";
import { fetchYouthPolicies } from "../src/lib/youth-policies-client.ts";

test("birthYear와 ageFromBirthYear는 유효한 출생연도만 나이로 환산한다", () => {
  const now2026 = Date.parse("2026-12-21T02:00:00Z");
  assert.equal(ageFromBirthYear("2004", now2026), 22);
  assert.deepEqual(ageRangeFromBirthYear("2004", now2026), [21, 22]);
  assert.equal(ageFromBirthYear("", now2026), null);
  assert.equal(ageRangeFromBirthYear("", now2026), null);
  assert.equal(ageFromBirthYear("1900", now2026), null);
  assert.equal(parseProfile({ birthYear: "2004" }).birthYear, "2004");
  assert.equal(parseProfile({ birthYear: "9999" }).birthYear, "");
});

test("youthPolicyToEntryDraft는 마감일·메모·고유 ref(yp:)를 정확히 만든다", () => {
  const policy = normalizeYouthPolicyRaw(
    {
      plcyNo: "R202612210001",
      plcyNm: "경기 청년 월세 지원",
      lclsfNm: "주거",
      mclsfNm: "주거비 지원",
      plcySprtCn: "월 20만원 지원",
      sbmsnDcmntCn: "임대차계약서",
      sprtTrgtMinAge: "19",
      sprtTrgtMaxAge: "34",
      zipCd: "41117",
      aplyYmd: "20261215 ~ 20270110",
      aplyUrlAddr: "https://example.go.kr/apply/1",
    },
    "2026-12-21T00:00:00Z",
  );
  assert.ok(policy);

  const draft = youthPolicyToEntryDraft(policy, "2026-12-21");
  assert.equal(draft.ref, "yp:R202612210001");
  assert.equal(draft.date, "2027-01-10");
  assert.equal(draft.title, "경기 청년 월세 지원 마감");
  assert.equal(draft.url, "https://example.go.kr/apply/1");
  assert.ok(draft.memo.includes("주거"));
  assert.ok(draft.memo.includes("월 20만원 지원"));
  assert.ok(draft.memo.includes("임대차계약서"));

  // 사업기간만 있는 정책은 캘린더 제목에 '마감'을 붙이지 않는다
  const bizPolicy = normalizeYouthPolicyRaw(
    {
      plcyNo: "R202612210002",
      plcyNm: "경기 청년 역량강화",
      lclsfNm: "교육",
      aplyYmd: "",
      bizPrdBgngYmd: "20260101",
      bizPrdEndYmd: "20261225",
    },
    "2026-12-21T00:00:00Z",
  );
  assert.ok(bizPolicy);
  const bizDraft = youthPolicyToEntryDraft(bizPolicy, "2026-12-21");
  assert.equal(bizDraft.title, "경기 청년 역량강화 (사업기간 참고)");
  assert.ok(!bizDraft.title.includes("마감"));
});

test("fetchYouthPolicies는 정상 응답을 검증하고 잘못된 응답이나 오류에는 null을 돌려준다", async () => {
  const okFetch = (async () =>
    new Response(
      JSON.stringify({
        items: [
          {
            plcyNo: "R1",
            title: "테스트 정책",
            lclsfNm: "교육",
            mclsfNm: "장학",
            keywords: ["장학"],
            summary: "설명",
            support: "100만원",
            minAge: 19,
            maxAge: 34,
            ageLimited: true,
            schoolCd: null,
            majorCd: null,
            jobCd: null,
            earnCndSeCd: null,
            earnMinAmt: null,
            earnMaxAmt: null,
            extraQual: "",
            regions: ["전국"],
            zipCodes: [],
            isNationwide: true,
            applyPeriodRaw: "20261215 ~ 20270110",
            startDate: "2026-12-15",
            endDate: "2027-01-10",
            dateSource: "apply",
            applyMethod: "온라인",
            documents: "",
            sourceUrl: "https://www.youthcenter.go.kr/youthPolicy/ythPlcyTotalSearch/ythPlcyDetail/R1",
            refUrl: null,
            syncedAt: "2026-12-21T00:00:00Z",
          },
        ],
        count: 1,
        syncedAt: "2026-12-21T00:00:00Z",
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as unknown as typeof fetch;

  const ok = await fetchYouthPolicies("https://api.example.test", "경기", okFetch);
  assert.ok(ok);
  assert.equal(ok.count, 1);
  assert.equal(ok.items[0]?.plcyNo, "R1");

  const badFetch = (async () => new Response("err", { status: 500 })) as unknown as typeof fetch;
  assert.equal(await fetchYouthPolicies("https://api.example.test", null, badFetch), null);
  assert.equal(await fetchYouthPolicies("", null, okFetch), null);
});
