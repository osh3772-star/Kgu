import assert from "node:assert/strict";
import { test } from "node:test";

import { scheduleKindSchema, scheduleStatusSchema, sourceKindSchema } from "./enums.ts";
import { APP_TIME_ZONE, DEFAULT_SCHOOL } from "./index.ts";
import {
  adminSchema,
  documentSchema,
  graduationCheckSchema,
  graduationRequirementSchema,
  interestSchema,
  noticeSchema,
  noticeExtractionSchema,
  notificationSchema,
  profileSchema,
  scheduleSchema,
  scholarshipRuleSchema,
  sourceSchema,
  type Schedule,
  type Source,
  type Profile,
} from "./schemas.ts";

const id = "6f1c2a8e-1b2c-4d3e-8f40-1234567890ab";
const otherId = "2b7d4c1a-9e8f-4a6b-b1c2-3d4e5f607182";
const moment = "2026-12-18T09:00:00+09:00";
const later = "2026-12-19T09:00:00+09:00";

const sourceRow: Source = {
  id,
  school: "경기대학교",
  name: "장학지원팀",
  list_url: "https://www.kyonggi.ac.kr/scholarship/index.do",
  kind: "notice_board",
  crawl_enabled: true,
  last_checked_at: null,
  created_at: moment,
  updated_at: moment,
};

const scheduleRow: Schedule = {
  id,
  notice_id: null,
  rule_id: null,
  kind: "national_scholarship",
  title: "2027년 1학기 국가장학금 1차 신청",
  starts_at: moment,
  ends_at: later,
  target: {},
  source_url: "https://www.kosaf.go.kr/ko/notice.do?mode=view&seqNo=21508",
  status: "draft",
  verified_by: null,
  verified_at: null,
  extraction_id: null,
  created_at: moment,
  updated_at: moment,
};

const profileRow: Profile = {
  user_id: id,
  school: "경기대학교",
  grade: null,
  semester_count: null,
  major: null,
  has_parttime_job: null,
  income_band: null,
  created_at: moment,
  updated_at: moment,
};

test("공개 index가 상수와 스키마를 export한다", () => {
  assert.equal(APP_TIME_ZONE, "Asia/Seoul");
  assert.equal(DEFAULT_SCHOOL, "경기대학교");
});

test("SQL enum과 zod enum 값이 같다", () => {
  assert.deepEqual(sourceKindSchema.options, [
    "notice_board",
    "public_data",
    "tax_authority",
    "instagram",
  ]);
  assert.deepEqual(scheduleKindSchema.options, [
    "scholarship",
    "extracurricular",
    "national_scholarship",
    "tax",
  ]);
  assert.deepEqual(scheduleStatusSchema.options, ["draft", "verified", "hidden"]);
});

test("adminSchema는 uuid와 시각을 검증한다", () => {
  assert.equal(adminSchema.safeParse({ user_id: id, created_at: moment }).success, true);
  assert.equal(
    adminSchema.safeParse({ user_id: "not-a-uuid", created_at: moment }).success,
    false,
  );
  assert.equal(
    adminSchema.safeParse({ user_id: id, created_at: "2026-12-18" }).success,
    false,
  );
});

test("sourceSchema는 올바른 행을 통과시킨다", () => {
  assert.deepEqual(sourceSchema.parse(sourceRow), sourceRow);
});

test("sourceSchema는 인스타그램이 아니면 list_url을 요구한다", () => {
  const missing = { ...sourceRow, list_url: null };
  const result = sourceSchema.safeParse(missing);
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.error.issues[0]?.path[0], "list_url");
  }
  assert.equal(sourceSchema.safeParse({ ...missing, kind: "instagram" }).success, true);
});

test("sourceSchema는 잘못된 URL과 빈 이름을 막는다", () => {
  assert.equal(sourceSchema.safeParse({ ...sourceRow, list_url: "ftp://example.com" }).success, false);
  assert.equal(sourceSchema.safeParse({ ...sourceRow, list_url: "https://example.com/a b" }).success, false);
  assert.equal(sourceSchema.safeParse({ ...sourceRow, name: "" }).success, false);
});

test("noticeSchema는 URL·제목·해시를 검증한다", () => {
  const notice = {
    id,
    source_id: otherId,
    url: "https://www.kyonggi.ac.kr/scholarship/selectBbsNttView.do?nttNo=627265",
    title: "2027년 1학기 국가장학금 신청",
    posted_at: moment,
    content_hash: "abc123",
    raw_markdown: null,
    fetched_at: moment,
    created_at: moment,
    updated_at: moment,
  };
  assert.equal(noticeSchema.safeParse(notice).success, true);
  assert.equal(noticeSchema.safeParse({ ...notice, url: "not-a-url" }).success, false);
  assert.equal(noticeSchema.safeParse({ ...notice, title: "   " }).success, false);
  assert.equal(noticeSchema.safeParse({ ...notice, content_hash: "" }).success, false);
});

