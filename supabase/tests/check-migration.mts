import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";

import {
  adminSchema,
  graduationCheckSchema,
  graduationRequirementSchema,
  interestSchema,
  jobPostingRowSchema,
  noticeSchema,
  notificationSchema,
  profileSchema,
  scheduleReportSchema,
  scheduleSchema,
  scholarshipRuleSchema,
  sourceSchema,
} from "../../packages/shared/src/schemas.ts";
import { blockPrint, docsSql, EXPORT_SQL, needsReview, notesSql, parseDoc, parseMemo, parseReview, readDocs, renderDoc, REVIEW_HEAD, reviewLine, reviewSql, type WikiDoc, type WikiReview } from "../scripts/wiki.mts";

/**
 * Docker 없이 인메모리 PostgreSQL(PGlite)에서 마이그레이션·RLS·제약·트리거를 검사한다.
 * Supabase의 auth.users, auth.uid(), anon/authenticated/service_role 역할만 최소로 흉내 낸다.
 *
 * 사용법: pnpm test:db (또는 node supabase/tests/check-migration.mts)
 */
const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../migrations",
);
const migrationFiles = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort();
if (migrationFiles.length === 0) {
  throw new Error(`마이그레이션 파일이 없습니다: ${migrationsDir}`);
}
const db = new PGlite();

type DbRow = Record<string, unknown>;
type QueryResult<T extends DbRow = DbRow> = {
  rows: T[];
  affectedRows?: number;
};

/** PGlite query에 행 타입을 붙여 쓰는 얇은 도우미. */
async function runQuery<T extends DbRow = DbRow>(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  const result = await db.query<T>(text, params);
  return { rows: result.rows, affectedRows: result.affectedRows };
}

/** 결과가 정확히 한 행 이상 있을 때 첫 행을 돌려준다. 없으면 테스트를 실패시킨다. */
function row0<T>(rows: readonly T[], context = "쿼리 결과"): T {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`${context}: 결과 행이 없습니다.`);
  }
  return row;
}

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean, detail = ""): void {
  if (condition) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
async function expectDenied(name: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
    check(name, false, "명령이 성공함");
  } catch {
    check(name, true);
  }
}

type SchemaLike = {
  safeParse(
    value: unknown,
  ):
    | { success: true; data: unknown }
    | { success: false; error: { issues: unknown } };
};

/** DB에서 행을 JSON으로 읽어 공유 zod 스키마로 검증하고 컬럼 집합도 맞춘다. */
async function checkSchemaRow(
  name: string,
  table: string,
  whereSql: string,
  params: unknown[],
  schema: SchemaLike,
): Promise<void> {
  const result = await runQuery<{ row: string }>(
    `select row_to_json(t)::text as row
       from (select * from public.${table} where ${whereSql} limit 1) t`,
    params,
  );
  const raw = row0(result.rows).row;
  const rawObject = JSON.parse(raw) as Record<string, unknown>;
  const parsed = schema.safeParse(rawObject);
  check(
    `공유 ${name} 스키마가 DB 행을 통과한다`,
    parsed.success,
    parsed.success ? "" : JSON.stringify(parsed.error.issues),
  );
  if (parsed.success) {
    const rawKeys = Object.keys(rawObject).sort();
    const parsedKeys =
      typeof parsed.data === "object" && parsed.data !== null
        ? Object.keys(parsed.data as Record<string, unknown>).sort()
        : [];
    check(
      `공유 ${name} 스키마 컬럼이 DB와 정확히 같다`,
      JSON.stringify(parsedKeys) === JSON.stringify(rawKeys),
      `db=${JSON.stringify(rawKeys)} schema=${JSON.stringify(parsedKeys)}`,
    );
  }
}

const USERS = {
  admin: "11111111-1111-4111-8111-111111111111",
  alice: "22222222-2222-4222-8222-222222222222",
  bob: "33333333-3333-4333-8333-333333333333",
  staff: "44444444-4444-4444-8444-444444444444",
} as const;

type Role = "anon" | "authenticated" | "service_role";

async function as<T>(
  role: Role,
  userId: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  await db.exec("reset role");
  await db.exec(`set role ${role}`);
  await runQuery("select set_config('request.jwt.claim.sub', $1, false)", [
    userId ?? "",
  ]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await runQuery("select set_config('request.jwt.claim.sub', '', false)");
  }
}

// ── Supabase 흉내: 역할, auth.users, auth.uid() ───────────────────────────────
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid()
  returns uuid
  language sql
  stable
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  -- Supabase Storage 흉내: 20261219000000_manager_storage.sql이 버킷과 objects 정책을 만든다.
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid,
    metadata jsonb
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text)
  returns text[]
  language sql
  immutable
  as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to authenticated, service_role;
  grant select on storage.buckets to service_role;
  grant execute on function storage.foldername(text) to anon, authenticated, service_role;
`);

for (const fileName of migrationFiles) {
  const sql = fs.readFileSync(path.join(migrationsDir, fileName), "utf8");
  try {
    await db.exec(sql);
    console.log(`마이그레이션 적용 성공: ${fileName}`);
  } catch (error) {
    console.error(`마이그레이션 적용 실패: ${fileName}`);
    throw error;
  }
}
console.log("");

await db.exec(`
  insert into auth.users (id) values
    ('${USERS.admin}'),
    ('${USERS.alice}'),
    ('${USERS.bob}'),
    ('${USERS.staff}');
