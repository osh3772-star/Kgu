# Google Calendar 직접 연동(OAuth) 및 심사 인계 문서 (웹 전용)

이 문서는 **대학생zip(웹 전용, `apps/app`, 예전 이름 장학닷컴)**에 Google Calendar API 직접 연동을 붙이고 Google OAuth 민감 범위(Sensitive scope) 심사를 통과하기 위해 현재 완료된 코드 작업과, 다음 AI·개발자가 이어서 처리할 항목을 정리한 기준 문서다.

> 이름 주의(2026-12-22): 서비스 이름은 `대학생zip`(README·개인정보처리방침 영문 문구 기준)이다. 아래 §2의 Google Cloud Console 브랜딩 앱 이름 `장학닷컴`과 §3-1 영문 사유의 `Jangak.com (장학닷컴)`은 2026-12-19에 콘솔에 등록·제출한 값을 그대로 적은 기록이라 바꾸지 않았다. 콘솔 앱 이름은 2026-12-23에 확인하니 이미 `대학생zip`으로 바뀌어 있었고, 2026-12-23 확인 때는 인증·게시까지 끝났다(§2 참고).

## 1. 구현 완료 상태 (코드 · 테스트)

- **최소 권한 스코프(Sensitive, 유료 CASA 보안 감사 불필요)**
  - 사용 스코프: `https://www.googleapis.com/auth/calendar.events`
  - 전체 캘린더 설정을 읽고 바꾸는 `calendar` 스코프는 쓰지 않는다.
- **증분 권한 요청(Incremental Authorization)**
  - 일반 로그인(`signInWithGoogle()` in `apps/app/src/lib/kakao-auth.ts`)에는 민감 스코프를 붙이지 않아, 일반 로그인 시 "확인되지 않은 앱" 경고가 뜨지 않는다.
  - 사용자가 캘린더 화면에서 **"구글 캘린더 권한 연결"**을 눌렀을 때만 `connectGoogleCalendar()`가 `scopes: "https://www.googleapis.com/auth/calendar.events"`, `queryParams: { include_granted_scopes: "true", prompt: "select_account" }`로 Supabase PKCE OAuth를 시작한다. 동의 화면을 매번 강제하지 않으므로(`prompt: "consent"` 아님) 한 번 허용한 계정은 다시 연결할 때 계정만 고르면 된다.
- **로그인과 분리된 연결(2026-12-22)**
  - 연결은 로그인이 아니다. `apps/app/src/lib/supabase.ts`의 `getCalendarConnectClient()`(저장 이름 `kgu-gcal-connect`, 이 탭의 `sessionStorage`)로 따로 진행하고, 돌아오는 주소 `/calendar?gcal=1`은 로그인용 클라이언트가 읽지 않는다(`isCalendarReturn`). 그래서 카카오로 로그인했거나 로그인하지 않은(데모) 학생도 지금 상태 그대로 연결된다.
  - 돌아오면 `apps/app/src/state/app-store.tsx`가 코드를 토큰으로 바꾸고(`exchangeCalendarCode`) 임시 세션은 바로 끝낸다(`signOut({ scope: "local" })`). 취소·권한 누락·연결 실패는 이유를 달력 아래 칸에 남기고, 성공하면 밀린 일정을 바로 동기화한다.
  - 남는 것: Supabase Auth에는 연결한 구글 계정의 사용자 기록(이메일·이름·사진 주소)이 생긴다. 예전 방식도 같았다. 개인정보처리방침 5번에 적어 두었다.
- **토큰 보관 정책 (DB 미저장)**
  - `session.provider_token`을 `checkGoogleCalendarAccess()`로 `calendar.events` 권한을 확인한 뒤(응답 종류만 받아 일정 내용은 읽지 않음) React 상태(`googleCalendarToken`)와 브라우저 **`sessionStorage`**(키 `kgu-gcal-token`)에 보관한다. 읽기·쓰기·지우기 함수는 `apps/app/src/lib/kakao-auth.ts`의 `readSessionGoogleToken` / `writeSessionGoogleToken` / `clearSessionGoogleToken`이다.
  - 그래서 같은 탭에서 새로고침해도 연결이 유지되지만, 탭을 닫거나 새 탭·다른 기기에서 열면 연결이 없다. 서버·DB에는 저장하지 않는다.
  - 로그아웃(`signOut`), "연결 해제", 또는 Google API가 권한 문제(401, 권한 관련 403)로 거절하면 `clearGoogleCalendarToken()`으로 React 상태와 `sessionStorage`를 함께 비운다. 요청이 많아 잠시 막은 403(`rateLimitExceeded`·`userRateLimitExceeded`·`quotaExceeded`)은 연결을 풀지 않는다.
  - Supabase는 `provider_token`을 갱신하지 않으므로 액세스 토큰이 만료되면(보통 약 1시간) 다시 "구글 캘린더 권한 연결"이 필요하다. 서버에 갱신 토큰을 두는 후속 설계는 `docs/handoff-google-refresh-token.md` 참고.
