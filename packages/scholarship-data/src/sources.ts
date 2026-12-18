import type { DataSource } from "./schema.ts";

/** 인재개발처 공지 38402(유형Ⅰ 신청 안내). 첨부 PDF 2개의 출처다. */
export const MIRAE_JOBKKI_TYPE1_NOTICE_URL =
  "https://job.kyonggi.ac.kr/ko/intro/notice/view/38402?p=1";
const MIRAE_JOBKKI_TYPE1_NOTICE_TITLE =
  "★★2026학년도 2학기 미래잡끼장학금 유형1 신청 관련 안내(11. 30.~12. 4.)★★";
const MIRAE_JOBKKI_TYPE1_POSTED_AT = "2026-11-06T16:52:38+09:00";

const HOW_READ_PDF =
  "학교 사이트의 첨부 미리보기로 열어 확대 화면을 보며 한 줄씩 옮겼다. 파일을 내려받아 글자층을 읽은 것은 아니다.";

export const certificateListSource: DataSource = {
  url: MIRAE_JOBKKI_TYPE1_NOTICE_URL,
  title: MIRAE_JOBKKI_TYPE1_NOTICE_TITLE,
  posted_at: MIRAE_JOBKKI_TYPE1_POSTED_AT,
  attachment: "붙임1_2026학년도 2학기 미래잡끼 자격증 목록표 개정.pdf",
  checked_on: "2026-12-18",
  how_read: HOW_READ_PDF,
};

export const languageListSource: DataSource = {
  url: MIRAE_JOBKKI_TYPE1_NOTICE_URL,
  title: MIRAE_JOBKKI_TYPE1_NOTICE_TITLE,
  posted_at: MIRAE_JOBKKI_TYPE1_POSTED_AT,
  attachment: "붙임2_2026학년도 2학기 어학 지급 목록표.pdf",
  checked_on: "2026-12-18",
  how_read: `${HOW_READ_PDF} 8쪽 모두 스캔 이미지다.`,
};

export const kguPlusPointSource: DataSource = {
  url: "https://job.kyonggi.ac.kr/ko/intro/notice/view/38382?p=1",
  title:
    "[긴급] [~12.4.(금) 15시 까지로 신청 기간 변경] ★★2026학년도 2학기 자격증 취득 & 공모전 수상 실적을 통한 KGU+포인트 신청 안내(11. 30.~12. 4. 15시)★★",
  posted_at: "2026-11-05T07:36:15+09:00",
  attachment: null,
  checked_on: "2026-12-18",
  how_read: "공지 본문을 브라우저로 열어 옮겼다.",
};

export const kguPlusScholarshipSources: DataSource[] = [
  {
    url: "https://www.kyonggi.ac.kr/CEP/selectBbsNttView.do?key=3523&bbsNo=1073&nttNo=627153&sf.dc=11R81",
    title: "2026학년도 2학기 미래잡끼 장학금 유형 Ⅱ 신청 안내",
    posted_at: "2026-11-11T14:43:29+09:00",
    attachment: null,
    checked_on: "2026-12-18",
    how_read: "docs/sources.md 3절에 정리된 확인 기록에서 옮겼다.",
  },
  {
    url: "https://www.kyonggi.ac.kr/CEP/contents.do?key=9890",
    title: "미래잡끼 장학금 유형Ⅱ 안내 (최종수정 2025-02-07)",
    posted_at: null,
    attachment: null,
    checked_on: "2026-12-18",
    how_read: "docs/sources.md 3절에 정리된 확인 기록에서 옮겼다.",
  },
];

export const nationalScholarshipType1Source: DataSource = {
  url: "https://www.kosaf.go.kr/ko/scholar.do?pg=scholarship05_12_01_01&naviParam=JH,02,02,05&ttab1=1",
  title: "한국장학재단 국가장학금 I유형(학생직접지원형) 지원금액",
  posted_at: null,
  attachment: null,
  checked_on: "2026-12-18",
  how_read:
    "웹 가져오기 도구의 저장본(2026-12-17 02:14 UTC)으로 읽었다. 2026-12-18에는 원본 페이지가 연결 시간 초과로 열리지 않아 화면으로 직접 대조하지 못했다.",
};