`);

// ── 시드 (service_role) ──────────────────────────────────────────────────────
const seed = await as("service_role", null, async () => {
  await runQuery(
    "insert into public.admins (user_id, role, label) values ($1, 'owner', '웹 총괄'), ($2, 'staff', '경기대 장학팀')",
    [USERS.admin, USERS.staff],
  );

  const source = await runQuery<{ id: string }>(
    `insert into public.sources (school, name, list_url, kind)
     values ('경기대학교', '테스트 공지판', 'https://example.test/notices', 'notice_board')
     returning id`,
  );
  const igSource = await runQuery<{ id: string }>(
    `insert into public.sources (school, name, list_url, kind)
     values ('경기대학교', '학생회 인스타', null, 'instagram')
     returning id`,
  );
  const sourceId = row0(source.rows).id;

  const notice = await runQuery<{ id: string }>(
    `insert into public.notices (source_id, url, title, content_hash, raw_markdown)
     values ($1, 'https://example.test/notices/1', '테스트 장학 공지', 'hash-v1', '# 공지')
     returning id`,
    [sourceId],
  );
  const noticeId = row0(notice.rows).id;

  const rule = await runQuery<{ id: string }>(
    `insert into public.scholarship_rules
       (school, program, title, body_md, conditions, source_url, verified_at)
     values
       ('경기대학교', '테스트 장학', '테스트 장학 규칙', '# 규칙', '{"grade":[3,4]}'::jsonb,
        'https://example.test/rule/1', now())
     returning id`,
  );
  const ruleId = row0(rule.rows).id;

  const draft = await runQuery<{ id: string }>(
    `insert into public.schedules
       (notice_id, kind, title, starts_at, ends_at, target, source_url, status)
     values
       ($1, 'scholarship', '초안 일정', '2026-12-20T00:00:00+09:00',
        '2027-01-07T18:00:00+09:00', '{"grade":[3,4]}'::jsonb,
        'https://example.test/notices/1', 'draft')
     returning id`,
    [noticeId],
  );
  const verified = await runQuery<{ id: string }>(
    `insert into public.schedules
       (notice_id, rule_id, kind, title, starts_at, ends_at, target, source_url, status, verified_by, verified_at)
     values
       ($1, $2, 'scholarship', '검수된 일정', '2026-12-20T00:00:00+09:00',
        '2027-01-07T18:00:00+09:00', '{"grade":[3,4]}'::jsonb,
        'https://example.test/notices/1', 'verified', $3, now())
     returning id`,
    [noticeId, ruleId, USERS.admin],
  );
  const hidden = await runQuery<{ id: string }>(
    `insert into public.schedules
       (notice_id, kind, title, source_url, status)
     values
       ($1, 'tax', '숨김 일정', 'https://example.test/notices/1', 'hidden')
     returning id`,
    [noticeId],
  );

  await runQuery(
    `insert into public.profiles (user_id, grade, semester_count, major, has_parttime_job, income_band)
     values ($1, 3, 5, '컴퓨터공학부', true, null), ($2, 2, 3, '경영학부', false, 4)`,
    [USERS.alice, USERS.bob],
  );

  await runQuery(
    `insert into public.interests (user_id, kind, notify_days_before)
     values ($1, 'scholarship', 3)`,
    [USERS.alice],
  );
  await runQuery(
    `insert into public.interests (user_id, rule_id, notify_days_before)
     values ($1, $2, 1)`,
    [USERS.bob, ruleId],
  );

  await runQuery(
    `insert into public.notifications (user_id, schedule_id, send_at)
     values ($1, $2, '2027-01-04T09:00:00+09:00'), ($3, $2, '2027-01-04T09:00:00+09:00')`,
    [USERS.alice, row0(verified.rows).id, USERS.bob],
  );

  await runQuery(
    `insert into public.graduation_requirements
       (school, major, admission_year, area, min_credits, required_courses, source_url, verified_at)
     values
       ('경기대학교', '컴퓨터공학부', 2024, '전공필수', 42, '["자료구조"]'::jsonb,
        'https://example.test/requirements', now())`,
  );

  await runQuery(
    `insert into public.graduation_checks (user_id, major, admission_year, requirement_version, result)
     values
       ($1, '컴퓨터공학부', 2024, '2024-1', '{"areas":[],"missing_required_courses":[]}'::jsonb),
       ($2, '경영학부', 2023, '2023-1', '{"areas":[],"missing_required_courses":[]}'::jsonb)`,
    [USERS.alice, USERS.bob],
  );

  const report = await runQuery<{ id: string }>(
    `insert into public.schedule_reports
       (kind, schedule_id, catalog_key, target_title, reason_code, source_url, message, reporter_user_id)
     values
       ('error_report', $1, 'nat1', '검수된 일정', 'deadline_changed',
        'https://example.test/notices/1', '마감일이 1주일 연장되었어요.', $2)
     returning id`,
    [row0(verified.rows).id, USERS.alice],
  );

  return {
    sourceId,
    igSourceId: row0(igSource.rows).id,
    noticeId,
    ruleId,
    reportId: row0(report.rows).id,
    scheduleIds: {
      draft: row0(draft.rows).id,
      verified: row0(verified.rows).id,
      hidden: row0(hidden.rows).id,
    },
  };
});

// ── 0. 공유 zod 스키마 계약 ──────────────────────────────────────────────────
console.log("[0] 공유 zod 스키마 계약");
await checkSchemaRow("admin", "admins", "user_id = $1", [USERS.admin], adminSchema);
await checkSchemaRow(
  "schedule_report",
  "schedule_reports",
  "id = $1",
  [seed.reportId],
  scheduleReportSchema,
);
await checkSchemaRow("source", "sources", "id = $1", [seed.sourceId], sourceSchema);
await checkSchemaRow("notice", "notices", "id = $1", [seed.noticeId], noticeSchema);
await checkSchemaRow(
  "scholarshipRule",
  "scholarship_rules",
  "id = $1",
  [seed.ruleId],
  scholarshipRuleSchema,
);
await checkSchemaRow(
  "schedule",
  "schedules",
  "id = $1",
  [seed.scheduleIds.verified],
  scheduleSchema,
);
await checkSchemaRow("profile", "profiles", "user_id = $1", [USERS.alice], profileSchema);
await checkSchemaRow("interest", "interests", "user_id = $1", [USERS.alice], interestSchema);
await checkSchemaRow(
  "notification",
  "notifications",
  "user_id = $1",
  [USERS.alice],
  notificationSchema,
);
await checkSchemaRow(
  "graduationRequirement",
  "graduation_requirements",
  "major = $1",
  ["컴퓨터공학부"],
  graduationRequirementSchema,
);
await checkSchemaRow(
  "graduationCheck",
  "graduation_checks",
  "user_id = $1",
  [USERS.alice],
  graduationCheckSchema,
);

// ── 1. RLS 켜짐 확인 ─────────────────────────────────────────────────────────
console.log("[1] RLS 활성화");
const tables = await runQuery<{ relname: string; relrowsecurity: boolean }>(
  `select c.relname, c.relrowsecurity
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname`,
);
const expectedTables = [
  "admins",
  // 20261223000000_ai_daily_usage.sql: DB 기반 AI 일일 예산 상한(service_role 전용)
  "ai_daily_usage",
  // 20270102010000_chat_flags.sql: 챗봇 답의 "틀렸어요"(service_role 전용)
  "chat_flags",
  "graduation_checks",
  "graduation_requirements",
  // 20261225000000_inquiries.sql: 사이트 문의(service_role 전용)
  "inquiries",
  "interests",
  // 20261222000000_job_postings.sql: 검수 기반 인턴·취업 공고
  "job_postings",
  // 20261219000000_manager_storage.sql: 장학닷컴 내 정보·준비함(manager_states), 서류함 파일 정보(vault_files)
  "manager_states",
  "notices",
  "notifications",
  "profiles",
  // 20261231000000_push_reminders.sql: 마감 알림을 켠 브라우저와 알릴 목록
  "push_devices",
  "push_reminders",
  // 20261221000000_admin_rbac_and_reports.sql: 익명 학생 오류신고·공고 제보(service_role 전용)
  "schedule_reports",
  "schedules",
  "scholarship_rules",
  "sources",
  "vault_files",
  // 20270101000000_wiki.sql: 챗봇이 읽는 위키 주제·조각과 그 원문, 총괄만 보는 메모
  "source_docs",
  "wiki_block_sources",
  "wiki_blocks",
  "wiki_docs",
  "wiki_notes",
  // 20261224000000_youth_policies.sql: 온통청년 청년정책API 공개 캐시(service_role 쓰기 전용)
  "youth_policies",
];
const serverOnlyTables = new Set(["ai_daily_usage", "chat_flags", "inquiries", "schedule_reports"]);
check(
  `테이블 ${expectedTables.length}개가 모두 있다`,
  tables.rows.length === expectedTables.length &&
    expectedTables.every((name) => tables.rows.some((row) => row.relname === name)),
  JSON.stringify(tables.rows.map((row) => row.relname)),
);
check(
  `테이블 ${expectedTables.length}개 모두 RLS가 켜져 있다`,
  tables.rows.every((row) => row.relrowsecurity === true),
);
const policyCounts = await runQuery<{ tablename: string; policies: number }>(
  `select tablename, count(*)::int as policies
     from pg_policies
    where schemaname = 'public'
    group by tablename
    order by tablename`,
);
check(
  "일반 테이블에는 정책이 하나 이상 있고 서버 전용 테이블은 정책이 0개다",
  expectedTables.every((name) => {
    const count = policyCounts.rows.find((row) => row.tablename === name)?.policies ?? 0;
    return serverOnlyTables.has(name) ? count === 0 : count > 0;
  }),
  JSON.stringify(policyCounts.rows),
);

const enumRows = await runQuery<{ typname: string; labels: string[] }>(
  `select t.typname, array_agg(e.enumlabel order by e.enumsortorder) as labels
     from pg_type t
     join pg_enum e on e.enumtypid = t.oid
     join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public'
    group by t.typname
    order by t.typname`,
);
const expectedEnums: Record<string, readonly string[]> = {
  source_kind: ["notice_board", "public_data", "tax_authority", "instagram"],
  schedule_kind: ["scholarship", "extracurricular", "national_scholarship", "tax"],
  schedule_status: ["draft", "verified", "hidden"],
};
for (const [enumName, labels] of Object.entries(expectedEnums)) {
  const row = enumRows.rows.find((item) => item.typname === enumName);
  check(
    `enum ${enumName} 값이 공유 스키마와 같다`,
    row !== undefined &&
      Array.isArray(row.labels) &&
      JSON.stringify(row.labels) === JSON.stringify(labels),
    JSON.stringify(row?.labels),
  );
}

const functionRows = await runQuery<{
  proname: string;
  anon_exec: boolean;
  auth_exec: boolean;
  prosecdef: boolean;
  proconfig: string[] | null;
}>(
  `select p.proname,
          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          p.prosecdef,
          p.proconfig
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('is_admin', 'set_updated_at', 'reset_schedules_on_notice_change')
    order by p.proname`,
);
const findFunction = (name: string) =>
  functionRows.rows.find((row) => row.proname === name);
const isAdminFunction = findFunction("is_admin");
check(
  "anon은 is_admin()를 실행할 수 없다",
  isAdminFunction?.anon_exec === false,
  JSON.stringify(isAdminFunction),
);
check(
  "학생은 is_admin()를 실행할 수 있다",
  isAdminFunction?.auth_exec === true,
  JSON.stringify(isAdminFunction),
);
for (const name of ["set_updated_at", "reset_schedules_on_notice_change"]) {
  const row = findFunction(name);
  check(
    `${name}()은 anon·학생이 직접 실행할 수 없다`,
    row?.anon_exec === false && row?.auth_exec === false,
    JSON.stringify(row),
  );
}
const privilegedFunctions = functionRows.rows.filter(
  (row) => row.proname === "is_admin" || row.proname === "reset_schedules_on_notice_change",
);
check(
  "is_admin·reset 함수는 security definer다",
  privilegedFunctions.length === 2 && privilegedFunctions.every((row) => row.prosecdef === true),
  JSON.stringify(privilegedFunctions),
);
check(
  "공개 함수 3개 모두 search_path를 비운다",
  functionRows.rows.length === 3 &&
    functionRows.rows.every(
      (row) =>
        Array.isArray(row.proconfig) &&
        row.proconfig.some((entry) => entry.startsWith("search_path=")),
    ),
  JSON.stringify(functionRows.rows.map((row) => ({ name: row.proname, proconfig: row.proconfig }))),
);

// ── 2. anon ──────────────────────────────────────────────────────────────────
console.log("\n[2] anon");
await as("anon", null, async () => {
  const schedules = await runQuery<{ title: string; status: string }>(
    "select title, status from public.schedules order by title",
  );
  check(
    "anon은 verified 일정만 볼 수 있다",
    schedules.rows.length === 1 &&
      row0(schedules.rows).title === "검수된 일정" &&
      row0(schedules.rows).status === "verified",
    JSON.stringify(schedules.rows),
  );
  const rules = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.scholarship_rules",
  );
  check("anon은 장학금 규칙을 읽을 수 있다", row0(rules.rows).n === 1);
  const reqs = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.graduation_requirements",
  );
  check("anon은 졸업요건을 읽을 수 있다", row0(reqs.rows).n === 1);
  await expectDenied("anon은 공지 원문을 읽지 못한다", () =>
    runQuery("select * from public.notices"),
  );
  await expectDenied("anon은 프로필을 읽지 못한다", () =>
    runQuery("select * from public.profiles"),
  );
  await expectDenied("anon은 일정을 넣지 못한다", () =>
    runQuery(
      `insert into public.schedules (kind, title, source_url)
       values ('tax', 'anon 일정', 'https://example.test/anon')`,
    ),
  );
  await expectDenied("anon은 일정을 고치지 못한다", () =>
    runQuery("update public.schedules set title = 'anon 변조'"),
  );
  await expectDenied("anon은 수집 출처를 읽지 못한다", () =>
    runQuery("select * from public.sources"),
  );
  await expectDenied("anon은 관리자 목록을 읽지 못한다", () =>
    runQuery("select * from public.admins"),
  );
  await expectDenied("anon은 관심 목록을 읽지 못한다", () =>
    runQuery("select * from public.interests"),
  );
  await expectDenied("anon은 알림을 읽지 못한다", () =>
    runQuery("select * from public.notifications"),
  );
  await expectDenied("anon은 졸업확인 결과를 읽지 못한다", () =>
    runQuery("select * from public.graduation_checks"),
  );
});

// ── 3. 학생 (alice) ──────────────────────────────────────────────────────────
console.log("\n[3] 학생 alice");
await as("authenticated", USERS.alice, async () => {
  const schedules = await runQuery<{ title: string; status: string }>(
    "select title, status from public.schedules order by title",
  );
  check("학생은 verified 일정만 본다 (draft·hidden 제외)", schedules.rows.length === 1 && row0(schedules.rows).title === "검수된 일정",
    JSON.stringify(schedules.rows),
  );
  const visibleRules = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.scholarship_rules",
  );
  const visibleReqs = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.graduation_requirements",
  );
  check(
    "학생은 장학금 규칙과 졸업요건을 읽을 수 있다",
    row0(visibleRules.rows).n === 1 && row0(visibleReqs.rows).n === 1,
  );
  const profiles = await runQuery<{ user_id: string }>(
    "select user_id from public.profiles",
  );
  check(
    "학생은 본인 프로필만 본다",
    profiles.rows.length === 1 && row0(profiles.rows).user_id === USERS.alice,
  );
  const updateOwn = await runQuery(
    "update public.profiles set grade = 4 where user_id = $1",
    [USERS.alice],
  );
  check("학생은 본인 프로필을 고칠 수 있다", updateOwn.affectedRows === 1);
  await expectDenied("학생은 프로필의 user_id를 바꿀 수 없다", () =>
    runQuery("update public.profiles set user_id = $1 where user_id = $2", [
      USERS.bob,
      USERS.alice,
    ]),
  );
  const updateOther = await runQuery(
    "update public.profiles set grade = 1 where user_id = $1",
    [USERS.bob],
  );
  check("학생은 남의 프로필을 고칠 수 없다", updateOther.affectedRows === 0);
  await expectDenied("학생은 남의 user_id로 프로필을 넣을 수 없다", () =>
    runQuery(
      `insert into public.profiles (user_id, school) values ($1, '경기대학교')`,
      [USERS.bob],
    ),
  );
  const insertOwn = await runQuery(
    `insert into public.profiles (user_id, school) values ($1, '경기대학교') returning user_id`,
    [USERS.alice],
  ).catch(() => null);
  check("이미 프로필이 있는 학생의 중복 insert는 실패한다", insertOwn === null);

  const interests = await runQuery<{
    user_id: string;
    kind: string | null;
    rule_id: string | null;
  }>("select user_id, kind, rule_id from public.interests");
  check(
    "학생은 본인 관심만 본다",
    interests.rows.length === 1 && row0(interests.rows).user_id === USERS.alice,
  );
  await expectDenied("학생은 남의 관심을 넣을 수 없다", () =>
    runQuery(
      `insert into public.interests (user_id, kind) values ($1, 'tax')`,
      [USERS.bob],
    ),
  );
  await expectDenied("관심은 kind와 rule_id 중 하나만 허용한다", () =>
    runQuery(
      `insert into public.interests (user_id, kind, rule_id) values ($1, 'tax', $2)`,
      [USERS.alice, seed.ruleId],
    ),
  );
  await expectDenied("같은 관심 종류를 두 번 등록할 수 없다", () =>
    runQuery(
      `insert into public.interests (user_id, kind) values ($1, 'scholarship')`,
      [USERS.alice],
    ),
  );

  const notifications = await runQuery<{ user_id: string }>(
    "select user_id from public.notifications",
  );
  check(
    "학생은 본인 알림만 본다",
    notifications.rows.length === 1 && row0(notifications.rows).user_id === USERS.alice,
  );
  await expectDenied("학생은 알림을 직접 넣을 수 없다", () =>
    runQuery(
      `insert into public.notifications (user_id, schedule_id, send_at)
       values ($1, $2, now())`,
      [USERS.alice, seed.scheduleIds.verified],
    ),
  );
  await expectDenied("학생은 알림을 고칠 수 없다", () =>
    runQuery("update public.notifications set sent_at = now() where user_id = $1", [
      USERS.alice,
    ]),
  );
  await expectDenied("학생은 알림을 지울 수 없다", () =>
    runQuery("delete from public.notifications where user_id = $1", [USERS.alice]),
  );
  const unseenInterests = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.interests where user_id = $1",
    [USERS.bob],
  );
  check("학생은 남의 관심을 보지 못한다", row0(unseenInterests.rows).n === 0);

  const checks = await runQuery<{ user_id: string }>(
    "select user_id from public.graduation_checks",
  );
  check(
    "학생은 본인 졸업확인 결과만 본다",
    checks.rows.length === 1 && row0(checks.rows).user_id === USERS.alice,
  );
  await expectDenied("학생은 졸업확인 결과를 직접 넣을 수 없다", () =>
    runQuery(
      `insert into public.graduation_checks
         (user_id, major, admission_year, requirement_version, result)
       values ($1, '컴퓨터공학부', 2024, 'v1', '{}'::jsonb)`,
      [USERS.alice],
    ),
  );
  await expectDenied("학생은 졸업확인 결과를 고칠 수 없다", () =>
    runQuery("update public.graduation_checks set major = '변조' where user_id = $1", [
      USERS.alice,
    ]),
  );
  const deleted = await runQuery(
    "delete from public.graduation_checks where user_id = $1",
    [USERS.alice],
  );
  check("학생은 본인 졸업확인 결과를 지울 수 있다", deleted.affectedRows === 1);

  const adminRows = await runQuery("select * from public.admins");
  check("비관리자는 admins에서 아무 행도 못 본다", adminRows.rows.length === 0);

  const hacked = await runQuery(
    `insert into public.schedules (kind, title, source_url, status)
     values ('scholarship', '학생이 넣은 일정', 'https://example.test/hack', 'verified')`,
  ).catch(() => null);
  check("학생은 일정을 넣을 수 없다", hacked === null);

  const verifiedUpdate = await runQuery(
    "update public.schedules set title = '변조' where status = 'verified'",
  );
  check("학생은 일정을 고칠 수 없다", verifiedUpdate.affectedRows === 0);

  const hiddenNotices = await runQuery("select * from public.notices");
  check("학생은 공지 원문을 한 건도 보지 못한다", hiddenNotices.rows.length === 0);
  const hiddenSources = await runQuery("select * from public.sources");
  check("학생은 수집 출처를 한 건도 보지 못한다", hiddenSources.rows.length === 0);
  await expectDenied("학생은 관리자 목록에 쓸 수 없다", () =>
    runQuery("insert into public.admins (user_id) values ($1)", [USERS.alice]),
  );
  await expectDenied("학생은 관리자 목록을 지울 수 없다", () =>
    runQuery("delete from public.admins where user_id = $1", [USERS.admin]),
  );
  await expectDenied("학생은 장학금 규칙을 넣지 못한다", () =>
    runQuery(
      `insert into public.scholarship_rules (school, program, title, body_md, source_url)
       values ('경기대학교', '학생 규칙', '학생 규칙', '본문', 'https://example.test/student-rule')`,
    ),
  );
  const ruleUpdate = await runQuery(
    "update public.scholarship_rules set title = '변조' where id = $1",
    [seed.ruleId],
  );
  check("학생은 장학금 규칙을 고칠 수 없다", ruleUpdate.affectedRows === 0);
  const ruleDelete = await runQuery(
    "delete from public.scholarship_rules where id = $1",
    [seed.ruleId],
  );
  check("학생은 장학금 규칙을 지울 수 없다", ruleDelete.affectedRows === 0);
  await expectDenied("학생은 졸업요건을 넣지 못한다", () =>
    runQuery(
      `insert into public.graduation_requirements
         (school, major, admission_year, area, min_credits, source_url)
       values ('경기대학교', '컴퓨터공학부', 2025, '전공필수', 42, 'https://example.test/student-req')`,
    ),
  );
  const reqUpdate = await runQuery(
    "update public.graduation_requirements set min_credits = 0",
  );
  check("학생은 졸업요건을 고칠 수 없다", reqUpdate.affectedRows === 0);
  const reqDelete = await runQuery("delete from public.graduation_requirements");
  check("학생은 졸업요건을 지울 수 없다", reqDelete.affectedRows === 0);
  await expectDenied("학생은 수집 출처를 넣지 못한다", () =>
    runQuery(
      `insert into public.sources (school, name, list_url, kind)
       values ('경기대학교', '학생 출처', 'https://example.test/student-source', 'notice_board')`,
    ),
  );
  const sourceUpdate = await runQuery(
    "update public.sources set name = '변조' where id = $1",
    [seed.sourceId],
  );
  check("학생은 수집 출처를 고칠 수 없다", sourceUpdate.affectedRows === 0);
  await expectDenied("학생은 공지 원문을 넣지 못한다", () =>
    runQuery(
      `insert into public.notices (source_id, url, title, content_hash)
       values ($1, 'https://example.test/notices/student', '학생 공지', 'hash-student')`,
      [seed.sourceId],
    ),
  );
  const noticeUpdate = await runQuery(
    "update public.notices set content_hash = 'hacked' where id = $1",
    [seed.noticeId],
  );
  check("학생은 공지 원문을 고칠 수 없다", noticeUpdate.affectedRows === 0);
});

// ── 4. 다른 학생 (bob) ───────────────────────────────────────────────────────
console.log("\n[4] 학생 bob");
await as("authenticated", USERS.bob, async () => {
  const profiles = await runQuery<{ user_id: string }>(
    "select user_id from public.profiles",
  );
  check(
    "bob은 alice의 프로필을 보지 못한다",
    profiles.rows.length === 1 && row0(profiles.rows).user_id === USERS.bob,
  );
  const checks = await runQuery<{ user_id: string }>(
    "select user_id from public.graduation_checks",
  );
  check(
    "bob은 alice의 졸업확인 결과를 보지 못한다",
    checks.rows.length === 1 && row0(checks.rows).user_id === USERS.bob,
  );
  const interests = await runQuery<{ user_id: string }>(
    "select user_id from public.interests",
  );
  check(
    "bob은 alice의 관심을 보지 못한다",
    interests.rows.length === 1 && row0(interests.rows).user_id === USERS.bob,
  );
});

// ── 5. 관리자 ────────────────────────────────────────────────────────────────
console.log("\n[5] 관리자");
await as("authenticated", USERS.admin, async () => {
  const schedules = await runQuery<{ status: string }>(
    "select status from public.schedules",
  );
  check("관리자는 draft·verified·hidden을 모두 본다", schedules.rows.length === 3);
  const adminSelf = await runQuery<{ user_id: string }>(
    "select user_id from public.admins",
  );
  check(
    "owner는 전체 관리자 행(owner+staff)을 본다",
    adminSelf.rows.length === 2 && adminSelf.rows.some((row) => row.user_id === USERS.admin),
  );
  const notices = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.notices",
  );
  check("관리자는 공지를 읽는다", row0(notices.rows).n === 1);
  const checks = await runQuery<{ user_id: string }>(
    "select user_id from public.graduation_checks",
  );
  check("관리자도 학생의 졸업확인 결과는 못 본다", checks.rows.length === 0);
  const adminProfiles = await runQuery<{ user_id: string }>(
    "select user_id from public.profiles",
  );
  check("관리자도 학생 프로필은 못 본다", adminProfiles.rows.length === 0);
  const sources = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.sources",
  );
  check("관리자는 출처를 읽는다", row0(sources.rows).n === 2);

  const inserted = await runQuery<{ id: string }>(
    `insert into public.schedules (kind, title, source_url, status)
     values ('extracurricular', '관리자가 넣은 일정', 'https://example.test/manual', 'verified')
     returning id`,
  );
  check("관리자는 일정을 넣을 수 있다", inserted.rows.length === 1);
  const updated = await runQuery(
    "update public.schedules set status = 'hidden' where id = $1",
    [row0(inserted.rows).id],
  );
  check("관리자는 일정을 고칠 수 있다", updated.affectedRows === 1);
  const removed = await runQuery("delete from public.schedules where id = $1", [
    row0(inserted.rows).id,
  ]);
  check("관리자는 일정을 지울 수 있다", removed.affectedRows === 1);

  const newRule = await runQuery<{ id: string }>(
    `insert into public.scholarship_rules (school, program, title, body_md, source_url)
     values ('경기대학교', '관리자 규칙', '관리자 규칙', '본문', 'https://example.test/admin-rule')
     returning id`,
  );
  check("관리자는 장학금 규칙을 넣을 수 있다", newRule.rows.length === 1);
  const ruleEdited = await runQuery(
    "update public.scholarship_rules set title = '관리자 규칙 수정' where id = $1",
    [row0(newRule.rows).id],
  );
  check("관리자는 장학금 규칙을 고칠 수 있다", ruleEdited.affectedRows === 1);
  const ruleRemoved = await runQuery(
    "delete from public.scholarship_rules where id = $1",
    [row0(newRule.rows).id],
  );
  check("관리자는 장학금 규칙을 지울 수 있다", ruleRemoved.affectedRows === 1);

  const newReq = await runQuery<{ id: string }>(
    `insert into public.graduation_requirements
       (school, major, admission_year, area, min_credits, required_courses, source_url)
     values ('경기대학교', '컴퓨터공학부', 2025, '전공필수', 42, '["알고리즘"]'::jsonb,
       'https://example.test/admin-req')
     returning id`,
  );
  check("관리자는 졸업요건을 넣을 수 있다", newReq.rows.length === 1);
  const reqEdited = await runQuery(
    "update public.graduation_requirements set min_credits = 45 where id = $1",
    [row0(newReq.rows).id],
  );
  check("관리자는 졸업요건을 고칠 수 있다", reqEdited.affectedRows === 1);
  const reqRemoved = await runQuery(
    "delete from public.graduation_requirements where id = $1",
    [row0(newReq.rows).id],
  );
  check("관리자는 졸업요건을 지울 수 있다", reqRemoved.affectedRows === 1);

  const newSource = await runQuery<{ id: string }>(
    `insert into public.sources (school, name, list_url, kind, crawl_enabled)
     values ('경기대학교', '관리자 출처', 'https://example.test/admin-source', 'public_data', false)
     returning id`,
  );
  check("관리자는 수집 출처를 넣을 수 있다", newSource.rows.length === 1);
  const sourceRemoved = await runQuery("delete from public.sources where id = $1", [
    row0(newSource.rows).id,
  ]);
  check("관리자는 수집 출처를 지울 수 있다", sourceRemoved.affectedRows === 1);

  const newNotice = await runQuery<{ id: string }>(
    `insert into public.notices (source_id, url, title, content_hash)
     values ($1, 'https://example.test/notices/admin', '관리자 공지', 'hash-admin')
     returning id`,
    [seed.sourceId],
  );
  check("관리자는 공지를 넣을 수 있다", newNotice.rows.length === 1);
  const noticeRemoved = await runQuery("delete from public.notices where id = $1", [
    row0(newNotice.rows).id,
  ]);
  check("관리자는 공지를 지울 수 있다", noticeRemoved.affectedRows === 1);

  await expectDenied("관리자도 알림 쓰기는 서버만 한다", () =>
    runQuery(
      `insert into public.notifications (user_id, schedule_id, send_at)
       values ($1, $2, now())`,
      [USERS.alice, seed.scheduleIds.hidden],
    ),
  );
  await expectDenied("관리자도 admins 쓰기는 서버만 한다", () =>
    runQuery("insert into public.admins (user_id) values ($1)", [USERS.bob]),
  );
  await expectDenied("관리자도 졸업확인 결과 쓰기는 서버만 한다", () =>
    runQuery(
      `insert into public.graduation_checks
         (user_id, major, admission_year, requirement_version, result)
       values ($1, '컴퓨터공학부', 2024, 'v1', '{}'::jsonb)`,
      [USERS.admin],
    ),
  );
  await expectDenied("owner도 schedule_reports는 직접 읽지 못한다(service_role 전용)", () =>
    runQuery("select * from public.schedule_reports"),
  );
});

// ── 5-2. 장학팀(staff) 권한 격리 ─────────────────────────────────────────────
console.log("\n[5-2] 장학팀(staff) 권한 격리");
await as("authenticated", USERS.staff, async () => {
  const schedules = await runQuery<{ id: string }>("select id from public.schedules");
  check("staff는 schedules를 읽는다", schedules.rows.length === 3);

  const inserted = await runQuery<{ id: string }>(
    `insert into public.schedules (kind, title, source_url, status, catalog_key)
     values ('scholarship', '장학팀 등록 일정', 'https://example.test/staff', 'draft', 'mj1')
     returning id`,
  );
  check("staff는 schedules를 쓰고 catalog_key를 넣을 수 있다", inserted.rows.length === 1);
  await runQuery("delete from public.schedules where id = $1", [row0(inserted.rows).id]);

  const notices = await runQuery<{ n: number }>("select count(*)::int as n from public.notices");
  check("staff는 공지를 읽는다", row0(notices.rows).n === 1);

  const admins = await runQuery<{ user_id: string; role: string }>(
    "select user_id, role from public.admins",
  );
  check(
    "staff는 admins에서 본인 행 1건만 보고 owner 행은 못 본다",
    admins.rows.length === 1 && row0(admins.rows).user_id === USERS.staff && row0(admins.rows).role === "staff",
  );

  const sources = await runQuery("select * from public.sources");
  check("staff는 수집 출처(sources)를 볼 수 없다", sources.rows.length === 0);
  await expectDenied("staff는 수집 출처(sources)를 넣을 수 없다", () =>
    runQuery(
      `insert into public.sources (school, name, list_url, kind)
       values ('경기대학교', '장학팀 출처', 'https://example.test/staff-src', 'notice_board')`,
    ),
  );

  const profiles = await runQuery("select * from public.profiles");
  check("staff는 학생 profiles를 볼 수 없다", profiles.rows.length === 0);
  const states = await runQuery("select * from public.manager_states");
  check("staff는 학생 manager_states를 볼 수 없다", states.rows.length === 0);
  const vault = await runQuery("select * from public.vault_files");
  check("staff는 학생 vault_files를 볼 수 없다", vault.rows.length === 0);
  const vaultObjects = await runQuery("select * from storage.objects where bucket_id = 'vault'");
  check("staff는 학생 storage.objects(vault)를 볼 수 없다", vaultObjects.rows.length === 0);
  const gradChecks = await runQuery("select * from public.graduation_checks");
  check("staff는 학생 graduation_checks를 볼 수 없다", gradChecks.rows.length === 0);

  await expectDenied("staff는 schedule_reports를 직접 SELECT할 수 없다", () =>
    runQuery("select * from public.schedule_reports"),
  );
  await expectDenied("staff는 schedule_reports를 직접 INSERT할 수 없다", () =>
    runQuery(
      `insert into public.schedule_reports (kind, reason_code, message, reporter_user_id)
       values ('missing_notice', 'missing_notice', '직접 삽입 시도입니다.', $1)`,
      [USERS.staff],
    ),
  );
});

await expectDenied("alice(학생)는 schedule_reports를 직접 SELECT할 수 없다", () =>
  as("authenticated", USERS.alice, () => runQuery("select * from public.schedule_reports")),
);
await expectDenied("anon은 schedule_reports를 직접 SELECT할 수 없다", () =>
  as("anon", null, () => runQuery("select * from public.schedule_reports")),
);

// ── 6. 변경 감지 트리거 ──────────────────────────────────────────────────────
console.log("\n[6] 변경 감지 · 트리거");
const sameHashId = await as("authenticated", USERS.admin, async () => {
  const inserted = await runQuery<{ id: string }>(
    `insert into public.schedules (notice_id, kind, title, source_url, status)
     values ($1, 'scholarship', '같은 해시 일정', 'https://example.test/notices/1', 'verified')
     returning id`,
    [seed.noticeId],
  );
  await runQuery(
    "update public.notices set content_hash = 'hash-v1' where id = $1",
    [seed.noticeId],
  );
  return row0(inserted.rows).id;
});
const sameHashAfter = await runQuery<{ status: string }>(
  "select status from public.schedules where id = $1",
  [sameHashId],
);
check(
  "content_hash가 그대로면 verified 일정이 유지된다",
  row0(sameHashAfter.rows).status === "verified",
  JSON.stringify(row0(sameHashAfter.rows)),
);

await as("authenticated", USERS.admin, async () => {
  const updated = await runQuery(
    "update public.notices set content_hash = 'hash-v2' where id = $1",
    [seed.noticeId],
  );
  check("관리자는 공지 해시를 바꿀 수 있다", updated.affectedRows === 1);
});
const afterHash = await runQuery<{
  status: string;
  verified_by: string | null;
  verified_at: string | null;
}>(
  "select status, verified_by, verified_at from public.schedules where id = $1",
  [seed.scheduleIds.verified],
);
check(
  "content_hash가 바뀌면 연결된 verified 일정이 draft로 돌아간다",
  row0(afterHash.rows).status === "draft" &&
    row0(afterHash.rows).verified_by === null &&
    row0(afterHash.rows).verified_at === null,
  JSON.stringify(row0(afterHash.rows)),
);
const sameHashDraft = await runQuery<{ status: string }>(
  "select status from public.schedules where id = $1",
  [sameHashId],
);
check(
  "연결된 다른 verified 일정도 함께 draft로 돌아간다",
  row0(sameHashDraft.rows).status === "draft",
  JSON.stringify(row0(sameHashDraft.rows)),
);
await as("anon", null, async () => {
  const visible = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.schedules",
  );
  check("draft로 돌아간 일정은 anon에게 사라진다", row0(visible.rows).n === 0);
});

// ── 7. 제약 조건 ─────────────────────────────────────────────────────────────
console.log("\n[7] 제약 조건");
await expectDenied("source_url 없는 일정은 저장되지 않는다", () =>
  runQuery(
    `insert into public.schedules (kind, title, source_url) values ('tax', '원문 없음', null)`,
  ),
);
await expectDenied("source_url 없는 장학금 규칙은 저장되지 않는다", () =>
  runQuery(
    `insert into public.scholarship_rules (school, program, title, body_md, source_url)
     values ('경기대학교', '테스트', '규칙', '본문', null)`,
  ),
);
await expectDenied("source_url 없는 졸업요건은 저장되지 않는다", () =>
  runQuery(
    `insert into public.graduation_requirements (school, major, admission_year, area, min_credits, source_url)
     values ('경기대학교', '컴퓨터공학부', 2024, '전공필수', 42, null)`,
  ),
);
const defaultDraft = await as("service_role", null, async () => {
  const inserted = await runQuery<{ id: string; status: string }>(
    `insert into public.schedules (kind, title, source_url)
     values ('tax', '기본 상태 일정', 'https://example.test/default-status')
     returning id, status`,
  );
  await runQuery("delete from public.schedules where id = $1", [row0(inserted.rows).id]);
  return row0(inserted.rows);
});
check(
  "일정 status 기본값은 draft다",
  defaultDraft.status === "draft",
  JSON.stringify(defaultDraft),
);
await expectDenied("http(s)가 아닌 원문 URL은 거부된다", () =>
  runQuery(
    `insert into public.schedules (kind, title, source_url) values ('tax', '잘못된 URL', 'javascript:alert(1)')`,
  ),
);
await expectDenied("종료 시각이 시작보다 빠르면 거부된다", () =>
  runQuery(
    `insert into public.schedules (kind, title, starts_at, ends_at, source_url)
     values ('tax', '역전', '2027-01-08T00:00:00+09:00', '2027-01-07T00:00:00+09:00', 'https://example.test/x')`,
  ),
);
await expectDenied("소득분위는 0~10만 허용한다", () =>
  runQuery(
    `insert into public.profiles (user_id, income_band) values ($1, 11)`,
    [USERS.admin],
  ),
);
await expectDenied("프로필 전공은 공백만 저장할 수 없다", () =>
  runQuery(`insert into public.profiles (user_id, major) values ($1, '   ')`, [
    USERS.admin,
  ]),
);
await expectDenied("인스타그램이 아닌 출처는 list_url이 필요하다", () =>
  runQuery(
    `insert into public.sources (school, name, kind) values ('경기대학교', 'URL 없음', 'notice_board')`,
  ),
);
await expectDenied("같은 공지 URL은 두 번 저장되지 않는다", () =>
  runQuery(
    `insert into public.notices (source_id, url, title, content_hash)
     values ($1, 'https://example.test/notices/1', '중복 공지', 'hash-x')`,
    [seed.sourceId],
  ),
);
await expectDenied("학년은 1~6만 허용한다", () =>
  runQuery("insert into public.profiles (user_id, grade) values ($1, 7)", [
    USERS.admin,
  ]),
);
await expectDenied("관심 알림 일수는 0~60만 허용한다", () =>
  runQuery(
    `insert into public.interests (user_id, kind, notify_days_before) values ($1, 'tax', 61)`,
    [USERS.bob],
  ),
);
await expectDenied("관심은 kind와 rule_id 둘 다 비울 수 없다", () =>
  runQuery("insert into public.interests (user_id) values ($1)", [USERS.bob]),
);
await expectDenied("졸업확인 결과는 객체여야 한다", () =>
  runQuery(
    `insert into public.graduation_checks
       (user_id, major, admission_year, requirement_version, result)
     values ($1, '컴퓨터공학부', 2024, 'v1', '[]'::jsonb)`,
    [USERS.admin],
  ),
);
await expectDenied("공지 내용 해시는 공백만 저장할 수 없다", () =>
  runQuery(
    `insert into public.notices (source_id, url, title, content_hash)
     values ($1, 'https://example.test/notices/blank-hash', '제목', '   ')`,
    [seed.sourceId],
  ),
);
await expectDenied("졸업요건 최소 학점은 0 이상이다", () =>
  runQuery(
    `insert into public.graduation_requirements
       (school, major, admission_year, area, min_credits, source_url)
     values ('경기대학교', '컴퓨터공학부', 2026, '전공필수', -1, 'https://example.test/negative')`,
  ),
);
await expectDenied("졸업요건 입학연도는 2000~2100만 허용한다", () =>
  runQuery(
    `insert into public.graduation_requirements
       (school, major, admission_year, area, min_credits, source_url)
     values ('경기대학교', '컴퓨터공학부', 1999, '전공필수', 3, 'https://example.test/year')`,
  ),
);
await expectDenied("졸업요건 필수 과목은 배열이어야 한다", () =>
  runQuery(
    `insert into public.graduation_requirements
       (school, major, admission_year, area, min_credits, required_courses, source_url)
     values ('경기대학교', '컴퓨터공학부', 2026, '전공필수', 3, '{}'::jsonb, 'https://example.test/courses')`,
  ),
);
await expectDenied("졸업확인 요구사항 버전은 공백만 저장할 수 없다", () =>
  runQuery(
    `insert into public.graduation_checks
       (user_id, major, admission_year, requirement_version, result)
     values ($1, '컴퓨터공학부', 2024, '   ', '{}'::jsonb)`,
    [USERS.admin],
  ),
);
await expectDenied("학기 수는 0~20만 허용한다", () =>
  runQuery("insert into public.profiles (user_id, semester_count) values ($1, 21)", [
    USERS.admin,
  ]),
);
await expectDenied("프로필 학교는 공백만 저장할 수 없다", () =>
  runQuery("insert into public.profiles (user_id, school) values ($1, '   ')", [
    USERS.admin,
  ]),
);
await expectDenied("공지 제목은 공백만 저장할 수 없다", () =>
  runQuery(
    `insert into public.notices (source_id, url, title, content_hash)
     values ($1, 'https://example.test/notices/blank-title', '   ', 'hash-blank-title')`,
    [seed.sourceId],
  ),
);
await expectDenied("장학금 규칙 조건은 객체여야 한다", () =>
  runQuery(
    `insert into public.scholarship_rules (school, program, title, body_md, conditions, source_url)
     values ('경기대학교', '테스트', '규칙', '본문', '[]'::jsonb, 'https://example.test/rule-conditions')`,
  ),
);
await expectDenied("일정 제목은 공백만 저장할 수 없다", () =>
  runQuery(
    `insert into public.schedules (kind, title, source_url)
     values ('tax', '   ', 'https://example.test/blank-title')`,
  ),
);
await expectDenied("일정 대상은 객체여야 한다", () =>
  runQuery(
    `insert into public.schedules (kind, title, target, source_url)
     values ('tax', '대상 배열', '[]'::jsonb, 'https://example.test/bad-target')`,
  ),
);
await expectDenied("공지 URL은 http(s)만 허용한다", () =>
  runQuery(
    `insert into public.notices (source_id, url, title, content_hash)
     values ($1, 'javascript:alert(1)', '잘못된 공지 URL', 'hash-bad-url')`,
    [seed.sourceId],
  ),
);
await expectDenied("출처 목록 URL은 http(s)만 허용한다", () =>
  runQuery(
    `insert into public.sources (school, name, list_url, kind)
     values ('경기대학교', '잘못된 목록 URL', 'ftp://example.test/list', 'notice_board')`,
  ),
);

// ── 7-1. 받은 장학금(manager_states.received) ─────────────────────────────────
console.log("\n[7-1] 받은 장학금 목록");
const receivedRow = await as("authenticated", USERS.alice, async () => {
  const inserted = await runQuery<{ received: unknown }>(
    "insert into public.manager_states (user_id) values ($1) returning received",
    [USERS.alice],
  );
  return row0(inserted.rows, "manager_states 삽입");
});
check(
  "received는 비워 두면 빈 목록이다",
  Array.isArray(receivedRow.received) && receivedRow.received.length === 0,
  JSON.stringify(receivedRow.received),
);
await as("authenticated", USERS.alice, async () => {
  const updated = await runQuery(
    `update public.manager_states set received = '["nat1","mj1"]'::jsonb where user_id = $1`,
    [USERS.alice],
  );
  check("학생은 내 받은 장학금 목록을 바꿀 수 있다", updated.affectedRows === 1);
});
await expectDenied("received는 배열만 받는다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(`update public.manager_states set received = '{"id":"nat1"}'::jsonb where user_id = $1`, [
      USERS.alice,
    ]),
  ),
);
await expectDenied("received는 200개까지만 받는다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(
      `update public.manager_states
          set received = (select jsonb_agg('s' || g) from generate_series(1, 201) g)
        where user_id = $1`,
      [USERS.alice],
    ),
  ),
);
await as("authenticated", USERS.bob, async () => {
  const seen = await runQuery("select received from public.manager_states");
  check("다른 학생의 받은 장학금 목록은 보이지 않는다", seen.rows.length === 0);
});

// ── 7-2. 내 캘린더 일정·메모(manager_states.calendar_entries) ─────────────────
console.log("\n[7-2] 내 캘린더 일정·메모");
await as("authenticated", USERS.alice, async () => {
  const row = await runQuery<{ calendar_entries: unknown }>(
    "select calendar_entries from public.manager_states where user_id = $1",
    [USERS.alice],
  );
  const value = row.rows[0]?.calendar_entries;
  check("calendar_entries는 비워 두면 빈 목록이다", Array.isArray(value) && value.length === 0, JSON.stringify(value));
  const updated = await runQuery(
    `update public.manager_states
        set calendar_entries = '[{"id":"e1","date":"2027-01-07","title":"국가장학금 마감","memo":"서류"}]'::jsonb
      where user_id = $1`,
    [USERS.alice],
  );
  check("학생은 내 캘린더 일정·메모를 바꿀 수 있다", updated.affectedRows === 1);
});
await expectDenied("calendar_entries는 배열만 받는다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(`update public.manager_states set calendar_entries = '{"id":"e1"}'::jsonb where user_id = $1`, [
      USERS.alice,
    ]),
  ),
);
await expectDenied("calendar_entries는 300개까지만 받는다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(
      `update public.manager_states
          set calendar_entries = (select jsonb_agg(jsonb_build_object('id', 'e' || g)) from generate_series(1, 301) g)
        where user_id = $1`,
      [USERS.alice],
    ),
  ),
);
await as("authenticated", USERS.bob, async () => {
  const seen = await runQuery("select calendar_entries from public.manager_states");
  check("다른 학생의 캘린더 메모는 보이지 않는다", seen.rows.length === 0);
});

// ── 7-3. 저장 크기 확장 제약 · vault 안전 MIME 제한 ──────────────────────────
console.log("\n[7-3] manager_states_size 확장 · vault 안전 MIME");
await expectDenied("manager_states_size는 calendar_entries 포함 전체 합산 초과를 거부한다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(
      `update public.manager_states
          set calendar_entries = jsonb_build_array(
            jsonb_build_object('id', 'big', 'date', '2027-01-07', 'title', 'big', 'memo', repeat('a', 1550000))
          )
        where user_id = $1`,
      [USERS.alice],
    ),
  ),
);
const bucketRow = await as("service_role", null, async () => {
  const res = await runQuery<{ allowed_mime_types: string[] | null }>(
    "select allowed_mime_types from storage.buckets where id = 'vault'",
  );
  return row0(res.rows, "vault 버킷");
});
check(
  "vault 버킷 allowed_mime_types는 pdf를 허용하고 svg를 차단한다",
  Array.isArray(bucketRow.allowed_mime_types) &&
    bucketRow.allowed_mime_types.includes("application/pdf") &&
    !bucketRow.allowed_mime_types.includes("image/svg+xml"),
  JSON.stringify(bucketRow.allowed_mime_types),
);
await expectDenied("vault_files는 image/svg+xml을 거부한다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(
      `insert into public.vault_files (user_id, id, name, size, mime_type, storage_path)
       values ($1, 'bad_svg', 'x.svg', 100, 'image/svg+xml', $2)`,
      [USERS.alice, `${USERS.alice}/bad_svg`],
    ),
  ),
);
await expectDenied("vault_files는 text/html을 거부한다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(
      `insert into public.vault_files (user_id, id, name, size, mime_type, storage_path)
       values ($1, 'bad_html', 'x.html', 100, 'text/html', $2)`,
      [USERS.alice, `${USERS.alice}/bad_html`],
    ),
  ),
);
await as("authenticated", USERS.alice, async () => {
  const pdf = await runQuery(
    `insert into public.vault_files (user_id, id, name, size, mime_type, storage_path)
     values ($1, 'ok_pdf', '성적증명서.pdf', 100, 'application/pdf', $2)
     returning id`,
    [USERS.alice, `${USERS.alice}/ok_pdf`],
  );
  const txt = await runQuery(
    `insert into public.vault_files (user_id, id, name, size, mime_type, storage_path)
     values ($1, 'ok_txt', '예시_성적증명서.txt', 100, 'text/plain', $2)
     returning id`,
    [USERS.alice, `${USERS.alice}/ok_txt`],
  );
  check("vault_files는 application/pdf와 text/plain을 허용한다", pdf.rows.length === 1 && txt.rows.length === 1);
  await runQuery("delete from public.vault_files where id in ('ok_pdf', 'ok_txt')");
});

// ── 7-4. 서류함 한 사람 몫 ───────────────────────────────────────────────────
console.log("\n[7-4] 서류함 한 사람 몫(100개 · 200MB)");
const putObject = (userId: string, name: string): Promise<QueryResult> =>
  as("authenticated", userId, () =>
    runQuery("insert into storage.objects (bucket_id, name) values ('vault', $1) returning id", [`${userId}/${name}`]),
  );
await as("service_role", null, () =>
  runQuery(
    `insert into storage.objects (bucket_id, name, metadata)
     select 'vault', $1 || '/quota_' || n, jsonb_build_object('size', 1000) from generate_series(1, 100) as n`,
    [USERS.alice],
  ),
);
await expectDenied("서류가 100개면 더 올리지 못한다", () => putObject(USERS.alice, "one_more"));
check("다른 학생의 서류함에는 영향이 없다", (await putObject(USERS.bob, "quota_bob")).rows.length === 1);
await as("service_role", null, async () => {
  await runQuery("delete from storage.objects where name like $1", [`${USERS.alice}/quota_%`]);
  await runQuery("insert into storage.objects (bucket_id, name, metadata) values ('vault', $1, jsonb_build_object('size', 209715200))", [`${USERS.alice}/quota_big`]);
});
await expectDenied("모두 합쳐 200MB면 더 올리지 못한다", () => putObject(USERS.alice, "one_more"));
await as("service_role", null, () => runQuery("delete from storage.objects where name like '%/quota_%'"));
check("지우면 다시 올릴 수 있다", (await putObject(USERS.alice, "after_quota")).rows.length === 1);
await as("service_role", null, () => runQuery("delete from storage.objects where name like '%/after_quota'"));

console.log("\n[7-5] 마감 알림");
const DAY = "2027-01-04";
const deviceKeys = ["B".repeat(87), "a".repeat(22)] as const;
const addDevice = (userId: string, name: string): Promise<QueryResult> =>
  as("authenticated", userId, () =>
    runQuery("insert into public.push_devices (endpoint, p256dh, auth) values ($1, $2, $3) returning id", [`https://fcm.googleapis.com/fcm/send/${name}`, ...deviceKeys]),
  );
