import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { scholarshipRuleSchema } from "@kgu/shared";

import {
  buildSeedRows,
  buildSeedSql,
  certificateListSchema,
  findLanguageTable,
  kguPlusPointRules,
  kguPlusPointRulesSchema,
  kguPlusScholarship,
  kguPlusScholarshipSchema,
  languageListSchema,
  miraeJobkkiCertificates,
  miraeJobkkiLanguage,
  nationalScholarshipSchema,
  nationalScholarshipType1,
  stableUuid,
} from "./index.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

test("자격증 목록표가 스키마를 통과한다", () => {
  const parsed = certificateListSchema.safeParse(miraeJobkkiCertificates);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));
});

test("자격증 이름은 겹치지 않고 분류별 개수가 PDF와 같다", () => {
  const names = miraeJobkkiCertificates.entries.map((entry) => entry.name);
  assert.equal(new Set(names).size, names.length);
  const count = (category: string) =>
    miraeJobkkiCertificates.entries.filter((entry) => entry.category === category).length;
  assert.equal(count("기사"), 42);
  assert.equal(count("산업기사"), 34);
  assert.equal(count("외국자격/국제자격"), 27);
  assert.equal(count("OA통합자격"), 7);
  assert.ok(
    miraeJobkkiCertificates.entries
      .filter((entry) => entry.category === "기사")
      .every((entry) => entry.grade === "A"),
  );
  assert.ok(
    miraeJobkkiCertificates.entries
      .filter((entry) => entry.category === "산업기사")
      .every((entry) => entry.grade === "B"),
  );
});

test("오타로 보이거나 흐린 칸은 고치지 않고 확인 필요로 남긴다", () => {
  const flagged = miraeJobkkiCertificates.entries
    .filter((entry) => entry.needs_check)
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(flagged, ["JNCIA-JONOS", "국내안내여행사", "샵마스터 3급", "승강기가사"].sort());
});

test("어학 목록표가 스키마를 통과하고 학번 범위가 겹치지 않는다", () => {
  const parsed = languageListSchema.safeParse(miraeJobkkiLanguage);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));
  assert.equal(miraeJobkkiLanguage.tables.length, 8);
  for (let year = 2010; year <= 2025; year += 1) {
    const matches = miraeJobkkiLanguage.tables.filter(
      (table) =>
        (table.admission_year_from === null || year >= table.admission_year_from) &&
        year <= table.admission_year_to,
    );
    assert.equal(matches.length, 1, `${year}학번 표가 정확히 하나여야 합니다`);
  }
  assert.equal(findLanguageTable(2026), undefined);
  assert.equal(findLanguageTable(2019)?.cohort_label, "2018~2019학번");
});

test("어학 표 금액과 대표 칸이 PDF와 같다", () => {
  const table2025 = findLanguageTable(2025);
  assert.ok(table2025);
  const group1 = table2025.groups[0];
  assert.ok(group1);
  const [a, b, c] = group1.rows;
  assert.ok(a && b && c);
  assert.deepEqual([a.amount_krw, b.amount_krw, c.amount_krw], [600_000, 400_000, 200_000]);
  assert.equal(a.scores.toeic, "950");
  assert.equal(a.scores.new_teps, "528");
  assert.equal(c.scores.hsk, null);
  assert.equal(c.scores.hanja, "1급");
  const table2017 = findLanguageTable(2017);
  assert.ok(table2017);
  assert.equal(table2017.has_test_daf_column, false);
  assert.ok(table2017.groups.every((group) => group.rows.every((row) => row.scores.test_daf === null)));
});

test("KGU+ 포인트, 유형Ⅱ, 국가장학금 데이터가 스키마를 통과한다", () => {
  assert.equal(kguPlusPointRulesSchema.safeParse(kguPlusPointRules).success, true);
  assert.equal(kguPlusScholarshipSchema.safeParse(kguPlusScholarship).success, true);
  assert.equal(nationalScholarshipSchema.safeParse(nationalScholarshipType1).success, true);
  assert.equal(nationalScholarshipType1.needs_check, true);
});

test("고정 UUID는 같은 키에 늘 같은 값이다", () => {
  assert.equal(stableUuid("a"), stableUuid("a"));
  assert.notEqual(stableUuid("a"), stableUuid("b"));
  assert.match(stableUuid("a"), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("시드 행이 공유 scholarshipRuleSchema를 통과하고 id가 겹치지 않는다", () => {
  const rows = buildSeedRows();
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  const now = "2026-12-18T18:00:00+09:00";
  for (const row of rows) {
    const parsed = scholarshipRuleSchema.safeParse({ ...row, created_at: now, updated_at: now });
    assert.equal(parsed.success, true, `${row.title}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues)}`);
  }
});

test("supabase/seed.sql이 데이터와 같다 (다르면 gen:seed 다시 실행)", () => {
  const committed = fs.readFileSync(path.join(repoRoot, "supabase/seed.sql"), "utf8");
  assert.equal(committed, buildSeedSql());
});

test("마이그레이션 뒤 seed.sql이 DB 제약을 통과하고 다시 돌려도 행이 늘지 않는다", async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    -- Supabase Storage 흉내: 20261219000000_manager_storage.sql이 버킷과 objects 정책을 만든다
    -- (supabase/tests/check-migration.mts와 같은 모양).
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text not null, owner uuid, metadata jsonb);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
    $$;
  `);
  const migrationsDir = path.join(repoRoot, "supabase/migrations");
  for (const fileName of fs.readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(fs.readFileSync(path.join(migrationsDir, fileName), "utf8"));
  }
  const seed = fs.readFileSync(path.join(repoRoot, "supabase/seed.sql"), "utf8");
  await db.exec(seed);
  await db.exec(seed);
  const result = await db.query<{ n: number }>("select count(*)::int as n from public.scholarship_rules");
  assert.equal(result.rows[0]?.n, buildSeedRows().length);
  const sample = await db.query<{ n: number }>(
    "select jsonb_array_length(conditions->'entries')::int as n from public.scholarship_rules where conditions->>'kind' = 'mirae_jobkki_type1_certificate'",
  );
  assert.equal(sample.rows[0]?.n, miraeJobkkiCertificates.entries.length);
  await db.close();
});
