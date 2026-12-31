import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_PROFILE, parseProfile, type ManagerProfile, type VaultFileMeta } from "../src/lib/manager-engine.ts";
import {
  currentTermSemester,
  defaultPart,
  mailtoLink,
  mergeable,
  missingParts,
  orderParts,
  submitText,
} from "../src/lib/mirae-submit.ts";
import { turnOf } from "../src/lib/pdf-merge.ts";

const DEC = Date.parse("2026-12-03T12:00:00+09:00");
const profile = (over: Partial<ManagerProfile>): ManagerProfile => ({ ...DEFAULT_PROFILE, ...over });

test("매뉴얼 형식대로 메일 제목·첨부파일명·본문을 만든다", () => {
  const text = submitText(
    profile({
      realName: "홍길동",
      studentId: "202312345",
      campus: "수원",
      major: "컴퓨터공학부",
      phone: "010-1234-5678",
      year: "3",
    }),
    DEC,
  );
  assert.equal(text.subject, "홍길동_202312345_미래잡끼 장학금 유형 I");
  assert.equal(text.fileName, "홍길동_202312345_미래잡끼 장학금 유형 I.pdf");
  assert.equal(text.body, "수원/홍길동/202312345/컴퓨터공학부/010-1234-5678/3학년,2학기");
  assert.deepEqual(text.missing, []);
  assert.match(mailtoLink(text), /^mailto:job2@kgu\.ac\.kr\?subject=/);
});

test("빈 칸은 자리표시로 남기고 빠진 항목을 알려 준다", () => {
  const text = submitText(profile({ realName: "홍길동" }), DEC);
  assert.equal(text.subject, "홍길동_[학번]_미래잡끼 장학금 유형 I");
  assert.deepEqual(text.missing, ["캠퍼스", "학번", "학과·전공", "연락처", "현재 학년"]);
  assert.deepEqual(text.field, { tab: "academic", field: "campus" }, "먼저 비어 있는 칸을 연다");
});

test("학기는 한국 시간 월로 정한다", () => {
  assert.equal(currentTermSemester(Date.parse("2027-03-02T09:00:00+09:00")), 1);
  assert.equal(currentTermSemester(Date.parse("2027-08-31T23:00:00+09:00")), 1);
  assert.equal(currentTermSemester(Date.parse("2027-02-28T23:00:00+09:00")), 2);
});

test("파일은 신청서 → 사본 → 통장사본 순서로 정렬하고 빠진 칸을 찾는다", () => {
  const items = [
    { id: "b", part: "bank" as const },
    { id: "c1", part: "copy" as const },
    { id: "f", part: "form" as const },
    { id: "c2", part: "copy" as const },
  ];
  assert.deepEqual(orderParts(items).map((item) => item.id), ["f", "c1", "c2", "b"]);
  assert.deepEqual(missingParts([{ part: "copy" }]), ["form", "bank"]);
});

test("서류함 분류로 기본 칸을 정하고 합칠 수 있는 형식만 받는다", () => {
  const file = (over: Partial<VaultFileMeta>): VaultFileMeta => ({
    id: "x", name: "a.pdf", size: 1, type: "application/pdf", cat: "etc", docType: "", issued: "", added: 0,
    certName: "", sample: false, ...over,
  });
  assert.equal(defaultPart(file({ cat: "cert" })), "copy");
  assert.equal(defaultPart(file({ cat: "bank" })), "bank");
  assert.equal(defaultPart(file({ name: "미래잡끼 신청서.pdf" })), "form");
  assert.equal(defaultPart(file({})), null);
  assert.equal(mergeable("image/jpeg", "scan.JPG"), "jpg");
  assert.equal(mergeable("", "x.hwp"), null);
});

test("이름·학번·연락처·캠퍼스는 저장할 때 걸러 읽는다", () => {
  const parsed = parseProfile({ realName: " 홍길동 ", studentId: "2023-12345", phone: "010 1234", campus: "부산" });
  assert.equal(parsed.realName, "홍길동");
  assert.equal(parsed.studentId, "202312345");
  assert.equal(parsed.phone, "0101234");
  assert.equal(parsed.campus, "");
});

test("PDF와 PNG를 순서대로 PDF 하나로 합친다", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const { mergeToPdf } = await import("../src/lib/pdf-merge.ts");
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage();
  const pdfBytes = await doc.save();
  // 1x1 흰 PNG
  const png = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
  const result = await mergeToPdf([
    { name: "신청서.pdf", type: "application/pdf", blob: new Blob([pdfBytes.slice().buffer]) },
    { name: "통장.png", type: "image/png", blob: new Blob([png.slice().buffer]) },
  ], () => import("pdf-lib"));
  assert.equal(result.status, "ok");
  if (result.status === "ok") assert.equal(result.pages, 3);
  const bad = await mergeToPdf([{ name: "a.hwp", type: "", blob: new Blob(["x"]) }], () => import("pdf-lib"));
  assert.equal(bad.status, "error");
});

test("눕혀 저장된 휴대폰 사진이 몇 도 돌아 있는지 읽는다", () => {
  const jpeg = (orientation: number, little: boolean): Uint8Array => {
    const word = (value: number): number[] => (little ? [value & 255, value >> 8] : [value >> 8, value & 255]);
    const long = (value: number): number[] => (little ? [...word(value), 0, 0] : [0, 0, ...word(value)]);
    const tiff = [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...word(42), ...long(8), ...word(1), ...word(0x0112), ...word(3), ...long(1), ...word(orientation), 0, 0, ...long(0)];
    return Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xe1, 0, tiff.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff, 0xff, 0xda]);
  };
  for (const little of [true, false]) assert.deepEqual([1, 3, 6, 8].map((value) => turnOf(jpeg(value, little))), [0, 180, 90, 270]);
  assert.equal(turnOf(Uint8Array.from([0xff, 0xd8, 0xff])), 0);
});
