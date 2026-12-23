import assert from "node:assert/strict";
import { test } from "node:test";

import { searchCertificates } from "../src/lib/certificates.ts";
import { objectParticle, withObject } from "../src/lib/particle.ts";

test("이름 끝에 맞는 을/를이 붙는다", () => {
  assert.equal(withObject("국가장학금 다자녀 장학금"), "국가장학금 다자녀 장학금을");
  assert.equal(withObject("포트폴리오"), "포트폴리오를");
  // 괄호·따옴표는 읽지 않으므로 그 앞 글자를 본다
  assert.equal(objectParticle("국가장학금 1유형 (학생직접지원형)"), "을");
  assert.equal(objectParticle("근로장려금 (반기)"), "를");
  // 숫자는 읽는 소리로: 유형 1(일)을, 유형 2(이)를
  assert.equal(objectParticle("미래잡끼 유형 1"), "을");
  assert.equal(objectParticle("미래잡끼 유형 2"), "를");
  assert.equal(objectParticle("예시_성적증명서.txt"), "를");
  assert.equal(objectParticle(""), "를");
});

test("자격증은 같은 이름, 그 글자로 시작하는 이름, 그 글자가 든 이름 순서로 찾는다", () => {
  const names = searchCertificates("정보처리").map((cert) => cert.name);
  assert.ok(names.includes("정보처리기사"));
  const starts = names.map((name) => name.replace(/\s+/g, "").startsWith("정보처리"));
  assert.deepEqual(starts, [...starts].sort((a, b) => Number(b) - Number(a)));
  assert.equal(searchCertificates(" 정보 처리 기사 ")[0]?.name, "정보처리기사");
  assert.equal(searchCertificates("없는자격증이름").length, 0);
  assert.ok(searchCertificates("").length > 200);
});

test("묶어 적힌 자격증은 급수별로, 줄임말로도 찾고, 없는 급수를 적으면 있는 급수를 알려 준다", () => {
  const labels = (query: string) => searchCertificates(query).map((cert) => cert.label);
  assert.deepEqual(labels("컴활"), ["컴퓨터활용능력 1급", "컴퓨터활용능력 2급"]);
  assert.deepEqual(labels("전산세무"), ["전산세무 1급", "전산세무 2급"]);
  assert.deepEqual(labels("네트워크관리사 1급"), ["네트워크관리사 2급"]);
  const all = labels("");
  assert.equal(new Set(all).size, all.length);
});