const setReminders = (userId: string, items: unknown): Promise<QueryResult> =>
  as("authenticated", userId, () =>
    runQuery("insert into public.push_reminders (items) values ($1::jsonb) on conflict (user_id) do update set items = excluded.items returning user_id", [JSON.stringify(items)]),
  );
const due = () => as("service_role", null, () => runQuery<{ endpoint: string; items: unknown[] }>("select endpoint, items from public.push_due($1, 20)", [DAY]));
const reminder = (day: string) => ({ day, end: "2027-01-07", title: "국가장학금 2차 신청" });

await addDevice(USERS.alice, "alice");
await setReminders(USERS.alice, [reminder(DAY), reminder("2027-01-06")]);
await addDevice(USERS.bob, "bob");
await setReminders(USERS.bob, [reminder("2027-01-06")]);
const firstDue = await due();
check("그날 알릴 것이 있는 기기와 그날 것만 고른다", firstDue.rows.length === 1 && firstDue.rows[0]?.endpoint.endsWith("/alice") === true && firstDue.rows[0].items.length === 1);
await as("service_role", null, () => runQuery("update public.push_devices set last_sent_on = $1", [DAY]));
check("보낸 기기는 그날 다시 고르지 않는다", (await due()).rows.length === 0);
check("다른 학생의 기기와 알림 목록은 보이지 않는다", (await as("authenticated", USERS.bob, () => runQuery("select user_id from public.push_devices union all select user_id from public.push_reminders"))).rows.every((row) => row["user_id"] === USERS.bob));
await expectDenied("학생은 보낼 기기를 고르는 함수를 부르지 못한다", () => as("authenticated", USERS.bob, () => runQuery("select * from public.push_due($1, 20)", [DAY])));
await expectDenied("학생은 보낸 날짜를 고치지 못한다", () => as("authenticated", USERS.alice, () => runQuery("update public.push_devices set last_sent_on = null")));
await expectDenied("로그인하지 않으면 기기를 올리지 못한다", () => as("anon", null, () => runQuery("insert into public.push_devices (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/x', $1, $2)", [...deviceKeys])));
for (const name of ["a2", "a3", "a4", "a5"]) await addDevice(USERS.alice, name);
await expectDenied("기기는 한 사람당 5대까지다", () => addDevice(USERS.alice, "a6"));
await expectDenied("알림 목록은 배열이어야 한다", () => setReminders(USERS.bob, { day: DAY }));
await as("service_role", null, () => runQuery("delete from public.push_devices"));
await as("service_role", null, () => runQuery("delete from public.push_reminders"));

