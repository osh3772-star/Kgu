import assert from "node:assert/strict";
import zlib from "node:zlib";

import { htmlToText, isSource, missingNumbers, readWacz, report } from "../scripts/wacz.mts";
import type { WikiDoc, WikiSource } from "../scripts/wiki.mts";

/**
 * ArchiveWeb.page가 저장하는 형식(wacz)을 메모리에서 만들어, 읽고 맞춰 보는 것을 시험한다.
 * 사용법: pnpm test:db (또는 node supabase/tests/check-wacz.mts)
 */
type ZipFile = { readonly name: string; readonly data: Buffer; readonly deflate?: boolean };

/** big64: 큰 파일에서 쓰는 자리(zip64)에 적는다. 크기는 목차에만 있고 앞머리에는 0이다(브라우저가 만드는 zip이 그렇다) */
export function makeZip(files: readonly ZipFile[], big64 = false): Buffer {
  const body: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const data = file.deflate ? zlib.deflateRawSync(file.data) : file.data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(file.deflate ? 8 : 0, 8);
    local.writeUInt16LE(name.length, 26);
    const extra = Buffer.alloc(big64 ? 28 : 0);
    if (big64) {
      extra.writeUInt16LE(1, 0);
      extra.writeUInt16LE(24, 2);
      [file.data.length, data.length, at].forEach((value, index) => extra.writeBigUInt64LE(BigInt(value), 4 + index * 8));
    }
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(file.deflate ? 8 : 0, 10);
    entry.writeUInt32LE(big64 ? 0xffffffff : data.length, 20);
    entry.writeUInt32LE(big64 ? 0xffffffff : file.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt16LE(extra.length, 30);
    entry.writeUInt32LE(big64 ? 0xffffffff : at, 42);
    body.push(local, name, data);
    list.push(entry, name, extra);
    at += local.length + name.length + data.length;
  }
  const directory = Buffer.concat(list);
  const tail: Buffer[] = [];
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(big64 ? 0xffff : files.length, 10);
  end.writeUInt32LE(big64 ? 0xffffffff : at, 16);
  if (big64) {
    const end64 = Buffer.alloc(56);
    end64.writeUInt32LE(0x06064b50, 0);
    end64.writeBigUInt64LE(BigInt(files.length), 32);
    end64.writeBigUInt64LE(BigInt(at), 48);
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0);
    locator.writeBigUInt64LE(BigInt(at + directory.length), 8);
    tail.push(end64, locator);
  }
  return Buffer.concat([...body, directory, ...tail, end]);
}

export function warcRecord(url: string, http: string, body: Buffer, type = "response"): Buffer {
  const payload = Buffer.concat([Buffer.from(`${http}\r\n\r\n`), body]);
  return Buffer.concat([
    Buffer.from(`WARC/1.1\r\nWARC-Type: ${type}\r\nWARC-Target-URI: ${url}\r\nWARC-Date: 2027-01-02T01:00:00Z\r\nContent-Length: ${payload.length}\r\n\r\n`),
    payload,
    Buffer.from("\r\n\r\n"),
  ]);
}

const ok = (type: string, more = ""): string => `HTTP/1.1 200 OK\r\nContent-Type: ${type}${more}`;
const SITE = "https://www.kyonggi.ac.kr";
// "휴학 안내"를 EUC-KR로 적은 것
const eucKr = Buffer.concat([Buffer.from("<html><head><meta charset='euc-kr'></head><body><p>"), Buffer.from([0xc8, 0xde, 0xc7, 0xd0, 0x20, 0xbe, 0xc8, 0xb3, 0xbb]), Buffer.from("</p></body></html>")]);
const chunked = (body: Buffer): Buffer => Buffer.concat([Buffer.from(`${body.length.toString(16)}\r\n`), body, Buffer.from("\r\n0\r\n\r\n")]);
const picture = Buffer.alloc(40_000, 7);
const records = [
  warcRecord(`${SITE}/www/contents.do?key=8424`, ok("text/html; charset=utf-8"), Buffer.from("<html><body><script>var x='9.99'</script><table><tr><td>평점평균</td><td>1.5 미만</td></tr></table><p>요금은 20,000원, 오전 8시 30분부터 오후 10시까지</p></body></html>")),
  warcRecord(`${SITE}/www/contents.do?key=8412`, ok("text/html"), eucKr),
  warcRecord(`${SITE}/u_computer/selectBbsNttView.do?key=1&nttNo=2`, ok("text/html; charset=utf-8", "\r\nTransfer-Encoding: chunked\r\nContent-Encoding: gzip"), chunked(zlib.gzipSync(Buffer.from("<html><body><h1>학위취득유예</h1><img src='/up/notice.png'><img src='/up/small.png'></body></html>")))),
  warcRecord(`${SITE}/up/notice.png`, ok("image/png"), picture),
  warcRecord(`${SITE}/up/small.png`, ok("image/png"), Buffer.alloc(100)),
  warcRecord(`${SITE}/www/contents.do?key=404`, "HTTP/1.1 404 Not Found\r\nContent-Type: text/html", Buffer.from("없음")),
  warcRecord(`${SITE}/www/contents.do?key=8424`, "GET /www/contents.do HTTP/1.1", Buffer.alloc(0), "request"),
];
const lines = [
  '{"format":"json-pages-1.0","id":"pages","title":"All Pages","hasText":true}',
  JSON.stringify({ url: `${SITE}/www/contents.do?key=8424`, title: "학사경고", ts: "2027-01-02T01:00:00Z", text: "나중에 불러온 글" }),
  JSON.stringify({ url: `${SITE}/www/contents.do?key=8412#top`, title: "휴학", ts: 1798851600000 }),
  JSON.stringify({ url: `${SITE}/u_computer/selectBbsNttView.do?key=1&nttNo=2`, title: "공지", ts: "2027-01-02T01:00:00Z" }),
].join("\n");