test("scholarshipRuleSchema는 source_url과 conditions 객체를 요구한다", () => {
  const rule = {
    id,
    school: "경기대학교",
    program: "미래잡끼 유형Ⅱ",
    title: "미래잡끼 장학금(유형Ⅱ)",
    body_md: "KGU+ 포인트를 장학금으로 바꿔요.",
    conditions: {},
    source_url: "https://www.kyonggi.ac.kr/CEP/contents.do?key=9890",
    verified_at: null,
    created_at: moment,
    updated_at: moment,
  };
  assert.equal(scholarshipRuleSchema.safeParse(rule).success, true);
  assert.equal(scholarshipRuleSchema.safeParse({ ...rule, source_url: "" }).success, false);
  assert.equal(scholarshipRuleSchema.safeParse({ ...rule, conditions: [] }).success, false);
});

test("scheduleSchema는 기본적으로 draft 상태를 포함한 행을 통과시킨다", () => {
  assert.deepEqual(scheduleSchema.parse(scheduleRow), scheduleRow);
});

test("scheduleSchema는 종료 시각이 시작 시각보다 빠르면 막는다", () => {
  const result = scheduleSchema.safeParse({
    ...scheduleRow,
    starts_at: later,
    ends_at: moment,
  });
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.error.issues[0]?.path[0], "ends_at");
  }
});

test("scheduleSchema는 시작·종료 시각이 비어 있어도 통과시킨다", () => {
  assert.equal(scheduleSchema.safeParse({ ...scheduleRow, starts_at: null, ends_at: null }).success, true);
  assert.equal(scheduleSchema.safeParse({ ...scheduleRow, starts_at: null, ends_at: later }).success, true);
  assert.equal(scheduleSchema.safeParse({ ...scheduleRow, starts_at: moment, ends_at: null }).success, true);
});

test("scheduleSchema는 target이 객체가 아니거나 상태가 다르면 막는다", () => {
  assert.equal(scheduleSchema.safeParse({ ...scheduleRow, target: [] }).success, false);
  assert.equal(scheduleSchema.safeParse({ ...scheduleRow, status: "published" }).success, false);
  assert.equal(scheduleSchema.safeParse({ ...scheduleRow, source_url: "javascript:alert(1)" }).success, false);
});

test("profileSchema는 소득분위와 선택 항목을 비워 둘 수 있다", () => {
  assert.deepEqual(profileSchema.parse(profileRow), profileRow);
});

test("profileSchema는 학년·학기·소득분위 범위를 지킨다", () => {
  const invalidRows = [
    { grade: 0 },
    { grade: 7 },
    { semester_count: -1 },
    { semester_count: 21 },
    { income_band: -1 },
    { income_band: 11 },
    { major: "   " },
    { major: "" },
  ];
  for (const patch of invalidRows) {
    assert.equal(profileSchema.safeParse({ ...profileRow, ...patch }).success, false, JSON.stringify(patch));
  }
});

test("profileSchema는 유효한 경계값을 통과시킨다", () => {
  assert.equal(
    profileSchema.safeParse({
      ...profileRow,
      grade: 6,
      semester_count: 20,
      income_band: 0,
      major: "컴퓨터공학전공",
      has_parttime_job: true,
    }).success,
    true,
  );
});

test("interestSchema는 kind와 rule_id 중 하나만 허용한다", () => {
  const base = {
    id,
    user_id: otherId,
    notify_days_before: 3,
    created_at: moment,
  };
  assert.equal(interestSchema.safeParse({ ...base, kind: "tax", rule_id: null }).success, true);
  assert.equal(interestSchema.safeParse({ ...base, kind: null, rule_id: id }).success, true);
  assert.equal(interestSchema.safeParse({ ...base, kind: "tax", rule_id: id }).success, false);
  assert.equal(interestSchema.safeParse({ ...base, kind: null, rule_id: null }).success, false);
});

test("interestSchema는 알림 일수를 0~60으로 제한한다", () => {
  const base = { id, user_id: otherId, kind: "scholarship", rule_id: null, created_at: moment };
  assert.equal(interestSchema.safeParse({ ...base, notify_days_before: 0 }).success, true);
  assert.equal(interestSchema.safeParse({ ...base, notify_days_before: 60 }).success, true);
  assert.equal(interestSchema.safeParse({ ...base, notify_days_before: -1 }).success, false);
  assert.equal(interestSchema.safeParse({ ...base, notify_days_before: 61 }).success, false);
});