// ── 8. 민감정보 컬럼 부재 ────────────────────────────────────────────────────
console.log("\n[8] 민감정보 컬럼 부재");
const publicColumns = await runQuery<{ table_name: string; column_name: string }>(
  `select table_name, column_name
     from information_schema.columns
    where table_schema = 'public'`,
);
const forbiddenColumns = [
  "student_id",
  "student_number",
  "student_no",
  "resident_number",
  "resident_registration_number",
  "rrn",
  "income_amount",
  "transcript",
  "transcript_file",
  "raw_transcript",
  "file_path",
  "storage_path",
];
// 서류함(vault_files)은 사용자가 정한 기능이다(2026-12-19 "파일도 올려"): 학생이 직접 올린 서류를
// 본인 전용 비공개 버킷에 두고, storage_path는 그 위치다. 졸업요건 확인용 성적표는 여전히 저장하지 않는다.
const allowedColumns = new Set(["vault_files.storage_path"]);
const sensitiveFound = publicColumns.rows.filter(
  (row) =>
    forbiddenColumns.includes(String(row.column_name).toLowerCase()) &&
    !allowedColumns.has(`${row.table_name}.${String(row.column_name).toLowerCase()}`),
);
check(
  "학번·주민번호·소득금액·성적표 원본 컬럼이 없다",
  sensitiveFound.length === 0,
  JSON.stringify(sensitiveFound),
);
const checkColumns = publicColumns.rows
  .filter((row) => row.table_name === "graduation_checks")
  .map((row) => row.column_name)
  .sort();
