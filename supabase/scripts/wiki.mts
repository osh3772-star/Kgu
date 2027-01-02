import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * 위키를 MD와 DB 사이에서 옮긴다. 표의 뜻은 supabase/migrations/20270101000000_wiki.sql에 있다.
 *
 *   node supabase/scripts/wiki.mts to-sql <나올 파일.sql> [메모.md 메모이름]   MD → DB에 넣는 SQL
 *                                                                            docs/wiki/_review.tsv에서 "연다"고 적은 조각만 학생에게 열린다
 *   node supabase/scripts/wiki.mts index                                     docs/wiki/index.md를 다시 만든다
 *   node supabase/scripts/wiki.mts export-sql                                DB에서 꺼내는 SQL을 보여 준다
 *   node supabase/scripts/wiki.mts to-md <꺼낸 행.json> <나올 폴더>            꺼낸 행 → MD
 *
 * 메모에는 공개하면 안 되는 내용이 있다. 나온 SQL과 메모는 저장소에 커밋하지 않는다.
 */
export const WIKI_SCHOOL = "경기대학교";

export type WikiSource = {
  /** official 학교·기관 안내 · press 학생 신문 · memo 직접 정리한 메모 */
  readonly kind: "official" | "press" | "memo";
  readonly title: string;
  readonly url: string | null;
  /** original 원문을 열어 봤다 · search 검색 요약으로만 봤다 */
  readonly seen: "original" | "search" | null;
  readonly checked_on: string;
  readonly posted_on: string | null;
  readonly note: string | null;
};

export type WikiBlock = {
  readonly role: "answer" | "steps" | "caution" | "detail" | "unknown";
  readonly heading: string | null;
  readonly body_md: string;
  readonly expires_on: string | null;
  /** 이 조각의 근거가 되는 출처만 */
  readonly sources: readonly WikiSource[];
};

export type WikiDoc = {
  /** null이면 모든 학교에 똑같은 내용 */
  readonly school: string | null;
  readonly slug: string;
  readonly category: string;
  readonly title: string;
  readonly applies_to: string;
  readonly questions: readonly string[];
  readonly blocks: readonly WikiBlock[];
};

export type WikiNote = {
  readonly note_key: string;
  readonly kind: "fact" | "to_check";
  readonly topic: string;
  readonly content: string;
  readonly scope: string | null;
  readonly evidence: string | null;
  readonly certainty: string | null;
  readonly doc_slug: string | null;
};

