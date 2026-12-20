import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_PROFILE, parseProfile, type ManagerProfile } from "../src/lib/manager-engine.ts";
import {
  estimateType1,
  langGroupOptions,
  languageResultText,
  type1WindowState,
} from "../src/lib/mirae-jobkki.ts";

const profile = (over: Partial<ManagerProfile>): ManagerProfile => ({ ...DEFAULT_PROFILE, ...over });

test("여러 자격증을 모두 계산하고 서류함 이름과 겹치면 한 번만 센다", () => {
  const result = estimateType1(
    profile({ certs: ["정보처리기사", "컴퓨터활용능력 1급/2급", "없는자격증"] }),
    ["정보처리기사"],
  );
  assert.deepEqual(
    result.certs.map((cert) => [cert.name, cert.grade, cert.amount, cert.points]),
    [
      ["정보처리기사", "A", 300_000, 30],
      ["컴퓨터활용능력 1급/2급", "C", 100_000, 10],
    ],
  );
  assert.deepEqual(result.unlisted, ["없는자격증"]);
  assert.equal(result.certTotal, 400_000);
  assert.equal(result.points, 40);
});

test("어학은 입학년도·계열 그룹으로 표를 골라 금액을 더한다", () => {
  const result = estimateType1(
    profile({
      admissionYear: "2023",
      langGroup: "1",
      langScores: [
        { test: "toeic", score: "960" },
        { test: "jlpt", score: "N1" },
      ],
    }),
  );
  assert.equal(result.langs[0]?.result.status, "ok");
  assert.equal(result.langTotal, 600_000);
  assert.equal(result.langs[1]?.result.status, "manual");
  assert.equal(result.total, 600_000);
  assert.match(languageResultText(result.langs[0]!.result), /A등급.*60만원/);
});

test("입학년도가 없으면 어학 금액을 정하지 않는다", () => {
  const result = estimateType1(profile({ langScores: [{ test: "toeic", score: "990" }] }));
  assert.equal(result.langs[0]?.result.status, "no_table");
  assert.equal(result.langTotal, 0);
  assert.equal(langGroupOptions("2023")?.length, 3);
  assert.equal(langGroupOptions(""), null);
});

test("새 프로필 칸은 잘못된 값을 걸러 읽는다", () => {
  const parsed = parseProfile({
    admissionYear: "23",
    certs: ["정보처리기사", "정보처리기사", " ", 3],
    langScores: [{ test: "toeic", score: "900" }, { test: "", score: "1" }, "x"],
    langGroup: "7",
  });
  assert.equal(parsed.admissionYear, "");
  assert.deepEqual(parsed.certs, ["정보처리기사"]);
  assert.deepEqual(parsed.langScores, [{ test: "toeic", score: "900" }]);
  assert.equal(parsed.langGroup, "");
});

test("신청 기간 상태를 공지 시각으로 판단한다", () => {
  assert.equal(type1WindowState(Date.parse("2026-11-01T00:00:00+09:00")), "before");
  assert.equal(type1WindowState(Date.parse("2026-12-03T12:00:00+09:00")), "open");
  assert.equal(type1WindowState(Date.parse("2026-12-02T12:00:00+09:00")), "before");
  assert.equal(type1WindowState(Date.parse("2026-12-19T12:00:00+09:00")), "closed");
});

test("유형Ⅱ: 포인트로 닿는 등급과 다음 등급까지 남은 점수를 계산한다", async () => {
  const { estimateType2 } = await import("../src/lib/mirae-jobkki.ts");
  const none = estimateType2(profile({}));
  assert.equal(none.points, null);
  assert.equal(none.next?.tier.grade, "C");
  assert.equal(none.next?.need, 300);

  const low = estimateType2(profile({ kguPoints: "240" }));
  assert.equal(low.reached, null);
  assert.equal(low.payout, 0);
  assert.equal(low.next?.need, 60);

  const b = estimateType2(profile({ kguPoints: "430" }));
  assert.equal(b.reached?.grade, "B");
  assert.equal(b.payout, 500_000);
  assert.deepEqual([b.next?.tier.grade, b.next?.need], ["A", 70]);
});

test("유형Ⅱ: 이미 받은 등급이 있으면 차액만, 같거나 낮으면 0원", async () => {
  const { estimateType2 } = await import("../src/lib/mirae-jobkki.ts");
  // 공지 예시: C 30만원 받은 뒤 A 신청 → 40만원
  assert.equal(estimateType2(profile({ kguPoints: "520", type2Received: "C" })).payout, 400_000);
  const same = estimateType2(profile({ kguPoints: "410", type2Received: "B" }));
  assert.equal(same.payout, 0);
  assert.deepEqual([same.next?.tier.grade, same.next?.need], ["A", 90]);
  const top = estimateType2(profile({ kguPoints: "600", type2Received: "A" }));
  assert.equal(top.payout, 0);
  assert.equal(top.next, null);
});

test("KGU+ 포인트와 받은 등급은 걸러 읽는다", () => {
  const parsed = parseProfile({ kguPoints: "4 2 0점", type2Received: "D" });
  assert.equal(parsed.kguPoints, "420");
  assert.equal(parsed.type2Received, "");
});

test("유형Ⅱ 판정: 포인트를 넣으면 '확인하세요' 대신 닿는 등급으로 판단한다", async () => {
  const { evaluateScholarship } = await import("../src/lib/manager-engine.ts");
  const { SCHOLARSHIP_CATALOG } = await import("../src/content/scholarship-catalog.ts");
  const mj2 = SCHOLARSHIP_CATALOG.find((item) => item.id === "mj2");
  assert.ok(mj2);
  const base = { semesters: "7", status: "재학" as const };
  const tones = (over: Partial<ManagerProfile>) =>
    evaluateScholarship(mj2, profile({ ...base, ...over })).checks.map((check) => check.tone);
  assert.ok(tones({}).includes("need"));
  assert.ok(tones({ kguPoints: "250" }).includes("fail"));
  assert.ok(!tones({ kguPoints: "420" }).includes("fail"));
  assert.ok(tones({ kguPoints: "420", type2Received: "B" }).includes("fail"));
  assert.equal(evaluateScholarship(mj2, profile({ ...base, kguPoints: "520", type2Received: "C" })).eligible, true);
});
