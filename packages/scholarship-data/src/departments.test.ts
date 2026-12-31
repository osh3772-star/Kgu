import assert from "node:assert/strict";
import { test } from "node:test";

import {
  findKguDepartment,
  inferLangGroupForDepartment,
  KGU_DEPARTMENTS,
  normalizeDeptKey,
  searchKguDepartments,
} from "./kgu-departments.ts";

test("학과명과 별칭 정규화 키는 서로 겹치지 않는다", () => {
  const seen = new Map<string, string>();
  for (const dept of KGU_DEPARTMENTS) {
    for (const label of [dept.name, ...(dept.aliases ?? [])]) {
      const key = normalizeDeptKey(label);
      assert.ok(key.length > 0, `빈 키: ${dept.name}`);
      const prev = seen.get(key);
      assert.equal(prev, undefined, `중복 정규화 키 "${key}": ${prev} vs ${dept.name}`);
      seen.set(key, dept.name);
    }
  }
});

test("주요 학과와 구 학과명 별칭이 정확한 단과대학·계열·캠퍼스로 매핑된다", () => {
  const biz = findKguDepartment("경영학부");
  assert.ok(biz);
  assert.equal(biz.college, "소프트웨어경영대학");
  assert.equal(biz.field, "인문·사회");
  assert.equal(biz.campus, "수원");
  assert.equal(biz.langGroup, "3");

  const cs = findKguDepartment("컴퓨터공학부");
  assert.ok(cs);
  assert.equal(cs.name, "AI컴퓨터공학부");
  assert.equal(cs.college, "소프트웨어경영대학");
  assert.equal(cs.field, "이공·자연");
  assert.equal(cs.langGroup, "3");

  const sec = findKguDepartment("시큐리티매니지먼트학과");
  assert.ok(sec);
  assert.equal(sec.name, "경호보안학과");
  assert.equal(sec.college, "예술체육대학");
  assert.equal(sec.field, "예체능");
  assert.equal(sec.langGroup, "2");

  const hotel = findKguDepartment("호텔경영전공");
  assert.ok(hotel);
  assert.equal(hotel.college, "관광문화대학");
  assert.equal(hotel.campus, "서울");
  assert.equal(hotel.field, "인문·사회");
  assert.equal(hotel.langGroup, "1");

  const acting = findKguDepartment("연기학과");
  assert.ok(acting);
  assert.equal(acting.college, "관광문화대학");
  assert.equal(acting.campus, "서울");
  assert.equal(acting.field, "예체능");
  assert.equal(acting.langGroup, "2");

  assert.equal(findKguDepartment("산업경영정보공학과")?.name, "산업경영공학과");
  assert.equal(findKguDepartment("건축학과(5년제)")?.name, "건축학과");
  assert.equal(findKguDepartment("일어일문학전공")?.name, "일어일문전공");
  assert.equal(findKguDepartment("디자인학부 시각정보디자인전공")?.name, "시각정보디자인전공");

  const robot = findKguDepartment("로봇공학전공");
  assert.ok(robot);
  assert.equal(robot.college, "창의공과대학");
  assert.equal(robot.school, "전자공학부");
  assert.equal(robot.field, "이공·자연");
  assert.equal(robot.campus, "수원");
  assert.equal(robot.langGroup, "2");

  assert.equal(findKguDepartment("없는학과"), null);
});

test("입학년도별 미래잡끼 어학 그룹 추론이 표 순서와 맞는다", () => {
  const biz = findKguDepartment("경영학부");
  const cs = findKguDepartment("AI컴퓨터공학부");
  const intl = findKguDepartment("국제학전공");
  const swBiz = findKguDepartment("소프트웨어경영학부");
  assert.ok(biz && cs && intl && swBiz);

  assert.equal(inferLangGroupForDepartment(biz, "2024"), "3");
  assert.equal(inferLangGroupForDepartment(biz, "2017"), "2");
  assert.equal(inferLangGroupForDepartment(cs, "2024"), "3");
  assert.equal(inferLangGroupForDepartment(cs, "2017"), "3");
  assert.equal(inferLangGroupForDepartment(intl, "2023"), "1");
  assert.equal(inferLangGroupForDepartment(intl, "2024"), "3");
  assert.equal(inferLangGroupForDepartment(intl, "2017"), "1");
  assert.equal(inferLangGroupForDepartment(swBiz, "2017"), null);
  assert.equal(inferLangGroupForDepartment(biz, "2026"), null);
  assert.equal(inferLangGroupForDepartment(biz, ""), null);
});

test("searchKguDepartments는 학과명·단과대학·별칭으로 검색되고 정확 일치를 맨 앞에 둔다", () => {
  assert.equal(searchKguDepartments("").length, KGU_DEPARTMENTS.length);
  const bizHits = searchKguDepartments("경영학부");
  assert.equal(bizHits[0]?.name, "경영학부");
  const bizPartial = searchKguDepartments("경영");
  assert.ok(bizPartial.some((dept) => dept.name === "경영학부"));
  assert.ok(bizPartial.some((dept) => dept.name === "AI컴퓨터공학부"));
  assert.ok(searchKguDepartments("시큐리티").some((dept) => dept.name === "경호보안학과"));
});

test("줄여 부르는 이름으로도 학과를 찾고, 없는 이름에는 아무것도 주지 않는다", () => {
  const first = (query: string): string | undefined => searchKguDepartments(query)[0]?.name;
  assert.equal(first("컴공"), "컴퓨터공학전공");
  assert.match(first("기공") ?? "", /^기계/);
  assert.match(first("산공") ?? "", /^산업/);
  // 그대로 들어 있는 이름이 있으면 줄임말로 보지 않는다
  assert.ok(searchKguDepartments("경영").every((dept) => /경영/.test([dept.name, dept.college, dept.school, ...(dept.aliases ?? [])].join(" "))));
  assert.deepEqual(searchKguDepartments("없는학과"), []);
});
