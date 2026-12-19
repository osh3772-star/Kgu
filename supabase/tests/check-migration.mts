import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";

import {
  adminSchema,
  documentSchema,
  fitRuleSetRowSchema,
  graduationCheckSchema,
  graduationRequirementSchema,
  interestSchema,
  noticeExtractionSchema,
  noticeSchema,
  notificationSchema,
  profileSchema,
  scheduleSchema,
  scholarshipRuleSchema,
  sourceSchema,
} from "../../packages/shared/src/schemas.ts";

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

  -- Supabase Storage 흉내: 버킷·객체 테이블과 storage.foldername(). 실제 Supabase처럼 objects에 RLS를 켜 둔다.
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
    bucket_id text not null references storage.buckets (id),
    name text not null,
    owner uuid default auth.uid(),
    unique (bucket_id, name)
  );
  create function storage.foldername(name text)
  returns text[]
  language sql
  immutable
  as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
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
    ('${USERS.bob}');
`);

// ── 시드 (service_role) ──────────────────────────────────────────────────────
const seed = await as("service_role", null, async () => {
  await runQuery("insert into public.admins (user_id) values ($1)", [
    USERS.admin,
  ]);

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

  return {
    sourceId,
    igSourceId: row0(igSource.rows).id,
    noticeId,
    ruleId,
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
  "documents",
  "fit_rule_sets",
  "graduation_checks",
  "graduation_requirements",
  "interests",
  "notice_extractions",
  "notices",
  "notifications",
  "profiles",
  "schedules",
  "scholarship_rules",
  "sources",
];
check(
  "테이블 13개가 모두 있다",
  tables.rows.length === expectedTables.length &&
    expectedTables.every((name) => tables.rows.some((row) => row.relname === name)),
  JSON.stringify(tables.rows.map((row) => row.relname)),
);
check(
  "테이블 13개 모두 RLS가 켜져 있다",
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
  "모든 테이블에 정책이 하나 이상 있다",
  expectedTables.every((name) =>
    policyCounts.rows.some((row) => row.tablename === name && row.policies > 0),
  ),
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
  document_category: ["self_intro", "transcript", "certificate", "language", "other"],
  extraction_status: ["pending_review", "approved", "rejected"],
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
    "관리자는 본인 관리자 행을 본다",
    adminSelf.rows.length === 1 && row0(adminSelf.rows).user_id === USERS.admin,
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
});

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
// 서류 보관함(documents)은 학생 본인만 보는 파일 경로를 저장한다(2026-12-19 결정, RLS·Storage 정책으로 본인만 접근).
// 그 밖의 테이블, 특히 남은 학점 확인(graduation_checks)에는 여전히 파일 경로를 두지 않는다.
const DOCUMENT_VAULT_ALLOWED = new Set(["documents.storage_path"]);
const sensitiveFound = publicColumns.rows.filter(
  (row) =>
    forbiddenColumns.includes(String(row.column_name).toLowerCase()) &&
    !DOCUMENT_VAULT_ALLOWED.has(`${row.table_name}.${String(row.column_name).toLowerCase()}`),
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

// ── 10. 서류 보관함 (documents + Storage) ────────────────────────────────────
console.log("\n[10] 서류 보관함");
const bucketRows = await runQuery<{ public: boolean; allowed_mime_types: string[] }>(
  "select public, allowed_mime_types from storage.buckets where id = 'documents'",
);
check(
  "documents 버킷은 비공개다",
  bucketRows.rows.length === 1 && row0(bucketRows.rows).public === false,
  JSON.stringify(bucketRows.rows),
);
const aliceDocId = await as("authenticated", USERS.alice, async () => {
  const inserted = await runQuery<{ id: string; user_id: string }>(
    `insert into public.documents (category, title, storage_path)
     values ('certificate', '정보처리기사(가상)', $1)
     returning id, user_id`,
    [`${USERS.alice}/cert.pdf`],
  );
  check(
    "학생은 본인 서류를 넣고 user_id가 자동으로 본인이 된다",
    row0(inserted.rows).user_id === USERS.alice,
  );
  await expectDenied("학생은 남의 폴더 경로로 서류를 넣을 수 없다", () =>
    runQuery(
      `insert into public.documents (category, title, storage_path)
       values ('certificate', '남의 폴더', $1)`,
      [`${USERS.bob}/cert.pdf`],
    ),
  );
  await expectDenied("서류 경로에 ..를 쓸 수 없다", () =>
    runQuery(
      `insert into public.documents (category, title, storage_path)
       values ('other', '상위 폴더', $1)`,
      [`${USERS.alice}/../x.pdf`],
    ),
  );
  await expectDenied("학생은 남의 user_id로 서류를 넣을 수 없다", () =>
    runQuery(
      `insert into public.documents (user_id, category, title) values ($1, 'other', '남의 서류')`,
      [USERS.bob],
    ),
  );
  const uploaded = await runQuery(
    `insert into storage.objects (bucket_id, name) values ('documents', $1)`,
    [`${USERS.alice}/cert.pdf`],
  );
  check("학생은 본인 폴더에 파일을 올릴 수 있다", uploaded.affectedRows === 1);
  await expectDenied("학생은 남의 폴더에 파일을 올릴 수 없다", () =>
    runQuery(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [
      `${USERS.bob}/hack.pdf`,
    ]),
  );
  await expectDenied("폴더 없이 버킷 맨 위에 파일을 올릴 수 없다", () =>
    runQuery(`insert into storage.objects (bucket_id, name) values ('documents', 'top.pdf')`),
  );
  return row0(inserted.rows).id;
});
await checkSchemaRow("document", "documents", "id = $1", [aliceDocId], documentSchema);
await as("authenticated", USERS.bob, async () => {
  const docs = await runQuery("select * from public.documents");
  check("다른 학생은 남의 서류를 한 건도 못 본다", docs.rows.length === 0);
  const files = await runQuery("select * from storage.objects where bucket_id = 'documents'");
  check("다른 학생은 남의 파일을 한 건도 못 본다", files.rows.length === 0);
  const edited = await runQuery("update public.documents set title = '변조'");
  check("다른 학생은 남의 서류를 고칠 수 없다", edited.affectedRows === 0);
  const removedFiles = await runQuery("delete from storage.objects where bucket_id = 'documents'");
  check("다른 학생은 남의 파일을 지울 수 없다", removedFiles.affectedRows === 0);
});
await as("authenticated", USERS.admin, async () => {
  const docs = await runQuery("select * from public.documents");
  check("관리자도 학생 서류는 못 본다", docs.rows.length === 0);
  const files = await runQuery("select * from storage.objects where bucket_id = 'documents'");
  check("관리자도 학생 파일은 못 본다", files.rows.length === 0);
});
await as("anon", null, async () => {
  await expectDenied("anon은 서류를 읽지 못한다", () =>
    runQuery("select * from public.documents"),
  );
  const files = await runQuery("select * from storage.objects where bucket_id = 'documents'");
  check("anon은 파일을 한 건도 못 본다", files.rows.length === 0);
});
await as("authenticated", USERS.alice, async () => {
  const mine = await runQuery("select * from public.documents");
  check("학생은 본인 서류를 본다", mine.rows.length === 1);
  const myFiles = await runQuery("select * from storage.objects where bucket_id = 'documents'");
  check("학생은 본인 파일을 본다", myFiles.rows.length === 1);
  const removed = await runQuery("delete from public.documents where id = $1", [aliceDocId]);
  check("학생은 본인 서류를 지울 수 있다", removed.affectedRows === 1);
});

// ── 11. AI 추출 검토 ─────────────────────────────────────────────────────────
console.log("\n[11] AI 추출 검토");
const extractionIds = await as("service_role", null, async () => {
  const approveTarget = await runQuery<{ id: string; status: string }>(
    `insert into public.notice_extractions (source_url, engine, model_id, extracted, evidence_quote)
     values ('https://example.test/notices/ai-1', 'gemini', 'test-model',
       '{"kind":"scholarship","title":"가상 장학 신청","startsAt":"2027-01-02T09:00:00+09:00","endsAt":"2027-01-10T18:00:00+09:00","target":{"grades":[2,3]}}'::jsonb,
       '신청 기간: 2027. 1. 2. ~ 1. 10.')
     returning id, status`,
  );
  const rejectTarget = await runQuery<{ id: string }>(
    `insert into public.notice_extractions (source_url, engine, extracted)
     values ('https://example.test/notices/ai-2', 'demo-fallback',
       '{"kind":"tax","title":"반려할 초안"}'::jsonb)
     returning id`,
  );
  check(
    "AI 추출 결과는 기본으로 검토 대기 상태다",
    row0(approveTarget.rows).status === "pending_review",
  );
  return { approve: row0(approveTarget.rows).id, reject: row0(rejectTarget.rows).id };
});
await checkSchemaRow(
  "noticeExtraction",
  "notice_extractions",
  "id = $1",
  [extractionIds.approve],
  noticeExtractionSchema,
);
await expectDenied("원문 링크 없는 추출 결과는 저장되지 않는다", () =>
  runQuery(
    `insert into public.notice_extractions (source_url, engine, extracted)
     values (null, 'gemini', '{}'::jsonb)`,
  ),
);
await expectDenied("검토 시각 없이 승인 상태로 둘 수 없다", () =>
  runQuery(
    `insert into public.notice_extractions (source_url, engine, extracted, status)
     values ('https://example.test/x', 'gemini', '{}'::jsonb, 'approved')`,
  ),
);
await as("anon", null, async () => {
  await expectDenied("anon은 검토 목록을 읽지 못한다", () =>
    runQuery("select * from public.notice_extractions"),
  );
  await expectDenied("anon은 승인 함수를 실행할 수 없다", () =>
    runQuery("select public.approve_extraction($1)", [extractionIds.approve]),
  );
});
await as("authenticated", USERS.alice, async () => {
  const rows = await runQuery("select * from public.notice_extractions");
  check("학생은 검토 대기 기록을 한 건도 못 본다", rows.rows.length === 0);
  await expectDenied("학생은 AI 초안을 승인할 수 없다", () =>
    runQuery("select public.approve_extraction($1)", [extractionIds.approve]),
  );
  await expectDenied("학생은 AI 초안을 반려할 수 없다", () =>
    runQuery("select public.reject_extraction($1, '학생 반려')", [extractionIds.reject]),
  );
  await expectDenied("학생은 AI 초안을 넣을 수 없다", () =>
    runQuery(
      `insert into public.notice_extractions (source_url, engine, extracted)
       values ('https://example.test/s', 'student', '{}'::jsonb)`,
    ),
  );
  const visible = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.schedules where source_url = 'https://example.test/notices/ai-1'",
  );
  check("승인 전에는 AI 초안 일정이 학생에게 안 보인다", row0(visible.rows).n === 0);
});
const approvedScheduleId = await as("authenticated", USERS.admin, async () => {
  const pending = await runQuery<{ n: number }>(
    "select count(*)::int as n from public.notice_extractions where status = 'pending_review'",
  );
  check("관리자는 검토 대기 목록을 본다", row0(pending.rows).n === 2);
  await expectDenied("관리자도 검토 상태를 직접 바꿀 수 없다(함수로만)", () =>
    runQuery("update public.notice_extractions set status = 'rejected' where id = $1", [
      extractionIds.reject,
    ]),
  );
  await expectDenied("관리자가 넣는 초안도 승인 상태로 시작할 수 없다", () =>
    runQuery(
      `insert into public.notice_extractions (source_url, engine, extracted, status, reviewed_at)
       values ('https://example.test/a', 'gemini', '{}'::jsonb, 'approved', now())`,
    ),
  );
  const approved = await runQuery<{ schedule_id: string }>(
    `select public.approve_extraction($1, '{"title":"가상 장학 신청(검수)"}'::jsonb) as schedule_id`,
    [extractionIds.approve],
  );
  await expectDenied("이미 승인한 초안은 다시 승인할 수 없다", () =>
    runQuery("select public.approve_extraction($1)", [extractionIds.approve]),
  );
  await expectDenied("반려에는 사유가 필요하다", () =>
    runQuery("select public.reject_extraction($1, '  ')", [extractionIds.reject]),
  );
  await runQuery("select public.reject_extraction($1, '날짜가 원문과 달라요')", [
    extractionIds.reject,
  ]);
  return row0(approved.rows).schedule_id;
});
const approvedSchedule = await runQuery<{
  title: string;
  status: string;
  source_url: string;
  verified_by: string | null;
  extraction_id: string | null;
  starts_at: string | Date | null;
}>(
  "select title, status, source_url, verified_by, extraction_id, starts_at from public.schedules where id = $1",
  [approvedScheduleId],
);
const approvedRow = row0(approvedSchedule.rows);
check(
  "승인하면 원문 링크가 붙은 verified 일정이 생기고 고친 제목이 반영된다",
  approvedRow.status === "verified" &&
    approvedRow.source_url === "https://example.test/notices/ai-1" &&
    approvedRow.title === "가상 장학 신청(검수)" &&
    approvedRow.verified_by === USERS.admin &&
    approvedRow.extraction_id === extractionIds.approve &&
    approvedRow.starts_at !== null &&
    new Date(approvedRow.starts_at).toISOString() === "2027-01-02T00:00:00.000Z",
  JSON.stringify(approvedRow),
);
const reviewRows = await runQuery<{
  id: string;
  status: string;
  reviewed_by: string | null;
  review_note: string | null;
  schedule_id: string | null;
}>(
  "select id, status, reviewed_by, review_note, schedule_id from public.notice_extractions order by created_at",
);
const approvedReview = reviewRows.rows.find((row) => row.id === extractionIds.approve);
const rejectedReview = reviewRows.rows.find((row) => row.id === extractionIds.reject);
check(
  "승인 기록에 검토자와 만든 일정이 남는다",
  approvedReview?.status === "approved" &&
    approvedReview.reviewed_by === USERS.admin &&
    approvedReview.schedule_id === approvedScheduleId,
  JSON.stringify(approvedReview),
);
check(
  "반려 기록에 사유가 남고 일정은 만들어지지 않는다",
  rejectedReview?.status === "rejected" &&
    rejectedReview.review_note === "날짜가 원문과 달라요" &&
    rejectedReview.schedule_id === null,
  JSON.stringify(rejectedReview),
);
await as("authenticated", USERS.alice, async () => {
  const visible = await runQuery<{ title: string }>(
    "select title from public.schedules where id = $1",
    [approvedScheduleId],
  );
  check(
    "승인된 일정은 학생에게 보인다",
    visible.rows.length === 1 && row0(visible.rows).title === "가상 장학 신청(검수)",
  );
});

// ── 12. 판정 규칙 버전 ───────────────────────────────────────────────────────
console.log("\n[12] 판정 규칙 버전");
const SAMPLE_RULES = JSON.stringify({
  required: [{ type: "gpa_min", value: 3.5 }],
  preferred: [{ type: "volunteer_hours_min", value: 20 }],
  levels: { high: 1, mid: 0 },
});
const ruleSetIds = await as("authenticated", USERS.admin, async () => {
  const v1 = await runQuery<{ id: string; version: number; is_active: boolean }>(
    `insert into public.fit_rule_sets (rule_id, rules, source_url, change_note)
     values ($1, $2::jsonb, 'https://example.test/rule/1', '첫 버전')
     returning id, version, is_active`,
    [seed.ruleId, SAMPLE_RULES],
  );
  const v2 = await runQuery<{ id: string; version: number }>(
    `insert into public.fit_rule_sets (rule_id, rules, source_url, change_note)
     values ($1, $2::jsonb, 'https://example.test/rule/1', '학점 기준 확인')
     returning id, version`,
    [seed.ruleId, SAMPLE_RULES],
  );
  check(
    "버전 번호가 1, 2로 자동으로 붙고 새 버전은 꺼진 상태다",
    row0(v1.rows).version === 1 &&
      row0(v2.rows).version === 2 &&
      row0(v1.rows).is_active === false,
    JSON.stringify([v1.rows, v2.rows]),
  );
  await expectDenied("켜진 상태로 새 버전을 넣을 수 없다", () =>
    runQuery(
      `insert into public.fit_rule_sets (rule_id, rules, source_url, is_active)
       values ($1, $2::jsonb, 'https://example.test/rule/1', true)`,
      [seed.ruleId, SAMPLE_RULES],
    ),
  );
  await expectDenied("required·preferred·levels 모양이 아니면 저장되지 않는다", () =>
    runQuery(
      `insert into public.fit_rule_sets (rule_id, rules, source_url)
       values ($1, '{"required":{}}'::jsonb, 'https://example.test/rule/1')`,
      [seed.ruleId],
    ),
  );
  await runQuery("select public.activate_fit_rule_set($1)", [row0(v1.rows).id]);
  await runQuery("select public.activate_fit_rule_set($1)", [row0(v2.rows).id]);
  const active = await runQuery<{ version: number }>(
    "select version from public.fit_rule_sets where rule_id = $1 and is_active",
    [seed.ruleId],
  );
  check(
    "활성화하면 같은 장학금의 활성 버전은 하나만 남는다",
    active.rows.length === 1 && row0(active.rows).version === 2,
    JSON.stringify(active.rows),
  );
  await expectDenied("만든 버전의 규칙 내용은 고칠 수 없다", () =>
    runQuery(
      `update public.fit_rule_sets set rules = '{"required":[],"preferred":[],"levels":{"high":0,"mid":0}}'::jsonb
       where id = $1`,
      [row0(v1.rows).id],
    ),
  );
  await expectDenied("판정 규칙 버전은 지울 수 없다", () =>
    runQuery("delete from public.fit_rule_sets where id = $1", [row0(v1.rows).id]),
  );
  return { v1: row0(v1.rows).id, v2: row0(v2.rows).id };
});
await checkSchemaRow("fitRuleSet", "fit_rule_sets", "id = $1", [ruleSetIds.v2], fitRuleSetRowSchema);
await as("authenticated", USERS.alice, async () => {
  const visible = await runQuery<{ version: number }>(
    "select version from public.fit_rule_sets",
  );
  check(
    "학생은 활성 버전만 읽는다",
    visible.rows.length === 1 && row0(visible.rows).version === 2,
    JSON.stringify(visible.rows),
  );
  await expectDenied("학생은 규칙 버전을 넣을 수 없다", () =>
    runQuery(
      `insert into public.fit_rule_sets (rule_id, rules, source_url)
       values ($1, $2::jsonb, 'https://example.test/rule/1')`,
      [seed.ruleId, SAMPLE_RULES],
    ),
  );
  await expectDenied("학생은 규칙 버전을 활성화할 수 없다", () =>
    runQuery("select public.activate_fit_rule_set($1)", [ruleSetIds.v1]),
  );
  const flipped = await runQuery("update public.fit_rule_sets set is_active = false");
  check("학생은 활성 여부를 바꿀 수 없다", flipped.affectedRows === 0);
});
await as("anon", null, async () => {
  const visible = await runQuery<{ version: number }>(
    "select version from public.fit_rule_sets",
  );
  check(
    "anon도 활성 버전만 읽는다",
    visible.rows.length === 1 && row0(visible.rows).version === 2,
  );
});

await db.close();

console.log(`\n결과: ${passed} 통과, ${failures.length} 실패`);
if (failures.length > 0) {
  console.log("실패 목록:", failures.join(", "));
  process.exit(1);
}