check(
  "graduation_checks에는 결과 요약과 메타 정보만 있다",
  JSON.stringify(checkColumns) ===
    JSON.stringify([
      "admission_year",
      "created_at",
      "id",
      "major",
      "requirement_version",
      "result",
      "user_id",
    ]),
  JSON.stringify(checkColumns),
);
const profileColumns = publicColumns.rows
  .filter((row) => row.table_name === "profiles")
  .map((row) => row.column_name)
  .sort();
check(
  "profiles에는 학번·주민번호·소득금액 컬럼이 없다",
  !profileColumns.some((name) =>
    ["student_id", "student_number", "student_no", "resident_number", "income_amount"].includes(
      String(name),
    ),
  ),
  JSON.stringify(profileColumns),
);
check(
  "profiles 컬럼은 필요한 항목만 있다",
  JSON.stringify(profileColumns) ===
    JSON.stringify([
      "created_at",
      "grade",
      "has_parttime_job",
      "income_band",
      "major",
      "school",
      "semester_count",
      "updated_at",
      "user_id",
    ]),
  JSON.stringify(profileColumns),
);

// ── 9. updated_at 트리거 ─────────────────────────────────────────────────────
console.log("\n[9] updated_at 트리거");
const oldProfile = await runQuery<{ updated_at: string | Date }>(
  "select updated_at from public.profiles where user_id = $1",
  [USERS.bob],
);
await runQuery(
  "update public.profiles set updated_at = '2000-01-01T00:00:00+00:00' where user_id = $1",
  [USERS.bob],
);
await as("authenticated", USERS.bob, async () => {
  await runQuery("update public.profiles set grade = 3 where user_id = $1", [USERS.bob]);
});
const newProfile = await runQuery<{ updated_at: string | Date }>(
  "select updated_at from public.profiles where user_id = $1",
  [USERS.bob],
);
check(
  "profiles.updated_at이 자동 갱신된다",
  new Date(row0(newProfile.rows).updated_at).getTime() >
    new Date(row0(oldProfile.rows).updated_at).getTime(),
  `${row0(oldProfile.rows).updated_at} -> ${row0(newProfile.rows).updated_at}`,
);