for (const big64 of [false, true]) {
  const pages = readWacz(
    makeZip(
      [
        // 기록마다 따로 압축해 이어 붙인다
        { name: "archive/data.warc.gz", data: Buffer.concat(records.map((record) => zlib.gzipSync(record))) },
        { name: "pages/pages.jsonl", data: Buffer.from(lines), deflate: true },
        { name: "datapackage.json", data: Buffer.from("{}") },
      ],
      big64,
    ),
  );
  assert.equal(pages.length, 3);
  assert.match(pages[0]?.text ?? "", /평점평균 \| 1\.5 미만/);
  assert.match(pages[0]?.text ?? "", /나중에 불러온 글/);
  assert.doesNotMatch(pages[0]?.text ?? "", /9\.99/);
  assert.equal(pages[1]?.text, "휴학 안내");
  assert.equal(pages[1]?.savedAt, new Date(1798851600000).toISOString());
  assert.match(pages[2]?.text ?? "", /학위취득유예/);
  assert.deepEqual(pages[2]?.images.map((image) => image.body.length), [picture.length]);

  const source = (key: string, title: string): WikiSource => ({ kind: "official", title, url: `${SITE}${key}`, seen: "search", checked_on: "2026-12-31", posted_on: null, note: null });
  const doc: WikiDoc = {
    school: "경기대학교", slug: "course/test", category: "course", title: "시험", applies_to: "재학생", questions: ["물음"],
    blocks: [
      { role: "answer", heading: null, body_md: "1.5 미만이면 학사경고다. 20,000원이고 08:30~22:00이다.", expires_on: null, sources: [source("/www/contents.do?key=8424", "학사경고")] },
      { role: "detail", heading: "틀린 글", body_md: "1.7 미만이고 25,000원이다.", expires_on: null, sources: [source("/www/contents.do?key=8424", "학사경고"), source("/www/contents.do?key=7806", "성적안내")] },
    ],
  };
  const text = report([doc], pages, (page) => `${pages.indexOf(page)}.txt`);
  assert.match(text, /원문 2개 가운데 1개가 들어 있다/);
  assert.match(text, /\| course\/test \| 짧은 답 \| 없음 \| 없음 \| 0\.txt \|/);
  assert.match(text, /\| course\/test \| 틀린 글 \| 1\.7, 25000 \| 1 \| 0\.txt \|/);
  assert.match(text, /- 성적안내 https/);
  assert.match(text, /- 휴학 https.*key=8412/);
}

assert.equal(isSource(`${SITE}/www/sub.do?key=8412`, `${SITE}/www/contents.do?key=8412&sf.dc=1`), true);
assert.equal(isSource(`${SITE}/www/contents.do?key=8412`, `${SITE}/www/contents.do?key=8413`), false);
assert.equal(isSource(`${SITE}/u_computer/index.do`, `${SITE}/u_computer/selectBbsNttView.do?key=1&nttNo=2`), true);
assert.equal(isSource(`${SITE}/u_computer/index.do`, `${SITE}/u_trade/selectBbsNttView.do?key=1`), false);
assert.equal(isSource(`${SITE}/www/index.do`, `${SITE}/www/contents.do?key=8412`), false);
assert.deepEqual(missingNumbers("2027-01-10까지 3번, 031-249-9016", "2027. 1. 10. 문의 031-249-9016"), []);
assert.deepEqual(missingNumbers("3월 1~15일, 031-249-9016", "’27.3.1.~3.15. TEL. 031) 249-9016"), []);
assert.deepEqual(missingNumbers("85점, 15점", "185점, 평점 3.155"), ["85", "15"]);
assert.equal(htmlToText("<p>A&amp;B&nbsp;&#54620;</p>"), "A&B 한");
assert.throws(() => readWacz(Buffer.from("x".repeat(100))), /zip/);
console.log("저장한 원문 읽기: 모두 통과");
