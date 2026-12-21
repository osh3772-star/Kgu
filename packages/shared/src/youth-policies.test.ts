import assert from "node:assert/strict";
import { test } from "node:test";

import {
  mapZipCodesToRegions,
  normalizeYouthPolicyRaw,
  parseYmdDate,
  parseYouthAgeRange,
  parseYouthApplyPeriod,
  rankYouthPolicies,
  YOUTH_POLICY_DETAIL_BASE,
  youthPolicyApiResponseSchema,
} from "./youth-policies.ts";

test("parseYmdDate는 유효한 달력 날짜만 YYYY-MM-DD로 정규화한다", () => {
  assert.equal(parseYmdDate("20260119"), "2026-01-19");
  assert.equal(parseYmdDate("2026.02.09"), "2026-02-09");
  assert.equal(parseYmdDate("2026-12-31"), "2026-12-31");
  assert.equal(parseYmdDate("20260230"), null);
  assert.equal(parseYmdDate("상시"), null);
  assert.equal(parseYmdDate(""), null);
});

test("parseYouthApplyPeriod는 aplyYmd를 ~로 파싱하고 비면 사업기간으로 대체한다", () => {
  assert.deepEqual(
    parseYouthApplyPeriod("20260119 ~ 20260209", "20260101", "20261231"),
    { startDate: "2026-01-19", endDate: "2026-02-09", dateSource: "apply" },
  );
  assert.deepEqual(
    parseYouthApplyPeriod("", "20260101", "20261231"),
    { startDate: "2026-01-01", endDate: "2026-12-31", dateSource: "business" },
  );
  assert.deepEqual(
    parseYouthApplyPeriod("상시모집", "", ""),
    { startDate: null, endDate: null, dateSource: "none" },
  );
  // 복수 구간이면 가장 늦은 유효 마감 구간을 선택한다
  assert.deepEqual(
    parseYouthApplyPeriod("20260101 ~ 20260115\n20261220 ~ 20270110", "", ""),
    { startDate: "2026-12-20", endDate: "2027-01-10", dateSource: "apply" },
  );
});

test("parseYouthAgeRange는 sprtTrgtAgeLmtYn=N이어도 min/max 나이를 함께 검증한다", () => {
  assert.deepEqual(parseYouthAgeRange("19", "34", "N"), {
    minAge: 19,
    maxAge: 34,
    ageLimited: true,
  });
  assert.deepEqual(parseYouthAgeRange("0", "0", "N"), {
    minAge: null,
    maxAge: null,
    ageLimited: false,
  });
  assert.deepEqual(parseYouthAgeRange(34, 19, "Y"), {
    minAge: 19,
    maxAge: 34,
    ageLimited: true,
  });
});

test("mapZipCodesToRegions는 경기·수원과 전국 코드를 정확히 정규화한다", () => {
  const suwon = mapZipCodesToRegions("41111,41117");
  assert.equal(suwon.isNationwide, false);
  assert.deepEqual(suwon.regions, ["경기", "수원"]);

  const nationwide = mapZipCodesToRegions(
    "11110,26110,27110,28110,29110,30110,31110,36110,41111,43111,44131,46110,47111,48121,50110",
  );
  assert.equal(nationwide.isNationwide, true);
  assert.deepEqual(nationwide.regions, ["전국"]);
  assert.deepEqual(nationwide.zipCodes, []);

  const empty = mapZipCodesToRegions("");
  assert.equal(empty.isNationwide, true);
});