test("notificationSchema는 필수 시각을 검증한다", () => {
  const notification = {
    id,
    user_id: otherId,
    schedule_id: id,
    send_at: moment,
    sent_at: null,
    created_at: moment,
  };
  assert.equal(notificationSchema.safeParse(notification).success, true);
  assert.equal(
    notificationSchema.safeParse({
      ...notification,
      send_at: "2026-12-18T00:00:00Z",
    }).success,
    true,
  );
  assert.equal(notificationSchema.safeParse({ ...notification, schedule_id: "not-uuid" }).success, false);
  assert.equal(notificationSchema.safeParse({ ...notification, send_at: "2026-12-18" }).success, false);
  assert.equal(
    notificationSchema.safeParse({ ...notification, send_at: "2026-12-18T09:00:00" }).success,
    false,
  );
});

test("graduationRequirementSchema는 학점·연도·과목 배열을 검증한다", () => {
  const requirement = {
    id,
    school: "경기대학교",
    major: "컴퓨터공학전공",
    admission_year: 2026,
    area: "전공필수",
    min_credits: 42,
    required_courses: ["자료구조", "알고리즘"],
    source_url: "https://www.kyonggi.ac.kr/www/contents.do?key=8418",
    verified_at: null,
    created_at: moment,
    updated_at: moment,
  };
  assert.equal(graduationRequirementSchema.safeParse(requirement).success, true);
  assert.equal(graduationRequirementSchema.safeParse({ ...requirement, min_credits: -1 }).success, false);
  assert.equal(graduationRequirementSchema.safeParse({ ...requirement, admission_year: 1999 }).success, false);
  assert.equal(graduationRequirementSchema.safeParse({ ...requirement, required_courses: {} }).success, false);
});

test("graduationCheckSchema는 요약 result 객체를 요구한다", () => {
  const check = {
    id,
    user_id: otherId,
    major: "컴퓨터공학전공",
    admission_year: 2026,
    requirement_version: "2026-1",
    result: { areas: [], missing_courses: [] },
    created_at: moment,
  };
  assert.equal(graduationCheckSchema.safeParse(check).success, true);
  assert.equal(graduationCheckSchema.safeParse({ ...check, result: [] }).success, false);
  assert.equal(graduationCheckSchema.safeParse({ ...check, requirement_version: "" }).success, false);
});

test("documentSchema는 본인 폴더 경로만 받는다", () => {
  const row = {
    id: otherId,
    user_id: id,
    category: "certificate",
    title: "정보처리기사(가상)",
    storage_path: `${id}/cert.pdf`,
    memo: null,
    created_at: moment,
    updated_at: moment,
  };
  assert.equal(documentSchema.safeParse(row).success, true);
  assert.equal(documentSchema.safeParse({ ...row, storage_path: null }).success, true);
  assert.equal(
    documentSchema.safeParse({ ...row, storage_path: `${otherId}/cert.pdf` }).success,
    false,
  );
  assert.equal(
    documentSchema.safeParse({ ...row, storage_path: `${id}/../x.pdf` }).success,
    false,
  );
  assert.equal(documentSchema.safeParse({ ...row, category: "passport" }).success, false);
});

test("noticeExtractionSchema는 검토 상태와 기록이 맞아야 한다", () => {
  const pending = {
    id,
    notice_id: null,
    source_url: "https://www.kosaf.go.kr/ko/notice.do",
    engine: "gemini",
    model_id: null,
    extracted: { kind: "scholarship", title: "가상 장학" },
    evidence_quote: null,
    status: "pending_review",
    schedule_id: null,
    reviewed_by: null,
    reviewed_at: null,
    review_note: null,
    created_at: moment,
    updated_at: moment,
  };
  assert.equal(noticeExtractionSchema.safeParse(pending).success, true);
  assert.equal(
    noticeExtractionSchema.safeParse({ ...pending, status: "approved" }).success,
    false,
  );
  assert.equal(
    noticeExtractionSchema.safeParse({ ...pending, status: "rejected", reviewed_at: later })
      .success,
    false,
  );
  assert.equal(
    noticeExtractionSchema.safeParse({
      ...pending,
      status: "rejected",
      reviewed_at: later,
      review_note: "날짜가 원문과 달라요",
    }).success,
    true,
  );
  assert.equal(
    noticeExtractionSchema.safeParse({ ...pending, source_url: "ftp://x" }).success,
    false,
  );
});
