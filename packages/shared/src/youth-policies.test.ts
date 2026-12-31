import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatYouthPolicyRegionLabel,
  mapZipCodesToRegions,
  normalizeYouthPolicyRaw,
  parseYmdDate,
  parseYouthAgeRange,
  parseYouthApplyPeriod,
  policyRegionScope,
  rankYouthPolicies,
  studentSido,
  YOUTH_CODES,
  YOUTH_POLICY_DETAIL_BASE,
  youthPolicyApiResponseSchema,
  type YouthPolicy,
  type YouthStudentCodes,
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
    "11110,26110,27110,28110,29110,30110,31110,36110,41111,42110,43111,44131,45111,46110,47111,48121,50110",
  );
  assert.equal(nationwide.isNationwide, true);
  assert.deepEqual(nationwide.regions, ["전국"]);
  assert.deepEqual(nationwide.zipCodes, []);

  // 15개 시도만 포함된 경우 전국으로 잘못 뭉개지 않는다
  const partial15 = mapZipCodesToRegions(
    "11110,26110,27110,28110,29110,30110,31110,36110,41111,43111,44131,46110,47111,48121,50110",
  );
  assert.equal(partial15.isNationwide, false);

  // 알 수 없는 지역 코드만 있으면 전국이 아니라 빈 지역·비전국으로 둔다
  const unknownOnly = mapZipCodesToRegions("99999");
  assert.equal(unknownOnly.isNationwide, false);
  assert.deepEqual(unknownOnly.regions, []);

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

test("마감이 가까워도 신청할 수 없는 다른 지역 정책은 내 지역 정책보다 뒤에 둔다", () => {
  const mk = (raw: Record<string, unknown>) => {
    const p = normalizeYouthPolicyRaw(raw, "2026-12-21T00:00:00Z");
    assert.ok(p);
    return p;
  };
  const ulsanSoon = mk({ plcyNo: "U1", plcyNm: "대학생 학자금대출 이자 지원", lclsfNm: "교육", zipCd: "31110", aplyYmd: "20261201 ~ 20261224" });
  const suwonLater = mk({ plcyNo: "S1", plcyNm: "수원 청년 공간", lclsfNm: "참여", zipCd: "41110", aplyYmd: "20261201 ~ 20270601" });
  const order = rankYouthPolicies([ulsanSoon, suwonLater], { region: "경기 수원시", today: "2026-12-21" }).map((item) => item.policy.plcyNo);
  assert.deepEqual(order, ["S1", "U1"]);
});

test("시군구 범위·제목 오매칭·사업기간 D-day·연령 경계·금액 상한을 정확히 처리한다", () => {
  const mk = (raw: Record<string, unknown>) => {
    const p = normalizeYouthPolicyRaw(raw, "2026-12-21T00:00:00Z");
    assert.ok(p);
    return p;
  };
  const seongnam = mk({
    plcyNo: "SN1",
    plcyNm: "성남시 청년 통장",
    lclsfNm: "금융･복지･문화",
    zipCd: "41135",
    aplyYmd: "20261215 ~ 20270110",
  });
  assert.equal(formatYouthPolicyRegionLabel(seongnam), "경기(성남)");
  // 일반 경기 학생에게는 '내 지역'이 붙지 않고 onlyMyRegion에서 제외된다
  const gyeonggiView = rankYouthPolicies([seongnam], { region: "경기", today: "2026-12-21" });
  assert.equal(gyeonggiView[0]?.regionMatched, false);
  assert.equal(gyeonggiView[0]?.matchTags.includes("내 지역"), false);
  assert.equal(
    rankYouthPolicies([seongnam], { region: "경기", onlyMyRegion: true, today: "2026-12-21" }).length,
    0,
  );
  // 다른 지역을 숨겨도 내 시·도의 시·군 정책은 확인 표시를 붙여 남긴다
  const near = rankYouthPolicies([seongnam], { region: "경기", hideOtherRegions: true, today: "2026-12-21" });
  assert.equal(near[0]?.regionTier, 1);
  assert.ok(near[0]?.matchTags.includes("사는 시·군 확인"));
  assert.equal(rankYouthPolicies([seongnam], { region: "부산", hideOtherRegions: true, today: "2026-12-21" }).length, 0);
  // 사는 곳을 모르면 아무것도 숨기지 않는다
  assert.equal(rankYouthPolicies([seongnam], { hideOtherRegions: true, today: "2026-12-21" }).length, 1);
  // 성남 학생에게는 '내 지역'이 붙는다
  assert.equal(
    rankYouthPolicies([seongnam], { region: "성남시", today: "2026-12-21" })[0]?.regionMatched,
    true,
  );

  // 경기 광주시(41610)가 광주광역시 학생에게 제목 부분 일치로 매칭되지 않아야 한다
  const gwangjuGyeonggi = mk({
    plcyNo: "GJ1",
    plcyNm: "광주시 청년지원",
    lclsfNm: "복지",
    zipCd: "41610",
    aplyYmd: "20261215 ~ 20270110",
  });
  assert.equal(
    rankYouthPolicies([gwangjuGyeonggi], { region: "광주광역시", today: "2026-12-21" })[0]?.regionMatched,
    false,
  );

  // 사업기간(business) 종료일은 daysLeft가 null이고 마감 임박(onlyUrgent)에서 빠진다
  const bizOnly = mk({
    plcyNo: "BIZ1",
    plcyNm: "상시 지원 사업",
    lclsfNm: "교육",
    aplyYmd: "",
    bizPrdBgngYmd: "20260101",
    bizPrdEndYmd: "20261225",
  });
  assert.equal(bizOnly.dateSource, "business");
  const bizRanked = rankYouthPolicies([bizOnly], { today: "2026-12-21" });
  assert.equal(bizRanked[0]?.daysLeft, null);
  assert.equal(
    rankYouthPolicies([bizOnly], { onlyUrgent: true, today: "2026-12-21" }).length,
    0,
  );

  // 1991년생(만 34~35세)은 maxAge=34 정책에서 제외되지 않고 '연령 확인' 태그가 붙는다
  const age34 = mk({
    plcyNo: "AGE1",
    plcyNm: "청년 지원",
    lclsfNm: "교육",
    sprtTrgtMinAge: "19",
    sprtTrgtMaxAge: "34",
    aplyYmd: "20261215 ~ 20270110",
  });
  const boundary = rankYouthPolicies([age34], { ageRange: [34, 35], today: "2026-12-21" });
  assert.equal(boundary.length, 1);
  assert.ok(boundary[0]?.matchTags.includes("연령 확인"));

  // 30억 금액은 Postgres integer 상한 초과로 null 처리된다
  const hugeAmt = mk({
    plcyNo: "AMT1",
    plcyNm: "대규모 사업",
    lclsfNm: "교육",
    earnMaxAmt: "3000000000",
  });
  assert.equal(hugeAmt.earnMaxAmt, null);
});

