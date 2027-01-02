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

export const LEGAL_EFFECTIVE_DATE = "2027년 1월 2일";
export const LEGAL_CONTACT = "team03click@gmail.com";

export const PRIVACY: LegalDoc = {
  key: "privacy",
  path: "/privacy",
  title: "개인정보처리방침",
  lead: "대학생zip이 어떤 정보를 받고, 어디에 두고, 언제 지우는지 적었어요.",
  sections: [
    {
      heading: "1. 받는 정보",
      body: "구글·카카오로 로그인하면 그 회사가 넘겨 주는 이메일 주소(있을 때), 이름이나 닉네임, 프로필 사진 주소를 받아요. 학생이 직접 넣는 학과·복수전공·입학년도·학년·학기 수·학적·평점·이수학점·봉사 시간·KGU+ 포인트·자격증 이름·공인 어학 성적·소득분위(선택)·가구 자녀 수(선택)·거주지·출생연도(선택, 온통청년 청년정책 연령 판정용)·아르바이트 여부(선택)·가정 자격(선택: 기초생활수급, 차상위, 국가보훈, 한부모, 가족 재학)·이미 받은 장학금, 신청 준비함의 진행 상태와 메모, 캘린더에 넣은 일정과 메모 같은 내 정보, 내 대학생활(/my)에서 답한 들은 학점·스펙·수강한 필수과목·졸업요건 체크 상태·다 한 일 표시, 인턴·취업(/jobs)에서 입력한 희망 직무·채용 유형·근무 지역·근무 가능 시기·보유 기술·경험 메모(최대 300자)·저장 공고 및 지원 현황, 시간표(/timetable)의 강의명·강의실·요일·시간·학기 기간, 서류함에 올린 파일(자기소개서·성적증명서·자격증 등), AI 일일 사용량 집계(계정 식별자·날짜·횟수, 로그인하지 않았으면 계정 대신 접속 주소(IP)를 해시로 바꾼 값)도 저장해요. 제출 서류 준비를 쓰는 학생은 이름·학번·연락처·캠퍼스를 선택해서 넣을 수 있어요. 장애인 등록 여부는 민감정보라 내 정보 화면에서 따로 동의한 경우에만 받아요. 마감 알림을 켜면 브라우저가 만들어 준 알림 주소와 암호 열쇠, 알릴 날짜와 제목(예: 장학금 이름)을 받아요. 이것으로 이름이나 전화번호를 알 수는 없어요. 화면이 멈추는 오류가 나면 오류 종류와 화면 주소(?와 # 뒤는 떼고)만 받고, 누구에게 생겼는지는 받지 않아요. 문의하기(/contact)로 문의를 보내면 문의 내용과, 적은 경우 답장 받을 메일 주소를 받아요(로그인했으면 계정과 함께 저장해요).",
    },
    {
      heading: "2. 받지 않는 정보",
      body: "학교 포털 계정, 주민등록번호, 계좌번호, 실제 소득 금액은 입력 항목으로 받지 않아요. 다만 서류함에 주민등록등본·가족관계증명서·통장 사본을 직접 올릴 때는 파일 안에 해당 정보가 들어 있을 수 있어, 주민등록번호 뒷자리 미표시 발급본을 올리거나 계좌번호를 가린 사본을 쓰도록 안내해요. 소득분위와 이름·학번·연락처·캠퍼스는 비워 둬도 돼요.",
    },
    {
      heading: "3. 쓰는 곳",
      body: "로그인 확인, 졸업학점·필수과목 확인, 내 조건에 맞는 장학금·온통청년 청년정책 맞춤 추천, 신청 준비함과 서류함 보여 주기, 장학금 제출 서류 준비(예: 미래잡끼 메일 제목·본문·첨부파일 이름 채우기), 인턴·취업 공고 맞춤 추천과 저장·지원 현황 관리, 주간 시간표와 캘린더에 수업 보여 주기, 마감 알림 보내기, 방문 통계(11번)에만 써요. 광고·마케팅·판매에는 쓰지 않아요.",
    },
    {
      heading: "4. 저장 위치",
      body: "로그인하기 전에는 직접 넣은 정보가 이 브라우저에만 저장돼요. 로그인하면 내 정보와 서류함 파일이 Supabase(데이터베이스·비공개 파일 저장소)에 내 계정으로 저장되고, 본인만 읽고 고칠 수 있게 막혀 있어요. 계정에 아직 저장하지 못한 수정은 이 브라우저에 잠깐 두었다가 저장이 끝나면 지워요. 사는 시·도 이름은 그 지역 청년정책을 받을 때 서버로 보내고 저장하지 않아요. 사이트와 API는 Cloudflare에서 돌아가요. 문의는 Supabase에 운영자만 볼 수 있게 저장하고, 새 문의 알림 메일은 Resend(메일 발송 서비스)를 거쳐 운영자 메일로 보내요. 서버나 화면에 오류가 나도 같은 방법으로 운영자에게 알리는데, 학생 정보는 넣지 않아요. 사고로 지워졌을 때 되살리려고 매일 새벽 데이터베이스를 Cloudflare에 한 벌 복사해 두어요. 서류함 파일은 복사하지 않고, 파일 이름 같은 목록만 들어 있어요.",
    },
    {
      heading: "5. 구글 캘린더 연동(선택)",
      body: "사용자가 '구글 캘린더 권한 연결'을 직접 눌렀을 때만 Google Calendar API의 일정 권한(calendar.events)을 요청해요. 사용자가 고른 장학금 일정과 메모를 본인 기본 구글 캘린더에 추가하고, 고치거나 지운 내용을 맞추는 데만 쓰며, 다른 일정을 읽거나 광고·마케팅·AI 학습·제3자 제공에 쓰지 않아요. 구글 액세스 토큰은 지금 연 브라우저 탭의 임시 저장소(sessionStorage)에만 두고 서버나 DB에 저장하지 않으며, 탭을 닫거나 연결을 해제하거나 로그아웃하면 지워져요. 연결해도 지금 로그인한 계정은 바뀌지 않지만, 구글이 함께 넘겨 주는 이메일·이름·프로필 사진 주소는 로그인 서버(Supabase)에 구글 계정 기록으로 남아요. 이 기록은 그 구글 계정으로 로그인해 회원 탈퇴하거나 문의처로 요청하면 지워요. 권한은 Google 계정 보안 설정(myaccount.google.com/permissions)에서 언제든 해제할 수 있어요.",
    },
    {
      heading: "6. 제출 서류 준비",
      body: "미래잡끼처럼 여러 서류를 PDF 하나로 합쳐 내야 할 때, 고른 파일을 이 브라우저 안에서만 합쳐 내려받게 해요. 합친 파일은 서버로 보내거나 저장하지 않아요. 메일은 학생이 자기 메일로 직접 보내고, 대학생zip이 대신 보내지 않아요.",
    },
    {
      heading: "7. AI 사용",
      body: "대표 장학금 18종의 '쉽게 보기'는 미리 써 둔 정적 설명이라 AI를 부르지 않아요. 그 밖의 신규 공고·직접 추가 장학금·공공데이터 공고에서 로그인한 학생이 'AI로 쉽게 풀어 보기'를 직접 누를 때만, 공고 내용과 이름·학번이 없는 조건 요약(학적·학년·평점·이수학점·소득구간·거주지 등, 동의한 경우)을 Upstage Solar로 보내 쉬운 설명과 지원 포인트를 만들어요. 기초생활수급·차상위·장애·보훈·한부모처럼 가정 자격을 알 수 있는 내용은 빼고 보내고, 그런 학생만 받는 장학금은 공고 내용만 보내요. 인턴·취업 AI 추천(/jobs)을 직접 누를 때는 동의한 경우에 한해 공고 후보 정보와 비식별 커리어 조건(전공·계열·학년·학적·평점·보유 자격증·어학 성적·스펙·희망 직무·채용 유형·근무 지역·근무 가능 시기·보유 기술·경험 메모)을 Upstage Solar로 보내 추천을 만들어요. 경험 메모에 포함된 이메일·전화번호 패턴은 전송 전 자동으로 가리고, 이름·학번·연락처·캠퍼스·이메일·소득분위·취약계층 정보·서류함 파일은 절대 보내지 않아요. 장학금 AI 설명은 조건 요약을 빼고 공고 내용만 보낼 수 있고, 인턴·취업 AI 전송 동의는 /jobs 화면에서 언제든 철회할 수 있어요. 시간표 캡처(/timetable)는 학생이 보낼 그림을 확인하고 동의한 뒤에만, 브라우저에서 시간표 표만 잘라 낸 그림과 수업 칸을 모은 그림을 Vaaya(미국)를 거쳐 DeepSeek V4.1 Flash 모델로 보내 강의명·강의실을 읽어요. 표를 찾지 못하면 이미지 전체를 보내도 되는지 먼저 물어봐요. 그림에 교수 이름이 적혀 있으면 함께 가지만, 그림과 교수 이름은 우리 서버·데이터베이스·로그에 남기지 않아요. Vaaya는 받은 내용을 AI 학습에 쓰지 않는다고 밝히고 있어요(2026년 12월 22일 확인). 기룡이 챗봇에서 단추를 누르거나 자주 묻는 말을 적으면 AI를 부르지 않아요. 그 밖의 질문은 동의한 뒤에만 질문 글을 Google Gemini(미국)로, Gemini가 답하지 않으면 Upstage Solar로 보내 무엇을 묻는지 고르고, 원문과 맞춰 본 학교생활 안내 글에서 답을 찾았을 때는 질문 글을 Upstage Solar로도 보내 답을 쓴 뒤 Gemini로 맞게 썼는지 확인해요. 구글은 무료로 쓰는 Gemini API로 받은 질문 글과 답을 자기 제품 개선에 쓸 수 있고, 그 과정에서 사람이 읽을 수도 있어요. 그래서 이름이나 개인적인 이야기는 적지 말아 주세요. 내 정보와 서류는 보내지 않고, 이메일 주소·전화번호·학번이나 계좌번호처럼 긴 숫자는 지우고 보내요. 기초생활수급·장애·보훈 같은 가정 자격이나 건강 이야기로 보이는 질문은 보내지 않아요. 챗봇에 적은 질문과 답은 우리 서버에 저장하지 않고 로그에도 남기지 않아요. 답 아래의 '틀렸어요'를 누르면 어떤 안내였는지와 고른 까닭만 저장하고, 적은 질문과 누가 눌렀는지는 저장하지 않아요. 동의는 챗봇 창 아래의 '보내지 않기'로 언제든 거둘 수 있어요. 관리자가 공지 초안을 추출할 때는 공지 원문만 Upstage Solar와 Google Gemini로 보내고, 채용공고의 직무를 나눌 때는 공개된 공고의 회사와 제목만 Google Gemini로 보내요. 동의한 챗봇 질문 글 말고는 학생 정보를 Gemini로 보내지 않으며, 외부 AI 업체 전송과 보관·학습 정책은 각 업체의 API 약관을 따릅니다.",
    },
    {
      heading: "8. 보관 기간과 삭제",
      body: "서류함 파일은 언제든 직접 지울 수 있어요. 계정과 저장된 정보(프로필·신청 준비함·서류함 파일·내 대학생활 및 인턴 저장 목록·시간표)를 모두 지우고 싶으면 로그인(/login) 화면의 '내 계정 → 회원 탈퇴'에서 바로 삭제할 수 있어요. 보낸 문의는 답을 마친 뒤, 받은 날부터 1년이 지나면 저절로 지워지고 답장 메일도 최대 1년간 보관해요. 삭제를 요청하면 바로 지워요. 지울 때는 데이터베이스의 줄과 저장소의 파일을 되돌릴 수 없게 삭제해요. 회원 탈퇴 시 계정에 저장된 프로필·서류함·준비함 데이터는 즉시 삭제되고, 이미 보낸 문의는 계정 연결이 해제돼요(문의 내용 삭제는 문의처로 요청). 다만 매일 복사해 두는 백업에는 최대 14일 남았다가 저절로 지워져요. 백업은 사고가 났을 때 되살리는 데만 쓰고, 탈퇴한 사람의 정보는 되살리지 않아요. 마감 알림을 끄거나 로그아웃하면 이 기기의 알림 주소를 바로 지워요. AI 일일 사용량 집계는 14일이 지나면 저절로 지워져요. 챗봇의 '틀렸어요' 기록은 확인을 마친 뒤, 받은 날부터 90일이 지나면 저절로 지워져요.",
    },
    {
      heading: "9. 처리위탁 및 국외 이전",
      body: "법에 따라 요청받은 경우가 아니면 다른 사람이나 회사에 판매·제공하지 않아요. 다만 서비스 운영과 사용자가 직접 요청한 기능을 위해 아래 수탁사에 필요한 범위만 처리위탁·전송해요: (주)업스테이지(Upstage · 대한민국 · 사용자가 직접 요청·동의한 경우 Solar API로 공고·비식별 조건 설명, 인턴·취업 맞춤 추천, 챗봇 질문 알아듣기와 답 쓰기), Vaaya Inc.(미국 · 동의한 시간표 캡처를 DeepSeek V4.1 Flash 모델로 읽기), Google LLC(미국 · 동의한 챗봇 질문 알아듣기와 답 확인을 위한 Gemini API, 사이트를 방문할 때 Google Analytics 4로 방문 통계 집계, 자세한 내용은 11번), Supabase Inc.(미국 등 국외 · 회원 인증·DB·비공개 서류함 저장), Cloudflare, Inc.(미국·글로벌 엣지 국외 · 웹 호스팅·API 운영·매일 백업 14일 보관), Resend, Inc.(미국 국외 · 문의나 오류가 있을 때 운영자 알림 메일 발송). 마감 알림을 켜면 그 브라우저를 만든 회사(Google·Apple·Mozilla·Microsoft, 미국 등 국외)의 알림 서버가 알림을 전달해요. 내용은 학생의 브라우저만 풀 수 있게 암호화해서 보내요. 각 수탁사는 해당 업무 목적 달성 또는 계약 종료 시까지 보관해요.",
    },
    {
      heading: "10. 개인정보 보호 조치",
      body: "민감한 정보(소득분위·취약계층 여부·이름·학번·연락처·서류함 파일·구글 계정 데이터)를 지키려고 이렇게 해요. ① 전송 암호화: 사이트·API·데이터베이스와 주고받는 모든 통신은 HTTPS(TLS)로 암호화해요. ② 저장 암호화: 데이터베이스와 파일 저장소(Supabase), 백업(Cloudflare)은 저장된 데이터를 암호화해 보관해요. ③ 접근 제어: 모든 데이터베이스 표에 행 단위 보안(RLS)을 켜서 로그인한 본인 데이터만 읽고 고칠 수 있고, 서류함 파일은 비공개 저장소에 두어 본인만 열 수 있어요. 운영자 기능은 등록된 관리자 계정만 쓸 수 있어요. ④ 비밀 키 관리: 서버 키와 외부 API 키는 서버 비밀값으로만 두고 웹 화면 코드에는 넣지 않아요. ⑤ 최소 수집·최소 전송: 필요한 정보만 받고, 이름·학번·연락처·서류함 파일은 외부 AI로 보내지 않으며 로그에도 남기지 않아요. 시간표 캡처는 표 바깥에 찍힌 이름이 빠지도록 브라우저에서 먼저 잘라요. ⑥ 구글 데이터: 구글 캘린더 액세스 토큰은 지금 연 브라우저 탭의 임시 저장소에만 두고 서버·데이터베이스·로그에 저장하지 않으며, 사람이 열람하거나 다른 곳에 주지 않아요. ⑦ 삭제: 회원 탈퇴나 삭제 요청 시 바로 지워요(백업에 남은 것은 최대 14일 안에 지워져요).",
    },
    {
      heading: "11. 쿠키와 방문 통계(Google Analytics 4)",
      body: "어떤 화면을 많이 쓰는지 알아보려고 Google Analytics 4를 써요. 사이트를 열면 방문자를 구분하는 임의의 번호가 담긴 쿠키(_ga, _ga_로 시작하는 쿠키)가 브라우저에 저장되고, 방문 기록이 암호화된 통신으로 Google LLC(미국)에 전송돼요. ① 모으는 것: 방문한 화면의 주소(?와 # 뒤는 떼고 보내요)와 제목, 방문 시각과 머문 시간, 들어온 경로(다른 사이트는 도메인만), 브라우저·기기 종류와 화면 크기·언어, 대략적인 지역. 지역과 스팸을 판단하는 데 IP 주소가 쓰이며, 구글은 이를 방문자 번호와 연결하지 않고 쓴 뒤 지운다고 밝히고 있어요. ② 보내지 않는 것: 이름·학번·연락처·성적·소득 정보. ③ 쓰는 곳: 방문 통계에만 쓰고 광고에는 쓰지 않아요. ④ 보관 기간: 쿠키는 최대 2년(크롬은 최대 400일), 구글 서버의 방문 기록은 2개월이에요. 다시 방문하면 방문자 번호의 보관 기간은 새로 셀 수 있고, 개인을 구분하지 않는 합계 통계는 더 오래 남을 수 있어요. ⑤ 거부 방법: 브라우저 설정에서 쿠키를 지우거나 막고, 컴퓨터에서는 Google 애널리틱스 차단 부가기능(tools.google.com/dlpage/gaoptout)을 설치할 수 있어요. 모든 쿠키를 막으면 로그인과 브라우저 저장도 안 될 수 있어요. 구글이 정보를 다루는 방법은 policies.google.com/technologies/partner-sites에서 볼 수 있어요.",
    },
    {
      heading: "12. Google user data (English summary)",
      body: "대학생zip (Daehaksaeng zip, Kyonggi University student manager) requests the Google Calendar scope https://www.googleapis.com/auth/calendar.events only when a user clicks 'Connect Google Calendar', and uses it only to create, update, and delete the scholarship deadlines and memos the user selects in the user's primary calendar. We do not read other calendar data, and we do not sell, share, or transfer Google user data, use it for advertising, or use it to train AI/ML models. Our use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Data protection: all traffic is encrypted in transit with HTTPS/TLS; the database and file storage (Supabase) encrypt data at rest; row-level security limits every record to its owner, and admin functions are restricted to registered admin accounts; server keys are kept only as server-side secrets. The Google OAuth access token is held only in the session storage of the current browser tab, is removed when the user closes the tab, disconnects, or signs out, and is never stored on our servers, in our database, or in logs, and no person reads it. The basic profile Google returns on connection (email, name, profile photo URL) is kept as an account record by our sign-in provider (Supabase) and is deleted when the user deletes that account or asks us to. Users can revoke access at any time at myaccount.google.com/permissions and can delete their account and stored data from the login page.",
    },
    {
      heading: "13. 내 정보에 대한 권리와 문의처",
      body: `내 정보는 언제든 내 정보(/info) 화면에서 보고 고칠 수 있고, 서류함(/vault)에서 파일로 내려받을 수 있어요. 모두 지우려면 회원 탈퇴를 하면 돼요. 장애인 등록 여부 동의, 마감 알림, 구글 캘린더 연결은 켠 자리에서 바로 끌 수 있어요. 직접 하기 어렵거나 열람·정정·삭제·처리 정지를 요청하고 싶으면 아래로 연락해 주세요. 법정대리인도 같은 방법으로 요청할 수 있어요. 개인정보 문의: ${LEGAL_CONTACT}`,
    },
  ],
};

export const TERMS: LegalDoc = {
  key: "terms",
  path: "/terms",
  title: "이용약관",
  lead: "대학생zip을 쓸 때 알아 둘 약속이에요.",
  sections: [
    {
      heading: "1. 서비스",
      body: "대학생zip은 경기대학교 학생이 졸업학점·필수과목·장학금·청년정책·학사 일정·인턴 및 취업 공고를 한곳에서 챙기도록 돕는 웹 서비스예요. 기능은 미리 알리지 않고 바뀌거나 멈출 수 있어요.",
    },
    {
      heading: "2. 참고용 정보",
      body: "졸업요건·장학금·청년정책·채용 추천과 조건 판정, AI 설명, 챗봇의 답은 참고용이에요. 실제 선발 기준과 일정은 각 공고와 학교(KUTIS) 원문이 기준이니, 신청·지원 전에 원문을 꼭 확인해 주세요. 대학생zip은 대신 신청하지 않아요.",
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
