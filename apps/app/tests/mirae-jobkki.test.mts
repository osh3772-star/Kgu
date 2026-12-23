import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { CERTIFICATE_NAMES, findCertificate, suggestCertificates } from "../src/lib/certificates.ts";
import {
  DEFAULT_PROFILE,
  evaluateScholarship,
  isReceivedActive,
  parseProfile,
  receivedKey,
  withAdmissionYear,
  withMajor,
  type ManagerProfile,
} from "../src/lib/manager-engine.ts";
import {
  estimateType1,
  estimateType2,
  langGroupOptions,
  languageResultText,
  type1Check,
  type1WindowState,
  withType1Received,
} from "../src/lib/mirae-jobkki.ts";
import { miraeJobkkiCertificates } from "../../../packages/scholarship-data/src/mirae-jobkki-certificates.ts";

const profile = (over: Partial<ManagerProfile>): ManagerProfile => ({ ...DEFAULT_PROFILE, ...over });

test("여러 자격증을 모두 계산하고 서류함 이름과 겹치면 한 번만 센다", () => {
  const result = estimateType1(
    profile({ hasCert: true, certs: ["정보처리기사", "컴퓨터활용능력 1급/2급", "없는자격증"] }),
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
      hasLang: true,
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
  const result = estimateType1(profile({ hasLang: true, langScores: [{ test: "toeic", score: "990" }] }));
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

test("학생이 평소 쓰는 자격증 이름을 목록표에서 찾는다", () => {
  // 목록표는 "전산세무 1급/2급"처럼 묶어 적는다. 2026-12-23까지 아래 이름이 모두 "목록표에 없음 · 0원"이었다
  const cases: Record<string, readonly [string, string]> = {
    "전산세무 2급": ["전산세무 2급", "C"],
    전산회계1급: ["전산회계 1급", "C"],
    "컴활 1급": ["컴퓨터활용능력 1급", "C"],
    "한능검 1급": ["한국사능력검정시험 1급", "A"],
    "한국사 2급": ["한국사능력검정시험 2급", "B"],
    "TAT 2급": ["AT자격시험 TAT 2급", "C"],
    adsp: ["ADsP(데이터분석준전문가)", "C"],
    AICPA: ["AICPA(미국공인회계사)", "A"],
    "생활스포츠지도사 2급": ["생활스포츠지도사 2급", "A"],
    "직업상담사 2급": ["직업상담사 2급", "B"],
    정처기: ["정보처리기사", "A"],
  };
  for (const [typed, [label, grade]] of Object.entries(cases)) {
    const hit = findCertificate(typed);
    assert.deepEqual([hit?.label, hit?.grade], [label, grade], typed);
  }
  // 조건이 붙은 칸은 조건을 같이 알려 준다
  assert.match(findCertificate("웹디자인기능사")?.condition ?? "", /관련학과/);
});

test("급수를 모르거나 목록표에 없는 급수는 맞다고 하지 않고 고를 이름을 알려 준다", () => {
  for (const [typed, choices] of [
    ["전산세무", ["전산세무 1급", "전산세무 2급"]],
    ["컴활", ["컴퓨터활용능력 1급", "컴퓨터활용능력 2급"]],
    ["네트워크관리사 1급", ["네트워크관리사 2급"]],
    ["KBS한국어능력시험 2급", ["KBS한국어능력시험 1급", "KBS한국어능력시험 2+급"]],
  ] as const) {
    assert.equal(findCertificate(typed), null, typed);
    assert.deepEqual(suggestCertificates(typed), choices, typed);
  }
  assert.equal(findCertificate("운전면허"), null);
  assert.deepEqual(suggestCertificates("운전면허"), []);
  assert.deepEqual(suggestCertificates("정보처리기사"), []);
});

test("목록표의 모든 자격증과 입력칸 추천 이름이 자기 등급으로 찾아진다", () => {
  for (const entry of miraeJobkkiCertificates.entries) assert.equal(findCertificate(entry.name)?.grade, entry.grade, entry.name);
  for (const name of CERTIFICATE_NAMES) assert.equal(findCertificate(name)?.label, name, name);
});

const mirae = (id: "mj1" | "mj2") => {
  const found = SCHOLARSHIP_CATALOG.find((item) => item.id === id);
  assert.ok(found);
  return found;
};

test("유형Ⅰ 판정은 금액 계산과 같은 표를 본다", () => {
  const cert = (over: Partial<ManagerProfile>) => type1Check(profile({ admissionYear: "2024", langGroup: "3", ...over }));
  assert.deepEqual(cert({ hasCert: true, certs: ["전산세무 2급"] }), { tone: "pass", text: "전산세무 2급 10만원" });
  assert.equal(cert({ hasLang: true, langScores: [{ test: "toeic", score: "820" }] }).tone, "pass");
  // 전에는 운전면허도 토익 500도 "조건은 맞아요"였다
  assert.equal(cert({ hasCert: true, certs: ["운전면허"] }).tone, "fail");
  assert.equal(cert({ hasLang: true, langScores: [{ test: "toeic", score: "500" }] }).tone, "fail");
  // 이름이나 표를 모르면 확인으로 남긴다
  assert.equal(cert({ hasCert: true }).tone, "need");
  assert.equal(cert({ hasLang: true, langScores: [{ test: "jlpt", score: "N1" }] }).tone, "need");
  // "자격증이 있어요"를 끄면 적어 둔 이름도 세지 않는다
  assert.equal(cert({ hasCert: false, certs: ["정보처리기사"] }).tone, "fail");
  const listed = evaluateScholarship(mirae("mj1"), profile({ hasCert: true, certs: ["운전면허"] }));
  assert.deepEqual([listed.eligible, listed.preparable], [false, true]);
});

test("자격증으로 받을 포인트가 유형Ⅱ 다음 등급까지 이어진다", () => {
  const mine = estimateType2(profile({ kguPoints: "290", hasCert: true, certs: ["공인회계사"] }));
  assert.deepEqual([mine.next?.need, mine.certPoints, mine.withCerts?.grade], [10, 30, "C"]);
  assert.equal(estimateType2(profile({ kguPoints: "240", hasCert: true, certs: ["공인회계사"] })).withCerts, null);
  assert.equal(estimateType2(profile({ hasCert: true, certs: ["공인회계사"] })).withCerts, null);
  const checks = evaluateScholarship(mirae("mj2"), profile({ semesters: "7", kguPoints: "290", hasCert: true, certs: ["공인회계사"] })).checks;
  assert.ok(checks.some((check) => /C등급\(300점\)까지 10점 남았어요/.test(check.text)));
  assert.ok(checks.some((check) => check.tone === "info" && /30점을 더 신청할 수 있어요\. 받으면 C등급/.test(check.text)));
});

test("미래잡끼는 학기마다 다시 신청하므로 이미 받았어요를 눌러도 다음 학기에 다시 나온다", () => {
  const now = Date.parse("2026-12-23T12:00:00+09:00");
  for (const id of ["mj1", "mj2"] as const) {
    const key = receivedKey(mirae(id), now);
    assert.equal(isReceivedActive(mirae(id), [key], now), true);
    assert.equal(isReceivedActive(mirae(id), [key], Date.parse("2027-05-20T12:00:00+09:00")), false);
  }
});

test("학과와 학번을 어느 화면에서 넣어도 어학 그룹·캠퍼스·계열이 같이 채워진다", () => {
  const started = { ...DEFAULT_PROFILE, ...withAdmissionYear(DEFAULT_PROFILE, "2024") };
  const mine: ManagerProfile = { ...started, ...withMajor(started, "회계세무학전공") };
  assert.deepEqual([mine.college, mine.field, mine.campus, mine.langGroup], ["소프트웨어경영대학", "인문·사회", "수원", "3"]);
  // 토익만 넣으면 바로 금액이 나온다. 전에는 "어학 계열 그룹을 골라 주세요"였다
  assert.equal(estimateType1({ ...mine, hasLang: true, langScores: [{ test: "toeic", score: "820" }] }).langs[0]?.result.status, "ok");
  // 저장해 둔 값에 그룹이 비어 있어도 읽을 때 채운다
  assert.equal(parseProfile({ major: "회계세무학전공", admissionYear: "2024" }).langGroup, "3");
  // 학과를 바꾸면 저절로 들어간 값도 바뀌고, 학생이 고친 캠퍼스는 둔다
  const hotel = { ...mine, ...withMajor(mine, "호텔경영전공") };
  assert.equal(hotel.campus, "서울");
  assert.equal({ ...hotel, campus: "수원" as const, ...withMajor({ ...hotel, campus: "수원" }, "외식·조리전공") }.campus, "수원");
  // 목록에 없는 이름이면 전 학과의 계열을 남기지 않는다
  assert.equal(withMajor(mine, "없는 전공").field, "");
});

test("이름만 저장된 예전 값은 있어요로 읽고, 학생이 끈 것은 그대로 둔다", () => {
  assert.equal(parseProfile({ certs: ["정보처리기사"] }).hasCert, true);
  assert.equal(parseProfile({ certs: ["정보처리기사"], hasCert: false }).hasCert, false);
  assert.equal(parseProfile({}).hasCert, false);
});

test("이미 받은 자격증·어학은 다시 세지 않고, 새로 딴 것과 차액만 센다(공지 38402)", () => {
  const before: ManagerProfile = {
    ...DEFAULT_PROFILE,
    ...withMajor(DEFAULT_PROFILE, "컴퓨터공학전공"),
    admissionYear: "2024",
    langGroup: "3",
    hasCert: true,
    certs: ["정보처리기사", "한국사능력검정시험 2급"],
    hasLang: true,
    langScores: [{ test: "toeic", score: "820" }],
  };
  assert.equal(estimateType1(before).total, 700_000);

  const after = withType1Received(before, true);
  assert.equal(estimateType1(after).total, 0);
  const check = type1Check(after);
  assert.equal(check.tone, "fail");
  assert.match(check.text, /이미 받았어요/);

  // 새로 딴 SQLD는 전액, 한국사 1급은 2급과의 차액만
  const more = { ...after, certs: [...after.certs, "SQLD", "한국사능력검정시험 1급"] };
  assert.deepEqual(
    estimateType1(more).certs.filter((cert) => cert.pay > 0).map((cert) => [cert.label, cert.pay]),
    [
      ["SQLD", 300_000],
      ["한국사능력검정시험 1급", 100_000],
    ],
  );
  assert.equal(type1Check(more).tone, "pass");

  // 저장했다 다시 읽어도 남고, 되돌리면 처음 금액으로 돌아온다
  assert.deepEqual(parseProfile(JSON.parse(JSON.stringify(after))).type1Used, after.type1Used);
  assert.equal(estimateType1(withType1Received(after, false)).total, 700_000);
});

test("같은 자격증을 급수별로, 같은 시험을 점수별로 둘 다 넣으면 높은 것만 센다", () => {
  const profile: ManagerProfile = {
    ...DEFAULT_PROFILE,
    admissionYear: "2024",
    langGroup: "3",
    hasCert: true,
    certs: ["전산회계운용사 2급", "전산회계운용사 1급"],
    hasLang: true,
    langScores: [
      { test: "toeic", score: "760" },
      { test: "toeic", score: "820" },
    ],
  };
  const { certTotal, langTotal } = estimateType1(profile);
  assert.equal(certTotal, 300_000);
  assert.equal(langTotal, 200_000);
});
