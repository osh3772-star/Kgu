import assert from "node:assert/strict";
import { test } from "node:test";

import { YOUTH_POLICY_DETAIL_BASE } from "@kgu/shared";

import { getDemoJobPostings } from "../src/content/job-catalog.ts";
import {
  isFrontPage,
  jobSourceUrl,
  KOSAF_FIRST_NOTICE_URL,
  repairKosafUrl,
  scheduleSourceUrl,
  sourceLinkText,
  withPolicyDetail,
  YOUTH_DETAIL_BASE,
} from "../src/lib/source-link.ts";

test("기관 첫 화면과 글 하나를 구분한다", () => {
  for (const url of ["https://www.kps.co.kr", "http://icpa.or.kr/", "https://www.kosaf.go.kr/ko/main.do", "https://www.chungcheong2027.com/home/main.do", "https://a.kr/index.do"]) {
    assert.equal(isFrontPage(url), true, url);
  }
  for (const url of ["https://www.kosaf.go.kr/ko/notice.do?mode=view&seqNo=21508", "https://a.kr/?no=3", "https://a.kr/#/view/3", "https://a.kr/www/contents.do?key=1", "https://a.kr/notice/12", "글자"]) {
    assert.equal(isFrontPage(url), false, url);
  }
});

test("예시 공고는 원문이 없으므로 원문 보기라고 쓰지 않는다", () => {
  const names = new Set(getDemoJobPostings().map((job) => sourceLinkText(jobSourceUrl(job), "원문 보기")));
  assert.deepEqual([...names].sort(), ["잡알리오 보기", "학교 취업 공지"]);
});

test("글 하나로 가는 링크만 원문 보기라고 쓴다", () => {
  assert.equal(sourceLinkText(KOSAF_FIRST_NOTICE_URL, "공지 원문 보기"), "공지 원문 보기");
  assert.equal(sourceLinkText("https://job.kyonggi.ac.kr/ko/intro/notice/view/38402?p=1", "원문 보기"), "원문 보기");
  assert.equal(sourceLinkText("https://www.kosaf.go.kr/ko/notice.do", "원문 보기"), "재단 공지 목록");
  assert.equal(sourceLinkText("https://www.mpva.go.kr", "공고 원문 보기"), "홈페이지 보기");
});

test("잡알리오 공고는 그 공고의 상세 화면으로 보낸다", () => {
  assert.equal(jobSourceUrl({ id: "alio-308326", sourceUrl: "https://www.pola.or.kr" }), "https://job.alio.go.kr/recruitview.do?idx=308326");
  assert.equal(jobSourceUrl({ id: "db-1", sourceUrl: "https://a.kr/1" }), "https://a.kr/1");
});

test("청년정책이 기관 첫 화면이면 온통청년 정책 화면으로 보내고 첫 화면은 참고로 남긴다", () => {
  const moved = withPolicyDetail({ plcyNo: "2026", sourceUrl: "https://a.kr/", refUrl: null });
  assert.equal(YOUTH_DETAIL_BASE, YOUTH_POLICY_DETAIL_BASE);
  assert.equal(moved.sourceUrl, `${YOUTH_POLICY_DETAIL_BASE}2026`);
  assert.equal(moved.refUrl, "https://a.kr/");
  const kept = { plcyNo: "1", sourceUrl: "https://a.kr/view?no=1", refUrl: null };
  assert.equal(withPolicyDetail(kept), kept);
});

test("국가장학금 1차는 공지 목록이 아니라 그 공지로 보낸다", () => {
  assert.equal(scheduleSourceUrl("국가장학금 1차 신청 (2027년 1학기)", "https://www.kosaf.go.kr/ko/notice.do"), KOSAF_FIRST_NOTICE_URL);
  assert.equal(scheduleSourceUrl("국가장학금 2차 신청", "https://www.kosaf.go.kr/ko/notice.do"), "https://www.kosaf.go.kr/ko/notice.do");
});

test("물음표가 빠진 한국장학재단 주소를 고친다", () => {
  assert.equal(repairKosafUrl("https://www.kosaf.go.kr/ko/scholar.dopg=scholarship05_04_01&naviParam=JH030108"), "https://www.kosaf.go.kr/ko/scholar.do?pg=scholarship05_04_01&naviParam=JH030108");
  assert.equal(repairKosafUrl("https://www.kosaf.go.kr/ko/scholar.do?pg=a"), "https://www.kosaf.go.kr/ko/scholar.do?pg=a");
});
