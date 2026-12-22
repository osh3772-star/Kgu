# 대학생zip 캘린더 연동 문제점 정리 (2026-12-22)

대상 저장소: `osh3772-star/Kgu` (`main`)
배포 주소: `https://team03-app.team03click.workers.dev/calendar`
용도: 다른 AI/개발자가 바로 수정·판단할 수 있도록 **현재 코드와 배포 환경에서 확인된 문제점만** 정리한 문서.

---

## 1. Google Calendar — "버튼 1번 즉시 저장"이 안 되는 코드상 원인

현재 `calendar.events` OAuth 직접 연동 API 모듈(`apps/app/src/lib/google-calendar.ts`)과 `EntryDialog` 저장 흐름은 이미 구현되어 있으나, 아래 4가지 때문에 사용자가 실제로는 **저장을 한 번 더 누르거나 다시 연결해야 한다.**

### ① 목록 줄의 "구글 캘린더" 버튼이 무조건 새 탭 링크로 열림
- 파일: `apps/app/src/components/site/month-calendar.tsx` (`GoogleLink`, 내 일정 목록의 `googleFor(entry)`)
- 현상: Google OAuth(`googleCalendarToken`)가 이미 연결되어 있어도, 달력 아래 일정 목록의 **"구글 캘린더"** 버튼은 `googleCalendarLink()`(`https://calendar.google.com/calendar/render?action=TEMPLATE&...`) 새 탭 URL만 연다.
- 결과: 사용자가 구글 캘린더 화면에서 **"저장"**을 한 번 더 눌러야 한다.

### ② `sessionStorage` 기반 토큰 보관 (새 탭·재접속 시 연결 해제)
- 파일: `apps/app/src/state/app-store.tsx` (`readSessionGoogleToken` / `writeSessionGoogleToken`)  
  ※ 검증(V5): 두 함수의 정의는 `apps/app/src/lib/kakao-auth.ts`에 있고, `app-store.tsx`는 이를 불러 쓴다.
- 현상: `googleCalendarToken`을 DB가 아닌 브라우저 `sessionStorage`에만 저장한다.
- 결과: 탭을 닫았다 열거나 새 탭·다른 기기에서 접속하면 연결이 풀리고, `EntryDialog`의 `"구글 캘린더에도 함께 등록"` 체크박스가 사라지며 다시 새 탭 링크 모드로 돌아간다.
- 참고: `docs/google-calendar-oauth.md`에는 아직 *"React 메모리 상태에만 보관"*으로 적혀 있어 실제 코드(`sessionStorage`)와 문서가 어긋나 있다.

### ③ `provider_token` 자동 갱신 불가 (약 1시간 만료)
- 현상: Supabase는 Google의 `provider_token`을 자동 갱신하지 않는다.
- 결과: 액세스 토큰이 만료되면 `401`/`403` 응답을 받고 `clearGoogleCalendarToken()`으로 연결이 해제되어, 사용자가 다시 **"구글 캘린더 권한 연결"**을 눌러야 한다.
- 근본 해결 방향: `workers/api`에 `provider_refresh_token`을 암호화 저장·갱신하는 서버 프록시 도입(현재는 DB 미저장 설계).

### ④ 구글 OAuth 민감 범위 심사 대기 중
- 문서: `docs/google-calendar-oauth.md` (`2026-12-19` 제출)
- 현상: `https://www.googleapis.com/auth/calendar.events` 민감 범위 심사 결과가 아직 나오지 않아, 최초 연결 시 **"확인되지 않은 앱"** 경고 화면을 거쳐야 한다(현재 프로덕션 단계, 미인증 한도 최대 100명).
- 주의: 시연 영상 동의 화면이 한국어로 찍혀 있어 영어 화면 재제출을 요구받을 수 있음.

---

## 2. 플랫폼·표준 한계 (웹 코드로 해결 불가)

| 캘린더 | 웹에서 버튼 1번 즉시 저장 | 원인 | 현재 가능한 대안 |
| --- | --- | --- | --- |
| **구글 캘린더** | 가능 (OAuth 최초 1회 승인 후) | `calendar.events` API 제공 (API 키 단독 불가) | 위 §1 ①~③ 수정 시 매끄러운 1클릭 가능 |
| **삼성 캘린더** | **불가** | 서드파티 웹 캘린더 API 없음 | 구글 계정 동기화 경유, 또는 `.ics` 다운로드(저장 1회 추가) |
| **애플 캘린더** | **불가** | 웹에서 직접 일정을 쓰는 공식 API 없음 | `webcal://` 구독 링크 또는 `.ics` 파일(앱에서 추가 1회) |

- **공식 일정 ICS 구독 갱신 지연**: `https://kgu-api.team03click.workers.dev/api/calendar.ics` 구독은 구글 캘린더가 **몇 시간 간격**으로 다시 읽어가므로 실시간 반영되지 않는다(구글 측 정책이라 제어 불가).

---

## 3. 바로 손볼 우선순위 제안

