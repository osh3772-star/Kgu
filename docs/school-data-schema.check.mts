/**
 * docs/school-data-schema.sql을 지금 운영 중인 구조 위에 얹어 확인한다. Docker 없이 PGlite로 돈다.
 *
 *   node docs/school-data-schema.check.mts [마이그레이션 폴더]
 *
 * 폴더에는 20270101000000_wiki.sql까지 있어야 한다. 구현할 때 이 확인들을 supabase/tests/check-migration.mts로 옮긴다.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] ?? path.join(here, "../supabase/migrations");
const db = new PGlite();
let passed = 0;
const failed: string[] = [];
const check = (name: string, ok: boolean, detail = ""): void => {
  if (ok) passed += 1;
  else failed.push(name);
  console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
};
const rows = async <T,>(sql: string, params: unknown[] = []): Promise<T[]> => (await db.query<T>(sql, params)).rows;
const denied = async (name: string, run: () => Promise<unknown>): Promise<void> => {
  try {
    await run();
    check(name, false, "막히지 않음");
  } catch {
    check(name, true);
  }
};
const as = async <T,>(role: "anon" | "authenticated" | "service_role", user: string, run: () => Promise<T>): Promise<T> => {
  await db.exec(`reset role; set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  try {
    return await run();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
};
const OWNER = "11111111-1111-4111-8111-111111111111";
const KGU_STAFF = "44444444-4444-4444-8444-444444444444";
const KW_STAFF = "55555555-5555-4555-8555-555555555555";
const STUDENT = "22222222-2222-4222-8222-222222222222";

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text not null, owner uuid, metadata jsonb);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role; grant select, insert, update, delete on storage.objects to authenticated, service_role;
  grant select on storage.buckets to service_role; grant execute on function storage.foldername(text) to anon, authenticated, service_role;
`);
const files = fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
if (!files.some((name) => name.includes("wiki"))) throw new Error("위키 마이그레이션이 없다. 폴더를 인자로 준다");
for (const name of files) await db.exec(fs.readFileSync(path.join(dir, name), "utf8"));

// 운영에 이미 있는 것과 같은 모양의 자료를 먼저 넣고, 그 위에 얹는다
await db.query("insert into auth.users select unnest($1::uuid[])", [[OWNER, KGU_STAFF, KW_STAFF, STUDENT]]);
await db.query("insert into public.admins (user_id, role, label) values ($1,'owner','웹 총괄'), ($2,'staff','경기대 장학팀')", [OWNER, KGU_STAFF]);
await db.exec(`
  insert into public.schedules (kind, title, source_url, status, verified_at) values
    ('scholarship', '미래잡끼 유형Ⅱ', 'https://a.kr/1', 'verified', now()),
    ('national_scholarship', '국가장학금 1차', 'https://a.kr/2', 'verified', now()),
    ('tax', '근로장려금', 'https://a.kr/3', 'verified', now()),
    ('extracurricular', 'KGU+', 'https://a.kr/4', 'draft', null);
  insert into public.source_docs (kind, title, url, seen, checked_on, content_hash) values ('official', '재수강 안내', 'https://a.kr/retake', 'original', '2027-01-01', 'aaa');
  insert into public.wiki_docs (school, slug, category, title, applies_to, questions) values ('경기대학교', 'course/retake', 'course', '재수강', '학부', '["재수강 몇 점부터?"]'), (null, 'scholarship/national', 'scholarship', '국가장학금', '학부', '["언제?"]');
  insert into public.wiki_blocks (doc_id, position, role, body_md) select id, 0, 'answer', '답' from public.wiki_docs;
  insert into public.wiki_block_sources (block_id, source_id, ord) select b.id, s.id, 1 from public.wiki_blocks b join public.wiki_docs d on d.id = b.doc_id, public.source_docs s where d.school = '경기대학교';
`);
await db.exec(fs.readFileSync(path.join(here, "school-data-schema.sql"), "utf8"));
const itemsFile = path.join(here, "school-data-items.sql");
if (fs.existsSync(itemsFile)) await db.exec(fs.readFileSync(itemsFile, "utf8"));
console.log("지금 구조 위에 얹기 성공\n");

console.log("이미 있던 자료");
const sch = await rows<{ title: string; school: string | null }>("select title, school from public.schedules");
check("경기대 일정에 학교가 적힌다", sch.filter((row) => row.school === "경기대학교").length === 2);
check("국가장학금과 세금은 전국 공통으로 남는다", sch.filter((row) => row.school === null).length === 2);
check("사라진 일정이 없다", sch.length === 4);
check("경기대 담당자가 경기대에 묶인다", (await rows<{ school: string }>("select school from public.admins where role='staff'"))[0]?.school === "경기대학교");
check("경기대 위키의 원문에 학교가 적힌다", (await rows<{ school: string }>("select school from public.source_docs"))[0]?.school === "경기대학교");

await db.exec("insert into public.schools (name, short_name, kind, region, gpa_max, domains, stage) values ('광운대학교','광운대','university','서울',4.5,'{kw.ac.kr}','base'), ('충북대학교','충북대','university','충북',4.5,'{cbnu.ac.kr,chungbuk.ac.kr}','hidden')");
await db.query("insert into public.admins (user_id, role, label, school) values ($1,'staff','광운대 장학팀','광운대학교')", [KW_STAFF]);

console.log("\n학교");
check("수도권은 저절로 계산된다", JSON.stringify(await rows("select short_name, capital_area from public.schools order by short_name")) === JSON.stringify([{ short_name: "경기대", capital_area: true }, { short_name: "광운대", capital_area: true }, { short_name: "충북대", capital_area: false }]));
await as("anon", "", async () => check("준비 안 된 학교는 학생 목록에 안 나온다", (await rows("select name from public.schools")).length === 2));
await denied("없는 학교 이름으로 일정을 못 넣는다", () => db.query("insert into public.schedules (kind,title,source_url,school) values ('scholarship','x','https://a.kr','없는대학교')"));
await denied("학교 없는 담당자를 못 만든다", () => db.query("insert into public.admins (user_id, role, school) values ($1,'staff',null)", [STUDENT]));
await db.exec("begin");
await db.query("insert into public.admins (user_id, role, label) values ($1,'staff','옛 코드로 넣음')", [STUDENT]);
await db.exec("insert into public.schedules (kind,title,source_url) values ('scholarship','옛 코드로 넣음','https://a.kr/old')");
check("옛 서버 코드가 넣은 담당자와 일정은 경기대 것이 된다", (await rows("select 1 from public.admins where label='옛 코드로 넣음' and school='경기대학교'")).length === 1 && (await rows("select 1 from public.schedules where title='옛 코드로 넣음' and school='경기대학교'")).length === 1);
await db.exec("rollback");

console.log("\n학교 지도");
await db.exec("insert into public.school_sites (school, role, url, reader, access, check_every) values ('광운대학교','rules','https://rule.kw.ac.kr','lmx','open','week')");
await denied("막은 사이트를 자동으로 보게 못 한다", () => db.query("insert into public.school_sites (school, role, url, access, check_every) values ('광운대학교','intern','https://internship.kw.ac.kr','blocked','day')"));
await denied("로그인 사이트를 자동으로 보게 못 한다", () => db.query("insert into public.school_sites (school, role, url, access, check_every) values ('광운대학교','portal','https://klas.kw.ac.kr','login','week')"));
await db.exec("insert into public.school_sites (school, role, url, access, check_every) values ('광운대학교','intern','https://internship.kw.ac.kr','blocked','never')");

console.log("\n읽은 값");
if (!fs.existsSync(itemsFile)) await db.exec("insert into public.info_items (id, area, name, position, questions, words) values ('retake','학사','재수강',6,'[\"몇 점부터?\"]','{재수강}'), ('hours','학사','교시 시간',3,'[\"1교시?\"]','{교시}')");
const doc = (await rows<{ id: string }>("insert into public.source_docs (kind,title,url,seen,checked_on,content_hash,school) values ('official','광운대 학칙','https://rule.kw.ac.kr/1','original','2027-01-02','h1','광운대학교') returning id"))[0]!.id;
const doc2 = (await rows<{ id: string }>("insert into public.source_docs (kind,title,url,seen,checked_on,content_hash,school) values ('official','광운대 안내','https://www.kw.ac.kr/2','original','2027-01-02','h2','광운대학교') returning id"))[0]!.id;
const fact = "insert into public.facts (school,item_id,label,value,quote,source_id,state,chosen,reader) values ('광운대학교','retake','재수강할 수 있는 성적',$1,$2,$3,$4,$5,'mini') returning id";
await denied("근거 문장 없이 원문에서 봤다고 못 한다", () => db.query(fact, ["C+ 이하", null, doc, "seen", true]));
await denied("원문 없이 원문에서 봤다고 못 한다", () => db.query(fact, ["C+ 이하", "C+ 이하만", null, "seen", true]));
const id = (await rows<{ id: string }>(fact, ["C+ 이하", "C+ 이하만 재수강", doc, "seen", true]))[0]!.id;
await denied("같은 값에 고른 것이 둘일 수 없다", () => db.query(fact, ["C0 이하", "C0 이하", doc2, "seen", true]));
await db.query(fact, ["C0 이하", "C0 이하", doc2, "seen", false]);
check("출처가 다르면 줄을 따로 둔다", (await rows("select id from public.facts")).length === 2);
await db.exec("insert into public.facts (school,item_id,label,state,chosen,reader) values ('광운대학교','hours','1교시 시작','not_found',true,'mini')");
check("빈칸도 까닭과 함께 적는다", (await rows("select id from public.facts where state='not_found'")).length === 1);
await denied("못 찾은 칸을 확인됨으로 못 한다", () => db.query("update public.facts set status='verified', verified_at=now() where state='not_found'"));

console.log("\n누가 볼 수 있나");
await as("anon", "", async () => check("확인 전 값은 학생에게 안 보인다", (await rows("select id from public.facts")).length === 0));
await as("authenticated", KW_STAFF, async () => {
  check("담당자는 자기 학교 초안을 본다", (await rows("select id from public.facts")).length === 3);
  await db.query("update public.facts set status='verified', verified_at=now(), verified_by=$2 where id=$1", [id, KW_STAFF]);
});
check("담당자가 확인하면 확인됨이 된다", (await rows<{ status: string }>("select status from public.facts where id=$1", [id]))[0]?.status === "verified");
await as("anon", "", async () => check("학교가 안 열렸으면 확인된 값도 안 보인다", (await rows("select id from public.facts")).length === 0));
await db.exec("update public.schools set stage='open' where name='광운대학교'");
await as("anon", "", async () => {
  check("학교를 열면 확인된 값만 보인다", (await rows("select id from public.facts")).length === 1);
  check("그 값의 원문도 보인다", (await rows("select id from public.source_docs where url='https://rule.kw.ac.kr/1'")).length === 1);
  check("다른 원문은 안 보인다", (await rows("select id from public.source_docs where url='https://www.kw.ac.kr/2'")).length === 0);
});
await as("authenticated", KGU_STAFF, async () => {
  check("경기대 담당자는 광운대 초안을 못 본다", (await rows("select id from public.facts where status='draft'")).length === 0);
  check("경기대 담당자는 광운대 값을 못 고친다", (await db.query("update public.facts set value='x' where id=$1", [id])).affectedRows === 0);
});
await db.query("update public.facts set expires_on='2020-01-01', verified_at=now() + interval '1 second' where id=$1", [id]);
await as("anon", "", async () => check("기한이 지난 값은 안 보인다", (await rows("select id from public.facts")).length === 0));
await db.query("update public.facts set expires_on=null, verified_at=now() + interval '2 second' where id=$1", [id]);

console.log("\n바뀌면 다시 확인");
await db.query("update public.facts set value='C0 이하' where id=$1", [id]);
check("값을 고치면 확인 전으로 돌아간다", (await rows<{ status: string }>("select status from public.facts where id=$1", [id]))[0]?.status === "draft");
await db.query("update public.facts set status='verified', verified_at=now() where id=$1", [id]);
await db.query("update public.source_docs set content_hash='h2b' where id=$1", [doc2]);
check("다른 원문이 바뀌면 그대로다", (await rows<{ status: string }>("select status from public.facts where id=$1", [id]))[0]?.status === "verified");
await db.query("update public.source_docs set content_hash='h1b' where id=$1", [doc]);
const back = (await rows<{ status: string; flags: string[] }>("select status, flags from public.facts where id=$1", [id]))[0]!;
check("그 원문이 바뀌면 확인 전으로 돌아가고 까닭이 남는다", back.status === "draft" && back.flags.includes("source_changed"));

console.log("\n일정");
await db.exec("insert into public.schedules (kind,title,source_url,status,school) values ('scholarship','광운대 성적우수','https://kw/1','draft','광운대학교')");
await as("authenticated", KW_STAFF, async () => {
  check("담당자는 자기 학교 일정을 고친다", (await db.query("update public.schedules set title='광운대 성적우수 신청' where school='광운대학교'")).affectedRows === 1);
  check("다른 학교 일정은 못 고친다", (await db.query("update public.schedules set title='x' where school='경기대학교'")).affectedRows === 0);
  check("전국 공통 일정은 못 고친다", (await db.query("update public.schedules set title='x' where school is null")).affectedRows === 0);
  check("다른 학교 초안은 안 보인다", (await rows("select id from public.schedules where status='draft' and school='경기대학교'")).length === 0);
});
await as("authenticated", KW_STAFF, () => denied("다른 학교 일정을 못 넣는다", () => db.query("insert into public.schedules (kind,title,source_url,school) values ('scholarship','x','https://a.kr','경기대학교')")));
await as("authenticated", KW_STAFF, () => denied("자기 일정을 다른 학교로 못 옮긴다", () => db.query("update public.schedules set school='경기대학교' where school='광운대학교'")));
await as("authenticated", OWNER, async () => check("총괄은 모두 고친다", (await db.query("update public.schedules set title=title")).affectedRows === 5));
await as("anon", "", async () => check("학생은 확인된 일정만 본다", (await rows("select id from public.schedules")).length === 3));

console.log("\n장학금 규칙, 공지, 위키");
await db.exec("insert into public.scholarship_rules (school,program,title,body_md,source_url,verified_at) values ('경기대학교','미래잡끼','유형Ⅱ','글','https://a.kr',now()), ('광운대학교','성적우수','성적우수','초안','https://kw',null)");
await as("anon", "", async () => check("확인 전 장학금은 학생에게 안 보인다", (await rows("select id from public.scholarship_rules")).length === 1));
await as("authenticated", KW_STAFF, async () => check("담당자는 자기 학교 장학금 초안을 본다", (await rows("select id from public.scholarship_rules where school='광운대학교'")).length === 1));
await db.exec("insert into public.sources (school,name,list_url,kind,crawl_enabled) values ('광운대학교','등록/장학','https://www.kw.ac.kr/n','notice_board',false)");
await db.exec("insert into public.notices (source_id,url,title,content_hash) select id,'https://www.kw.ac.kr/n/1','성적우수 신청','x' from public.sources where school='광운대학교'");
await as("authenticated", KW_STAFF, async () => check("담당자는 자기 학교 공지를 읽는다", (await rows("select id from public.notices")).length === 1));
await as("authenticated", KGU_STAFF, async () => {
  check("다른 학교 공지는 못 읽는다", (await rows("select id from public.notices")).length === 0);
  check("자기 학교 위키를 고친다", (await db.query("update public.wiki_docs set title='재수강 안내' where school='경기대학교'")).affectedRows === 1);
  check("전국 공통 위키는 못 고친다", (await db.query("update public.wiki_docs set title='x' where school is null")).affectedRows === 0);
});
await as("authenticated", KW_STAFF, async () => check("다른 학교 위키 글은 못 고친다", (await db.query("update public.wiki_blocks set body_md='x'")).affectedRows === 0));
await as("authenticated", STUDENT, async () => {
  check("학생은 아무것도 못 고친다", (await db.query("update public.facts set value='x'")).affectedRows === 0 && (await db.query("update public.schedules set title='x'")).affectedRows === 0);
  check("학생에게 수집 기록이 안 보인다", (await rows("select id from public.collector_runs")).length === 0);
});

console.log("\n장학금 하나하나");
const rule = async (slug: string, school = "광운대학교"): Promise<string> => (await rows<{ id: string }>("insert into public.scholarship_rules (school,slug,program,title,body_md,source_url) values ($1,$2,$2,$2,'','https://kw') returning id", [school, slug]))[0]!.id;
const merit = await rule("kw-merit");
const family = await rule("kw-family");
const kguRule = await rule("kgu-merit", "경기대학교");
const part = (ruleId: string, field: string, label: string, value: string, source = doc): Promise<{ id: string }[]> => rows<{ id: string }>("insert into public.facts (school,item_id,rule_id,rule_field,label,value,quote,source_id,state,chosen,reader) values ('광운대학교','sch_list',$1,$2,$3,$4,$4,$5,'seen',true,'mini') returning id", [ruleId, field, label, value, source]);
const amount = (await part(merit, "amount", "금액", "100만원"))[0]!.id;
await part(family, "amount", "금액", "50만원");
check("같은 원문에서 장학금마다 금액을 따로 적는다", (await rows("select id from public.facts where label='금액' and chosen")).length === 2);
await denied("한 장학금에 고른 금액이 둘일 수 없다", () => part(merit, "amount", "금액", "70만원", doc2));
await denied("어느 칸인지 없이 장학금에 못 붙인다", () => db.query("insert into public.facts (school,item_id,rule_id,label,state,reader) values ('광운대학교','sch_list',$1,'금액','not_found','mini')", [merit]));
await denied("다른 학교 장학금에 값을 못 붙인다", () => part(kguRule, "amount", "금액", "100만원"));
const phone = (await part(merit, "contact", "문의처", "장학팀"))[0]!.id;
await denied("금액을 확인하기 전에는 장학금을 확인됨으로 못 한다", () => db.query("update public.scholarship_rules set verified_at=now() where id=$1", [merit]));
await db.query("update public.facts set status='verified', verified_at=now() where id = any($1::uuid[])", [[amount, phone]]);
const verifyMerit = async (): Promise<void> => void (await db.query("update public.scholarship_rules set verified_at=clock_timestamp() where id=$1", [merit]));
const meritReady = async (): Promise<boolean> => (await rows("select 1 from public.scholarship_rules where id=$1 and verified_at is not null", [merit])).length === 1;
await verifyMerit();
check("값을 확인하면 장학금도 확인됨이 된다", await meritReady());
await db.query("update public.facts set value='학생지원팀' where id=$1", [phone]);
check("문의처만 바뀌면 장학금은 그대로 보인다", await meritReady());
await db.query("update public.facts set value='120만원' where id=$1", [amount]);
check("금액이 바뀌면 장학금도 확인 전으로 돌아간다", !(await meritReady()));
await db.query("update public.facts set status='verified', verified_at=clock_timestamp() where id=$1", [amount]);
await verifyMerit();
await db.query("update public.source_docs set content_hash='h1c' where id=$1", [doc]);
check("원문이 바뀌어도 장학금이 확인 전으로 돌아간다", !(await meritReady()));
await db.query("update public.facts set status='verified', verified_at=clock_timestamp() where id=$1", [amount]);
await verifyMerit();
await db.query("update public.scholarship_rules set conditions='{\"minGpa\":3}' where id=$1", [merit]);
check("판정 조건을 고치면 다시 확인해야 한다", !(await meritReady()));
await verifyMerit();
await as("anon", "", async () => check("학생은 확인된 장학금만 본다", (await rows("select id from public.scholarship_rules where school='광운대학교'")).length === 1));
await db.exec("update public.schools set stage='base' where name='광운대학교'");
await as("anon", "", async () => check("학교가 안 열렸으면 확인된 장학금도 안 보인다", (await rows("select id from public.scholarship_rules where school='광운대학교'")).length === 0));
await db.exec("update public.schools set stage='open' where name='광운대학교'");

const notice = (await rows<{ id: string }>("select id from public.schedules where school='광운대학교'"))[0]!.id;
await as("authenticated", KW_STAFF, async () => {
  await db.query("insert into public.schedule_rules (schedule_id, rule_id) values ($1,$2), ($1,$3)", [notice, merit, family]);
  check("공지 하나에 장학금 여러 개를 잇는다", (await rows("select 1 from public.schedule_rules")).length === 2);
});
await as("authenticated", OWNER, () => denied("다른 학교 장학금과는 못 잇는다", () => db.query("insert into public.schedule_rules (schedule_id, rule_id) values ($1,$2)", [notice, kguRule])));
await as("authenticated", KGU_STAFF, async () => check("다른 학교 담당자는 그 짝을 못 끊는다", (await db.query("delete from public.schedule_rules")).affectedRows === 0));
await as("anon", "", async () => check("확인 전 공지의 짝은 학생에게 안 보인다", (await rows("select 1 from public.schedule_rules")).length === 0));
await db.query("update public.schedules set status='verified', verified_at=now() where id=$1", [notice]);
await as("anon", "", async () => check("둘 다 확인된 짝만 보인다", (await rows("select 1 from public.schedule_rules")).length === 1));

console.log("\n다시 읽은 값 저장");
type Saved = { value: string | null; status: string; chosen: boolean; flags: string[] };
const save = async (over: Record<string, unknown>): Promise<string> => as("service_role", "", async () => (await rows<{ r: string }>("select public.save_fact($1::jsonb) as r", [JSON.stringify({ school: "광운대학교", item_id: "retake", label: "재수강 횟수", value: "8과목", quote: "8과목까지", source_id: doc, state: "seen", reader: "mini", ...over })]))[0]!.r);
const savedOf = (source: string | null): Promise<Saved[]> => rows<Saved>("select value, status, chosen, flags from public.facts where label='재수강 횟수' and source_id is not distinct from $1", [source]);
check("못 찾은 칸도 저장한다", (await save({ value: null, quote: null, source_id: null, state: "not_found" })) === "new");
check("무엇을 보내든 확인 전으로 들어간다", (await save({ status: "verified", verified_at: "2027-01-02T00:00:00Z" })) === "new" && (await savedOf(doc))[0]!.status === "draft");
check("빈칸에 값이 나오면 그 값을 고른다", (await savedOf(doc))[0]!.chosen && !(await savedOf(null))[0]!.chosen);
await db.query("update public.facts set status='verified', verified_at=clock_timestamp() where label='재수강 횟수' and source_id=$1", [doc]);
check("다시 읽어도 같으면 확인된 채로 남는다", (await save({})) === "same" && (await savedOf(doc))[0]!.status === "verified");
check("다른 원문의 값이 다르면 표시만 한다", (await save({ source_id: doc2, value: "6과목", quote: "6과목까지" })) === "conflict");
const kept = (await savedOf(doc))[0]!;
check("고른 값은 그대로 보이고 사람이 보게 표시된다", kept.status === "verified" && kept.chosen && kept.flags.includes("conflict"));
check("같은 원문의 값이 달라지면 확인 전으로 돌아간다", (await save({ value: "6과목", quote: "6과목까지" })) === "changed" && (await savedOf(doc))[0]!.status === "draft");
await as("authenticated", KW_STAFF, () => denied("담당자는 저장 함수를 못 부른다", () => db.query("select public.save_fact('{}'::jsonb)")));

console.log("\n보통 언제");
await db.exec("insert into public.expected_windows (school,title,term,opens_from,opens_to,years) values ('경기대학교','교내장학금 1차 신청','1','01-15','02-02','{2019,2020,2021,2022,2023,2024,2025,2026}')");
await denied("없는 날짜를 못 넣는다", () => db.query("insert into public.expected_windows (school,title,term,opens_from,opens_to,years) values ('경기대학교','x','1','13-01','02-02','{2026}')"));
if (fs.existsSync(itemsFile)) {
  const n = (await rows<{ n: number; slugs: number }>("select count(*)::int as n, count(wiki_slug)::int as slugs from public.info_items"))[0]!;
  check("기준표 52칸이 들어간다", n.n === 52, String(n.n));
  console.log(`  위키 주제와 이어진 칸 ${n.slugs}개`);
}
const noRls = await rows<{ relname: string }>("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity");
check("권한 검사를 안 켠 표가 없다", noRls.length === 0, noRls.map((row) => row.relname).join(", "));

console.log(`\n통과 ${passed}, 실패 ${failed.length}${failed.length ? `: ${failed.join(" / ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