- **Google Calendar API v3 호출 모듈**
  - 파일: `apps/app/src/lib/google-calendar.ts`
  - 엔드포인트: `POST https://www.googleapis.com/calendar/v3/calendars/primary/events`
  - 종일 일정 변환(`toGoogleCalendarEventBody`): Google Calendar API 규칙에 맞춰 `end.date`를 끝나는 날 다음 날(exclusive)로 계산하고, 향후 중복 방지(upsert)에 쓸 수 있게 `extendedProperties.private.jangakUid`를 함께 저장한다.
  - 단건(`insertGoogleCalendarEvent`) 및 일괄(`insertGoogleCalendarEvents`) 전송을 지원하며, 권한 문제는 `auth_required`로 분리한다. 같은 일정을 동시에 저장하면 앞선 저장이 끝난 뒤 이어서 해 중복을 막는다(`upsertGoogleCalendarEvent`).
- **UI 연동 위치**
  - `apps/app/src/components/site/month-calendar.tsx` (`CalendarSync`, "다른 캘린더로 보기"): **"구글 캘린더 권한 연결"** → 연결되면 자동 동기화, 이후 **"지금 동기화"**·**"공식 일정 넣기"**·**"연결 해제"**. 애플은 `webcal://` 구독 버튼, 삼성은 구글 계정 동기화 안내, 구글 구독은 컴퓨터 전용(구글 캘린더 앱은 새 구독을 지원하지 않는다: https://support.google.com/calendar/answer/37100), 내 일정은 `.ics` 파일로도 받는다.
  - `apps/app/src/components/site/month-calendar.tsx` (`GoogleSaveButton`, 2026-12-23 고침): 날짜를 눌러 나온 목록(내 일정·공식 일정)의 **"구글 캘린더"** 버튼. 연결돼 있으면 `upsertGoogleCalendarEvent()`로 바로 저장한다(`jangakUid`로 찾아 있으면 고쳐서 중복 없음). 연결이 없거나 풀렸으면 새 탭을 열지 않고 `askGoogleCalendar()`로 아래 **"구글 캘린더 권한 연결"** 단추 앞에 데려간다. 연결되면 누른 일정이 저절로 들어간다(공식 일정은 구글에 다녀오는 동안 `sessionStorage` `kgu-gcal-wanted`에 적어 두고, 내 일정은 `pending_upsert`로 표시해 둔다). "새 탭에서 넣기" 링크는 바로 저장이 실패했을 때만 나온다.
  - `apps/app/src/components/site/entry-dialog.tsx` (`EntryDialog`, 2026-12-23 고침): 연결 여부와 상관없이 **"구글 캘린더에도 함께 등록"** 체크 칸 하나만 둔다. 연결 전에 체크하면 저장 단추가 **"저장하고 구글 연결하기"**로 바뀌고, 내 캘린더에 저장한 뒤 `/calendar`의 연결 단추로 데려간다.
  - 구글 권한은 학생이 **"구글 캘린더 권한 연결"**을 직접 눌렀을 때만 요청한다. 개인정보처리방침 5번과 심사 때 낸 설명에 그렇게 적혀 있으므로, 다른 버튼에서 바로 구글로 보내지 않는다.
- **CSP 보안 헤더 허용 (`apps/app/public/_headers`)**
  - 배포 환경에서 브라우저가 Google Calendar API를 직접 호출할 수 있도록 `Content-Security-Policy`의 `connect-src`에 `https://www.googleapis.com`을 추가했다.
- **개인정보처리방침 고지 (`/privacy`)**
  - `apps/app/src/content/legal.ts`의 `PRIVACY` 섹션 5에 `calendar.events` 스코프 사용 목적, 광고·마케팅·AI 학습·제3자 제공 금지(Limited Use), 브라우저 메모리 보관, `myaccount.google.com/permissions` 철회 안내를 추가했다.
- **단위 테스트**
  - `apps/app/tests/google-calendar.test.mts` (`apps/app/package.json`의 `test` 스크립트에 포함).
  - 검증 명령: 루트에서 `pnpm check && pnpm export:web` 실행.

## 2. Google Cloud Console 현재 상태 (2026-12-19 실확인 완료)

웹 전용 앱이므로 OAuth 클라이언트 유형은 **웹 애플리케이션(Web application)**만 사용한다.

- **프로젝트**: `team03-app` (프로젝트 ID: `team03-app-518107`)
- **Google Calendar API (`calendar-json.googleapis.com`)**: **활성화 완료**
- **데이터 액세스(Data Access)**: `https://www.googleapis.com/auth/calendar.events` 추가 + 영문 스코프 사유 입력 후 **저장 완료** (YouTube 데모 링크는 미입력)
- **브랜딩(Branding) 현재 등록 값** *(자동 검증 1차 실행 완료)*:
  - 앱 이름: `대학생zip` (인증·게시됨, 2026-12-23 확인)
  - 사용자 지원 / 개발자 연락처 이메일: `team03click@gmail.com`
  - 홈페이지 URL: `https://team03-app.team03click.workers.dev/`
  - 개인정보처리방침 URL: `https://team03-app.team03click.workers.dev/privacy`
  - 서비스 약관 URL: `https://team03-app.team03click.workers.dev/terms`
  - 승인된 도메인: `team03click.workers.dev`, `uhzohngjekjalqamzodv.supabase.co`
  - 앱 로고: 미등록
  - **1차 자동 검증에서 감지된 이슈 (2건 중 1건 해결)**:
    1. *(해결됨)* 앱 이름(`team03-app`)이 홈페이지(`장학닷컴`)와 불일치 → `장학닷컴`으로 수정 저장 완료.
    2. *(해결됨, 2026-12-19)* team03-app 워커에 dist-web 배포 후 Search Console 소유권 확인 완료. 원래 설명: 홈페이지 URL(`https://team03-app.team03click.workers.dev/`) 소유권 확인용 `<meta name="google-site-verification" content="gQCr4YsD0z1tdSV2sA00CUxY20cKg0sgjgxn8AAZtPM" />`를 `apps/app/src/app/+html.tsx`에 추가 완료. 배포 후 Search Console에서 "확인" 버튼 클릭 필요(소유권 확인 후 최대 24시간 반영 대기 안내).
- **대상(Audience)**: **프로덕션 단계** (외부 사용자, 미인증 상태 OAuth 사용자 한도 `1 / 100` 사용 중). 이미 프로덕션 단계이므로 테스트 사용자 별도 등록 없이 100명까지는 "확인되지 않은 앱" 경고를 거쳐 바로 연동 테스트 가능.
- **2026-12-19 진행 결과**: Search Console 소유권 확인 → 브랜딩 재인증·게시 완료 → 데이터 액세스에 시연 영상(https://youtu.be/vTLj747Ik60, 일부 공개) 입력 후 **심사 제출 완료**("앱의 데이터 액세스를 검토하는 중"). 결과는 team03click 메일로 온다. 동의 화면이 한국어로 찍혀 영어 화면을 다시 요구받을 수 있다.
- **2026-12-22 확인**: 12-21에 구글이 "개인정보처리방침에 데이터 보호 조치가 없다"고 지적 → 방침을 고쳐 배포하고 같은 날 메일로 답장함 → 구글 답을 기다리는 중(인증 센터 "검토하는 중"). 홈페이지·앱 기능·브랜드·최소 범위 항목에는 지적이 없었다. 사용자 한도 1/100.
- **2026-12-23 확인**: 구글 로그인 화면에는 아직 `장학닷컴`이 뜬다. 콘솔에는 `대학생zip`이 저장돼 있고 인증 센터는 "현재 브랜딩 및 데이터 액세스를 검토하는 중"이다. 검토가 끝나 새 브랜딩이 게시될 때까지 예전 이름이 보인다. 코드로는 못 바꾼다. 검토 중에 브랜딩을 고치려면 진행 중인 인증을 취소해야 하니 건드리지 않는다. 통과한 결과는 7일 안에 게시해야 한다(https://support.google.com/cloud/answer/15549049). 브랜딩 화면의 "차이점 보기"에서 게시 여부를 본다.
- **2026-12-23 심사 통과 확인**: 인증 센터에 "브랜딩이 인증되었으며 사용자에게 표시되고 있습니다", "앱의 데이터 액세스가 인증되었습니다"라고 나온다. 승인된 범위(`calendar.events`)만 요청하므로 사용자 100명 한도는 적용되지 않는다. 위의 심사 중 기록은 지난 일이다.
- **배포 주소 주의**: `team03-app` 워커는 이제 302 넘겨주기가 아니라 `apps/app/dist-web`을 정적 자산으로 직접 서빙한다(홈페이지 소유권 확인 때문). 배포는 저장소 밖 assets 전용 wrangler 설정으로 `wrangler deploy`.
- **인증 센터(Verification Center) 절차 (아래 1~3 모두 완료)**:
  1. **Search Console 소유권 확인 + 배포**: `https://team03-app.team03click.workers.dev/` 소유권 확인 파일/태그와 새 `/privacy` 고지를 함께 배포.
  2. **브랜딩 인증 및 게시 (`Branding status`)**: 소유권 확인 반영 후 브랜딩 페이지에서 **브랜딩 확인 → 게시**를 마쳐야 다음 단계 버튼이 열린다.
  3. **데이터 액세스 인증 (`Data access status`)**: 브랜딩 게시 후 `Prepare for verification` 활성화 → YouTube 시연 영상 링크 입력 후 정식 심사 제출.

## 3. Google OAuth 정식 심사(공개) 제출 키트

민감 범위(Sensitive scope) 심사는 무료이며 유료 보안 감사(CASA)가 필요 없다. 보통 브랜드 검증 2~3영업일, 민감 범위 심사 3~10영업일이 걸린다.

### 3-1. 스코프 사용 사유 (영문 복붙용)

> Jangak.com (장학닷컴) is a web-based scholarship and academic deadline calendar for university students. We request the least-privilege `https://www.googleapis.com/auth/calendar.events` scope only when a user explicitly clicks "Connect Google Calendar" to export their selected scholarship deadlines and personal preparation memos directly into their primary Google Calendar. We only create user-selected events; we do not read, mine, sell, or share calendar data with third parties or use it for advertising or AI model training. The OAuth access token is kept only in browser session memory and is not persisted in our database.

### 3-2. YouTube 시연 영상 촬영 체크리스트 (Google 심사 필수)

- **언어**: Google OAuth 동의 화면은 **영어(English)**로 표시되도록 브라우저/계정 언어를 영어로 맞추거나 영문 자막·설명을 넣는다.
- **필수 노출 4가지**:
  1. 앱 홈페이지(`/`) 및 `/calendar`에서 **"구글 캘린더 권한 연결"** 버튼 클릭.
  2. Google OAuth 동의 화면에 **앱 이름**과 **브라우저 주소창의 `client_id`**가 선명하게 보이도록 촬영.
  3. 권한 허용 후 `/calendar`로 돌아와 **"구글 캘린더에 바로 보내기"** 또는 일정 창에서 **"구글 캘린더에 바로 추가"** 클릭.
  4. 실제 Google Calendar 웹(`calendar.google.com`)을 열어 방금 추가된 장학금 일정이 정상 등록된 화면 확인.
- 영상은 YouTube에 **일부 공개(Unlisted)**로 올리고 심사 양식의 YouTube 링크 칸에 입력한다.

### 3-3. 도메인 소유 확인

- Google Search Console에서 실제 배포 도메인 소유권을 인증해야 OAuth 브랜딩·민감 범위 심사를 제출할 수 있다.
- 주의: `pages.dev`나 `workers.dev` 같은 공용 서브도메인은 Search Console 소유권 확인이나 OAuth 승인 도메인 등록이 막힐 수 있으므로, 정식 공개 심사 전에는 커스텀 도메인 연결 여부를 반드시 확인한다.

## 4. 다음 AI를 위한 후속 작업 (`TODO`)

- **중복 등록 방지(Idempotent Upsert)** — 구현됨. `upsertGoogleCalendarEvent()`가 `privateExtendedProperty=jangakUid=<uid>`로 기존 일정을 찾아 있으면 `PATCH`, 없으면 `POST` 한다.
- `TODO(정할 것)`: **기간 일정의 구글 알림** — Google Calendar API 알림은 시작일 기준으로만 걸 수 있다("minutes before the start of the event"). 11/24~1/7 같은 기간 일정은 "마감 7일 전"을 구글에 정확히 걸 수 없다. `.ics`(구독·파일)는 마감일 기준 시각으로 고쳤다.
- `TODO(확인 필요)`: **세션 새로고침 시 토큰 유지 범위** — Supabase는 `provider_token`을 자동 갱신하지 않는다. 지금은 토큰을 탭의 `sessionStorage`에 두므로 같은 탭 새로고침은 유지되지만, 탭을 닫거나 새 탭을 열거나 액세스 토큰이 만료되면(보통 약 1시간) 다시 "구글 캘린더 권한 연결"을 눌러야 한다. 후속 설계: `docs/handoff-google-refresh-token.md`. 장기 백그라운드 동기화가 필요해지면 Cloudflare Workers(`workers/api`)에서 `provider_refresh_token`을 암호화해 다루는 서버 프록시로 확장한다(현재는 DB 미저장으로 심사·보안 부담을 최소화한 설계).
- `TODO(확인 필요)`: **커스텀 도메인 및 실제 배포 주소 왕복 검증** — `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`가 들어간 배포 빌드에서 `/privacy` 공개 접근 및 Google Calendar OAuth 왕복 테스트.