test("youthPolicyApiResponseSchema는 pagging 철자와 목록을 검증하고 normalizeYouthPolicyRaw가 원문 URL을 보장한다", () => {
  const apiRes = youthPolicyApiResponseSchema.safeParse({
    result: {
      pagging: { totCount: "4012", pageNum: 1, pageSize: 100 },
      youthPolicyList: [
        {
          plcyNo: "R202601010001",
          plcyNm: "수원시 청년 월세 지원",
          lclsfNm: "주거",
          mclsfNm: "주거비 지원",
          plcyKywdNm: "월세,주거비,대학생",
          plcyExplnCn: "수원시 거주 청년의 월세를 지원해요.",
          plcySprtCn: "월 20만원 최대 12개월",
          sprtTrgtMinAge: "19",
          sprtTrgtMaxAge: "34",
          sprtTrgtAgeLmtYn: "N",
          zipCd: "41117",
          aplyYmd: "20261215 ~ 20270110",
          aplyUrlAddr: "",
          refUrlAddr1: "",
        },
      ],
    },
  });
  assert.equal(apiRes.success, true);
  if (!apiRes.success) return;
  assert.equal(apiRes.data.result.pagging.totCount, 4012);

  const normalized = normalizeYouthPolicyRaw(apiRes.data.result.youthPolicyList[0], "2026-12-21T01:00:00Z");
  assert.ok(normalized);
  assert.equal(normalized.plcyNo, "R202601010001");
  assert.equal(normalized.startDate, "2026-12-15");
  assert.equal(normalized.endDate, "2027-01-10");
  assert.equal(normalized.minAge, 19);
  assert.equal(normalized.maxAge, 34);
  assert.equal(normalized.ageLimited, true);
  assert.deepEqual(normalized.regions, ["경기", "수원"]);
  assert.equal(normalized.sourceUrl, `${YOUTH_POLICY_DETAIL_BASE}R202601010001`);
});

test("rankYouthPolicies는 만료 정책을 빼고 내 지역·마감 임박 순으로 추천한다", () => {
  const mk = (raw: Record<string, unknown>) => {
    const p = normalizeYouthPolicyRaw(raw, "2026-12-21T00:00:00Z");
    assert.ok(p);
    return p;
  };
  const expired = mk({
    plcyNo: "P1",
    plcyNm: "마감된 정책",
    lclsfNm: "교육",
    aplyYmd: "20261101 ~ 20261201",
  });
  const suwonSoon = mk({
    plcyNo: "P2",
    plcyNm: "수원 대학생 장학금",
    lclsfNm: "교육",
    zipCd: "41117",
    aplyYmd: "20261215 ~ 20261225",
  });
  const busanLater = mk({
    plcyNo: "P3",
    plcyNm: "부산 청년 활동비",
    lclsfNm: "참여권리",
    zipCd: "26110",
    aplyYmd: "20261215 ~ 20270301",
  });
  const national = mk({
    plcyNo: "P4",
    plcyNm: "청년 월세 특별지원",
    lclsfNm: "주거",
    zipCd: "",
    sprtTrgtMinAge: "19",
    sprtTrgtMaxAge: "34",
    sprtTrgtAgeLmtYn: "N",
    aplyYmd: "20261215 ~ 20270201",
  });

  const ranked = rankYouthPolicies([expired, busanLater, national, suwonSoon], {
    region: "경기 수원시",
    age: 22,
    today: "2026-12-21",
  });
  assert.deepEqual(
    ranked.map((r) => r.policy.plcyNo),
    ["P2", "P4", "P3"],
  );
  assert.ok(ranked[0]?.matchTags.includes("내 지역"));

  const onlyMine = rankYouthPolicies([expired, busanLater, national, suwonSoon], {
    region: "경기 수원시",
    onlyMyRegion: true,
    today: "2026-12-21",
  });
  assert.deepEqual(
    onlyMine.map((r) => r.policy.plcyNo),
    ["P2", "P4"],
  );

  // 연령 초과 시 sprtTrgtAgeLmtYn=N이어도 maxAge로 걸러진다
  const tooOld = rankYouthPolicies([national], { age: 40, today: "2026-12-21" });
  assert.equal(tooOld.length, 0);

  // 실 온통청년 API 라벨('금융･복지･문화', '참여･기반', 중복 쉼표)도 정확히 정규화·필터링된다
  const liveFinance = mk({
    plcyNo: "P5",
    plcyNm: "청년 금융 지원",
    lclsfNm: "금융･복지･문화",
    aplyYmd: "20261215 ~ 20270201",
  });
  const livePart = mk({
    plcyNo: "P6",
    plcyNm: "청년 참여 포인트",
    lclsfNm: "참여･기반,참여･기반",
    aplyYmd: "20261215 ~ 20270201",
  });
  assert.equal(livePart.lclsfNm, "참여･기반");
  assert.equal(
    rankYouthPolicies([liveFinance, livePart], { category: "금융·복지", today: "2026-12-21" }).length,
    1,
  );
  assert.equal(
    rankYouthPolicies([liveFinance, livePart], { category: "참여", today: "2026-12-21" }).length,
    1,
  );
});
