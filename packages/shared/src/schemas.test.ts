import assert from "node:assert/strict";
import { test } from "node:test";

import { wantedFields } from "./fields.ts";
import {
  adminRoleSchema,
  reportKindSchema,
  reportReasonSchema,
  reportStatusSchema,
  scheduleKindSchema,
  scheduleStatusSchema,
  sourceKindSchema,
} from "./enums.ts";
import { APP_TIME_ZONE, DEFAULT_SCHOOL } from "./index.ts";
import {
  adminSchema,
  createReportRequestSchema,
  draftPatchSchema,
  graduationCheckSchema,
  graduationRequirementSchema,
  interestSchema,
  manualScheduleCreateSchema,
  noticeSchema,
  notificationSchema,
  ownerAddAdminSchema,
  ownerSourceCreateSchema,
  ownerSourcePatchSchema,
  profileSchema,
  resolveReportSchema,
  scheduleReportSchema,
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
  reject_reason: null,
  rejected_at: null,
  extract_hash: null,
  catalog_key: null,
  updated_by: null,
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
  assert.deepEqual(adminRoleSchema.options, ["owner", "staff"]);
  assert.deepEqual(reportKindSchema.options, ["error_report", "missing_notice"]);
  assert.deepEqual(reportReasonSchema.options, [
    "deadline_changed",
    "eligibility_wrong",
    "amount_wrong",
    "broken_link",
    "missing_notice",
    "other",
  ]);
  assert.deepEqual(reportStatusSchema.options, ["pending", "converted", "resolved", "dismissed"]);
});

test("adminSchema는 uuid와 시각, 역할, 표시명을 검증한다", () => {
  assert.equal(
    adminSchema.safeParse({ user_id: id, created_at: moment, role: "owner", label: "웹 총괄" }).success,
    true,
  );
  assert.equal(
    adminSchema.safeParse({ user_id: id, created_at: moment, role: "staff", label: null }).success,
    true,
  );
  assert.equal(
    adminSchema.safeParse({ user_id: id, created_at: moment, role: "super", label: null }).success,
    false,
  );
  assert.equal(
    adminSchema.safeParse({ user_id: "not-a-uuid", created_at: moment, role: "staff", label: null }).success,
    false,
  );
  assert.equal(
    adminSchema.safeParse({ user_id: id, created_at: "2026-12-18", role: "staff", label: null }).success,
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

test("scheduleReportSchema와 신규 관리자/제보/총괄 요청 스키마를 검증한다", () => {
  const report = {
    id,
    kind: "error_report",
    schedule_id: id,
    catalog_key: "nat1",
    target_title: "국가장학금 1유형",
    reason_code: "deadline_changed",
    source_url: "https://www.kosaf.go.kr/ko/notice.do",
    message: "마감일이 다음 주 금요일로 연장됐어요.",
    reporter_user_id: otherId,
    status: "pending",
    resolved_by: null,
    resolved_note: null,
    converted_schedule_id: null,
    created_at: moment,
    updated_at: moment,
  };
  assert.equal(scheduleReportSchema.safeParse(report).success, true);
  assert.equal(scheduleReportSchema.safeParse({ ...report, message: "짧음" }).success, false);

  assert.equal(
    manualScheduleCreateSchema.safeParse({
      kind: "scholarship",
      title: "미래잡끼 유형1",
      startsAt: moment,
      endsAt: later,
      amount: "최대 60만원",
      sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice/view/38402?p=1",
      catalogKey: "mj1",
    }).success,
    true,
  );
  assert.equal(
    manualScheduleCreateSchema.safeParse({
      kind: "scholarship",
      title: "날짜 역전",
      startsAt: later,
      endsAt: moment,
      sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
    }).success,
    false,
  );
  assert.equal(draftPatchSchema.safeParse({ catalogKey: "mj2" }).success, true);
  assert.equal(draftPatchSchema.safeParse({ catalogKey: "INVALID KEY!" }).success, false);

  assert.equal(
    createReportRequestSchema.safeParse({
      kind: "missing_notice",
      reasonCode: "missing_notice",
      sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
      message: "신규 교외 장학금 공고가 올라왔어요.",
    }).success,
    true,
  );
  assert.equal(resolveReportSchema.safeParse({ status: "resolved", note: "반영 완료" }).success, true);
  assert.equal(ownerAddAdminSchema.safeParse({ email: "staff@kyonggi.ac.kr", label: "장학팀" }).success, true);
  assert.equal(ownerAddAdminSchema.safeParse({ email: "not-an-email" }).success, false);
  assert.equal(
    ownerSourceCreateSchema.safeParse({
      name: "한국장학재단",
      kind: "notice_board",
      listUrl: "https://www.kosaf.go.kr/ko/notice.do",
    }).success,
    true,
  );
  assert.equal(ownerSourceCreateSchema.safeParse({ name: "빈 목록", kind: "notice_board" }).success, false);
  assert.equal(ownerSourcePatchSchema.safeParse({}).success, false);
  assert.equal(ownerSourcePatchSchema.safeParse({ crawlEnabled: false }).success, true);
});

test("공고의 대상 계열은 적은 말이 달라도 학생의 계열과 맞춘다", () => {
  assert.deepEqual(wantedFields(["이공계열"]), { fields: ["이공·자연"], unclear: false });
  assert.deepEqual(wantedFields(["인문사회·예체능계열"]).fields, ["인문·사회", "예체능"]);
  assert.deepEqual(wantedFields(["이공·자연"]).fields, ["이공·자연"]);
  assert.equal(wantedFields(["전 계열"]).fields.length, 6);
  assert.deepEqual(wantedFields(["융합"]), { fields: [], unclear: true });
  assert.deepEqual(wantedFields([]), { fields: [], unclear: false });
});
