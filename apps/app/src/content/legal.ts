/**
 * 개인정보처리방침·이용약관 문구. 예전 team03-app 워커의 /privacy·/terms를 이 사이트로 옮기면서
 * 지금 사이트가 실제로 하는 일(Supabase 저장, 카카오 로그인, Gemini 설명)에 맞게 고쳤다.
 * 구글 OAuth 동의 화면의 개인정보처리방침·약관 링크가 이 주소(/privacy, /terms)를 가리키게 한다.
 */

export type LegalSection = { readonly heading: string; readonly body: string };

export type LegalDoc = {
  readonly key: "privacy" | "terms";
  readonly path: "/privacy" | "/terms";
  readonly title: string;
  readonly lead: string;
  readonly sections: readonly LegalSection[];
};

export const LEGAL_EFFECTIVE_DATE = "2026년 12월 19일";
export const LEGAL_CONTACT = "team03click@gmail.com";

export const PRIVACY: LegalDoc = {
  key: "privacy",
  path: "/privacy",
  title: "개인정보처리방침",
  lead: "장학닷컴이 어떤 정보를 받고, 어디에 두고, 언제 지우는지 적었어요.",
  sections: [
    {
      heading: "1. 받는 정보",
      body: "구글·카카오로 로그인하면 그 회사가 넘겨 주는 이메일 주소(있을 때), 이름이나 닉네임, 프로필 사진 주소를 받아요. 학생이 직접 넣는 학년·학기 수·평점·소득분위(선택)·거주지 같은 내 정보와, 서류함에 올린 파일(자기소개서·성적증명서·자격증 등)도 저장해요. 제출 서류 준비를 쓰는 학생은 이름·학번·연락처·캠퍼스를 선택해서 넣을 수 있어요.",
    },
    {
      heading: "2. 받지 않는 정보",
      body: "학교 포털 계정, 주민등록번호, 계좌번호, 실제 소득 금액은 받지 않아요. 소득분위와 이름·학번·연락처·캠퍼스는 비워 둬도 돼요.",
    },
    {
      heading: "3. 쓰는 곳",
      body: "로그인 확인, 내 조건에 맞는 장학금 고르기, 신청 준비함과 서류함 보여 주기, 장학금 제출 서류 준비(예: 미래잡끼 메일 제목·본문·첨부파일 이름 채우기)에만 써요. 광고·마케팅·판매에는 쓰지 않아요.",
    },
    {
      heading: "4. 저장 위치",
      body: "로그인하기 전에는 이 브라우저에만 저장돼요. 로그인하면 내 정보와 서류함 파일이 Supabase(데이터베이스·비공개 파일 저장소)에 내 계정으로 저장되고, 본인만 읽고 고칠 수 있게 막혀 있어요. 사이트와 API는 Cloudflare에서 돌아가요.",
    },
    {
      heading: "5. 구글 캘린더 연동(선택)",
      body: "사용자가 '구글 캘린더 권한 연결'을 직접 눌렀을 때만 Google Calendar API의 일정 권한(calendar.events)을 요청해요. 사용자가 고른 장학금 일정과 메모를 본인 기본 구글 캘린더에 추가하는 데만 쓰며, 다른 일정을 읽거나 광고·마케팅·AI 학습·제3자 제공에 쓰지 않아요. 구글 액세스 토큰은 현재 브라우저 세션 메모리에만 잠시 두고 DB에 저장하지 않아요. 권한은 Google 계정 보안 설정(myaccount.google.com/permissions)에서 언제든 해제할 수 있어요.",
    },
    {
      heading: "6. 제출 서류 준비",
      body: "미래잡끼처럼 여러 서류를 PDF 하나로 합쳐 내야 할 때, 고른 파일을 이 브라우저 안에서만 합쳐 내려받게 해요. 합친 파일은 서버로 보내거나 저장하지 않아요. 메일은 학생이 자기 메일로 직접 보내고, 장학닷컴이 대신 보내지 않아요.",
    },
    {
      heading: "7. AI 사용",
      body: "학생 화면에서는 AI를 실시간으로 부르지 않아요. 장학금 카드의 '쉽게 보기'는 공고 내용을 미리 쉬운 말로 써 둔 글이에요. 관리자가 학교 공지를 정리할 때만 공지 원문을 Google Gemini와 TypeSafe Jev로 보내 초안을 만들고 확인해요. 학생 정보는 보내지 않아요.",
    },
    {
      heading: "8. 보관 기간과 삭제",
      body: "서류함 파일은 언제든 직접 지울 수 있어요. 계정과 저장된 정보를 모두 지우고 싶으면 아래 문의처로 알려 주세요. 확인하는 대로 지워요.",
    },
    {
      heading: "9. 다른 곳에 주는 경우",
      body: "법에 따라 요청받은 경우가 아니면 다른 사람이나 회사에 주지 않아요.",
    },
    {
      heading: "10. 문의처",
      body: `개인정보 문의: ${LEGAL_CONTACT}`,
    },
  ],
};

export const TERMS: LegalDoc = {
  key: "terms",
  path: "/terms",
  title: "이용약관",
  lead: "장학닷컴을 쓸 때 알아 둘 약속이에요.",
  sections: [
    {
      heading: "1. 서비스",
      body: "장학닷컴은 경기대학교 학생이 장학금을 찾고 서류와 마감일을 챙기도록 돕는 웹 서비스예요. 기능은 미리 알리지 않고 바뀌거나 멈출 수 있어요.",
    },
    {
      heading: "2. 참고용 정보",
      body: "추천과 조건 판정, AI 설명은 참고용이에요. 실제 선발 기준과 일정은 각 장학금의 원문 공고가 기준이니, 신청 전에 원문을 꼭 확인해 주세요. 장학닷컴은 대신 신청하지 않아요.",
    },
    {
      heading: "3. 이용자의 책임",
      body: "내 계정을 안전하게 관리하고, 다른 사람의 서류나 정보를 올리지 말아 주세요. 불법이거나 부당한 목적으로 쓰면 안 돼요.",
    },
    {
      heading: "4. 책임의 한계",
      body: "서비스는 있는 그대로 제공돼요. 서비스를 쓰다 생긴 손해에는 법이 허용하는 범위에서 책임지지 않아요.",
    },
    {
      heading: "5. 개인정보",
      body: "개인정보는 개인정보처리방침(/privacy)에 따라 다뤄요.",
    },
    {
      heading: "6. 문의처",
      body: LEGAL_CONTACT,
    },
  ],
};
