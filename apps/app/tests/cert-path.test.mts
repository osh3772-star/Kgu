import assert from "node:assert/strict";
import test from "node:test";

import { createDemoStudentProfile } from "../src/content/demo-student.ts";
import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { buildTodos } from "../src/lib/campus.ts";
import { certificatesForMajor, graduationCertsOf, pickCertificates } from "../src/lib/cert-guide.ts";
import { certPath, type PathStep } from "../src/lib/cert-path.ts";
import {
  analyze,
  DEFAULT_PROFILE,
  withCertificate,
  withMajor,
  withoutCertificate,
  type ManagerProfile,
} from "../src/lib/manager-engine.ts";

const NOW = Date.parse("2026-12-23T20:00:00+09:00");

function accounting(patch: Partial<ManagerProfile> = {}): ManagerProfile {
  return { ...DEFAULT_PROFILE, ...withMajor(DEFAULT_PROFILE, "회계세무학전공"), year: "3", ...patch };
}

function step(profile: ManagerProfile, key: PathStep["key"]): PathStep {
  const found = certPath(profile).find((item) => item.key === key);
  assert.ok(found, key);
  return found;
}

test("회계세무학과는 회계 자격증이 금액·포인트·졸업 쓰임과 함께 나온다", () => {
  const picks = pickCertificates(accounting(), 5);
  assert.deepEqual(
    picks.slice(0, 3).map((cert) => [cert.label, cert.amount, cert.points, cert.graduation]),
    [
      ["전산세무 1급", 100_000, 10, "졸업논문 면제"],
      ["재경관리사", 100_000, 10, "졸업논문 면제"],
      ["전산회계운용사 1급", 300_000, 30, null],
    ],
  );
  // 몇 해씩 준비하는 전문 자격은 뒤에 둔다
  assert.ok(!picks.some((cert) => /공인회계사|세무사/.test(cert.name)));
  assert.ok(certificatesForMajor(accounting()).some((cert) => cert.name === "공인회계사"));
});

test("전공과 가까운 자격증이 없거나 모르는 학과면 누구나 따는 것을 보여 준다", () => {
  for (const major of ["실용음악학과", "없는 전공", ""]) {
    const picks = pickCertificates({ ...DEFAULT_PROFILE, major }, 5);
    assert.ok(picks.length > 0, major);
    assert.ok(picks.every((cert) => !cert.near), major);
  }
});

test("컴퓨터 계열은 SQLD 같은 데이터 자격증도 처음부터 보인다", () => {
  assert.ok(pickCertificates(createDemoStudentProfile(), 5).some((cert) => cert.label === "SQLD"));
});

test("아무것도 없으면 이어진 칸이 없고, 칸마다 무엇을 하면 되는지 적는다", () => {
  const steps = certPath(accounting());
  assert.deepEqual(steps.map((item) => item.on), [false, false, false, false, false]);
  assert.ok(steps.every((item) => item.value !== "" && item.notes.length > 0));
});

test("자격증 하나를 넣으면 장학금·포인트·졸업까지 같이 바뀐다", () => {
  const profile = accounting();
  const added = { ...profile, ...withCertificate(profile, "전산세무 1급") };
  assert.equal(step(added, "type1").value, "예상 10만원");
  assert.equal(step(added, "points").value, "+10점");
  assert.equal(step(added, "graduation").value, "졸업논문 면제");
  assert.deepEqual(graduationCertsOf(added), [{ label: "전산세무 1급", use: "졸업논문 면제" }]);
  // 빼면 처음으로 돌아온다
  const removed = { ...added, ...withoutCertificate(added, "전산세무 1급") };
  assert.deepEqual(certPath(removed), certPath(profile));
});

test("데모 학생: SQLD를 더하면 유형 1은 80만원, 포인트는 300점이 되어 유형 2 C등급에 닿는다", () => {
  const demo = createDemoStudentProfile();
  assert.equal(step(demo, "type1").value, "예상 50만원");
  assert.equal(step(demo, "type2").value, "30점 더 모으면 30만원");
  assert.equal(step(demo, "type2").on, false);
  const more = { ...demo, ...withCertificate(demo, "SQLD") };
  assert.equal(step(more, "type1").value, "예상 80만원");
  assert.equal(step(more, "points").value, "240점 + 60점");
  assert.equal(step(more, "type2").value, "예상 30만원");
  assert.equal(step(more, "type2").on, true);
});

test("이미 받은 등급이 있으면 차액만 적고, A등급을 받았으면 더 모으라고 하지 않는다", () => {
  assert.equal(step(accounting({ kguPoints: "420", type2Received: "C" }), "type2").value, "예상 20만원");
  assert.equal(step(accounting({ kguPoints: "520", type2Received: "A" }), "type2").value, "A등급까지 받았어요");
  // 포인트를 안 넣었어도 받은 등급은 안다
  assert.equal(step(accounting({ type2Received: "A" }), "type2").value, "A등급까지 받았어요");
  assert.equal(step(accounting({ type2Received: "C" }), "type2").value, "400점부터 20만원");
  assert.deepEqual(step(accounting({ type2Received: "B" }), "type2").notes, ["7학기부터 신청해요"]);
});

test("목록표에 없는 자격증은 금액을 지어내지 않는다", () => {
  const profile = accounting();
  const odd = { ...profile, ...withCertificate(profile, "네트워크관리사 1급") };
  assert.equal(step(odd, "mine").on, true);
  assert.equal(step(odd, "type1").on, false);
  assert.match(step(odd, "type1").notes.join(), /목록표에 없는 이름/);
});

test("자격증 장학금은 신청 기간이 아닐 때도 할 일에 남는다", () => {
  const build = (profile: ManagerProfile) =>
    buildTodos({
      profile,
      schedules: [],
      evaluations: analyze(SCHOLARSHIP_CATALOG, profile, NOW),
      prepared: [],
      nameOf: () => null,
      nowMs: NOW,
    }).prep;
  const todo = build(createDemoStudentProfile()).find((item) => item.id.startsWith("mj1:"));
  assert.equal(todo?.title, "자격증·어학 장학금 50만원 준비하기");
  assert.equal(todo?.action?.href, "/recommend?open=mj1");
  assert.ok(!build(accounting()).some((item) => item.id.startsWith("mj1:")));
});