// ── 10. job_postings RLS · 제약 · 공유 스키마 1:1 ─────────────────────────────
console.log("\n[10] job_postings RLS · 제약 · 공유 스키마");
const seededJobs = await as("service_role", null, async () => {
  const verified = await runQuery<{ id: string }>(
    `insert into public.job_postings
       (source, company, title, employment_type, job_categories, regions, required_specs,
        preferred_skills, min_gpa, starts_at, ends_at, deadline_type, summary,
        evidence_quote, source_url, status, verified_by, verified_at)
     values
       ('curated_db', '테스트기업', '프론트엔드 체험형 인턴', 'intern_exp',
        '["it_dev"]'::jsonb, '["seoul"]'::jsonb, '["folio"]'::jsonb,
        '["React"]'::jsonb, 3.0, '2026-12-01T09:00:00+09:00',
        '2027-01-10T18:00:00+09:00', 'fixed', '테스트 인턴 공고',
        '마감 2027-01-10', 'https://job.kyonggi.ac.kr/ko/intro/notice',
        'verified', $1, now())
     returning id`,
    [USERS.admin],
  );
  const draft = await runQuery<{ id: string }>(
    `insert into public.job_postings
       (company, title, employment_type, source_url, extract_hash)
     values
       ('초안기업', '비공개 초안 공고', 'intern_hire', 'https://example.test/job/draft', 'job-hash-1')
     returning id`,
  );
  const hidden = await runQuery<{ id: string }>(
    `insert into public.job_postings
       (company, title, employment_type, source_url, status, reject_reason)
     values
       ('숨김기업', '반려된 공고', 'contract', 'https://example.test/job/hidden', 'hidden', '마감됨')
     returning id`,
  );
  return {
    verifiedId: row0(verified.rows).id,
    draftId: row0(draft.rows).id,
    hiddenId: row0(hidden.rows).id,
  };
});

await as("service_role", null, async () => {
  await checkSchemaRow(
    "jobPosting",
    "job_postings",
    "id = $1",
    [seededJobs.verifiedId],
    jobPostingRowSchema,
  );
});

const anonJobRows = await as("anon", null, () =>
  runQuery<{ id: string }>("select id from public.job_postings"),
);
check(
  "anon은 verified job_postings만 볼 수 있다",
  anonJobRows.rows.length === 1 && row0(anonJobRows.rows).id === seededJobs.verifiedId,
  JSON.stringify(anonJobRows.rows),
);

const studentJobRows = await as("authenticated", USERS.alice, () =>
  runQuery<{ id: string }>("select id from public.job_postings"),
);
check(
  "일반 학생은 verified job_postings만 볼 수 있다",
  studentJobRows.rows.length === 1 && row0(studentJobRows.rows).id === seededJobs.verifiedId,
  JSON.stringify(studentJobRows.rows),
);

await expectDenied("일반 학생은 job_postings에 INSERT할 수 없다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(
      `insert into public.job_postings (company, title, employment_type, source_url)
       values ('침입', '불가', 'intern_exp', 'https://example.test/bad')`,
    ),
  ),
);

const studentUpdateJobs = await as("authenticated", USERS.alice, () =>
  runQuery("update public.job_postings set title = '변조' where id = $1 returning id", [
    seededJobs.verifiedId,
  ]),
);
check("일반 학생은 job_postings를 UPDATE할 수 없다", studentUpdateJobs.rows.length === 0);

const staffDraftInsert = await as("authenticated", USERS.staff, () =>
  runQuery<{ id: string }>(
    `insert into public.job_postings (company, title, employment_type, source_url)
     values ('장학팀등록', '현장실습 초안', 'field_practice', 'https://example.test/job/staff')
     returning id`,
  ),
);
check("staff 관리자는 job_postings 초안을 등록할 수 있다", staffDraftInsert.rows.length === 1);

const staffJobRows = await as("authenticated", USERS.staff, () =>
  runQuery<{ id: string }>("select id from public.job_postings"),
);
check(
  "staff 관리자는 draft·hidden을 포함한 전체 job_postings를 볼 수 있다",
  staffJobRows.rows.length === 4,
  `count=${staffJobRows.rows.length}`,
);

const staffVerify = await as("authenticated", USERS.staff, () =>
  runQuery(
    "update public.job_postings set status = 'verified', verified_by = $2, verified_at = now() where id = $1 returning id",
    [row0(staffDraftInsert.rows).id, USERS.staff],
  ),
);
check("staff 관리자는 job_postings를 verified로 승인할 수 있다", staffVerify.rows.length === 1);

await expectDenied("잘못된 source_url은 거부된다", () =>
  as("service_role", null, () =>
    runQuery(
      `insert into public.job_postings (company, title, employment_type, source_url)
       values ('오류기업', '잘못된 URL', 'intern_exp', 'javascript:alert(1)')`,
    ),
  ),
);

await expectDenied("마감 시각이 시작 시각보다 빠르면 거부된다", () =>
  as("service_role", null, () =>
    runQuery(
      `insert into public.job_postings (company, title, employment_type, starts_at, ends_at, source_url)
       values ('오류기업', '역전 날짜', 'intern_exp', '2027-02-01T09:00:00+09:00', '2027-01-01T09:00:00+09:00', 'https://example.test/date')`,
    ),
  ),
);

await expectDenied("동일 extract_hash 중복 초안은 거부된다", () =>
  as("service_role", null, () =>
    runQuery(
      `insert into public.job_postings (company, title, employment_type, source_url, extract_hash)
       values ('중복기업', '중복 공고', 'intern_exp', 'https://example.test/dup', 'job-hash-1')`,
    ),
  ),
);

// ── 11. AI 일일 예산 상한 (ai_daily_usage + consume_ai_daily_budget) ───────────
console.log("\n[11] AI 일일 예산 상한");

await expectDenied("anon은 ai_daily_usage를 읽지 못한다", () =>
  as("anon", null, () => runQuery("select * from public.ai_daily_usage")),
);
await expectDenied("일반 학생은 ai_daily_usage를 읽지 못한다", () =>
  as("authenticated", USERS.alice, () => runQuery("select * from public.ai_daily_usage")),
);
await expectDenied("일반 학생은 ai_daily_usage에 INSERT할 수 없다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery(
      `insert into public.ai_daily_usage (usage_date, scope, bucket_key, count)
       values ('2026-12-23', 'global', 'all', 0)`,
    ),
  ),
);

const budgetFnInfo = await runQuery<{
  anon_exec: boolean;
  auth_exec: boolean;
  prosecdef: boolean;
  proconfig: string[] | null;
}>(
  `select has_function_privilege('anon', p.oid, 'execute') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
          p.prosecdef,
          p.proconfig
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'consume_ai_daily_budget'`,
);
const budgetFn = budgetFnInfo.rows[0];
check(
  "consume_ai_daily_budget는 anon·authenticated 실행 불가 + security definer + search_path 고정이다",
  budgetFn?.anon_exec === false &&
    budgetFn?.auth_exec === false &&
    budgetFn?.prosecdef === true &&
    Array.isArray(budgetFn?.proconfig) &&
    budgetFn.proconfig.some((entry) => entry.startsWith("search_path=")),
  JSON.stringify(budgetFn),
);

await as("service_role", null, async () => {
  const r1 = await runQuery<{
    allowed: boolean;
    reason: string;
    user_count: number;
    global_count: number;
  }>("select * from public.consume_ai_daily_budget('2026-12-23', $1, 'explain', 2, 3)", [
    USERS.alice,
  ]);
  check(
    "첫 호출은 허용되고 user=1, global=1이다",
    row0(r1.rows).allowed === true &&
      row0(r1.rows).reason === "ok" &&
      row0(r1.rows).user_count === 1 &&
      row0(r1.rows).global_count === 1,
    JSON.stringify(r1.rows),
  );

  const r2 = await runQuery<{
    allowed: boolean;
    reason: string;
    user_count: number;
    global_count: number;
  }>("select * from public.consume_ai_daily_budget('2026-12-23', $1, 'explain', 2, 3)", [
    USERS.alice,
  ]);
  check(
    "두 번째 호출은 허용되고 user=2, global=2이다",
    row0(r2.rows).allowed === true &&
      row0(r2.rows).user_count === 2 &&
      row0(r2.rows).global_count === 2,
    JSON.stringify(r2.rows),
  );

  const r3 = await runQuery<{
    allowed: boolean;
    reason: string;
    user_count: number;
    global_count: number;
  }>("select * from public.consume_ai_daily_budget('2026-12-23', $1, 'explain', 2, 3)", [
    USERS.alice,
  ]);
  check(
    "유저 상한 초과 시 거부되고 global count는 증가하지 않는다",
    row0(r3.rows).allowed === false &&
      row0(r3.rows).reason === "user_limit_exceeded" &&
      row0(r3.rows).user_count === 2 &&
      row0(r3.rows).global_count === 2,
    JSON.stringify(r3.rows),
  );

  const r4 = await runQuery<{
    allowed: boolean;
    reason: string;
    user_count: number;
    global_count: number;
  }>("select * from public.consume_ai_daily_budget('2026-12-23', $1, 'explain', 2, 3)", [
    USERS.bob,
  ]);
  check(
    "다른 유저의 호출은 global=3으로 허용된다",
    row0(r4.rows).allowed === true &&
      row0(r4.rows).user_count === 1 &&
      row0(r4.rows).global_count === 3,
    JSON.stringify(r4.rows),
  );

  const r5 = await runQuery<{
    allowed: boolean;
    reason: string;
    user_count: number;
    global_count: number;
  }>("select * from public.consume_ai_daily_budget('2026-12-23', $1, 'explain', 2, 3)", [
    USERS.bob,
  ]);
  check(
    "전체 상한 초과 시 거부되고 user count는 증가하지 않는다",
    row0(r5.rows).allowed === false &&
      row0(r5.rows).reason === "global_limit_exceeded" &&
      row0(r5.rows).user_count === 1 &&
      row0(r5.rows).global_count === 3,
    JSON.stringify(r5.rows),
  );

  const bobRow = await runQuery<{ count: number }>(
    `select count from public.ai_daily_usage
      where usage_date = '2026-12-23' and scope = 'user:explain' and bucket_key = $1`,
    [USERS.bob],
  );
  check("DB에 저장된 bob 카운트는 그대로 1이다", row0(bobRow.rows).count === 1);
});