1. **목록 버튼 즉시 저장 연결**: `month-calendar.tsx`의 `GoogleLink`와 `googleFor(entry)`가 `googleCalendarToken`이 있을 때는 새 탭 링크 대신 `upsertGoogleCalendarEvent()`를 직접 호출하도록 변경(중복 방지는 `jangakUid`로 이미 지원됨).
2. **문서 동기화**: `docs/google-calendar-oauth.md`의 토큰 보관 설명(`React 메모리` → `sessionStorage`)과 프로젝트명(`장학닷컴` → `대학생zip` 반영 여부) 정정.  
   ※ 검증(V9): 서비스 이름은 `대학생zip`이 맞지만, 같은 문서 §2·§3-1의 `장학닷컴`은 구글 콘솔에 등록·제출한 값의 기록이라 그대로 두고 머리말에 주석만 달았다.
3. **장기 과제**: 새 탭·1시간 만료 문제를 없애려면 `workers/api`에서 `provider_refresh_token` 암호화 보관 및 토큰 갱신 프록시 구현 검토.
4. **크로스 플랫폼 UI 안내**: 삼성·애플 캘린더용으로는 `webcal://` / `.ics` 버튼 옆에 *"추가 1번 필요"* 안내를 짧게 명시해 기대치 불일치를 줄임.

---

## 검증 결과 (2026-12-22)

`main` `6e5bc33` 기준으로 문서의 주장을 코드와 공식 문서에 하나씩 대조했다. 판정: **맞음** / **부분 틀림** / **확인 불가**. 원문은 위에 그대로 두고, 틀린 부분에만 `※ 검증` 표시를 달았다.

| # | 주장 | 판정 | 근거 |
| --- | --- | --- | --- |
| V1 | 저장소 `osh3772-star/Kgu` (`main`) | 맞음 (실제 이름은 소문자 `kgu`, GitHub는 대소문자를 구분하지 않음) | 저장소 주소 |
| V2 | 배포 주소 `team03-app…/calendar`, 구독 `kgu-api…/api/calendar.ics` | 맞음. 구독 주소는 200으로 열림(2026-12-22 추가 확인, `http`·`https` 모두) | `README.md:33-35`, `workers/api/wrangler.jsonc:3`, `month-calendar.tsx` `feedUrl()` |
| V3 | `google-calendar.ts` 모듈과 `EntryDialog` 저장 흐름이 이미 있음 | 맞음 | `apps/app/src/lib/google-calendar.ts:237` `upsertGoogleCalendarEvent`, `entry-dialog.tsx:171` |
| V4 | ① 목록 "구글 캘린더" 버튼이 토큰이 있어도 새 탭 링크(`googleCalendarLink`)만 연다 (`GoogleLink`, `googleFor`) | 맞음 | 수정 전 `month-calendar.tsx:41-43`(`googleFor`), `:429-433`(내 일정), `:515-523`(`GoogleLink`, 공식 일정) |
| V5 | ② 토큰을 `sessionStorage`에만 둠, 함수는 `app-store.tsx`에 있음 | **부분 틀림**: 보관 방식은 맞음(키 `kgu-gcal-token`), 함수 정의 위치는 `kakao-auth.ts` | `kakao-auth.ts:61,64,74`, `app-store.tsx:21-22,101,134,147` |
| V6 | ② 새 탭·재접속 시 연결이 풀리고 `EntryDialog` 체크박스가 사라짐 | 맞음 (단, 같은 탭 새로고침은 유지됨) | `sessionStorage`는 탭 단위, `entry-dialog.tsx:254`(`googleCalendarToken ?`일 때만 체크박스) |
| V7 | ② `docs/google-calendar-oauth.md`가 "React 메모리 상태에만 보관"이라고 적음 | 맞음 (이 PR에서 정정) | 수정 전 `docs/google-calendar-oauth.md:14`, `:83` |
| V8 | ③ Supabase는 `provider_token`을 자동 갱신하지 않음 | 맞음 | Supabase 문서: "Supabase Auth does not manage refreshing the provider token for the user." https://supabase.com/docs/guides/auth/social-login |
| V8b | ③ 약 1시간 만료 | 확인 불가 (구글 액세스 토큰의 일반적인 수명이지만 이번에 공식 문서로 수치를 확인하지 못함) | — |
| V8c | ③ 401/403이면 `clearGoogleCalendarToken()`으로 연결 해제 | 맞음 | `google-calendar.ts:213,270,303` → `auth_required`, `entry-dialog.tsx:106,183`, `month-calendar.tsx`(동기화 버튼) |
| V9 | §3-2 프로젝트명 `장학닷컴` → `대학생zip` | 부분 맞음: 서비스 이름은 `대학생zip`(`README.md:1`, `legal.ts` 영문 문구). 다만 §2 콘솔 브랜딩 값과 §3-1 영문 사유는 실제 등록값 기록이라 그대로 둠 | `docs/google-calendar-oauth.md:3,39,47,61` |
| V10 | ④ 2026-12-19 심사 제출, 프로덕션 단계, 한국어 시연 영상 주의 | 맞음. 콘솔에서 확인(2026-12-22): 프로덕션 단계, 사용자 1/100, 12-21 지적 뒤 답장하고 재검토 대기 | `docs/google-calendar-oauth.md:49-50` |
| V11 | ④ 미인증 앱 최대 100명 | 맞음 | Google Cloud 도움말 "Unverified apps": 미인증 앱 화면 이후 신규 사용자 100명 한도. https://support.google.com/cloud/answer/7454865 |
| V12 | §2 구글: OAuth 1회 승인 후 바로 저장 가능, API 키만으로는 불가 | 맞음 | 이 저장소가 `calendar.events` OAuth로 쓰기를 구현함(`google-calendar.ts:7`). 사용자 캘린더 쓰기에는 OAuth 토큰이 필요함 |
| V13 | §2 삼성 캘린더: 서드파티 웹 캘린더 API 없음 | 확인 불가 (공개된 웹 쓰기 API를 찾지 못했지만, "없다"고 적은 삼성 공식 문서도 찾지 못함) | — |
| V14 | §2 애플 캘린더: 웹에서 직접 쓰는 공식 API 없음 | 대체로 맞음: 웹 OAuth로 쓰는 공개 API는 없음. iCloud는 CalDAV(앱 전용 암호 필요)와 시범 운영 중인 OAuth 프로그램이 있어 "전혀 없음"은 아님 | Apple 개발자 포럼 iCloud OAuth 시범 운영 안내 https://developer.apple.com/forums/thread/850281 |
| V15 | §2 구글 ICS 구독은 몇 시간 간격으로 갱신 | 확인 불가 (구글 공식 도움말에 갱신 주기가 적혀 있지 않음. 화면 문구도 "몇 시간마다"로 적어 둠) | https://support.google.com/calendar/answer/37100 , `month-calendar.tsx:176` |
| V16 | §3-1 중복 방지는 `jangakUid`로 이미 지원 | 맞음 | `google-calendar.ts:28,134,186`(`findGoogleEventByJangakUid` → 있으면 PATCH) |