test("전남광주통합특별시(12) 코드를 옛 광주와 전남으로 나눠 읽는다", () => {
  // 코드와 정책 이름은 2026-12-30 운영 자료에서 확인했다(광산구 12330, 목포 12110, 곡성 12720)
  assert.deepEqual(mapZipCodesToRegions("12330").regions, ["광주"]);
  assert.deepEqual(mapZipCodesToRegions("12110").regions, ["전남"]);
  assert.deepEqual(mapZipCodesToRegions("12720").regions, ["전남"]);
  assert.deepEqual(mapZipCodesToRegions("12000").regions, ["광주", "전남"]);

  const policy = (codes: readonly string[]) => {
    const { regions, zipCodes, isNationwide } = mapZipCodesToRegions(codes.join(","));
    return { regions: [...regions], zipCodes: [...zipCodes], isNationwide };
  };
  const gwangju = policy(["12210", "12240", "12270", "12300", "12330"]);
  assert.equal(policyRegionScope(gwangju).scope, "sido");
  assert.equal(formatYouthPolicyRegionLabel(gwangju), "광주");
  // 한 구의 정책은 그 구에 사는지 확인하게 남긴다
  assert.equal(policyRegionScope(policy(["12330"])).scope, "sigungu");
  assert.equal(policyRegionScope(policy(["30110", "30140", "30170", "30200", "30230"])).scope, "sido");
});

test("모든 시·도가 적힌 정책은 전국으로 본다", () => {
  const codes = ["11110", "26110", "27110", "28110", "30110", "31110", "36110", "41111", "51110", "43111", "44131", "52111", "47111", "48121", "50110", "12210", "12110"];
  assert.equal(mapZipCodesToRegions(codes.join(",")).isNationwide, true);
  assert.equal(mapZipCodesToRegions(codes.slice(0, -2).join(",")).isNationwide, false);
});

test("정책을 받아 올 시·도는 사는 곳, 없으면 캠퍼스로 정한다", () => {
  assert.equal(studentSido("전남", "수원"), "전남");
  assert.equal(studentSido("", "수원"), "경기");
  assert.equal(studentSido("경기 수원시", ""), "경기");
  assert.equal(studentSido("", ""), null);
});

test("대학생에게 재직자·석박사·고교생 전용 정책을 보여 주지 않고, 칸이 비었거나 제한이 없으면 남긴다", () => {
  const { school, job, major } = YOUTH_CODES;
  const policy = (title: string, codes: Partial<Pick<YouthPolicy, "schoolCd" | "jobCd" | "majorCd">>): YouthPolicy => {
    const made = normalizeYouthPolicyRaw({ plcyNo: title, plcyNm: title, lclsfNm: "교육", zipCd: "", aplyYmd: "20261215 ~ 20270201", schoolCd: codes.schoolCd ?? "", jobCd: codes.jobCd ?? "", plcyMajorCd: codes.majorCd ?? "" }, "2026-12-31T00:00:00Z");
    assert.ok(made);
    return made;
  };
  const items = [
    policy("칸 없음", {}),
    policy("제한 없음", { schoolCd: school.any, jobCd: job.any, majorCd: major.any }),
    policy("대학 재학", { schoolCd: `${school.college},0049006` }),
    policy("미취업 공학", { jobCd: job.jobless, majorCd: major.engineering }),
    policy("재직자 훈련", { schoolCd: school.any, jobCd: "0013001" }),
    policy("영농", { jobCd: "0013008" }),
    policy("석박사", { schoolCd: "0049008" }),
    policy("특성화고", { schoolCd: "0049002" }),
    policy("예술가", { majorCd: major.arts }),
  ];
  const see = (codes: YouthStudentCodes | null): string[] => rankYouthPolicies(items, { region: "", today: "2026-12-31", codes }).map(({ policy: { title } }) => title).sort();
  const engineer = { schools: [school.college], jobs: [job.jobless], majors: [major.engineering] };
  assert.deepEqual(see(engineer), ["대학 재학", "미취업 공학", "제한 없음", "칸 없음"].sort());
  assert.ok(see({ ...engineer, majors: [] }).includes("예술가"), "전공을 모르면 전공으로 거르지 않는다");
  assert.equal(see(null).length, items.length, "다른 대상도 보기를 누르면 모두 나온다");
});