// 20270102000000_chat_budget.sql: 챗봇은 사람별 횟수도 전체 횟수도 따로 센다
await as("service_role", null, async () => {
  const use = async (day: string, user: string, feature: string, limits: string) => {
    const row = row0((await runQuery<{ reason: string; user_count: number; global_count: number }>(`select * from public.consume_ai_daily_budget('${day}', '${user}', '${feature}', ${limits})`)).rows);
    return `${row.reason} ${row.user_count} ${row.global_count}`;
  };
  await use("2027-01-02", "s1", "explain", "20, 300");
  const first = await use("2027-01-02", "s1", "chat", "2, 3");
  check("챗봇의 첫 질문은 장학금 설명 횟수와 섞이지 않는다", first === "ok 1 1", first);
  await use("2027-01-02", "s1", "chat", "2, 3");
  const person = await use("2027-01-02", "s1", "chat", "2, 3");
  check("챗봇은 사람마다 한도까지만 묻는다", person === "user_limit_exceeded 2 2", person);
  await use("2027-01-02", "s2", "chat", "2, 3");
  const all = await use("2027-01-02", "s3", "chat", "2, 3");
  check("챗봇 전체 한도를 넘으면 새 사람도 막는다", all === "global_limit_exceeded 0 3", all);
  const others = await use("2027-01-02", "s3", "explain", "20, 300");
  check("챗봇이 막혀도 장학금 설명은 계속 쓴다", others === "ok 1 2", others);
  const jobs = await use("2027-01-02", "s3", "jobs_recommend", "20, 300");
  check("다른 기능은 전처럼 전체 횟수를 같이 센다", jobs === "ok 1 3", jobs);
});
await expectDenied("모르는 기능 이름으로는 셀 수 없다", () =>
  as("service_role", null, () => runQuery("select * from public.consume_ai_daily_budget('2027-01-02', 's1', 'chatbot', 2, 3)")),
);
await expectDenied("학생은 챗봇 횟수를 직접 셀 수 없다", () =>
  as("authenticated", USERS.alice, () => runQuery("select * from public.consume_ai_daily_budget('2027-01-02', 's1', 'chat', 2, 3)")),
);

// ── 12. youth_policies (온통청년 청년정책API 캐시) ────────────────────────────
console.log("\n[12] youth_policies (온통청년 청년정책API)");
await as("service_role", null, async () => {
  await runQuery(
    `insert into public.youth_policies
       (plcy_no, title, lclsf_nm, mclsf_nm, keywords, summary, support,
        min_age, max_age, age_limited, regions, zip_codes, is_nationwide,
        start_date, end_date, date_source, source_url)
     values
       ('R202612210001', '경기 청년 월세 지원', '주거', '주거비 지원',
        '["월세","주거비"]'::jsonb, '월세 지원 사업', '월 20만원',
        19, 34, true, '["경기","수원"]'::jsonb, '["41117"]'::jsonb, false,
        '2026-12-15', '2027-01-15', 'apply',
        'https://www.youthcenter.go.kr/youthPolicy/ythPlcyTotalSearch/ythPlcyDetail/R202612210001')`,
  );
  await expectDenied("source_url이 http(s)가 아니면 거부", () =>
    runQuery(
      `insert into public.youth_policies (plcy_no, title, source_url)
       values ('R_BAD_URL', '잘못된 URL', 'javascript:alert(1)')`,
    ),
  );
  await expectDenied("end_date < start_date이면 거부", () =>
    runQuery(
      `insert into public.youth_policies (plcy_no, title, start_date, end_date, source_url)
       values ('R_BAD_DATE', '역전 날짜', '2027-02-01', '2027-01-01', 'https://example.test/p')`,
    ),
  );
  await expectDenied("max_age < min_age이면 거부", () =>
    runQuery(
      `insert into public.youth_policies (plcy_no, title, min_age, max_age, source_url)
       values ('R_BAD_AGE', '역전 나이', 34, 19, 'https://example.test/p')`,
    ),
  );
});

await as("anon", null, async () => {
  const rows = await runQuery<{ plcy_no: string }>(
    "select plcy_no from public.youth_policies where plcy_no = 'R202612210001'",
  );
  check("anon은 youth_policies를 읽을 수 있다", rows.rows.length === 1);
});
await expectDenied("anon은 youth_policies를 쓸 수 없다", () =>
  as("anon", null, () =>
    runQuery(
      `insert into public.youth_policies (plcy_no, title, source_url)
       values ('R_ANON', '차단', 'https://example.test/p')`,
    ),
  ),
);

await as("authenticated", USERS.alice, async () => {
  const rows = await runQuery<{ plcy_no: string }>(
    "select plcy_no from public.youth_policies where plcy_no = 'R202612210001'",
  );
  check("authenticated는 youth_policies를 읽을 수 있다", rows.rows.length === 1);
});
await expectDenied("authenticated는 youth_policies를 수정할 수 없다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery("update public.youth_policies set title = '변조' where plcy_no = 'R202612210001'"),
  ),
);
await expectDenied("authenticated는 youth_policies를 지울 수 없다", () =>
  as("authenticated", USERS.alice, () =>
    runQuery("delete from public.youth_policies where plcy_no = 'R202612210001'"),
  ),
);

