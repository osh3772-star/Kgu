import assert from "node:assert/strict";
import { test } from "node:test";

import { findKguDepartment } from "./kgu-departments.ts";
import {
  coreRequirementFor,
  courseKey,
  findMajorGraduation,
  generalEducationFor,
  generalRequiredCoursesFor,
  KGU_CORE_AREAS,
  graduationCreditsFor,
  KGU_GENERAL_EDUCATION,
  KGU_GRAD_CERT_AREAS,
  KGU_MAJOR_GRADUATION,
  officialRequiredCoursesFor,
  resolveCreditRule,
  uncountedGeneralEducation,
} from "./kgu-graduation.ts";

test("모든 졸업요건 학과명은 KGU_DEPARTMENTS에 있고 중복되지 않으며 원문 URL을 가진다", () => {
  const seen = new Set<string>();
  for (const spec of KGU_MAJOR_GRADUATION) {
    assert.equal(seen.has(spec.majorName), false, `중복 학과: ${spec.majorName}`);
    seen.add(spec.majorName);
    const dept = findKguDepartment(spec.majorName);
    assert.ok(dept, `KGU_DEPARTMENTS에 없는 학과: ${spec.majorName}`);
    assert.equal(dept.name, spec.majorName, `정규 학과명 불일치: ${spec.majorName} -> ${dept.name}`);
    assert.match(spec.sourceUrl, /^https?:\/\//, `유효하지 않은 URL: ${spec.majorName}`);
  }
});

test("입학년도별 졸업학점·복수전공·MSC 규칙이 공식 기준과 맞는다", () => {
  assert.equal(graduationCreditsFor("건축학과"), 160);
  assert.equal(graduationCreditsFor("건축학과(5년제)", "2026"), 160);
  assert.equal(graduationCreditsFor("컴퓨터공학전공"), 136);
  assert.equal(graduationCreditsFor("인공지능전공", "2024"), 130);
  assert.equal(graduationCreditsFor("인공지능전공", "2025"), 136);
  assert.equal(graduationCreditsFor("정보통신시스템전공", "2022"), 136);
  assert.equal(graduationCreditsFor("정보통신시스템전공", "2023"), 130);
  assert.equal(graduationCreditsFor("법학과", "2020"), 136);
  assert.equal(graduationCreditsFor("법학과", "2021"), 130);

  assert.equal(resolveCreditRule("산업경영공학과", "2020")?.rule.graduation, 136);
  assert.equal(resolveCreditRule("산업경영공학과", "2020")?.rule.ge, 21);
  assert.equal(resolveCreditRule("산업경영공학과", "2020")?.rule.msc, 24);
  assert.equal(resolveCreditRule("산업경영공학과", "2022")?.rule.ge, 19);
  assert.equal(resolveCreditRule("산업경영공학과", "2022")?.rule.msc, 24);
  assert.equal(resolveCreditRule("산업경영공학과", "2023")?.rule.msc, 24);
  assert.equal(resolveCreditRule("산업경영공학과", "2025")?.rule.msc, 18);

  assert.equal(resolveCreditRule("경영학전공", "2020")?.rule.double, 45);
  assert.equal(resolveCreditRule("경영학전공", "2021")?.rule.double, 42);
  assert.equal(resolveCreditRule("유아교육과", "2025")?.rule.double, 50);

  assert.equal(resolveCreditRule("로봇공학전공"), null);
  assert.equal(graduationCreditsFor("로봇공학전공"), 130);
  assert.equal(findMajorGraduation("로봇공학전공")?.majorRequired, null);

  // 입학년도를 비우면 연도별 변동 학과에 variesByYear 표시
  assert.equal(resolveCreditRule("인공지능전공")?.variesByYear, true);
  assert.equal(resolveCreditRule("인공지능전공", "2025")?.variesByYear, false);

  // 규칙 범위 밖 과거 학번은 matchedYear=null, fallbackToLatest=true로 정직 표시
  const fallback2015 = resolveCreditRule("컴퓨터공학전공", "2015");
  assert.equal(fallback2015?.matchedYear, null);
  assert.equal(fallback2015?.fallbackToLatest, true);
  assert.equal(fallback2015?.variesByYear, true);

  // 2021학번 이하에는 2022 교양표를 오적용하지 않는다
  assert.equal(generalEducationFor("컴퓨터공학전공", "2021"), null);

  // 전공필수 빈 배열 + 학부기초필수 과목명 미확인 메모가 있으면 null(확인 필요)로 돌려준다
  assert.equal(officialRequiredCoursesFor("산업디자인전공"), null);
});

test("2026 교육과정 책자 대조 전공필수·학부필수가 정확히 반영되어 있다", () => {
  const sinsojae = findMajorGraduation("신소재공학전공");
  assert.ok(sinsojae);
  assert.deepEqual(
    sinsojae.majorRequired?.map((item) => item.name),
    ["반도체·배터리종합설계(캡스톤디자인)"],
  );
  assert.equal(sinsojae.facultyRequired?.length, 2);

  const chemEng = findMajorGraduation("화학공학전공");
  assert.ok(chemEng);
  assert.equal(
    chemEng.majorRequired?.find((item) => item.name === "화학공학종합설계")?.credits,
    4,
  );

  const urban = findMajorGraduation("도시·교통공학전공");
  assert.ok(urban);
  assert.equal(urban.majorRequired?.length, 7);
  assert.equal(urban.facultyRequired?.length, 2);
  assert.ok(urban.majorRequired?.some((item) => item.name === "도시부동산개발론"));

  assert.equal(findMajorGraduation("입체조형학과")?.majorRequired?.length, 11);
  assert.deepEqual(findMajorGraduation("서양화전공")?.majorRequired, []);
  assert.deepEqual(findMajorGraduation("산업디자인전공")?.majorRequired, []);
  assert.deepEqual(findMajorGraduation("미술경영전공")?.majorRequired, []);
  assert.deepEqual(findMajorGraduation("서예전공")?.majorRequired, []);
  assert.equal(findMajorGraduation("경호보안학과")?.majorRequired?.length, 5);

  const jp = findMajorGraduation("일어일문전공");
  assert.ok(jp);
  assert.equal(jp.majorRequired?.length, 1);
  assert.equal(jp.facultyRequired?.length, 2);
  assert.ok(jp.assessment?.includes("SJPT 5"));
  assert.ok(jp.assessment?.includes("4학년 1학기"));

  const biz = findMajorGraduation("경영학전공");
  assert.ok(biz);
  assert.equal(biz.majorRequired?.length, 7);
  assert.equal(biz.facultyRequired?.length, 2);

  const sw = findMajorGraduation("사회복지학전공");
  assert.ok(sw);
  assert.equal(sw.majorRequired?.length, 4);
  assert.equal(sw.facultyRequired?.length, 1);

  const bizSchool = findMajorGraduation("경영학부");
  assert.ok(bizSchool);
  assert.equal(bizSchool.majorRequired, null);
  assert.equal(bizSchool.facultyRequired?.length, 2);
  assert.equal(officialRequiredCoursesFor("경영학부")?.length, 2);

  const kor = findMajorGraduation("국어국문학과");
  assert.equal(
    kor?.designatedElectives?.courses.find((item) => item.name === "국어국문학계발전로연구")?.credits,
    1,
  );

  const langCert = KGU_GRAD_CERT_AREAS.find((area) => area.id === "language");
  assert.ok(langCert?.tourismRule?.includes("미확인"));
});

test("교양 A·B·C 그룹 최소학점이 입학년도 구간별로 맞는다", () => {
  assert.deepEqual(
    [KGU_GENERAL_EDUCATION["2022"].A.minCredits, KGU_GENERAL_EDUCATION["2022"].B.minCredits, KGU_GENERAL_EDUCATION["2022"].C.minCredits],
    [34, 34, 19],
  );
  assert.deepEqual(
    [KGU_GENERAL_EDUCATION["2023"].A.minCredits, KGU_GENERAL_EDUCATION["2023"].B.minCredits, KGU_GENERAL_EDUCATION["2023"].C.minCredits],
    [34, 34, 19],
  );
  assert.deepEqual(
    [KGU_GENERAL_EDUCATION["2024"].A.minCredits, KGU_GENERAL_EDUCATION["2024"].B.minCredits, KGU_GENERAL_EDUCATION["2024"].C.minCredits],
    [36, 36, 21],
  );
  assert.deepEqual(
    [KGU_GENERAL_EDUCATION["2025plus"].A.minCredits, KGU_GENERAL_EDUCATION["2025plus"].B.minCredits, KGU_GENERAL_EDUCATION["2025plus"].C.minCredits],
    [36, 36, 21],
  );

  assert.equal(generalEducationFor("국어국문학과", "2023")?.minCredits, 34);
  assert.equal(generalEducationFor("국어국문학과", "2024")?.minCredits, 36);
  assert.equal(generalEducationFor("경영학전공", "2022")?.minCredits, 34);
  assert.equal(generalEducationFor("화학공학전공", "2024")?.minCredits, 21);
  assert.equal(generalEducationFor("자유전공학부", "2025"), null);
});

test("필수교양은 이름을 확인한 과목만 세고, 나머지는 학점으로 남긴다", () => {
  const names = (major: string, year: string) => generalRequiredCoursesFor(major, year).map((course) => course.name);
  assert.deepEqual(names("경영학전공", "2024"), ["진성애인성", "지역문제의창의적해결", "사고와 표현", "대학영어", "소프트웨어기초"]);
  assert.deepEqual(names("컴퓨터공학전공", "2026"), ["진성애인성", "지역문제의창의적해결", "사고와 표현", "대학영어"]);
  assert.deepEqual(names("경영학전공", "2021"), []);
  for (const byGroup of Object.values(KGU_GENERAL_EDUCATION)) {
    for (const spec of Object.values(byGroup)) {
      const left = uncountedGeneralEducation(spec);
      assert.ok(left.length > 0 && left.every((item) => item.credits > 0), spec.label);
      for (const item of spec.required) {
        const named = (item.courses ?? []).reduce((sum, course) => sum + (course.credits ?? 0), 0);
        assert.ok(named <= item.credits, `${spec.label} ${item.name}`);
      }
    }
  }
  assert.deepEqual(uncountedGeneralEducation(KGU_GENERAL_EDUCATION["2025plus"].A), [
    { name: "기초교양(언어·컴퓨팅사고)", credits: 3 },
  ]);
  // 영역이 다른 2022학번 핵심교양은 여전히 셀 수 없다
  assert.deepEqual(uncountedGeneralEducation(KGU_GENERAL_EDUCATION["2022"].C).at(-1), { name: "핵심교양(2영역+)", credits: 6 });
});

test("핵심교양 과목표는 책자처럼 6개 영역 122과목이고, 코드와 이름이 겹치지 않는다", () => {
  assert.deepEqual(
    KGU_CORE_AREAS.map((area) => [area.name, area.courses.length]),
    [
      ["인간의 본성과 공동체의 가치", 18],
      ["사회와 정치·경제적 현실", 20],
      ["역사와 다원적 세계", 22],
      ["과학기술과 현대문명", 20],
      ["심미적 공감과 삶의 토대", 23],
      ["학제적 융합과 분석·추론", 19],
    ],
  );
  const courses = KGU_CORE_AREAS.flatMap((area) => area.courses);
  assert.equal(courses.length, 122);
  for (const course of courses) {
    assert.match(course.code ?? "", /^[A-Z]{2}\d{3}$/, course.name);
    assert.ok(course.name.trim() === course.name && course.name.length > 1, course.name);
  }
  assert.equal(new Set(courses.map((course) => course.code)).size, courses.length);
  const named = generalRequiredCoursesFor("경영학전공", "2024").concat(generalRequiredCoursesFor("국어국문학과", "2024"));
  const keys = [...courses.map((course) => courseKey(course.name)), ...new Set(named.map((course) => courseKey(course.name)))];
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(courses.filter((course) => course.credits !== 3).map((course) => [course.name, course.credits]), [["유라시아공동체의이해", 2]]);
});

test("핵심교양 영역 기준은 6개 영역을 쓰는 학번에만 댄다", () => {
  const rule = (major: string, year: string) => {
    const found = coreRequirementFor(major, year);
    return found && [found.needed, found.credits, found.areas.length];
  };
  for (const year of ["2024", "2025", "2026", ""]) {
    assert.deepEqual(rule("국어국문학과", year), [6, 18, 6], year);
    assert.deepEqual(rule("경영학전공", year), [6, 18, 6], year);
    assert.deepEqual(rule("컴퓨터공학전공", year), [2, 6, 6], year);
  }
  // 2021학번까지는 기준표가 없고, 2022학번은 5개 영역, 2023학번은 필수 영역이 없다
  for (const year of ["2021", "2022", "2023"]) assert.equal(rule("컴퓨터공학전공", year), null, year);
  assert.equal(rule("자유전공학부", "2025"), null);
  // 공학인증 대상자용 과목은 둘 다 실제 핵심교양 과목이고, 같은 영역에 있다
  const accredited = coreRequirementFor("컴퓨터공학전공", "2024")?.accredited ?? [];
  assert.deepEqual(accredited, ["공학윤리", "특허와기술개발"]);
  assert.deepEqual(
    KGU_CORE_AREAS.filter((area) => area.courses.some((course) => accredited.includes(course.name))).map((area) => area.name),
    ["과학기술과 현대문명"],
  );
  assert.deepEqual(coreRequirementFor("경영학전공", "2024")?.accredited, []);
  assert.deepEqual(coreRequirementFor("컴퓨터공학전공", "2026")?.accredited, []);
});
