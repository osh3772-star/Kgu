import assert from "node:assert/strict";
import { test } from "node:test";

import { KGU_DEPARTMENTS } from "../../../packages/scholarship-data/src/kgu-departments.ts";
import { JEV_MAJOR_ROLES } from "../../../packages/shared/src/major-roles.jev.ts";
import { JEV_TRUST, rolesFromMajor } from "../../../packages/shared/src/major-roles.ts";
import { roleOptionsFor } from "../src/content/job-catalog.ts";

test("경기대 학과는 자유전공을 빼고 모두 가까운 직무가 있다", () => {
  const missing = KGU_DEPARTMENTS.filter((dept) => !dept.name.startsWith("자유전공")).filter(
    (dept) => rolesFromMajor(dept.name).length === 0,
  );
  assert.deepEqual(
    missing.map((dept) => dept.name),
    [],
  );
});

test("Jev가 자신 있는 학과는 Jev 1순위가 먼저, 자신 없으면 이름 규칙", () => {
  for (const [name, jev] of Object.entries(JEV_MAJOR_ROLES)) {
    const roles = rolesFromMajor(name);
    assert.ok(roles.length >= 1 && roles.length <= 3, name);
    if (jev.top >= JEV_TRUST) assert.equal(roles[0], jev.roles[0], name);
  }
  assert.equal(rolesFromMajor("회계세무학전공")[0], "business_finance");
  assert.notEqual(rolesFromMajor("영어영문학과")[0], "it_dev");
  assert.equal(rolesFromMajor("없는학과이름경영")[0], "business_finance");
});

test("Jev 판단은 경기대 학과 목록(자유전공 제외)과 같다", () => {
  const names = KGU_DEPARTMENTS.filter((dept) => !dept.name.startsWith("자유전공")).map((dept) => dept.name);
  assert.deepEqual(Object.keys(JEV_MAJOR_ROLES).sort(), [...names].sort());
});

test("희망 직무 칸은 앞 칸과 뒤 칸을 합치면 빠짐없이 한 번씩", () => {
  for (const major of ["회계세무학전공", "영어영문학과", "자유전공학부", ""]) {
    const { near, rest } = roleOptionsFor(major);
    const keys = [...near, ...rest].map((option) => option.key);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(keys.length, 16);
  }
  assert.equal(roleOptionsFor("자유전공학부").near.length, 0);
});