// ── 위키: 재료는 총괄만, 조각은 검수된 것만 학생에게 ─────────────────────────
console.log("\n[위키] source_docs · wiki_docs · wiki_blocks · wiki_notes");
const wikiMd = `---
title: "[시험] 위키 '문서'"
category: course
school: 경기대학교
applies_to: 재학생
questions:
  - 재수강 몇 점부터 돼?
sources:
  - title: 재수강 안내
    kind: official
    url: https://example.test/retake
    seen: original
    checked_on: 2027-01-01
  - title: 직접 정리한 메모
    kind: memo
    checked_on: 2026-12-31
    note: 글 주소는 남기지 않는다
---

# [시험] 위키 '문서'

<!-- 출처 1 -->

C+ 이하만 된다. \\ 역슬래시와 "따옴표"도 그대로여야 한다.

## 할 일

<!-- 출처 1 · 2020-01-01까지 -->

1. 지난 일이다.

## 놓치기 쉬운 것

<!-- 출처 1, 2 -->

- 같은 과목이 열려야 한다.

## 확인하지 못한 것

<!-- 출처 1 -->

- 횟수 제한
`;
const wikiDoc = parseDoc("course/wiki-test", wikiMd);
const wikiNotes = parseMemo(
  "test",
  "## 1. 수강신청\n\n확인 범위: 글 2개.\n\n- **메뉴를 확인한다.** 헷갈린 글이 있었다. 근거: 글 2개. **확실성: 애매.**\n\n## 추가 공식 확인 대기\n\n1. 정정 기간\n",
).map((note) => (note.kind === "fact" ? { ...note, doc_slug: "course/wiki-test" } : note));
check(
  "메모를 요지·근거·확실성과 확인 대기로 나눈다",
  wikiNotes.length === 2 &&
    wikiNotes[0]?.content === "메뉴를 확인한다. 헷갈린 글이 있었다." &&
    wikiNotes[0].evidence === "글 2개." &&
    wikiNotes[0].certainty === "애매" &&
    wikiNotes[1]?.kind === "to_check" &&
    wikiNotes[1].content === "정정 기간",
  JSON.stringify(wikiNotes),
);
for (const [name, broken] of [
  ["출처 줄이 없는 조각", wikiMd.replace("<!-- 출처 1, 2 -->\n\n", "")],
  ["없는 출처 번호", wikiMd.replace("출처 1, 2", "출처 1, 3")],
  ["주소 없는 학교 안내", wikiMd.replace("    url: https://example.test/retake\n", "")],
] as const) {
  let message = "";
  try {
    parseDoc("course/wiki-test", broken);
  } catch (error) {
    message = String(error);
  }
  check(`${name}: 읽다가 멈춘다`, message !== "");
}
// 넣는 SQL은 한 거래로 돌린다(임시 표를 쓴다)
const loadWiki = async (sql: string): Promise<void> => {
  try {
    await db.exec(`begin;\n${sql}commit;`);
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
};
await as("service_role", null, async () => {
  await loadWiki(docsSql([wikiDoc]));
  await loadWiki(notesSql("직접 정리한 메모", wikiNotes));
  await loadWiki(notesSql("직접 정리한 메모", wikiNotes));
});
const wikiRow = async (): Promise<WikiDoc> => row0<WikiDoc>((await runQuery<WikiDoc & DbRow>(EXPORT_SQL)).rows);
check("DB에 넣은 문서를 MD로 꺼내면 처음과 같다", renderDoc(await wikiRow()) === wikiMd, renderDoc(await wikiRow()));
const noteRows = await runQuery<{ kind: string; status: string; linked: boolean }>(
  "select kind, status, doc_id is not null and source_id is not null as linked from public.wiki_notes order by kind",
);
check(
  "메모는 두 번 넣어도 한 줄이고 문서와 이어진다",
  JSON.stringify(noteRows.rows) ===
    JSON.stringify([
      { kind: "fact", status: "used", linked: true },
      { kind: "to_check", status: "new", linked: false },
    ]),
  JSON.stringify(noteRows.rows),
);

const wikiTables = ["source_docs", "wiki_docs", "wiki_blocks", "wiki_block_sources"] as const;
const visible = async (): Promise<string> =>
  (await Promise.all(wikiTables.map(async (name) => (await runQuery(`select 1 from public.${name}`)).rows.length))).join();
const ready = async (): Promise<readonly { role: string; kind: string; sources: readonly { title: string }[] }[]> =>
  (await runQuery<DbRow & { role: string; kind: string; sources: readonly { title: string }[] }>(
    "select role, kind, sources from public.wiki_ready order by position",
  )).rows;
const statuses = async (): Promise<string> =>
  (await runQuery<{ status: string }>("select status from public.wiki_blocks order by position")).rows.map((row) => row.status).join();
const verifyWiki = () => runQuery("update public.wiki_blocks set status = 'verified', verified_at = clock_timestamp()");

await as("anon", null, async () => check("검수 전에는 학생에게 아무것도 안 보인다", (await visible()) === "0,0,0,0", await visible()));
await as("authenticated", USERS.staff, async () => {
  check("학교 담당자는 검수 전 조각을 본다", (await visible()) === "2,1,4,5", await visible());
  check("학교 담당자는 메모를 못 본다", (await runQuery("select 1 from public.wiki_notes")).rows.length === 0);
});
await as("authenticated", USERS.admin, async () =>
  check("총괄은 메모를 본다", (await runQuery("select 1 from public.wiki_notes")).rows.length === 2),
);
await as("authenticated", USERS.alice, async () =>
  check("학생은 메모를 못 본다", (await runQuery("select 1 from public.wiki_notes")).rows.length === 0),
);
await expectDenied("anon은 메모 표를 읽을 수 없다", () => as("anon", null, () => runQuery("select 1 from public.wiki_notes")));
await expectDenied("anon은 조각을 고칠 수 없다", () => as("anon", null, () => runQuery("update public.wiki_blocks set body_md = '변조'")));
const studentInserts = (table: string, columns: string, values: string) => () =>
  as("authenticated", USERS.alice, () => runQuery(`insert into public.${table} (${columns}) values (${values})`));
await expectDenied(
  "학생은 주제를 넣을 수 없다",
  studentInserts("wiki_docs", "slug, category, title, applies_to, questions", `'course/fake', 'course', '가짜', '재학생', '["물음"]'`),
);
await expectDenied(
  "학생은 메모를 넣을 수 없다",
  studentInserts("wiki_notes", "school, note_key, kind, origin, topic, content", "'경기대학교', 'x/1', 'fact', 'student', '주제', '내용'"),
);
await expectDenied("학교 안내는 주소 없이 넣을 수 없다", () =>
  runQuery("insert into public.source_docs (kind, title, seen, checked_on) values ('official', '주소 없음', 'original', '2027-01-01')"),
);
await expectDenied("검수한 때 없이 verified로 바꿀 수 없다", () => runQuery("update public.wiki_blocks set status = 'verified'"));

await verifyWiki();
await as("anon", null, async () => {
  check("검수하면 끝난 조각과 확인 못 한 것만 빼고 보인다", (await visible()) === "2,1,2,3", await visible());
  const rows = await ready();
  check(
    "창구는 조각마다 자기 출처만 준다",
    rows.map((row) => `${row.role}/${row.kind}/${row.sources.length}`).join() === "answer/official/1,caution/tip/2",
    JSON.stringify(rows),
  );
});
await as("service_role", null, async () => check("서버 키로 읽어도 창구는 쓸 수 있는 조각만 준다", (await ready()).length === 2));

await loadWiki(docsSql([wikiDoc]));
check("같은 내용을 다시 넣으면 검수 상태가 그대로다", (await statuses()) === "verified,verified,verified,verified");
const changed = (body: string): WikiDoc => ({
  ...wikiDoc,
  blocks: wikiDoc.blocks.map((block) => (block.role === "caution" ? { ...block, body_md: body } : block)),
});
await loadWiki(docsSql([changed("- 바뀐 글")]));
check("글이 바뀐 조각만 검수 전이 된다", (await statuses()) === "verified,verified,draft,verified", await statuses());
await verifyWiki();

await runQuery("update public.source_docs set content_hash = 'a' where kind = 'official'");
check("원문 지문을 처음 적을 때는 그대로다", !(await statuses()).includes("draft"));
await runQuery(
  `insert into public.wiki_docs (slug, category, title, applies_to, questions) values ('course/wiki-other', 'course', '다른 주제', '재학생', '["물음"]')`,
);
await runQuery(
  `insert into public.wiki_blocks (doc_id, position, role, body_md, status, verified_at)
   select id, 0, 'answer', '다른 원문을 쓰는 조각', 'verified', now() from public.wiki_docs where slug = 'course/wiki-other'`,
);
check("출처가 없는 조각은 검수돼도 창구에 안 나온다", !(await ready()).some((row) => row.sources.length === 0) && (await ready()).length === 2);
await runQuery("update public.source_docs set content_hash = 'b' where kind = 'official'");
const after = await runQuery<{ slug: string; status: string }>(
  "select distinct d.slug, b.status from public.wiki_blocks b join public.wiki_docs d on d.id = b.doc_id order by d.slug",
);
check(
  "원문이 바뀌면 그 원문을 쓰는 조각만 검수 전이 된다",
  JSON.stringify(after.rows) ===
    JSON.stringify([
      { slug: "course/wiki-other", status: "verified" },
      { slug: "course/wiki-test", status: "draft" },
    ]),
  JSON.stringify(after.rows),
);
await runQuery("delete from public.wiki_docs where slug = 'course/wiki-other'");
await verifyWiki();
const anySource = row0(
  (await runQuery<{ id: string }>("select id from public.sources limit 1")).rows,
  "수집 출처",
).id;
await runQuery(
  "insert into public.notices (source_id, url, title, content_hash) values ($1, 'https://example.test/retake', '재수강 안내', 'c')",
  [anySource],
);
check("공지 수집이 같은 주소를 새로 읽어도 검수 전이 된다", (await statuses()) === "draft,draft,draft,draft", await statuses());

await verifyWiki();
await as("authenticated", USERS.staff, () => runQuery("update public.wiki_blocks set body_md = '- 담당자가 고친 글' where role = 'caution'"));
check("DB에서 글만 고치면 검수 전이 된다", (await statuses()) === "verified,verified,draft,verified", await statuses());
await as("authenticated", USERS.staff, () =>
  runQuery("update public.wiki_blocks set body_md = '- 담당자가 고치고 확인한 글', status = 'verified', verified_at = clock_timestamp() where role = 'caution'"),
);
check("고치면서 검수하면 그대로 보인다", (await statuses()) === "verified,verified,verified,verified", await statuses());
await expectDenied("담당자가 고친 조각을 파일이 덮어쓰지 못한다", () => loadWiki(docsSql([changed("- 파일의 옛 글")])));
check("막힌 뒤에도 담당자의 글이 남아 있다", (await wikiRow()).blocks[2]?.body_md === "- 담당자가 고치고 확인한 글");

// 파일에서 글을 나누거나 없앤 경우
const fromFile = (slug: string): WikiDoc => ({
  ...wikiDoc,
  slug,
  blocks: wikiDoc.blocks.slice(0, 1).map((block) => ({
    ...block,
    sources: block.sources.map((source) => ({ ...source, url: `https://example.test/${slug}` })),
  })),
});
const wikiLeft = async (): Promise<string> =>
  (
    await runQuery<{ name: string }>(
      "select slug as name from public.wiki_docs union all select url from public.source_docs where url like '%/course/%' order by name",
    )
  ).rows.map(({ name }) => name).join();
await loadWiki(docsSql([fromFile("course/wiki-old")]));
await loadWiki(docsSql([fromFile("course/wiki-new")]));
check(
  "파일에서 없앤 글은 그 글만 쓰던 원문과 함께 지워지고, 담당자가 고친 글은 남는다",
  (await wikiLeft()) === "course/wiki-new,course/wiki-test,https://example.test/course/wiki-new",
  await wikiLeft(),
);

// 검수 기록(docs/wiki/_review.tsv)대로만 열린다
const reviewDoc = fromFile("course/wiki-review");
const reviewed = (body: string, open = true): WikiReview => ({ slug: reviewDoc.slug, heading: null, open, print: blockPrint(body), checkedOn: "2027-01-02", why: "공식 원문과 맞음" });
const seenBody = reviewDoc.blocks[0]?.body_md ?? "";
const reviewState = async (): Promise<string> =>
  (await runQuery<{ status: string }>("select b.status from public.wiki_blocks b join public.wiki_docs d on d.id = b.doc_id where d.slug = 'course/wiki-review'")).rows.map((row) => row.status).join();
const review = (one: WikiReview) => loadWiki(reviewSql([one]));
check("검수 기록은 적은 대로 다시 읽힌다", JSON.stringify(parseReview(`# 설명\n${REVIEW_HEAD}\n${reviewLine(reviewed(seenBody))}\n`)) === JSON.stringify([reviewed(seenBody)]));
check("검수한 뒤 글이 바뀌면 다시 볼 것으로 나온다", needsReview([reviewDoc], [reviewed(seenBody)]).length === 0 && needsReview([reviewDoc], [reviewed("다른 글")]).length === 1);
await loadWiki(docsSql([fromFile("course/wiki-new"), reviewDoc]));
await review(reviewed(seenBody));
check("원문과 맞춰 본 글은 열린다", (await reviewState()) === "verified", await reviewState());
await expectDenied("본 글과 DB의 글이 다르면 멈춘다", () => review(reviewed("본 적 없는 글")));
check("멈춘 뒤에는 그 앞의 상태가 남는다", (await reviewState()) === "verified", await reviewState());
await loadWiki(reviewSql([{ ...reviewed(row0((await runQuery<{ body_md: string }>("select b.body_md from public.wiki_blocks b join public.wiki_docs d on d.id = b.doc_id where d.slug = 'course/wiki-new'")).rows, "새 글").body_md), slug: "course/wiki-new" }]));
check("기록에서 뺀 글은 닫힌다", (await reviewState()) === "draft", await reviewState());
check("담당자가 직접 검수한 글은 기록이 닫지 못한다", (await statuses()).includes("verified"));

// 총괄이 숨긴 글
await loadWiki(docsSql([fromFile("course/wiki-new"), reviewDoc]));
await review(reviewed(seenBody));
await runQuery("update public.wiki_blocks b set status = 'hidden' from public.wiki_docs d where d.id = b.doc_id and d.slug = 'course/wiki-review'");
await loadWiki(docsSql([fromFile("course/wiki-new"), reviewDoc]));
check("숨긴 글은 같은 글을 다시 넣어도 숨긴 채로 있다", (await reviewState()) === "hidden", await reviewState());
await expectDenied("숨긴 글을 그대로 다시 열지 못한다", () => review(reviewed(seenBody)));
const fixedDoc: WikiDoc = { ...reviewDoc, blocks: reviewDoc.blocks.map((block) => ({ ...block, body_md: "고친 글이다." })) };
await loadWiki(docsSql([fromFile("course/wiki-new"), fixedDoc]));
await review(reviewed("고친 글이다."));
check("숨긴 글을 고쳐서 다시 검수하면 열린다", (await reviewState()) === "verified", await reviewState());

// 20270102010000_chat_flags.sql
console.log("\n[챗봇의 틀렸어요] chat_flags");
const flaggedBlock = row0((await runQuery<{ id: string }>("select b.id from public.wiki_blocks b join public.wiki_docs d on d.id = b.doc_id where d.slug = 'course/wiki-review'")).rows, "신고할 조각").id;
const flag = (columns: string, values: string) => runQuery(`insert into public.chat_flags (${columns}) values (${values})`);
await as("service_role", null, async () => {
  await flag("block_id, reason, written", `'${flaggedBlock}', 'date', true`);
  await flag("answer_id, ask, reason", "'day:transfer', 'when', 'date'");
  await flag("answer_id, reason", "'cert:컴퓨터활용능력 1급|컴퓨터활용능력 2급', 'amount'");
  await flag("answer_id, reason", "'credits', 'off'");
});
for (const [name, columns, values] of [
  ["무엇이 틀렸는지 없는 것", "reason", "'date'"],
  ["글과 자료를 둘 다 적은 것", "block_id, answer_id, reason", `'${flaggedBlock}', 'credits', 'date'`],
  ["정해 두지 않은 까닭", "answer_id, reason", "'credits', '직접 쓴 글'"],
  ["학생이 쓴 글처럼 생긴 것", "answer_id, reason", "'제가 기초수급자인데 이 답이 틀렸어요', 'other'"],
] as const) {
  await expectDenied(`${name}은 넣을 수 없다`, () => as("service_role", null, () => flag(columns, values)));
}
for (const [role, user] of [["anon", null], ["authenticated", USERS.alice], ["authenticated", USERS.staff]] as const) {
  await expectDenied(`${role}(${user ? "로그인" : "손님"})은 직접 읽지 못한다`, () => as(role, user, () => runQuery("select 1 from public.chat_flags")));
}
await runQuery("delete from public.wiki_docs where slug = 'course/wiki-review'");
check("글을 지우면 그 글에 달린 것만 같이 지워진다", (await runQuery("select 1 from public.chat_flags")).rows.length === 3);

const wikiFolder = fileURLToPath(new URL("../../docs/wiki", import.meta.url));
const realDocs = readDocs(wikiFolder);
const realReviews = parseReview(fs.readFileSync(`${wikiFolder}/_review.tsv`, "utf8"));
check("저장소의 위키 글은 모두 원문과 맞춰 본 기록이 있다", needsReview(realDocs, realReviews).length === 0, needsReview(realDocs, realReviews).join(", "));
const memoOnly = new Set(realDocs.flatMap((doc) => doc.blocks.filter((block) => block.sources.every((source) => source.kind === "memo")).map((block) => `${doc.slug}/${block.heading}`)));
check("학생 메모만 근거인 글은 열지 않는다", !realReviews.some((one) => one.open && memoOnly.has(`${one.slug}/${one.heading}`)));

await db.close();

console.log(`\n결과: ${passed} 통과, ${failures.length} 실패`);
if (failures.length > 0) {
  console.log("실패 목록:", failures.join(", "));
  process.exit(1);
}
