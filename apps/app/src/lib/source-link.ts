/**
 * 바깥 링크 규칙. 두 가지를 지킨다.
 * 1. 더 정확한 주소를 알면 그리로 보낸다(기관 첫 화면 대신 그 공고의 상세 화면).
 * 2. 첫 화면이나 목록밖에 없으면 "원문 보기"라고 쓰지 않고 열리는 곳의 이름을 쓴다.
 */

const KOSAF_NOTICE_LIST_URL = "https://www.kosaf.go.kr/ko/notice.do";
/** 한국장학재단 "2027년 1학기 국가장학금 1차 신청 일정 및 신청매뉴얼 안내"(신청 1/7 18시, 서류·가구원 동의 1/14 18시) */
export const KOSAF_FIRST_NOTICE_URL = `${KOSAF_NOTICE_LIST_URL}?mode=view&seqNo=21508`;
/** @kgu/shared의 YOUTH_POLICY_DETAIL_BASE와 같다(첫 화면 번들에 zod가 끼지 않게 따로 적고 테스트로 맞춘다) */
export const YOUTH_DETAIL_BASE = "https://www.youthcenter.go.kr/youthPolicy/ythPlcyTotalSearch/ythPlcyDetail/";
const JOB_ALIO_DETAIL_BASE = "https://job.alio.go.kr/recruitview.do?idx=";

/** 글 하나가 아니라 목록이나 첫 화면인 곳. 단추에 쓸 이름 */
const PLACE_NAMES: Readonly<Record<string, string>> = {
  "job.kyonggi.ac.kr/ko/intro/notice": "학교 취업 공지",
  "job.alio.go.kr": "잡알리오 보기",
  "www.kosaf.go.kr/ko/notice.do": "재단 공지 목록",
};

/** "https://기관.kr/", "/index.do", "/ko/main.do"처럼 어느 글인지 알 수 없는 첫 화면인지 */
export function isFrontPage(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.search || parsed.hash.length > 1) return false;
  return /^\/?(?:(?:[a-z]{2,3}|home)\/)?(?:(?:index|main)(?:\.[a-z]+)?)?\/?$/i.test(parsed.pathname);
}

/** 링크 단추에 쓸 글자. 글 하나로 가면 detailText, 아니면 열리는 곳의 이름 */
export function sourceLinkText(url: string, detailText: string): string {
  const [address = "", query] = url.replace(/^https?:\/\//i, "").split("?");
  const place = query ? undefined : PLACE_NAMES[address.replace(/\/+$/, "").toLowerCase()];
  return place ?? (isFrontPage(url) ? "홈페이지 보기" : detailText);
}

/** 잡알리오 공고는 기관이 적은 주소가 채용 첫 화면일 때가 많다. 늘 그 공고의 잡알리오 상세 화면으로 보낸다 */
export function jobSourceUrl(job: { readonly id: string; readonly sourceUrl: string }): string {
  const number = /^alio-(\d+)$/.exec(job.id)?.[1];
  return number ? `${JOB_ALIO_DETAIL_BASE}${number}` : job.sourceUrl;
}

/** 청년정책의 주소가 기관 첫 화면이면 온통청년의 그 정책 화면으로 보내고, 첫 화면은 참고 링크로 남긴다 */
export function withPolicyDetail<T extends { readonly plcyNo: string; readonly sourceUrl: string; readonly refUrl: string | null }>(policy: T): T {
  if (!isFrontPage(policy.sourceUrl)) return policy;
  return {
    ...policy,
    sourceUrl: `${YOUTH_DETAIL_BASE}${encodeURIComponent(policy.plcyNo)}`,
    refUrl: policy.refUrl ?? policy.sourceUrl,
  };
}

/** 국가장학금 1차 일정이 공지 목록을 가리키면 실제 공지로 보낸다 */
export function scheduleSourceUrl(title: string, url: string): string {
  return url === KOSAF_NOTICE_LIST_URL && title.startsWith("국가장학금 1차 신청 (2027년 1학기)") ? KOSAF_FIRST_NOTICE_URL : url;
}

/** 공공데이터의 한국장학재단 주소에 "?"가 빠져 있다("scholar.dopg=…"). 그대로 열면 없는 페이지다 */
export function repairKosafUrl(url: string): string {
  return url.replace(/^(https?:\/\/www\.kosaf\.go\.kr\/[\w/]+\.do)(?=pg=)/i, "$1?");
}