### 문서에 없던 추가 발견

- 개인정보처리방침(`apps/app/src/content/legal.ts` 5번·보호 조치·영문 Limited Use 문구)이 "브라우저 (세션) 메모리에만" 보관한다고 적혀 있어 실제 `sessionStorage`와 달랐다. 실제 동작에 맞게 고쳤다(배포해야 공개된다). 구글에 제출한 영문 사유(`docs/google-calendar-oauth.md` §3-1)는 제출 기록이라 그대로 두었다.
- 문서 §2 표의 애플 대안 "`webcal://` 구독 링크"가 화면에 없어서 **"애플 캘린더에 구독"** 버튼을 더했다.

### 브라우저로 재현한 문제와 고친 결과 (2026-12-22)

로그인 서버·구글 응답을 가짜로 바꿔 운영 사이트(`main` `6e5bc33`)와 고친 빌드를 같은 순서로 눌러 비교했다. 실제 구글 동의 화면에서 허용까지 누른 확인은 아직 하지 않았다.

| 상황 | 고치기 전 | 고친 뒤 |
| --- | --- | --- |
| 카카오 로그인 상태에서 연결 | 구글 계정으로 바뀌고 담은 일정이 사라져 보임, 구글에 들어간 일정 0개 | 카카오 로그인 유지, 담은 일정이 바로 구글에 들어감 |
| 로그인하지 않은 데모 학생이 연결 | 구글로 로그인되면서 데모 정보·일정이 지워짐 | 데모 그대로, 새로고침해도 연결 유지 |
| 구글 화면에서 취소하거나 캘린더 권한을 뺌 | 아무 안내 없음 | 이유를 칸 안에 표시 |
| 구글·카카오 화면에서 뒤로 가기 | 연결 버튼과 로그인 버튼이 잠긴 채 남음 | 다시 누를 수 있음 |
| 구글이 요청이 많아 잠시 막음(403) | 권한 만료로 보고 연결이 풀림 | 연결 유지, 다시 넣기와 "새 탭에서 넣기"를 함께 표시 |
| 목록에서 공식 일정 바로 저장 | 마감 시각(18:00)이 빠짐 | "마감 시각: 18:00 (한국 시간)" 포함 |
| 구독·파일의 "마감 7일 전" 알림(기간 일정) | 시작일 7일 전에 울림 | 마감일 7일 전 오전 9시 |
| 휴대폰에서 "구글 캘린더에서 구독" | 구글 캘린더 앱이 구독을 지원하지 않아 안 됨(구글 도움말) | "컴퓨터만"이라고 표시, 휴대폰은 연결 뒤 "공식 일정 넣기" |

### 이 PR에서 한 것 / 안 한 것

- 한 것: §3-1 목록 버튼 바로 저장, §3-2 문서 정정, §3-4 삼성·애플 안내와 애플 구독 버튼, §3-3 후속 작업 핸드오프(`docs/handoff-google-refresh-token.md`), 위 표의 문제들.
- 안 한 것: §3-3 갱신 토큰 서버 저장 구현(보안 설계 필요, 핸드오프로 넘김).