const ROLES: Readonly<Record<string, WikiBlock["role"]>> = {
  "할 일": "steps",
  "놓치기 쉬운 것": "caution",
  "확인하지 못한 것": "unknown",
};
const MARK = /^<!-- 출처 (\d+(?:, \d+)*)(?: · (\d{4}-\d{2}-\d{2})까지)? -->\n\n/;
const unquote = (value: string): string => (/^".*"$/.test(value) ? value.slice(1, -1) : value);
// 그냥 두면 YAML이 목록이나 다른 값으로 읽는 글자로 시작할 때만 따옴표로 감싼다
const quote = (value: string): string => (/^[[{"'&*!|>%@`#-]/.test(value) ? `"${value}"` : value);
const sourceId = (source: Pick<WikiSource, "url" | "title">): string => source.url ?? source.title;

/** 우리가 쓰는 모양만 읽는다. 모르는 줄이 나오면 멈춘다(조용히 버리지 않는다). */
export function parseDoc(slug: string, text: string): WikiDoc {
  const fail = (why: string): never => {
    throw new Error(`${slug}: ${why}`);
  };
  const match = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(text.replaceAll("\r\n", "\n"));
  if (!match) return fail("머리말이 없다");
  const plain = new Map<string, string>();
  const questions: string[] = [];
  const raw: Record<string, string>[] = [];
  let list: string | null = null;
  for (const line of (match[1] ?? "").split("\n")) {
    const key = /^([a-z_]+):(?: (.*))?$/.exec(line);
    const item = /^ {2}- (.*)$/.exec(line)?.[1];
    const field = /^ {4}([a-z_]+): (.*)$/.exec(line);
    if (key?.[1] === "questions" || key?.[1] === "sources") list = key[1];
    else if (key?.[1]) {
      plain.set(key[1], unquote(key[2] ?? ""));
      list = null;
    } else if (item && list === "questions") questions.push(unquote(item));
    else if (item?.startsWith("title: ") && list === "sources") raw.push({ title: unquote(item.slice(7)) });
    else if (field?.[1] && list === "sources" && raw.length > 0) {
      (raw.at(-1) as Record<string, string>)[field[1]] = unquote(field[2] ?? "");
    } else fail(`읽지 못한 줄 "${line}"`);
  }
  const need = (name: string): string => plain.get(name) || fail(`${name}이(가) 없다`);
  const sources = raw.map(({ title, url, kind, seen, checked_on, posted_on, note, ...rest }): WikiSource => {
    if (!title || !checked_on || (kind !== "official" && kind !== "press" && kind !== "memo")) return fail("출처 칸이 비었다");
    if (Object.keys(rest).length > 0) fail(`모르는 출처 칸 ${Object.keys(rest).join()}`);
    if (kind === "memo" ? url || seen : !url || (seen !== "original" && seen !== "search")) fail(`출처 "${title}"의 주소나 seen이 이상하다`);
    return {
      kind,
      title,
      url: url ?? null,
      seen: seen === "original" || seen === "search" ? seen : null,
      checked_on,
      posted_on: posted_on ?? null,
      note: note ?? null,
    };
  });

  const head = `# ${need("title")}\n\n`;
  const body = (match[2] ?? "").trim();
  if (!body.startsWith(head)) fail("본문 제목이 머리말의 title과 다르다");
  const used = new Set<number>();
  const blocks = body
    .slice(head.length)
    .split(/\n\n(?=## )/)
    .map((part, index): WikiBlock => {
      const heading = index === 0 ? null : (/^## (.+)\n\n/.exec(part)?.[1] ?? fail("소제목 아래 빈 줄이 없다"));
      const rest = heading ? part.slice(`## ${heading}\n\n`.length) : part;
      const mark = MARK.exec(rest);
      if (!mark) return fail(`"${heading ?? "짧은 답"}"에 출처 줄이 없다`);
      const refs = (mark[1] ?? "").split(", ").map(Number);
      refs.forEach((ref) => used.add(ref));
      return {
        role: heading === null ? "answer" : (ROLES[heading] ?? "detail"),
        heading,
        body_md: rest.slice(mark[0].length),
        expires_on: mark[2] ?? null,
        sources: refs.map((ref) => sources[ref - 1] ?? fail(`출처 ${ref}번이 없다`)),
      };
    });
  sources.forEach((source, index) => {
    if (!used.has(index + 1)) fail(`아무 조각도 안 쓰는 출처 "${source.title}"`);
  });
  if (new Set(blocks.map((block) => block.heading)).size !== blocks.length) fail("소제목이 겹친다");
  return {
    school: need("school") === "전국" ? null : need("school"),
    slug,
    category: need("category"),
    title: need("title"),
    applies_to: need("applies_to"),
    questions,
    blocks,
  };
}

export function renderDoc(doc: WikiDoc): string {
  const sources: WikiSource[] = [];
  const ref = (source: WikiSource): number => {
    const at = sources.findIndex((other) => sourceId(other) === sourceId(source));
    return at >= 0 ? at + 1 : sources.push(source);
  };
  const body = doc.blocks.flatMap((block) => [
    "",
    ...(block.heading ? [`## ${block.heading}`, ""] : []),
    `<!-- 출처 ${block.sources.map(ref).join(", ")}${block.expires_on ? ` · ${block.expires_on}까지` : ""} -->`,
    "",
    block.body_md,
  ]);
  return [
    "---",
    `title: ${quote(doc.title)}`,
    `category: ${doc.category}`,
    `school: ${doc.school ?? "전국"}`,
    `applies_to: ${quote(doc.applies_to)}`,
    "questions:",
    ...doc.questions.map((question) => `  - ${quote(question)}`),
    "sources:",
    ...sources.flatMap((source) => [
      `  - title: ${quote(source.title)}`,
      `    kind: ${source.kind}`,
      ...(source.url ? [`    url: ${source.url}`] : []),
      ...(source.seen ? [`    seen: ${source.seen}`] : []),
      `    checked_on: ${source.checked_on}`,
      ...(source.posted_on ? [`    posted_on: ${source.posted_on}`] : []),
      ...(source.note ? [`    note: ${quote(source.note)}`] : []),
    ]),
    "---",
    "",
    `# ${doc.title}`,
    ...body,
    "",
  ].join("\n");
}

export function readDocs(root: string): WikiDoc[] {
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((dir) =>
      fs
        .readdirSync(path.join(root, dir.name))
        .filter((name) => name.endsWith(".md"))
        .map((name) => parseDoc(`${dir.name}/${name.slice(0, -3)}`, fs.readFileSync(path.join(root, dir.name, name), "utf8"))),
    )
    .sort((a, b) => (a.slug < b.slug ? -1 : 1));
}

/** 메모의 주제 번호 → 그 내용을 정리해 넣은 문서. 없으면 아직 쓸 만한 답이 없다는 뜻이다 */
const MEMO_DOCS: Readonly<Record<string, string>> = {
  "1": "course/registration-tips",
  "2": "freshman/first-timetable",
  "3": "campus/study-and-rest",
  "4": "course/grade-and-retake-tips",
  "5": "scholarship/application-tips",
  "6": "graduation/before-graduation-tips",
  "7": "record/before-you-apply",
  "8": "campus/housing",
  "9": "scholarship/work-study",
  "10": "career/extracurricular",
  "12": "campus/commute",
  "15": "course/team-project",
  "16": "career/field-practice",
  "20": "record/tuition",
  "21": "campus/library-books",
  "23": "course/attendance-and-class",
  "24": "course/textbooks",
  "26": "campus/certificates",
  "27": "graduation/ceremony",
  "31": "campus/lost-and-lockers",
  "33": "campus/dorm-life",
  "34": "campus/dorm-life",
  "36": "course/attendance-and-class",
  "37": "campus/dorm-life",
  "38": "campus/lost-and-lockers",
  "40": "course/attendance-and-class",
  "41": "campus/printing",
  "42": "campus/lost-and-lockers",
};

/** "## 1. 주제"나 "### 9. 주제" 아래 글머리와, "확인 대기" 아래 번호 목록을 한 줄씩 나눈다 */
export function parseMemo(name: string, text: string): WikiNote[] {
  const notes: WikiNote[] = [];
  let waiting = 0;
  for (const part of text.replaceAll("\r\n", "\n").split(/\n(?=#{2,3} )/)) {
    const head = /^#{2,3} (?:(\d+)\. )?(.+)/.exec(part);
    const topic = head?.[2]?.trim();
    if (!topic) continue;
    if (head?.[1]) {
      const scope = /^확인 범위: (.+)$/m.exec(part)?.[1]?.trim() ?? null;
      [...part.matchAll(/^- (.+)$/gm)].forEach((match, index) => {
        const item = (match[1] ?? "").trim();
        const certainty = /\*\*확실성: ([^*]+?)\.?\*\*/.exec(item)?.[1]?.trim() ?? null;
        const rest = item.replace(/\s*\*\*확실성: [^*]+\*\*/, "").trim();
        const cut = rest.search(/(?:^|\s)근거: /);
        notes.push({
          note_key: `${name}/${head[1]}-${index + 1}`,
          kind: "fact",
          topic,
          content: (cut < 0 ? rest : rest.slice(0, cut)).replaceAll("**", "").trim(),
          scope,
          evidence: cut < 0 ? null : rest.slice(cut).trim().slice(4).trim(),
          certainty,
          doc_slug: MEMO_DOCS[head[1] as string] ?? null,
        });
      });
    } else if (topic.includes("확인 대기")) {
      waiting += 1;
      for (const match of part.matchAll(/^(\d+)\. (.+)$/gm)) {
        notes.push({
          note_key: `${name}/wait-${waiting}-${match[1]}`,
          kind: "to_check",
          topic: "공식 확인 대기",
          content: (match[2] ?? "").trim(),
          scope: null,
          evidence: null,
          certainty: null,
          doc_slug: null,
        });
      }
    }
  }
  return notes;
}

const text = (value: string | null): string => (value === null ? "null::text" : `'${value.replaceAll("'", "''")}'`);
const date = (value: string | null): string => `${value === null ? "null" : text(value)}::date`;
const json = (value: unknown): string => `${text(JSON.stringify(value))}::jsonb`;
const table = (name: string, columns: string, rows: readonly string[]): string =>
  `create temp table ${name} on commit drop as select * from (values\n${rows.map((row) => `(${row})`).join(",\n")}\n) as v (${columns});\n`;

/**
 * 한 번의 거래(begin … commit) 안에서 돌린다. 여러 번 돌려도 같은 결과다.
 * 글이 바뀐 조각만 draft로 돌아간다. DB에서 직접 고친 조각을 덮어쓰게 되면 아무것도 넣지 않고 멈춘다.
 * 파일에 없는 주제는 지우므로 늘 모든 글을 함께 넣는다.
 */
export function docsSql(docs: readonly WikiDoc[]): string {
  const sources = new Map<string, WikiSource>();
  for (const source of docs.flatMap((doc) => doc.blocks.flatMap((block) => block.sources))) {
    const known = sources.get(sourceId(source));
    if (known && JSON.stringify(known) !== JSON.stringify(source)) throw new Error(`같은 출처를 다르게 적었다: ${sourceId(source)}`);
    sources.set(sourceId(source), source);
  }
  const same = "b.doc_id = k.doc_id and b.heading is not distinct from k.heading";
  return `set local wiki.importing = 'on';
${table(
  "in_sources",
  "kind, title, url, seen, checked_on, posted_on, note",
  [...sources.values()].map((s) => [text(s.kind), text(s.title), text(s.url), text(s.seen), date(s.checked_on), date(s.posted_on), text(s.note)].join(", ")),
)}
${table(
  "in_docs",
  "school, slug, category, title, applies_to, questions",
  docs.map((d) => [...[d.school, d.slug, d.category, d.title, d.applies_to].map(text), json(d.questions)].join(", ")),
)}
${table(
  "in_blocks",
  "school, slug, position, role, heading, body_md, expires_on, refs",
  docs.flatMap((d) =>
    d.blocks.map((b, position) =>
      [text(d.school), text(d.slug), position, text(b.role), text(b.heading), text(b.body_md), date(b.expires_on), json(b.sources.map(sourceId))].join(", "),
    ),
  ),
)}
-- 우리 글이 지금까지 쓰던 원문. 다 넣은 뒤 아무도 안 쓰게 된 것만 지운다
create temp table was_used on commit drop as
select distinct bs.source_id from public.wiki_block_sources bs
  join public.wiki_blocks b on b.id = bs.block_id
  join public.wiki_docs d on d.id = b.doc_id
 where d.school is null or d.school = ${text(WIKI_SCHOOL)};

-- 원문: 더 나중에 봤거나, 검색으로만 보던 것을 열어 본 경우에만 고친다
insert into public.source_docs as s (kind, title, url, seen, checked_on, posted_on, note)
select * from in_sources where url is not null
on conflict (url) do update set kind = excluded.kind, title = excluded.title, seen = excluded.seen,
  checked_on = excluded.checked_on, posted_on = excluded.posted_on, note = excluded.note
  where (excluded.seen = 'original', excluded.checked_on) >= (s.seen = 'original', s.checked_on);
insert into public.source_docs (kind, title, url, seen, checked_on, posted_on, note)
select * from in_sources where url is null
on conflict (title) where url is null do update set checked_on = excluded.checked_on, note = excluded.note;

insert into public.wiki_docs (school, slug, category, title, applies_to, questions)
select * from in_docs
on conflict on constraint wiki_docs_school_slug_key do update set category = excluded.category,
  title = excluded.title, applies_to = excluded.applies_to, questions = excluded.questions;

create temp table in_keyed on commit drop as
select d.id as doc_id, i.* from in_blocks i
  join public.wiki_docs d on d.slug = i.slug and d.school is not distinct from i.school;

do $$
declare
  clash text;
begin
  select string_agg(d.slug || ' · ' || coalesce(b.heading, '짧은 답'), ', ') into clash
    from public.wiki_blocks b
    join public.wiki_docs d on d.id = b.doc_id
    left join in_keyed k on ${same}
   where b.edited_at is not null
     and b.doc_id in (select doc_id from in_keyed)
     and (k.doc_id is not null)
     and (b.role, b.body_md, b.expires_on) is distinct from (k.role, k.body_md, k.expires_on);
  if clash is not null then
    raise exception 'DB에서 직접 고친 조각이라 덮어쓰지 않았다: %', clash;
  end if;
end;
$$;

insert into public.wiki_blocks (doc_id, position, role, heading, body_md, expires_on)
select doc_id, position, role, heading, body_md, expires_on from in_keyed
on conflict on constraint wiki_blocks_doc_heading_key do update set position = excluded.position,
  role = excluded.role, body_md = excluded.body_md, expires_on = excluded.expires_on,
  -- 총괄이 숨긴 글은 고쳐서 다시 넣을 때만 검수 전으로 돌아간다
  status = case when wiki_blocks.status = 'hidden' and wiki_blocks.body_md <> excluded.body_md then 'draft' else wiki_blocks.status end;

-- 파일에서 빠진 조각을 지운다. DB에서 더하거나 고친 것은 남긴다
delete from public.wiki_blocks b
 where b.edited_at is null
   and b.doc_id in (select doc_id from in_keyed)
   and not exists (select 1 from in_keyed k where ${same});

delete from public.wiki_block_sources bs using public.wiki_blocks b, in_keyed k
 where bs.block_id = b.id and b.edited_at is null and ${same};
insert into public.wiki_block_sources (block_id, source_id, ord)
select b.id, s.id, r.ord
  from in_keyed k
  join public.wiki_blocks b on ${same} and b.edited_at is null
  cross join lateral jsonb_array_elements_text(k.refs) with ordinality as r (ref, ord)
  join public.source_docs s on coalesce(s.url, s.title) = r.ref;

-- 파일에서 빠진 주제를 지운다. DB에서 더하거나 고친 조각이 하나라도 있으면 통째로 남긴다
delete from public.wiki_docs d
 where (d.school is null or d.school = ${text(WIKI_SCHOOL)})
   and exists (select 1 from public.wiki_blocks b where b.doc_id = d.id)
   and not exists (select 1 from public.wiki_blocks b where b.doc_id = d.id and b.edited_at is not null)
   and not exists (select 1 from in_docs i where i.slug = d.slug and i.school is not distinct from d.school);
delete from public.source_docs s using was_used u
 where s.id = u.source_id
   and not exists (select 1 from public.wiki_block_sources bs where bs.source_id = s.id)
   and not exists (select 1 from public.wiki_notes n where n.source_id = s.id);
`;
}

/** 메모. 다시 넣으면 글만 새로 고치고, 총괄이 DB에서 정한 상태(rejected)는 그대로 둔다 */
export function notesSql(memoTitle: string, notes: readonly WikiNote[]): string {
  const rows = notes.map((n) =>
    [n.note_key, n.kind, n.topic, n.content, n.scope, n.evidence, n.certainty, n.doc_slug].map(text).join(", "),
  );
  return `${table("in_notes", "note_key, kind, topic, content, scope, evidence, certainty, doc_slug", rows)}
insert into public.wiki_notes as w
  (school, note_key, kind, origin, topic, content, scope, evidence, certainty, source_id, doc_id, status)
select ${text(WIKI_SCHOOL)}, n.note_key, n.kind, 'owner_memo', n.topic, n.content, n.scope, n.evidence, n.certainty,
       (select id from public.source_docs where url is null and title = ${text(memoTitle)}), d.id,
       case when d.id is null then 'new' else 'used' end
  from in_notes n
  left join public.wiki_docs d on d.slug = n.doc_slug and d.school = ${text(WIKI_SCHOOL)}
on conflict (school, note_key) do update set topic = excluded.topic, content = excluded.content, scope = excluded.scope,
  evidence = excluded.evidence, certainty = excluded.certainty, doc_id = excluded.doc_id,
  status = case when w.status = 'rejected' then w.status else excluded.status end;
`;
}

// ── 검수 ─────────────────────────────────────────────────────────────────────

/** docs/wiki/_review.tsv의 한 줄. 조각 하나를 원문과 맞춰 보고 학생에게 열지 정한 기록이다 */
export type WikiReview = {
  readonly slug: string;
  /** 소제목. 짧은 답은 null */
  readonly heading: string | null;
  readonly open: boolean;
  /** 본 글의 지문. 그 뒤에 글이 바뀌었으면 다시 봐야 한다 */
  readonly print: string;
  readonly checkedOn: string;
  readonly why: string;
};

const LEAD_NAME = "(짧은 답)";
export const REVIEW_HEAD = "글\t조각\t결과\t지문\t본 날\t까닭";
/** DB에서는 md5(body_md)로 같은 값을 얻는다 */
export const blockPrint = (body: string): string => createHash("md5").update(body, "utf8").digest("hex");
export const reviewLine = (r: WikiReview): string => [r.slug, r.heading ?? LEAD_NAME, r.open ? "연다" : "닫는다", r.print, r.checkedOn, r.why].join("\t");

export function parseReview(source: string): WikiReview[] {
  const [head, ...lines] = source.split(/\r?\n/).filter((line) => line.trim() && !line.startsWith("#"));
  if (head !== REVIEW_HEAD) throw new Error("검수 기록의 첫 줄이 다르다");
  return lines.map((line) => {
    const [slug = "", heading = "", result = "", print = "", checkedOn = "", why = ""] = line.split("\t");
    if (!slug || !heading || !/^(?:연다|닫는다)$/.test(result) || !/^[0-9a-f]{32}$/.test(print) || !/^\d{4}-\d\d-\d\d$/.test(checkedOn) || !why) throw new Error(`검수 기록을 읽지 못했다: ${line.slice(0, 80)}`);
    return { slug, heading: heading === LEAD_NAME ? null : heading, open: result === "연다", print, checkedOn, why };
  });
}

/** 검수한 뒤에 글이 바뀌었거나 아직 안 본 조각 */
export function needsReview(docs: readonly WikiDoc[], reviews: readonly WikiReview[]): string[] {
  const seen = new Map(reviews.map((r) => [`${r.slug} > ${r.heading ?? LEAD_NAME}`, r.print]));
  return docs.flatMap((doc) => doc.blocks.filter((block) => block.role !== "unknown" && seen.get(`${doc.slug} > ${block.heading ?? LEAD_NAME}`) !== blockPrint(block.body_md)).map((block) => `${doc.slug} > ${block.heading ?? LEAD_NAME}`));
}

/**
 * docsSql 뒤에 같은 거래에서 돌린다. 본 글과 DB의 글이 글자까지 같을 때만 연다.
 * 담당자가 DB에서 직접 고치거나 검수한 조각은 건드리지 않는다.
 */
export function reviewSql(reviews: readonly WikiReview[]): string {
  const open = reviews.filter((r) => r.open);
  if (open.length === 0) return "";
  const match = "d.slug = r.slug and d.school is not distinct from r.school and b.doc_id = d.id and b.heading is not distinct from r.heading and md5(b.body_md) = r.print";
  return `${table("in_review", "slug, heading, print, school", open.map((r) => `${text(r.slug)}, ${text(r.heading)}, ${text(r.print)}, ${text(WIKI_SCHOOL)}`))}
update in_review r set school = null where not exists (select 1 from public.wiki_docs d where d.slug = r.slug and d.school = r.school);
update public.wiki_blocks b set status = 'draft', verified_at = null
 where b.status = 'verified' and b.verified_by is null and b.edited_at is null
   and not exists (select 1 from in_review r, public.wiki_docs d where ${match});
update public.wiki_blocks b set status = 'verified', verified_at = clock_timestamp()
  from in_review r, public.wiki_docs d
 where ${match} and b.status = 'draft';
do $$
declare
  v_open integer;
  v_hidden text;
begin
  select string_agg(d.slug || ' · ' || coalesce(b.heading, '짧은 답'), ', ') into v_hidden
    from in_review r, public.wiki_docs d, public.wiki_blocks b where ${match} and b.status = 'hidden';
  if v_hidden is not null then raise exception '총괄이 숨긴 글이라 열지 않았다. 글을 고치거나 검수 기록에 "닫는다"로 적는다: %', v_hidden; end if;
  select count(*) into v_open from in_review r, public.wiki_docs d, public.wiki_blocks b where ${match} and b.status = 'verified';
  if v_open <> ${open.length} then raise exception '검수한 글과 DB의 글이 다르다: ${open.length}개 가운데 %개만 열렸다', v_open; end if;
end $$;
`;
}

/** DB의 문서를 parseDoc이 돌려주는 모양 그대로 꺼낸다 */
export const EXPORT_SQL = `select d.school, d.slug, d.category, d.title, d.applies_to, d.questions,
  (select jsonb_agg(jsonb_build_object('role', b.role, 'heading', b.heading, 'body_md', b.body_md, 'expires_on', b.expires_on,
     'sources', (select jsonb_agg(jsonb_build_object('kind', s.kind, 'title', s.title, 'url', s.url, 'seen', s.seen,
         'checked_on', s.checked_on, 'posted_on', s.posted_on, 'note', s.note) order by bs.ord)
       from public.wiki_block_sources bs join public.source_docs s on s.id = bs.source_id where bs.block_id = b.id)
   ) order by b.position) from public.wiki_blocks b where b.doc_id = d.id) as blocks
  from public.wiki_docs d order by d.slug collate "C"`;

const FOLDERS: readonly (readonly [string, string])[] = [
  ["freshman", "신입생"],
  ["course", "수강·성적"],
  ["scholarship", "장학금·돈"],
  ["graduation", "졸업"],
  ["record", "학적"],
  ["campus", "생활"],
  ["career", "취업"],
];

/** 주제 목록과, 아직 검색으로만 본 원문을 많이 쓰이는 차례로 적는다 */
export function renderIndex(docs: readonly WikiDoc[]): string {
  const shown = docs.flatMap((doc) => doc.blocks.filter((block) => block.role !== "unknown").map((block) => ({ doc, block })));
  const searchOnly = ({ block }: (typeof shown)[number]): boolean => block.sources.some((source) => source.seen === "search");
  const waiting = new Map<string, { readonly source: WikiSource; readonly slugs: Set<string>; count: number }>();
  for (const { doc, block } of shown) {
    for (const source of block.sources.filter((one) => one.seen === "search")) {
      const entry = waiting.get(sourceId(source)) ?? { source, slugs: new Set<string>(), count: 0 };
      entry.slugs.add(doc.slug);
      entry.count += 1;
      waiting.set(sourceId(source), entry);
    }
  }
  return [
    "# 문서 목록",
    "",
    "`node supabase/scripts/wiki.mts index`로 만든다. 손으로 고치지 않는다.",
    "",
    `주제 ${docs.length}개, 학생에게 보일 조각 ${shown.length}개. ${
      waiting.size > 0
        ? `그중 ${shown.filter(searchOnly).length}개는 검색 요약으로만 본 원문이 섞여 있어 원문을 열어 봐야 한다.`
        : "모두 원문을 열어 보고 썼다."
    }`,
    "",
    ...FOLDERS.flatMap(([folder, name]) => [
      `## ${name}`,
      "",
      "| 주제 | 이런 질문에 답한다 | 조각 | 원문을 더 봐야 할 조각 |",
      "| --- | --- | --- | --- |",
      ...docs
        .filter((doc) => doc.category === folder)
        .map((doc) => {
          const mine = shown.filter((row) => row.doc === doc);
          return `| [${doc.title}](${doc.slug}.md)${doc.school ? "" : " (전국)"} | ${doc.questions.slice(0, 3).join(" / ")} | ${mine.length} | ${mine.filter(searchOnly).length || "없음"} |`;
        }),
      "",
    ]),
    ...(waiting.size > 0
      ? [
          "## 열어 봐야 할 원문",
          "",
          "위에서부터 열면 가장 많은 조각을 확인할 수 있다.",
          "",
          "| 원문 | 이 원문을 쓰는 조각 | 주제 |",
          "| --- | --- | --- |",
          ...[...waiting.values()]
            .sort((a, b) => b.count - a.count)
            .map(({ source, slugs, count }) => `| [${source.title}](${source.url}) | ${count} | ${[...slugs].join(", ")} |`),
          "",
        ]
      : []),
  ].join("\n");
}

export const MEMO_TITLE = "학생 커뮤니티 글을 읽고 요지만 정리한 메모";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, first, second, third] = process.argv.slice(2);
  const wikiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/wiki");
  if (command === "to-sql" && first) {
    const docs = readDocs(wikiRoot);
    const notes = second ? parseMemo(third ?? path.basename(second, ".md"), fs.readFileSync(second, "utf8")) : [];
    const lost = notes.filter((note) => note.doc_slug && !docs.some((doc) => doc.slug === note.doc_slug));
    if (lost.length > 0) throw new Error(`없는 문서에 이은 메모: ${[...new Set(lost.map((note) => note.doc_slug))].join()}`);
    const reviews = parseReview(fs.readFileSync(path.join(wikiRoot, "_review.tsv"), "utf8"));
    const again = needsReview(docs, reviews);
    if (again.length > 0) throw new Error(`원문과 다시 맞춰 볼 조각 ${again.length}개:\n${again.join("\n")}`);
    fs.writeFileSync(first, `begin;\n${docsSql(docs)}${notes.length > 0 ? notesSql(MEMO_TITLE, notes) : ""}${reviewSql(reviews)}commit;\n`, "utf8");
    console.log(`학생에게 여는 조각 ${reviews.filter((r) => r.open).length}개, 닫아 둔 조각 ${reviews.filter((r) => !r.open).length}개`);
    const blocks = docs.reduce((sum, doc) => sum + doc.blocks.length, 0);
    console.log(`문서 ${docs.length}개(조각 ${blocks}개), 메모 ${notes.length}줄 → ${first}`);
  } else if (command === "index") {
    fs.writeFileSync(path.join(wikiRoot, "index.md"), renderIndex(readDocs(wikiRoot)), "utf8");
    console.log("docs/wiki/index.md");
  } else if (command === "export-sql") {
    console.log(EXPORT_SQL);
  } else if (command === "to-md" && first && second) {
    const docs = JSON.parse(fs.readFileSync(first, "utf8")) as WikiDoc[];
    for (const doc of docs) {
      const file = path.join(second, `${doc.slug}.md`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, renderDoc(doc), "utf8");
    }
    console.log(`문서 ${docs.length}개 → ${second}`);
  } else {
    console.error("쓰는 법: wiki.mts to-sql <나올 파일> [메모 파일] [메모 이름] | index | export-sql | to-md <행.json> <폴더>");
    process.exit(1);
  }
}
