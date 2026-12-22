# Google Calendar 직접 연동(OAuth) 및 심사 인계 문서 (웹 전용)

이 문서는 **대학생zip(웹 전용, `apps/app`, 예전 이름 장학닷컴)**에 Google Calendar API 직접 연동을 붙이고 Google OAuth 민감 범위(Sensitive scope) 심사를 통과하기 위해 현재 완료된 코드 작업과, 다음 AI·개발자가 이어서 처리할 항목을 정리한 기준 문서다.

> 이름 주의(2026-12-22): 서비스 이름은 `대학생zip`(README·개인정보처리방침 영문 문구 기준)이다. 아래 §2의 Google Cloud Console 브랜딩 앱 이름 `장학닷컴`과 §3-1 영문 사유의 `Jangak.com (장학닷컴)`은 2026-12-19에 콘솔에 등록·제출한 값을 그대로 적은 기록이라 바꾸지 않았다. 콘솔 앱 이름을 `대학생zip`으로 바꿀지는 콘솔에서 따로 정해야 한다(바꾸면 브랜딩 재검증이 필요할 수 있다, `TODO(확인 필요)`).

## 1. 구현 완료 상태 (코드 · 테스트)

- **최소 권한 스코프(Sensitive, 유료 CASA 보안 감사 불필요)**
  - 사용 스코프: `https://www.googleapis.com/auth/calendar.events`
  - 전체 캘린더 설정을 읽고 바꾸는 `calendar` 스코프는 쓰지 않는다.
- **증분 권한 요청(Incremental Authorization)**
  - 일반 로그인(`signInWithGoogle()` in `apps/app/src/lib/kakao-auth.ts`)에는 민감 스코프를 붙이지 않아, 일반 로그인 시 "확인되지 않은 앱" 경고가 뜨지 않는다.
  - 사용자가 캘린더 화면에서 **"구글 캘린더 권한 연결"**을 눌렀을 때만 `connectGoogleCalendar()`가 `scopes: "https://www.googleapis.com/auth/calendar.events"`, `queryParams: { include_granted_scopes: "true", prompt: "consent" }`로 Supabase PKCE OAuth를 시작한다.
- **토큰 보관 정책 (DB 미저장)**
  - `apps/app/src/state/app-store.tsx`에서 Supabase OAuth 콜백 직후 `session.provider_token`을 `verifyGoogleCalendarAccess()`로 `calendar.events` 권한을 확인한 뒤 React 상태(`googleCalendarToken`)와 브라우저 **`sessionStorage`**(키 `kgu-gcal-token`)에 보관한다. 읽기·쓰기·지우기 함수는 `apps/app/src/lib/kakao-auth.ts`의 `readSessionGoogleToken` / `writeSessionGoogleToken` / `clearSessionGoogleToken`이다.
  - 그래서 같은 탭에서 새로고침해도 연결이 유지되지만, 탭을 닫거나 새 탭·다른 기기에서 열면 연결이 없다. 서버·DB에는 저장하지 않는다.
  - 로그아웃(`signOut`), "연결 해제", 또는 Google API의 401/403 응답 시 `clearGoogleCalendarToken()`으로 React 상태와 `sessionStorage`를 함께 비운다.
  - Supabase는 `provider_token`을 갱신하지 않으므로 액세스 토큰이 만료되면(보통 약 1시간) 다시 "구글 캘린더 권한 연결"이 필요하다. 서버에 갱신 토큰을 두는 후속 설계는 `docs/handoff-google-refresh-token.md` 참고.
- **Google Calendar API v3 호출 모듈**
  - 파일: `apps/app/src/lib/google-calendar.ts`
  - 엔드포인트: `POST https://www.googleapis.com/calendar/v3/calendars/primary/events`
  - 종일 일정 변환(`toGoogleCalendarEventBody`): Google Calendar API 규칙에 맞춰 `end.date`를 끝나는 날 다음 날(exclusive)로 계산하고, 향후 중복 방지(upsert)에 쓸 수 있게 `extendedProperties.private.jangakUid`를 함께 저장한다.
  - 단건(`insertGoogleCalendarEvent`) 및 일괄(`insertGoogleCalendarEvents`) 전송을 지원하며 `401/403`은 `auth_required`로 분리한다.
- **UI 연동 위치**
  - `apps/app/src/components/site/month-calendar.tsx` (`CalendarSync`): **"구글 캘린더 권한 연결"** → 연결 후 **"구글 캘린더에 바로 보내기 (N개)"** 버튼. 기존 공식 일정 ICS 구독과 `.ics` 파일 내려받기도 그대로 유지.
  - `apps/app/src/components/site/month-calendar.tsx` (`GoogleSaveButton`, 2026-12-22): 날짜를 눌러 나온 목록(내 일정·공식 일정)의 **"구글 캘린더"** 버튼은 권한이 연결돼 있으면 새 탭 없이 `upsertGoogleCalendarEvent()`로 바로 저장한다(`jangakUid`로 찾아 있으면 고쳐서 중복 없음). 연결이 없으면 예전 새 탭 링크, 저장 실패 시 "새 탭에서 넣기" 링크로 바뀐다. 401/403이면 연결을 푼다.
  - `apps/app/src/components/site/entry-dialog.tsx` (`EntryDialog`): 권한이 연결되어 있으면 **"구글 캘린더에 바로 추가"** 버튼 표시, 미연결 시 기존 새 탭 링크("구글 캘린더에도 넣기") 유지.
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
  - 앱 이름: `장학닷컴` (`team03-app`에서 홈페이지 제목과 일치하도록 수정 완료)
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

- `TODO(확인 필요)`: **중복 등록 방지(Idempotent Upsert)** — 현재 `toGoogleCalendarEventBody`가 `extendedProperties.private.jangakUid`를 함께 넣고 있으므로, `insertGoogleCalendarEvent` 전에 `GET /calendars/primary/events?privateExtendedProperty=jangakUid%3D<uid>`로 기존 일정을 조회해 있으면 `PATCH`로 갱신하도록 확장하면 같은 일정을 여러 번 눌러도 중복이 생기지 않는다.
- `TODO(확인 필요)`: **세션 새로고침 시 토큰 유지 범위** — Supabase는 `provider_token`을 자동 갱신하지 않는다. 지금은 토큰을 탭의 `sessionStorage`에 두므로 같은 탭 새로고침은 유지되지만, 탭을 닫거나 새 탭을 열거나 액세스 토큰이 만료되면(보통 약 1시간) 다시 "구글 캘린더 권한 연결"을 눌러야 한다. 후속 설계: `docs/handoff-google-refresh-token.md`. 장기 백그라운드 동기화가 필요해지면 Cloudflare Workers(`workers/api`)에서 `provider_refresh_token`을 암호화해 다루는 서버 프록시로 확장한다(현재는 DB 미저장으로 심사·보안 부담을 최소화한 설계).
- `TODO(확인 필요)`: **커스텀 도메인 및 실제 배포 주소 왕복 검증** — `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`가 들어간 배포 빌드에서 `/privacy` 공개 접근 및 Google Calendar OAuth 왕복 테스트.
